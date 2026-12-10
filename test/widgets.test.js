// -----------------------------------------------------------------------------
// The dashboard widgets (src/widgets.js): every content passes the SDK
// validator (vocabulary and budget of the core) in every language and state,
// every block hides with its setting, and the presence widget shows the
// names given in Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { shortDuration } from '../src/widgets.js';
import { baseConfig, createAll, createWorld, later } from './helpers/world.js';

const LANGS = ['en', 'fr', 'de', 'es'];

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, key, { settings = {}, language = 'en' } = {}) {
  const ack = await w.fake.widgetGet(key, { settings, language, units: 'metric' });
  assert.equal(ack.success, true, ack.error);
  const result = ack.data.content;
  assert.deepEqual(validateWidgetContent(result), [], `${key} (${language}) is valid`);
  return result;
}

const types = (result) => result.components.map((component) => component.type);
const rows = (result) =>
  result.components.find((c) => c.type === 'status').items.map((item) => [item.label, item.value]);

test('router: devices, rates, Internet, public IP, time online, firmware', async (t) => {
  const w = await world(t);
  for (const language of LANGS) {
    assert.deepEqual(types(await content(w, 'router', { language })), [
      'value',
      'value',
      'value',
      'status',
    ]);
  }
  const result = await content(w, 'router');
  assert.deepEqual(
    result.components.slice(0, 3).map((c) => c.value),
    [4, '129.0', '17.3'],
  );
  assert.deepEqual(rows(result), [
    ['Internet', 'Connected'],
    ['Public IP', '203.0.113.35'],
    ['Online for', '71 d 5 h'],
    ['Firmware', '2.5.30-20260826-170817'],
  ]);
});

test('router with a modem: the WAN line and the mobile network with its bars', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  assert.deepEqual(rows(await content(w, 'router', { language: 'fr' })), [
    ['Internet', 'Connecté'],
    ['WAN', 'Connecté'],
    ['Réseau mobile', 'Movistar 4G · 2/4'],
    ['IP publique', '203.0.113.35'],
    ['En ligne depuis', '71 j 5 h'],
    ['Firmware', '2.5.30-20260826-170817'],
  ]);
  w.router.bars = 1;
  await later(w, 1);
  const weak = (await content(w, 'router')).components.at(-1).items[2];
  assert.equal(weak.color, 'warning');
  w.router.cellularConnected = false;
  await later(w, 1);
  assert.equal((await content(w, 'router')).components.at(-1).items[2].value, 'Disconnected');
});

test('router: every block hides with its setting, Internet stays', async (t) => {
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  const result = await content(w, 'router', {
    settings: { show_devices: false, show_rates: false, show_cellular: false, show_details: false },
  });
  assert.deepEqual(types(result), ['status']);
  assert.deepEqual(rows(result), [
    ['Internet', 'Connected'],
    ['WAN', 'Connected'],
  ]);
});

test('router: waiting, unreachable, refused password, missing settings', async (t) => {
  const w = await world(t);
  w.router.offline = true;
  await later(w, 1);
  const down = await content(w, 'router', { language: 'de' });
  assert.deepEqual(types(down), ['text', 'status']);
  assert.equal(down.components[1].items[0].value, 'Nicht erreichbar');

  const refused = await world(t, { deviceOptions: { password: 'other' } });
  assert.match((await content(refused, 'router')).components[0].text, /password refused/);

  const unset = await world(t, { config: baseConfig({ password: '' }) });
  assert.match((await content(unset, 'router')).components[0].text, /Enter the password/);
  assert.match((await content(unset, 'presence')).components[0].text, /Enter the password/);

  const pending = await createWorld({ connect: false });
  t.after(() => pending.app.stop());
  assert.equal(pending.hub.router, null);
});

test('presence: names given in Gladys, present first, away since, filter', async (t) => {
  const w = await world(t, { config: baseConfig({ away_delay: 1 }) });
  assert.match((await content(w, 'presence')).components[0].text, /No device followed/);
  await createAll(w, (device) => /Tablet|Gaming PC/.test(device.name));
  const tablet = w.gladys.devices.find((device) => device.name === 'Tablet');
  tablet.name = "Léa's tablet";
  w.router.setConnected('aa:bb:cc:dd:ee:31', false);
  await later(w, 2);
  await later(w, 60);
  for (const language of LANGS) {
    await content(w, 'presence', { language });
  }
  const all = await content(w, 'presence');
  assert.equal(all.components[0].value, 1);
  assert.deepEqual(
    all.components[1].items.map((item) => [item.label, item.value]),
    [
      ['Gaming PC', 'Present'],
      ["Léa's tablet", 'Away · 1 h'],
    ],
  );
  const present = await content(w, 'presence', { settings: { show: 'present' } });
  assert.deepEqual(
    present.components[1].items.map((item) => item.label),
    ['Gaming PC'],
  );
});

test('presence: more than ten devices end with a "+n" line', async (t) => {
  const w = await world(t);
  for (let i = 0; i < 12; i += 1) {
    w.router.setConnected(`02:00:00:00:01:${String(i).padStart(2, '0')}`, true);
  }
  await w.fake.scanRequest();
  await createAll(w);
  const result = await content(w, 'presence');
  assert.equal(result.components.at(-1).text, '+6 more devices');
});

test('widget buttons do not exist: an action is refused', async (t) => {
  const w = await world(t);
  const ack = await w.fake.widgetAction('router', 'reboot', {});
  assert.equal(ack.success, false);
});

test('short durations', () => {
  assert.equal(shortDuration(59, 'en'), '0 min');
  assert.equal(shortDuration(3 * 3600, 'fr'), '3 h');
  assert.equal(shortDuration(2 * 86_400, 'de'), '2 T');
  assert.equal(shortDuration(26 * 3600, 'fr'), '1 j 2 h');
});
