// -----------------------------------------------------------------------------
// The parsers of the Cudy pages, on the answers of real routers published by
// the Home Assistant integration usersaynoso/ha-cudy-router (tests/fixtures,
// commit 6855368, addresses moved to the documentation ranges):
//   wr3600h_login.html        login page of a WR3600H, firmware 2.5.30 (challenge)
//   p5_login_salt.html        the same page with the token and salt fields of the
//                             P5 (salted scheme), model and firmware renamed
//   modern_devices.html       device list, newer layout (cells)
//   guest_devices.html        device list with mesh and guest devices
//   legacy_devices.html       device list, older layout (div ids)
//   re1800_devlist.html       device list of an RE1800 repeater
//   wan_wr3000s_detail.html   WAN status of a WR3000S
//   wan_alt_labels.html       WAN status with other labels
//   cellular_*.html           modem status rows of an LT500D, a P5 on 5G-NSA and
//                             a freenet SIM, from the tests of the same project
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  integer,
  isLoginPage,
  normalizeMac,
  parseCellular,
  parseDevices,
  parseDuration,
  parseLoginPage,
  parseRate,
  parseWan,
} from '../src/cudy/parse.js';
import { chunks, decodeEntities, labelValues } from '../src/cudy/html.js';
import { fixture } from './helpers/fakeCudy.js';

test('login page: the form of the challenge firmware, the model and the firmware', () => {
  const page = parseLoginPage(fixture('wr3600h_login.html'));
  assert.deepEqual(page.form, {
    action: '/cgi-bin/luci/',
    csrf: 'csrf-token',
    token: '',
    salt: '',
    language: 'en',
  });
  assert.equal(page.model, 'WR3600H');
  assert.equal(page.hardware, 'WR3600H V1.0');
  assert.equal(page.firmware, '2.5.30-20260826-170817');
  assert.equal(isLoginPage(fixture('wr3600h_login.html')), true);
});

test('login page: the token and salt of the salted firmware', () => {
  const page = parseLoginPage(fixture('p5_login_salt.html'));
  assert.equal(page.form.token, '0f1e2d3c4b5a69788796a5b4c3d2e1f0');
  assert.equal(page.form.salt, 'a1b2c3d4e5f60718');
  assert.equal(page.model, 'P5');
});

test('login page: English is chosen when offered, else the selected language', () => {
  const page = (options) =>
    parseLoginPage(
      `<form action="/cgi-bin/luci/"><select name="luci_language">${options}</select>` +
        '<input type="hidden" name="luci_password" value=""></form>',
    ).form.language;
  assert.equal(
    page('<option value="auto" selected>Auto</option><option value="en">E</option>'),
    'en',
  );
  assert.equal(page('<option value="de">D</option><option value="fr" selected>F</option>'), 'fr');
  assert.equal(page(''), 'en');
});

test('a page without the LuCI login form is no login page', () => {
  assert.equal(isLoginPage(fixture('modern_devices.html')), false);
  assert.equal(parseLoginPage('<html><title>LuCI</title></html>').form, null);
  assert.equal(parseLoginPage('<html><title>LuCI</title></html>').model, null);
});

test('device list, newer layout: name, link, IP, MAC and rates', () => {
  assert.deepEqual(parseDevices(fixture('modern_devices.html')), [
    {
      mac: 'aa:bb:cc:dd:ee:30',
      ip: '192.0.2.30',
      name: 'Gaming PC',
      link: 'wired',
      up: 15,
      down: 120,
    },
    { mac: 'aa:bb:cc:dd:ee:31', ip: '192.0.2.31', name: 'Tablet', link: 'wifi', up: 0.5, down: 5 },
  ]);
  const guests = parseDevices(fixture('guest_devices.html'));
  assert.deepEqual(
    guests.map((device) => [device.name, device.link]),
    [
      ['Living Room TV', '2.4G WiFi'],
      ['Upstairs Speaker', 'Mesh'],
      ['Visitor Phone', 'Mesh'],
      ['Visitor Laptop', '2.4G Guest Network'],
    ],
  );
});

test('device list, older layout and repeater: the div ids', () => {
  assert.deepEqual(parseDevices(fixture('legacy_devices.html')), [
    {
      mac: 'aa:bb:cc:dd:ee:01',
      ip: '192.0.2.20',
      name: 'Office Laptop',
      link: null,
      up: 12,
      down: 34,
    },
    { mac: 'aa:bb:cc:dd:ee:02', ip: '192.0.2.21', name: 'Phone', link: null, up: 1.5, down: 8 },
  ]);
  assert.deepEqual(parseDevices(fixture('re1800_devlist.html')), [
    { mac: '02:00:00:00:00:02', ip: '192.0.2.2', name: null, link: '5G WiFi', up: 1, down: 0 },
  ]);
});

test('device list: an empty or foreign page lists nobody', () => {
  assert.deepEqual(parseDevices(''), []);
  assert.deepEqual(parseDevices(fixture('wan_wr3000s_detail.html')), []);
  assert.deepEqual(parseDevices(fixture('wr3600h_login.html')), []);
});

test('WAN status: connected header, protocol, addresses, time online', () => {
  assert.deepEqual(parseWan(fixture('wan_wr3000s_detail.html')), {
    connected: true,
    protocol: 'Static address',
    publicIp: '203.0.113.35',
    ip: '198.51.100.36',
    connectedSeconds: 71 * 86_400 + 5 * 3600 + 12 * 60 + 32,
  });
  assert.deepEqual(parseWan(fixture('wan_alt_labels.html')), {
    connected: true,
    protocol: 'DHCP',
    publicIp: '203.0.113.10',
    ip: '198.51.100.2',
    connectedSeconds: 630,
  });
});

test('WAN status: a disconnected header, or a protocol without address, is down', () => {
  const down = fixture('wan_wr3000s_detail.html').replace('>Connected</th>', '>Disconnected</th>');
  assert.equal(parseWan(down).connected, false);
  assert.equal(parseWan(down).connectedSeconds, 0);
  const noAddress = '<table><tr><th>Protocol</th><td>DHCP</td></tr></table>';
  assert.equal(parseWan(noAddress).connected, false);
  assert.equal(parseWan('<p>nothing</p>'), null);
  assert.equal(parseWan(fixture('modern_devices.html')), null);
});

test('modem status: operator, generation, bars, RSRP, RSRQ, SINR', () => {
  assert.deepEqual(parseCellular(fixture('cellular_lt500d.html')), {
    connected: true,
    operator: 'Movistar',
    generation: '4G',
    bars: 2,
    rsrp: -95,
    rsrq: -11,
    sinr: 12,
    publicIp: null,
  });
  const nsa = parseCellular(fixture('cellular_p5_nsa.html'));
  // The icon of a 5G-NSA link is the LTE anchor (icon-4g3): the label names 5G.
  assert.equal(nsa.generation, '5G-NSA');
  assert.equal(nsa.operator, 'EE');
  assert.equal(nsa.bars, 3);
  assert.equal(nsa.rsrp, null, '"-" is no value');
  const freenet = parseCellular(fixture('cellular_freenet.html'));
  assert.deepEqual([freenet.operator, freenet.generation, freenet.bars], ['freenet', '4G', 2]);
});

test('modem status: the RSSI index gives the bars without icon; no modem field is null', () => {
  const page = (rssi) => `<table><tr><td>RSSI</td><td>${rssi}</td></tr></table>`;
  assert.deepEqual(
    [27, 18, 12, 6, 2].map((rssi) => parseCellular(page(rssi)).bars),
    [4, 3, 2, 1, 0],
  );
  assert.equal(parseCellular(page('-67 dBm')).bars, null, 'a dBm value gives no bars');
  assert.equal(parseCellular(fixture('wan_wr3000s_detail.html')), null);
  assert.equal(parseCellular(''), null);
});

test('values: MAC, rates, durations, integers, entities', () => {
  assert.equal(normalizeMac('AA-BB-CC-DD-EE-01'), 'aa:bb:cc:dd:ee:01');
  assert.equal(normalizeMac('aa:bb:cc:dd:ee'), null);
  assert.deepEqual(['15 Mbps', '800 Kbps', '1.5 Gbps', '500 bps', 'n/a'].map(parseRate), [
    15,
    0.8,
    1500,
    0,
    null,
  ]);
  assert.deepEqual(
    ['00:10:30', '1 Day 03:01:16', '2 Hours', '15 Minutes', '1 week', '', 'soon'].map(
      parseDuration,
    ),
    [630, 97_276, 7200, 900, 604_800, null, null],
  );
  assert.deepEqual(['-95', '12 dB', '-', ''].map(integer), [-95, 12, null, null]);
  assert.equal(decodeEntities('EE&nbsp;5G&amp;&#39;&#x41;'), "EE 5G&'A");
  assert.deepEqual(chunks('<p class="hidden-xs">WAN1</p><p class="visible-xs">WAN1</p>'), ['WAN1']);
  assert.equal(labelValues('<table><tr><td>A:</td><td>1</td></tr></table>').get('a').value, '1');
});
