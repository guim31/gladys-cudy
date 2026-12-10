// -----------------------------------------------------------------------------
// The Cudy hub: the router read on a timer of the container (the interval
// chosen in the configuration), its states published to Gladys when they
// change, and its scene events fired on transitions. Read-only: nothing is
// ever written to the router.
//
// Each reading is, in one LuCI session kept between readings: the device
// list, the WAN status and, on the models with a 4G/5G modem, the modem
// status (tried at the first reading, then skipped on a router without one).
//
// Gladys never polls these devices (should_poll: false): Gladys 5.2 does not
// reliably poll external devices (GladysAssistant/Gladys#3198), and the scene
// events must fire even for a router whose device was not added.
// (Adapted from guim31/gladys-speedport.)
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import {
  DEVICE_TYPES,
  FEATURE_KEYS,
  buildClientDevice,
  buildRouterDevice,
  clientIds,
  paramOf,
  parseDeviceId,
  routerIds,
  routerName,
} from './devices.js';
import { PresenceTracker } from './presence.js';
import { CudyClient, PATHS } from './cudy/client.js';
import { CudyError, ERROR_KINDS } from './cudy/errors.js';
import { normalizeMac, parseCellular, parseDevices, parseWan } from './cudy/parse.js';
import { ActionFailure, CONNECTION_TEXT, REPORT_TEXT, errorMessage } from './texts.js';

const logger = createLogger({ name: 'cudy-hub' });

export const WIDGET_KEYS = Object.freeze({
  ROUTER: 'router',
  PRESENCE: 'presence',
});

// Scene trigger keys (manifest `scene_triggers`): permanent once published.
export const TRIGGERS = Object.freeze({
  ARRIVED: 'device_arrived',
  LEFT: 'device_left',
  INTERNET_DOWN: 'internet_down',
  INTERNET_UP: 'internet_up',
  PUBLIC_IP_CHANGED: 'public_ip_changed',
});

export const HUB_TIMINGS = {
  // The discovery list follows the devices seen, at most this often.
  discoveryMs: 5 * 60_000,
  // A refused password is tried again this late, not at every reading: the
  // router may lock the login after repeated failures. A new configuration or
  // "Test the connection" tries at once.
  authRetryMs: 30 * 60_000,
  // A present device is published again this often: the "Check presence"
  // scene action of Gladys reads the date of the last value received.
  presentRefreshMs: 2 * 60_000,
  // Any other unchanged value is published again this often, so Gladys never
  // shows it as "no recent value".
  heartbeatMs: 6 * 60 * 60_000,
  // A device not listed by the router this long leaves the discovery list.
  clientMemoryMs: 7 * 24 * 60 * 60_000,
};

const MAX_STATES_PER_REQUEST = 100;
const ROUTER_ID = 'router';
const MAX_DISCOVERED_CLIENTS = 250;

const clientSignature = (config) =>
  JSON.stringify([config.host, config.port, config.secure, config.username, config.password]);

const NO_HAS = () => ({
  wan: false,
  cellular: false,
  devices: false,
  rates: false,
  network: false,
  operator: false,
  bars: false,
  rsrp: false,
  sinr: false,
  firmware: false,
});

const round1 = (value) => Math.round(value * 10) / 10;

export class CudyHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {object} [options.seams] { request, timeoutMs } network seams (tests)
   * @param {boolean} [options.timers] periodic timer (off in tests)
   * @param {object} [options.timings] HUB_TIMINGS overrides
   * @param {() => number} [options.now]
   */
  constructor({ gladys, seams = {}, timers = true, timings, now }) {
    this.gladys = gladys;
    this.seams = seams;
    this.timersEnabled = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    this.signature = null;
    this.router = null;
    this.resetReading();
    /** Last value published per feature external id: { key, at }. */
    this.published = new Map();
    this.transports = new Map();
    this.connection = null;
    this.discoveryKey = null;
    this.discoveryAt = 0;
    this.pollTimer = null;
    this.polling = null;
    this.stopped = false;
    /** Problems already logged, by key: repeats go to debug. */
    this.warned = new Set();
  }

  /** Forget what was read from the router (a new router, a new address). */
  resetReading() {
    this.snapshot = {
      reachable: null,
      error: null,
      reading: null,
    };
    this.clients = new Map();
    this.seen = new Set();
    this.authRetryAfter = 0;
    // null: not tried yet; false: the router has no modem page.
    this.cellularSupported = null;
    this.internetDownSince = null;
    this.lastPublicIp = null;
    this.lastInternet = null;
    this.presence = new PresenceTracker({
      awayDelayMs: this.config?.awayDelayMs ?? 0,
      now: () => this.now(),
    });
  }

  // --- Logs ------------------------------------------------------------------
  // Info keeps the lifecycle only (router connected, lost, back, Internet down
  // and back). A problem that repeats every reading is logged once, then at
  // debug until it clears. LOG_LEVEL=debug shows everything. Never the
  // password, its hash nor the session cookie.

  problem(key, message, level = 'warn') {
    if (this.warned.has(key)) {
      logger.debug(message);
      return;
    }
    this.warned.add(key);
    logger[level](message);
  }

  resolved(key, message) {
    if (this.warned.delete(key) && message) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  start(config) {
    return this.reconfigure(config);
  }

  /** Gladys reconnected (it restarted): send everything again. */
  async resync(config) {
    this.published.clear();
    this.transports.clear();
    this.connection = null;
    this.discoveryKey = null;
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const signature = clientSignature(config);
    if (signature !== this.signature) {
      this.signature = signature;
      await this.polling?.catch(() => {});
      this.client = config.host
        ? new CudyClient({
            host: config.host,
            port: config.port,
            secure: config.secure,
            username: config.username,
            password: config.password,
            request: this.seams.request,
            timeoutMs: this.seams.timeoutMs,
            now: () => this.now(),
          })
        : null;
      if (previous?.host !== config.host || previous?.port !== config.port) {
        this.router = null;
        this.resetReading();
      }
      this.snapshot.error = null;
      this.warned.clear();
    }
    // Saving the configuration tries at once, even after a refused password.
    this.authRetryAfter = 0;
    this.cellularSupported = this.cellularSupported === false ? null : this.cellularSupported;
    this.presence.awayDelayMs = config.awayDelayMs;
    // The names may have changed.
    this.discoveryKey = null;
    try {
      await this.pollAll();
    } finally {
      // An unexpected error of the first reading never stops the timer.
      this.schedulePoll();
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.pollTimer);
    await this.polling?.catch(() => {});
  }

  ready() {
    return Boolean(this.config?.host && this.client && this.config.password);
  }

  schedulePoll() {
    clearTimeout(this.pollTimer);
    if (!this.timersEnabled || this.stopped || !this.ready()) {
      return;
    }
    this.pollTimer = setTimeout(async () => {
      try {
        await this.pollAll();
        this.resolved('poll');
      } catch (err) {
        this.problem('poll', `Reading failed: ${err.message}`, 'error');
      }
      this.schedulePoll();
    }, this.config.pollIntervalMs);
  }

  // --- Reading the router ----------------------------------------------------------

  /** One reading; concurrent calls share it. */
  pollAll() {
    this.polling ??= this.poll().finally(() => {
      this.polling = null;
    });
    return this.polling;
  }

  /** A reading that starts after the call (the one in progress may be older). */
  async freshReading() {
    await this.polling?.catch(() => {});
    await this.pollAll();
  }

  /** Gladys asks for a refresh (onPoll): a reading covers every device. */
  async pollDevice() {
    if (!this.timersEnabled || !this.pollTimer) {
      await this.pollAll();
    }
  }

  async poll() {
    if (!this.ready()) {
      await this.publishConnectionStatus();
      return;
    }
    const now = this.now();
    if (this.snapshot.error?.kind === ERROR_KINDS.AUTH && now < this.authRetryAfter) {
      return; // a refused password is not sent again at every reading
    }
    let reading;
    try {
      reading = await this.read();
    } catch (err) {
      // An unexpected error (a page the parsers did not foresee) shows in the
      // status like any other, instead of escaping the reading.
      await this.applyFailure(
        err instanceof CudyError
          ? err
          : new CudyError(ERROR_KINDS.PROTOCOL, `unexpected error: ${err.message}`),
      );
      return;
    }
    logger.debug(
      `${this.label()}: read (${reading.devices.length} devices, WAN ${reading.wan?.connected ?? '?'}, modem ${reading.cellular ? 'yes' : 'no'})`,
    );
    await this.applyReading(reading, now);
  }

  /** The pages of one reading. Throws a CudyError when the router cannot be read. */
  async read() {
    const devices = parseDevices(await this.client.page(PATHS.DEVICES));
    const wan = parseWan(await this.optionalPage(PATHS.WAN));
    let cellular = null;
    if (this.cellularSupported !== false) {
      const summary = await this.optionalPage(PATHS.CELLULAR);
      const detail = summary ? await this.optionalPage(PATHS.CELLULAR_DETAIL) : null;
      cellular = parseCellular(`${summary ?? ''}${detail ?? ''}`);
      if (cellular) {
        this.cellularSupported = true;
      } else if (summary !== undefined && this.cellularSupported === null) {
        // Answered 404, or loaded without any modem field: no modem. Tried
        // again at the next configuration. A failed request proves nothing.
        this.cellularSupported = false;
      }
    }
    return { devices, wan, cellular };
  }

  /**
   * A status page that some models do not have: null when absent (404,
   * refused), undefined when the request failed (an error, a timeout): the
   * device list was read, so the reading goes on without this page.
   */
  async optionalPage(path) {
    try {
      return await this.client.page(path, { optional: true });
    } catch (err) {
      if (
        err instanceof CudyError &&
        (err.kind === ERROR_KINDS.PROTOCOL || err.kind === ERROR_KINDS.UNREACHABLE)
      ) {
        logger.debug(`${this.label()}: ${err.message}`);
        return undefined;
      }
      throw err;
    }
  }

  label() {
    return this.router ? routerName(this.router) : 'Cudy';
  }

  /** The name of the router for the widgets: the one given in Gladys, once added. */
  displayName() {
    return this.createdDevices(DEVICE_TYPES.ROUTER)[0]?.name || this.label();
  }

  /**
   * The id of the router is a constant: there is one router per integration,
   * and neither its address nor its firmware may make a new device.
   */
  identify(reading) {
    const identity = this.client.identity ?? {};
    const has = this.router?.has ?? NO_HAS();
    this.router = {
      id: ROUTER_ID,
      host: this.config.host,
      model: identity.model ?? this.router?.model ?? null,
      hardware: identity.hardware ?? this.router?.hardware ?? null,
      firmware: identity.firmware ?? this.router?.firmware ?? null,
      has,
    };
    // A feature, once seen, stays: a field missing in one reading never
    // removes it from the device.
    const { wan, cellular, devices } = reading;
    has.devices = true;
    has.wan ||= wan?.connected !== null && wan?.connected !== undefined;
    has.cellular ||= cellular?.connected !== null && cellular?.connected !== undefined;
    has.rates ||= devices.some((device) => device.down !== null || device.up !== null);
    has.network ||= Boolean(cellular?.generation);
    has.operator ||= Boolean(cellular?.operator);
    has.bars ||= cellular?.bars !== null && cellular?.bars !== undefined;
    has.rsrp ||= cellular?.rsrp !== null && cellular?.rsrp !== undefined;
    has.sinr ||= cellular?.sinr !== null && cellular?.sinr !== undefined;
    has.firmware ||= Boolean(this.router.firmware);
  }

  async applyFailure(err) {
    const wasError = this.snapshot.error?.kind;
    const wasReachable = this.snapshot.reachable;
    this.snapshot.error = { kind: err.kind, message: err.message };
    this.snapshot.reachable = false;
    if (err.kind === ERROR_KINDS.AUTH) {
      this.authRetryAfter = this.now() + this.timings.authRetryMs;
    }
    // One warning when the problem starts (or changes), not one per reading.
    if (wasError !== err.kind) {
      logger.warn(`${this.label()}: ${err.message}`);
    } else {
      logger.debug(`${this.label()}: ${err.message} (again)`);
    }
    await this.publishTransports();
    await this.publishConnectionStatus();
    if (wasReachable !== false) {
      this.refreshWidgets();
    }
  }

  /** Internet up: the WAN or the modem link is up; down: every known link is down. */
  static internetOf(reading) {
    const links = [reading?.wan?.connected, reading?.cellular?.connected].filter(
      (value) => value === true || value === false,
    );
    if (links.length === 0) {
      return null;
    }
    return links.includes(true);
  }

  static publicIpOf(reading) {
    return reading?.wan?.publicIp ?? reading?.cellular?.publicIp ?? null;
  }

  async applyReading(reading, now) {
    if (this.snapshot.error) {
      logger.info(`${this.label()}: connection restored`);
    }
    const first = this.snapshot.reachable !== true && !this.snapshot.error;
    const resumed = Boolean(this.snapshot.error);
    this.identify(reading);
    if (first) {
      logger.info(`${this.label()}: connected (firmware ${this.router.firmware ?? '?'})`);
    }
    if (resumed) {
      // Back after an outage or a reboot: its device list is filling up again,
      // so the departure delay counts from now, not from before.
      this.presence.resume();
    }
    this.snapshot.error = null;
    this.snapshot.reachable = true;
    const before = this.snapshot.reading;
    this.snapshot.reading = reading;

    const widgetsChanged = new Set();
    if (
      before &&
      (before.devices.length !== reading.devices.length ||
        before.wan?.connected !== reading.wan?.connected ||
        before.cellular?.connected !== reading.cellular?.connected ||
        before.cellular?.bars !== reading.cellular?.bars ||
        before.cellular?.generation !== reading.cellular?.generation)
    ) {
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
    }
    await this.applyInternet(before, reading, now, widgetsChanged);
    await this.applyPublicIp(before, reading, widgetsChanged);

    this.seen = new Set(reading.devices.map((device) => device.mac));
    for (const device of reading.devices) {
      const known = this.clients.get(device.mac);
      this.clients.set(device.mac, {
        mac: device.mac,
        ip: device.ip ?? known?.ip ?? null,
        name: device.name ?? known?.name ?? null,
        link: device.link ?? known?.link ?? null,
        lastSeenAt: now,
      });
    }
    for (const [mac, client] of this.clients) {
      if (now - (client.lastSeenAt ?? 0) > this.timings.clientMemoryMs) {
        this.clients.delete(mac);
      }
    }
    const changes = this.presence.update(this.followedClients(), this.seen);
    if (changes.length > 0) {
      widgetsChanged.add(WIDGET_KEYS.PRESENCE);
    }
    await this.firePresence(changes);

    await this.publishDevices();
    await this.publishStates();
    await this.publishTransports();
    await this.publishConnectionStatus();
    for (const key of widgetsChanged) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  /** Internet down and back: one event each, never on the first reading. */
  async applyInternet(before, reading, now, widgetsChanged) {
    const internet = CudyHub.internetOf(reading);
    if (internet === null) {
      return; // a reading without link information keeps the last known state
    }
    const was = before ? this.lastInternet : null;
    this.lastInternet = internet;
    if (was === null) {
      if (!internet) {
        this.internetDownSince = now;
      }
      return;
    }
    if (was && !internet) {
      this.internetDownSince = now;
      logger.info(`${this.label()}: Internet is down`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      await this.fire(TRIGGERS.INTERNET_DOWN, {});
    } else if (!was && internet) {
      const since = this.internetDownSince ?? now;
      this.internetDownSince = null;
      const downMinutes = Math.round((now - since) / 60_000);
      logger.info(`${this.label()}: Internet is back after ${downMinutes} min`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      await this.fire(TRIGGERS.INTERNET_UP, { down_minutes: downMinutes });
    }
  }

  /** A new public address (a new lease, a reconnection): one event. */
  async applyPublicIp(before, reading, widgetsChanged) {
    const ip = CudyHub.publicIpOf(reading);
    const previous = before ? (this.lastPublicIp ?? CudyHub.publicIpOf(before)) : null;
    if (!ip) {
      return; // an outage hides the address; the next one is compared to the last known
    }
    this.lastPublicIp = ip;
    if (previous && previous !== ip) {
      logger.debug(`${this.label()}: public IP address changed`);
      widgetsChanged.add(WIDGET_KEYS.ROUTER);
      await this.fire(TRIGGERS.PUBLIC_IP_CHANGED, { ip, previous_ip: previous });
    }
  }

  /** "Device arrived" / "Device left", for the followed devices. */
  async firePresence(changes) {
    for (const { mac, before, present } of changes) {
      if (before === null) {
        continue; // the first state after the start is no arrival nor departure
      }
      const device = this.createdDevices(DEVICE_TYPES.CLIENT).find(
        (item) => item.external_id === clientIds(this.gladys, mac).device,
      );
      const client = this.clients.get(mac);
      await this.fire(present === 1 ? TRIGGERS.ARRIVED : TRIGGERS.LEFT, {
        device: clientIds(this.gladys, mac).device,
        name: device?.name || client?.name || mac,
        mac,
        ip: client?.ip ?? '',
      });
    }
  }

  async fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.resolved('scene-event');
    } catch (err) {
      this.problem('scene-event', `Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Devices -------------------------------------------------------------------

  /** The devices the user added to Gladys, by type. */
  createdDevices(type) {
    return (this.gladys.devices ?? []).filter(
      (device) => parseDeviceId(this.gladys, device.external_id)?.type === type,
    );
  }

  /** MAC addresses of the network devices added to Gladys. */
  followedClients() {
    const macs = [];
    for (const device of this.createdDevices(DEVICE_TYPES.CLIENT)) {
      const mac =
        normalizeMac(paramOf(device, 'MAC_ADDRESS')) ??
        normalizeMac(parseDeviceId(this.gladys, device.external_id).id);
      if (mac) {
        macs.push(mac);
      }
    }
    return macs;
  }

  discoveredClients() {
    const followed = new Set(this.followedClients());
    const list = [...this.clients.values()];
    // The followed ones first (always listed), then the named ones, then the
    // most recently seen.
    list.sort(
      (a, b) =>
        Number(followed.has(b.mac)) - Number(followed.has(a.mac)) ||
        Number(Boolean(b.name)) - Number(Boolean(a.name)) ||
        (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) ||
        a.mac.localeCompare(b.mac),
    );
    const result = list.slice(0, MAX_DISCOVERED_CLIENTS);
    for (const mac of followed) {
      if (!this.clients.has(mac)) {
        result.push({ mac, ip: null, name: null });
      }
    }
    return result;
  }

  async publishDevices({ force = false } = {}) {
    const language = this.config.language;
    const devices = [];
    if (this.router) {
      devices.push(buildRouterDevice(this.gladys, this.router, language));
    }
    const clients = this.discoveredClients();
    devices.push(...clients.map((client) => buildClientDevice(this.gladys, client, language)));

    // The router publishes at once; the device list at most every few minutes.
    const structure = JSON.stringify(devices.slice(0, devices.length - clients.length));
    const members = clients
      .map((client) => `${client.mac}=${client.name ?? ''}`)
      .sort()
      .join(',');
    const key = `${structure}|${members}`;
    if (!force && key === this.discoveryKey) {
      return;
    }
    const structureChanged = !this.discoveryKey?.startsWith(`${structure}|`);
    if (!force && !structureChanged && this.now() - this.discoveryAt < this.timings.discoveryMs) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discoveryKey = key;
      this.discoveryAt = this.now();
      this.resolved('discovery');
    } catch (err) {
      this.problem('discovery', `Discovered devices refused: ${err.message}`);
    }
  }

  /** "Search" in the Discovery tab: read the router, publish everything again. */
  async rediscover() {
    await this.pollAll();
    await this.publishDevices({ force: true });
  }

  /** The user added a device: its states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    for (const feature of device.features ?? []) {
      this.published.delete(feature.external_id);
    }
    const parsed = parseDeviceId(this.gladys, device.external_id);
    if (parsed?.type === DEVICE_TYPES.CLIENT && this.snapshot.reading) {
      // Follow it at once, from the last reading (no event: it is its first state).
      const mac = normalizeMac(paramOf(device, 'MAC_ADDRESS')) ?? normalizeMac(parsed.id);
      if (mac) {
        this.presence.update([mac], this.seen);
      }
    }
    await this.publishStates();
    this.refreshWidgets();
  }

  // --- Publishing to Gladys ------------------------------------------------------------

  /** Totals of the rates of the devices, in Mbit/s (null when none is given). */
  static rates(reading) {
    const sum = (key) => {
      const values = reading.devices.map((device) => device[key]).filter((v) => v !== null);
      return values.length ? round1(values.reduce((a, b) => a + b, 0)) : null;
    };
    return { down: sum('down'), up: sum('up') };
  }

  /** Every value to publish: { externalId, value, heartbeat }. */
  stateEntries() {
    const entries = [];
    const add = (externalId, value, heartbeat = this.timings.heartbeatMs) => {
      if (value === null || value === undefined) {
        return;
      }
      entries.push({ externalId, value, heartbeat });
    };
    const bit = (value) => (value === null || value === undefined ? null : value ? 1 : 0);
    const textOf = (value) => (value ? { text: value } : null);
    const { reading } = this.snapshot;
    if (this.router && this.snapshot.reachable && reading) {
      const ids = routerIds(this.gladys, this.router.id);
      const { wan, cellular } = reading;
      const rates = CudyHub.rates(reading);
      add(ids.feature(FEATURE_KEYS.WAN), bit(wan?.connected));
      add(ids.feature(FEATURE_KEYS.CELLULAR), bit(cellular?.connected));
      add(ids.feature(FEATURE_KEYS.CONNECTED), reading.devices.length);
      add(ids.feature(FEATURE_KEYS.DOWNLOAD), rates.down);
      add(ids.feature(FEATURE_KEYS.UPLOAD), rates.up);
      add(ids.feature(FEATURE_KEYS.NETWORK), textOf(cellular?.generation));
      add(ids.feature(FEATURE_KEYS.OPERATOR), textOf(cellular?.operator));
      add(ids.feature(FEATURE_KEYS.BARS), cellular?.bars);
      add(ids.feature(FEATURE_KEYS.RSRP), cellular?.rsrp);
      add(ids.feature(FEATURE_KEYS.SINR), cellular?.sinr);
      add(ids.feature(FEATURE_KEYS.FIRMWARE), textOf(this.router.firmware));
    }
    for (const mac of this.followedClients()) {
      const present = this.presence.presence(mac);
      add(
        clientIds(this.gladys, mac).feature(FEATURE_KEYS.PRESENCE),
        present,
        // Refreshed only while the router is read: "Check presence" must not
        // take a stale presence for a fresh one.
        present === 1 && this.snapshot.reachable
          ? this.timings.presentRefreshMs
          : this.timings.heartbeatMs,
      );
    }
    return entries;
  }

  /** Publish the values that changed (or whose heartbeat is due), for the added devices only. */
  async publishStates() {
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const now = this.now();
    const keyOf = (value) => (typeof value === 'object' ? `text:${value.text}` : value);
    const due = this.stateEntries().filter(({ externalId, value, heartbeat }) => {
      if (!created.has(externalId)) {
        return false; // Gladys would drop it, and count it in its quota
      }
      const last = this.published.get(externalId);
      return !last || last.key !== keyOf(value) || now - last.at >= heartbeat;
    });
    for (let at = 0; at < due.length; at += MAX_STATES_PER_REQUEST) {
      const batch = due.slice(at, at + MAX_STATES_PER_REQUEST);
      try {
        await this.gladys.publishStates(
          batch.map(({ externalId, value }) =>
            typeof value === 'object'
              ? { device_feature_external_id: externalId, text: value.text }
              : { device_feature_external_id: externalId, state: value },
          ),
        );
        for (const { externalId, value } of batch) {
          this.published.set(externalId, { key: keyOf(value), at: now });
        }
        this.resolved('states');
      } catch (err) {
        this.problem('states', `States refused by Gladys: ${err.message}`);
      }
    }
  }

  async publishTransports() {
    if (this.snapshot.reachable === null || !this.router) {
      return;
    }
    const transport = this.snapshot.reachable
      ? DEVICE_TRANSPORTS.LOCAL
      : DEVICE_TRANSPORTS.UNREACHABLE;
    const id = routerIds(this.gladys, this.router.id).device;
    if (this.transports.get(id) === transport) {
      return;
    }
    try {
      await this.gladys.publishTransports([{ external_id: id, transport }]);
      this.transports.set(id, transport);
      this.resolved('transports');
    } catch (err) {
      this.problem('transports', `Transports refused: ${err.message}`);
    }
  }

  /** The status under the integration name. */
  connectionStatus() {
    if (!this.config.host) {
      return { connected: false, message: CONNECTION_TEXT.invalidHost };
    }
    if (!this.config.password) {
      return { connected: false, message: CONNECTION_TEXT.noPassword };
    }
    if (this.snapshot.error) {
      return { connected: false, message: errorMessage(this.snapshot.error.kind) };
    }
    if (!this.snapshot.reachable) {
      return { connected: false, message: CONNECTION_TEXT.connecting };
    }
    return { connected: true };
  }

  async publishConnectionStatus() {
    const status = this.connectionStatus();
    const key = JSON.stringify(status);
    if (key === this.connection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.connection = key;
      this.resolved('connection-status');
    } catch (err) {
      this.problem('connection-status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidgets() {
    for (const key of Object.values(WIDGET_KEYS)) {
      this.gladys.requestWidgetRefresh(key);
    }
  }

  // --- Actions ---------------------------------------------------------------------------

  /**
   * A fresh reading, or the reason why there is none (an ActionFailure). A
   * scene honours the delay after a refused password (it may run often: a
   * login at each run could lock the router); "Test the connection" does not.
   */
  async readNow({ retryAuth = false } = {}) {
    if (retryAuth) {
      this.authRetryAfter = 0;
    } else if (this.snapshot.error?.kind === ERROR_KINDS.AUTH && this.now() < this.authRetryAfter) {
      throw new ActionFailure(errorMessage(ERROR_KINDS.AUTH));
    }
    await this.freshReading();
    if (!this.ready()) {
      throw new ActionFailure(this.connectionStatus().message);
    }
    if (!this.snapshot.reachable) {
      throw new ActionFailure(
        this.connectionStatus().message ?? errorMessage(ERROR_KINDS.UNREACHABLE),
      );
    }
    return this.snapshot.reading;
  }

  /** "Read the router" scene action: the values a scene may use next. */
  async sceneOutputs() {
    const reading = await this.readNow();
    const internet = CudyHub.internetOf(reading);
    const outputs = { connected_devices: reading.devices.length };
    if (internet !== null) {
      outputs.internet = internet ? 1 : 0;
    }
    const ip = CudyHub.publicIpOf(reading);
    if (ip) {
      outputs.public_ip = ip;
    }
    if (reading.cellular?.operator) {
      outputs.operator = reading.cellular.operator;
    }
    if (reading.cellular?.bars !== null && reading.cellular?.bars !== undefined) {
      outputs.signal_bars = reading.cellular.bars;
    }
    return outputs;
  }

  /** "Test the connection": read everything again, at once. */
  async testConnection() {
    await this.readNow({ retryAuth: true });
    const message = {};
    for (const language of Object.keys(REPORT_TEXT)) {
      message[language] = this.report(language);
    }
    return message;
  }

  report(language) {
    const text = REPORT_TEXT[language];
    const { reading } = this.snapshot;
    const lines = [text.connected(routerName(this.router), this.router.firmware ?? '?')];
    if (reading.wan?.connected === true) {
      lines.push(text.wanOn);
    } else if (reading.wan?.connected === false) {
      lines.push(text.wanOff);
    }
    const ip = CudyHub.publicIpOf(reading);
    if (ip) {
      lines.push(text.publicIp(ip));
    }
    if (reading.cellular?.connected === false) {
      lines.push(text.cellularOff);
    } else if (reading.cellular?.generation || reading.cellular?.operator) {
      const network = [reading.cellular.operator, reading.cellular.generation]
        .filter(Boolean)
        .join(' ');
      lines.push(text.cellular(network, reading.cellular.bars ?? '?'));
    }
    lines.push(text.devices(reading.devices.length));
    return lines.join('\n').slice(0, 2000);
  }
}
