// -----------------------------------------------------------------------------
// Normalization of the configuration: whatever Gladys sends, the rest of the
// code gets usable values.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, parseAddress } from '../src/config.js';

test('defaults: the address of every Cudy router, admin, one minute, five minutes, French', () => {
  assert.deepEqual(normalizeConfig({}), {
    host: '192.168.10.1',
    port: null,
    secure: false,
    invalidHost: false,
    username: 'admin',
    password: '',
    pollIntervalMs: 60_000,
    awayDelayMs: 5 * 60_000,
    language: 'fr',
  });
  assert.deepEqual(normalizeConfig(null), normalizeConfig({}));
  assert.equal(DEFAULT_CONFIG.language, 'fr');
});

test('addresses: bare, with port, copied from the browser, https; credentials refused', () => {
  assert.deepEqual(parseAddress('192.0.2.1'), { host: '192.0.2.1', port: null, secure: false });
  assert.deepEqual(parseAddress(' 192.0.2.1:8080 '), {
    host: '192.0.2.1',
    port: 8080,
    secure: false,
  });
  assert.deepEqual(parseAddress('http://192.0.2.1/cgi-bin/luci/'), {
    host: '192.0.2.1',
    port: null,
    secure: false,
  });
  assert.deepEqual(parseAddress('https://cudy.net'), {
    host: 'cudy.net',
    port: null,
    secure: true,
  });
  assert.equal(parseAddress('http://admin:pw@192.0.2.1'), null);
  assert.equal(parseAddress('ftp://192.0.2.1'), null);
  assert.equal(parseAddress(''), null);
  assert.equal(normalizeConfig({ host: 'http://a:b@192.0.2.1' }).invalidHost, true);
  assert.equal(normalizeConfig({ host: '   ' }).host, '192.168.10.1');
});

test('values: interval from the list, delay bounded, user trimmed, password as typed', () => {
  const config = normalizeConfig({
    poll_interval: 300,
    away_delay: '2,6',
    username: ' admin ',
    password: ' pw ',
    language: 'es',
  });
  assert.equal(config.pollIntervalMs, 300_000);
  assert.equal(config.awayDelayMs, 3 * 60_000);
  assert.equal(config.username, 'admin');
  assert.equal(config.password, ' pw ');
  assert.equal(config.language, 'es');
  assert.equal(normalizeConfig({ poll_interval: '5' }).pollIntervalMs, 60_000);
  assert.equal(normalizeConfig({ away_delay: 500 }).awayDelayMs, 60 * 60_000);
  assert.equal(normalizeConfig({ away_delay: -1 }).awayDelayMs, 5 * 60_000);
  assert.equal(normalizeConfig({ username: '' }).username, 'admin');
  assert.equal(normalizeConfig({ language: 'it' }).language, 'fr');
});
