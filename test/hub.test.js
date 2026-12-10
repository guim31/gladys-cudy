// -----------------------------------------------------------------------------
// The hub against the fake router and the SDK's fake Gladys: presence with its
// departure delay, the scene events, outages, a refused password, a router
// without modem, the scene action and "Test the connection", each in green
// or in red.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATHS } from '../src/cudy/client.js';
import {
  FakeCudy,
  PASSWORD,
  baseConfig,
  createAll,
  createWorld,
  ids,
  later,
} from './helpers/world.js';

const TABLET = 'aa:bb:cc:dd:ee:31';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const events = (w, key) => w.fake.sceneEvents.filter((event) => event.key === key);

test('presence: away only after the departure delay, back at once, with events', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 5 }) });
  await createAll(w);
  const presence = ids(w.gladys).client(TABLET).feature('presence');
  assert.equal(w.fake.lastState(presence), 1);
  w.router.setConnected(TABLET, false);
  await later(w, 3);
  assert.equal(w.fake.lastState(presence), 1, 'still present within the delay');
  await later(w, 3);
  assert.equal(w.fake.lastState(presence), 0);
  assert.deepEqual(events(w, 'device_left')[0].data, {
    device: ids(w.gladys).client(TABLET).device,
    name: 'Tablet',
    mac: TABLET,
    ip: '192.0.2.31',
  });
  w.router.setConnected(TABLET, true);
  await later(w, 1);
  assert.equal(w.fake.lastState(presence), 1);
  assert.equal(events(w, 'device_arrived').length, 1);
});

test('an outage of the router sends nobody away, and the delay restarts after it', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 2 }) });
  await createAll(w);
  const presence = ids(w.gladys).client(TABLET).feature('presence');
  w.router.offline = true;
  await later(w, 10);
  assert.equal(w.fake.lastState(presence), 1);
  assert.equal(w.fake.transports.at(-1).transport, 'unreachable');
  w.router.offline = false;
  w.router.setConnected(TABLET, false);
  await later(w, 1);
  assert.equal(w.fake.lastState(presence), 1, 'the router list fills up again first');
  await later(w, 2);
  assert.equal(w.fake.lastState(presence), 0);
  assert.equal(events(w, 'device_left').length, 1);
});

test('Internet down and back: one event each, with the outage length', async (t) => {
  const w = await world(t);
  await createAll(w);
  const wan = ids(w.gladys).router().feature('wan_connected');
  w.router.setInternet(false);
  await later(w, 1);
  await later(w, 1);
  assert.equal(w.fake.lastState(wan), 0);
  assert.equal(events(w, 'internet_down').length, 1);
  w.router.setInternet(true);
  await later(w, 4);
  assert.equal(w.fake.lastState(wan), 1);
  assert.deepEqual(
    events(w, 'internet_up').map((event) => event.data),
    [{ down_minutes: 5 }],
  );
});

test('a router with a modem: Internet stays up while the 4G link is', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  w.router.wanConnected = false;
  await later(w, 1);
  assert.equal(events(w, 'internet_down').length, 0);
  w.router.cellularConnected = false;
  await later(w, 1);
  assert.equal(events(w, 'internet_down').length, 1);
});

test('a new public address fires one event with the previous one', async (t) => {
  const w = await world(t);
  w.router.publicIp = '203.0.113.99';
  await later(w, 1);
  await later(w, 1);
  assert.deepEqual(
    events(w, 'public_ip_changed').map((event) => event.data),
    [{ ip: '203.0.113.99', previous_ip: '203.0.113.35' }],
  );
  // An outage hides the address: the next one is compared with the last known.
  w.router.setInternet(false);
  await later(w, 1);
  w.router.setInternet(true);
  await later(w, 1);
  assert.equal(events(w, 'public_ip_changed').length, 1);
});

test('a refused password: status in red, retried after the delay, not at every reading', async (t) => {
  const router = new FakeCudy({ password: 'another' });
  const w = await world(t, { device: router });
  assert.equal(router.logins, 1);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /mot de passe refusé/);
  for (let i = 0; i < 10; i += 1) {
    await later(w, 1);
  }
  assert.equal(router.logins, 1, 'no login for 30 minutes');
  await later(w, 25);
  assert.equal(router.logins, 2);
  // Saving the configuration tries at once.
  router.password = PASSWORD;
  await w.fake.configUpdated(baseConfig({ language: 'fr' }));
  assert.equal(router.logins, 3);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('no password: nothing is read, the status says what to do', async (t) => {
  const w = await world(t, { config: baseConfig({ password: '' }) });
  assert.equal(w.router.calls.length, 0);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /Enter the password/);
});

test('a router without modem: the modem page is tried once, then skipped', async (t) => {
  const w = await world(t);
  for (let i = 0; i < 3; i += 1) {
    await later(w, 1);
  }
  const modem = w.router.calls.filter((call) => call.path.startsWith(PATHS.CELLULAR));
  assert.equal(modem.length, 1);
  const router = w.fake.discoveredDevices[0];
  assert.ok(!router.features.some((f) => /cellular|signal|rsrp|sinr/.test(f.external_id)));
});

test('a device added later receives its state at once (onDeviceCreated)', async (t) => {
  const w = await world(t);
  const tablet = w.fake.discoveredDevices.find((device) => device.name === 'Tablet');
  await w.fake.deviceCreated(tablet);
  assert.equal(w.fake.lastState(tablet.features[0].external_id), 1);
  const router = w.fake.discoveredDevices[0];
  await w.fake.deviceCreated(router);
  assert.equal(w.fake.lastState(ids(w.gladys).router().feature('connected_devices')), 4);
});

test('scene action "read_router": the values in green, a router down in red', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  const ack = await w.fake.sceneAction('read_router', {});
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    connected_devices: 4,
    internet: 1,
    public_ip: '203.0.113.35',
    operator: 'Movistar',
    signal_bars: 2,
  });
  w.router.offline = true;
  const failed = await w.fake.sceneAction('read_router', {});
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /ne répond pas/);
});

test('"Test the connection": a report in four languages, or the reason in red', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  const ack = await w.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.message.en.split('\n'), [
    'Connected to Cudy WR3600H (firmware 2.5.30-20260826-170817).',
    'WAN: connected.',
    'Public IP address: 203.0.113.35.',
    'Mobile network: Movistar 4G, signal 2/4.',
    'Devices: 4 connected.',
  ]);
  assert.deepEqual(Object.keys(ack.data.message), ['en', 'fr', 'de', 'es']);
  w.router.password = 'changed';
  w.router.expireSessions();
  const failed = await w.fake.action('test_connection', {});
  assert.equal(failed.success, false);
  assert.match(failed.error.en, /password refused/);
});

test('a scan publishes the devices again; an unchanged list is not republished', async (t) => {
  const w = await world(t);
  const published = () => w.fake.requests.filter((r) => /discover/.test(r.path)).length;
  const before = published();
  await later(w, 1);
  assert.equal(published(), before);
  await w.fake.scanRequest();
  assert.equal(published(), before + 1);
  assert.equal(w.fake.discoveredDevices.length, 5);
});

test('another address forgets the router read before', async (t) => {
  const w = await world(t);
  await w.fake.configUpdated(baseConfig({ host: '192.0.2.250' }));
  assert.equal(w.hub.router, null);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /does not answer/);
});

test('"read_router" honours the delay after a refused password; the test does not', async (t) => {
  const router = new FakeCudy({ password: 'another' });
  const w = await world(t, { device: router });
  for (let i = 0; i < 3; i += 1) {
    const ack = await w.fake.sceneAction('read_router', {});
    assert.equal(ack.success, false);
    assert.match(ack.error.en, /password refused/);
  }
  assert.equal(router.logins, 1, 'no login sent by the scenes');
  await w.fake.action('test_connection', {});
  assert.equal(router.logins, 2);
});

test('a failing modem page does not hide the modem for good', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  const handle = w.router.handle.bind(w.router);
  w.router.handle = async (url, options) =>
    url.includes('gcom') ? { status: 502, headers: {}, body: '' } : handle(url, options);
  await later(w, 1);
  w.router.handle = handle;
  await later(w, 1);
  assert.equal(w.hub.snapshot.reading.cellular?.operator, 'Movistar');
});

test('Internet restored is fired even after a reading without link information', async (t) => {
  const w = await world(t);
  w.router.setInternet(false);
  await later(w, 1);
  const wan = w.router.wanFixture;
  w.router.wanFixture = 'modern_devices.html'; // no WAN field at all
  await later(w, 1);
  w.router.wanFixture = wan;
  w.router.setInternet(true);
  await later(w, 1);
  assert.deepEqual(
    events(w, 'internet_up').map((event) => event.data),
    [{ down_minutes: 2 }],
  );
});

test('an unexpected error of a reading shows in the status', async (t) => {
  const w = await world(t);
  t.mock.method(w.hub, 'read', async () => {
    throw new TypeError('boom');
  });
  await later(w, 1);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /unexpected answer/i);
});
