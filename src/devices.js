// -----------------------------------------------------------------------------
// The Gladys devices of the integration (category/type couples of the core
// table, see test/gladys-rules.test.js). Everything is read-only.
//
// The router (one device, id `router`), each feature only once the router
// has given its value:
//   wan_connected        input/binary, 1 = the WAN link is up
//   cellular_connected   input/binary, 1 = the 4G/5G link is up (LT, P models)
//   connected_devices    counter-sensor/integer, devices in the device list
//   download_rate        datarate/rate in Mbit/s, sum of the devices' rates
//   upload_rate          datarate/rate in Mbit/s
//   cellular_network     text/text, "4G", "5G-NSA"…
//   cellular_operator    text/text
//   signal_bars          signal/integer, 0 to 4 bars
//   rsrp                 signal/integer in dBm (no such unit in Gladys: the
//                        name says it)
//   sinr                 signal/integer in dB
//   firmware_version     text/text
//
// A network device the user chose (one device per MAC address):
//   presence             presence-sensor/binary, 1 = in the device list
//
// Every device is published with should_poll: false: the integration reads
// the router on its own timer (src/hub.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPES = Object.freeze({
  ROUTER: 'router',
  CLIENT: 'client',
});

// Suffixes of the feature external ids: permanent once published.
export const FEATURE_KEYS = Object.freeze({
  WAN: 'wan_connected',
  CELLULAR: 'cellular_connected',
  CONNECTED: 'connected_devices',
  DOWNLOAD: 'download_rate',
  UPLOAD: 'upload_rate',
  NETWORK: 'cellular_network',
  OPERATOR: 'cellular_operator',
  BARS: 'signal_bars',
  RSRP: 'rsrp',
  SINR: 'sinr',
  FIRMWARE: 'firmware_version',
  PRESENCE: 'presence',
});

// Feature names, in the language chosen in the configuration (Gladys does not
// tell a device integration the user's language). Frozen at creation in Gladys.
export const NAMES = {
  en: {
    [FEATURE_KEYS.WAN]: 'WAN connected',
    [FEATURE_KEYS.CELLULAR]: '4G/5G connected',
    [FEATURE_KEYS.CONNECTED]: 'Connected devices',
    [FEATURE_KEYS.DOWNLOAD]: 'Devices download rate',
    [FEATURE_KEYS.UPLOAD]: 'Devices upload rate',
    [FEATURE_KEYS.NETWORK]: 'Mobile network type',
    [FEATURE_KEYS.OPERATOR]: 'Mobile operator',
    [FEATURE_KEYS.BARS]: 'Mobile signal (bars)',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.SINR]: 'SINR (dB)',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware version',
    [FEATURE_KEYS.PRESENCE]: 'Presence',
    client: (mac) => `Device ${mac}`,
  },
  fr: {
    [FEATURE_KEYS.WAN]: 'WAN connecté',
    [FEATURE_KEYS.CELLULAR]: '4G/5G connectée',
    [FEATURE_KEYS.CONNECTED]: 'Appareils connectés',
    [FEATURE_KEYS.DOWNLOAD]: 'Débit descendant des appareils',
    [FEATURE_KEYS.UPLOAD]: 'Débit montant des appareils',
    [FEATURE_KEYS.NETWORK]: 'Type de réseau mobile',
    [FEATURE_KEYS.OPERATOR]: 'Opérateur mobile',
    [FEATURE_KEYS.BARS]: 'Signal mobile (barres)',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.SINR]: 'SINR (dB)',
    [FEATURE_KEYS.FIRMWARE]: 'Version du firmware',
    [FEATURE_KEYS.PRESENCE]: 'Présence',
    client: (mac) => `Appareil ${mac}`,
  },
  de: {
    [FEATURE_KEYS.WAN]: 'WAN verbunden',
    [FEATURE_KEYS.CELLULAR]: '4G/5G verbunden',
    [FEATURE_KEYS.CONNECTED]: 'Verbundene Geräte',
    [FEATURE_KEYS.DOWNLOAD]: 'Download-Rate der Geräte',
    [FEATURE_KEYS.UPLOAD]: 'Upload-Rate der Geräte',
    [FEATURE_KEYS.NETWORK]: 'Mobilfunknetz-Typ',
    [FEATURE_KEYS.OPERATOR]: 'Mobilfunkanbieter',
    [FEATURE_KEYS.BARS]: 'Mobilfunksignal (Balken)',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.SINR]: 'SINR (dB)',
    [FEATURE_KEYS.FIRMWARE]: 'Firmware-Version',
    [FEATURE_KEYS.PRESENCE]: 'Anwesenheit',
    client: (mac) => `Gerät ${mac}`,
  },
  es: {
    [FEATURE_KEYS.WAN]: 'WAN conectada',
    [FEATURE_KEYS.CELLULAR]: '4G/5G conectada',
    [FEATURE_KEYS.CONNECTED]: 'Dispositivos conectados',
    [FEATURE_KEYS.DOWNLOAD]: 'Descarga de los dispositivos',
    [FEATURE_KEYS.UPLOAD]: 'Subida de los dispositivos',
    [FEATURE_KEYS.NETWORK]: 'Tipo de red móvil',
    [FEATURE_KEYS.OPERATOR]: 'Operador móvil',
    [FEATURE_KEYS.BARS]: 'Señal móvil (barras)',
    [FEATURE_KEYS.RSRP]: 'RSRP (dBm)',
    [FEATURE_KEYS.SINR]: 'SINR (dB)',
    [FEATURE_KEYS.FIRMWARE]: 'Versión del firmware',
    [FEATURE_KEYS.PRESENCE]: 'Presencia',
    client: (mac) => `Dispositivo ${mac}`,
  },
};

export const names = (language) => NAMES[language] ?? NAMES.en;

// Display bounds (the core never applies them on write).
const MAX_RATE_MBPS = 10_000;
const MAX_CLIENTS = 1000;

const sensor = (definition) => ({
  read_only: true,
  has_feedback: false,
  keep_history: true,
  ...definition,
});

const binary = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.INPUT,
    type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
    min: 0,
    max: 1,
  });

const rate = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.DATARATE,
    type: DEVICE_FEATURE_TYPES.DATARATE.RATE,
    unit: DEVICE_FEATURE_UNITS.MEGABITS_PER_SECOND,
    min: 0,
    max: MAX_RATE_MBPS,
  });

const text = () =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    keep_history: false,
    min: 0,
    max: 0,
  });

const signal = (min, max, unit) =>
  sensor({
    category: DEVICE_FEATURE_CATEGORIES.SIGNAL,
    type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
    ...(unit ? { unit } : {}),
    min,
    max,
  });

export const routerIds = (gladys, routerId) => gladys.externalIds(DEVICE_TYPES.ROUTER, routerId);
export const clientIds = (gladys, mac) => gladys.externalIds(DEVICE_TYPES.CLIENT, mac);

/**
 * What kind of device an external id is, and its platform id.
 * @returns {{ type: string, id: string }|null}
 */
export function parseDeviceId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const type of Object.values(DEVICE_TYPES)) {
    const prefix = gladys.externalIds(type, '').device;
    if (externalId.startsWith(prefix) && externalId.length > prefix.length) {
      return { type, id: externalId.slice(prefix.length) };
    }
  }
  return null;
}

/** "Cudy WR3600H", from the model the router gives. */
export const routerName = (router) => {
  const model = router?.model;
  if (!model) {
    return 'Cudy';
  }
  return (/cudy/i.test(model) ? model : `Cudy ${model}`).slice(0, 60);
};

// The order of the features on the device.
const DEFINITIONS = [
  [FEATURE_KEYS.WAN, 'wan', binary],
  [FEATURE_KEYS.CELLULAR, 'cellular', binary],
  [
    FEATURE_KEYS.CONNECTED,
    'devices',
    () =>
      sensor({
        category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
        min: 0,
        max: MAX_CLIENTS,
      }),
  ],
  [FEATURE_KEYS.DOWNLOAD, 'rates', rate],
  [FEATURE_KEYS.UPLOAD, 'rates', rate],
  [FEATURE_KEYS.NETWORK, 'network', text],
  [FEATURE_KEYS.OPERATOR, 'operator', text],
  [FEATURE_KEYS.BARS, 'bars', () => signal(0, 4)],
  [FEATURE_KEYS.RSRP, 'rsrp', () => signal(-140, -40)],
  [FEATURE_KEYS.SINR, 'sinr', () => signal(-20, 40, DEVICE_FEATURE_UNITS.DECIBEL)],
  [FEATURE_KEYS.FIRMWARE, 'firmware', text],
];

/**
 * The features of the router device, from what it exposes.
 * @param {object} router { id, has: { wan, cellular, devices, rates, network, operator, bars, rsrp, sinr, firmware } }
 */
export function routerFeatures(gladys, router, language) {
  const ids = routerIds(gladys, router.id);
  const n = names(language);
  return DEFINITIONS.filter(([, flag]) => router.has[flag]).map(([key, , definition]) => ({
    ...definition(),
    name: n[key],
    external_id: ids.feature(key),
  }));
}

/** The discovery payload of the router. */
export function buildRouterDevice(gladys, router, language) {
  return {
    name: routerName(router),
    external_id: routerIds(gladys, router.id).device,
    model: router.hardware ?? router.model ?? undefined,
    should_poll: false,
    params: [
      { name: 'ROUTER_ADDRESS', value: router.host },
      ...(router.hardware ? [{ name: 'HARDWARE', value: router.hardware }] : []),
    ],
    features: routerFeatures(gladys, router, language),
  };
}

/** The name proposed for a network device: its name in the router, else its MAC. */
export const clientName = (client, language) => client.name ?? names(language).client(client.mac);

/** The discovery payload of a network device. */
export function buildClientDevice(gladys, client, language) {
  const ids = clientIds(gladys, client.mac);
  return {
    name: clientName(client, language).slice(0, 60),
    external_id: ids.device,
    should_poll: false,
    params: [
      { name: 'MAC_ADDRESS', value: client.mac },
      ...(client.ip ? [{ name: 'IP_ADDRESS', value: client.ip }] : []),
    ],
    features: [
      {
        name: names(language)[FEATURE_KEYS.PRESENCE],
        external_id: ids.feature(FEATURE_KEYS.PRESENCE),
        ...sensor({
          category: DEVICE_FEATURE_CATEGORIES.PRESENCE_SENSOR,
          type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
          min: 0,
          max: 1,
        }),
      },
    ],
  };
}

/** The value of a param of a device received from Gladys. */
export const paramOf = (device, name) =>
  (device?.params ?? []).find((param) => param.name === name)?.value ?? null;
