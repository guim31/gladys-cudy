// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal reading writes nothing, a failure that repeats is logged
// once, and its end once. Never the password, its hash nor the session
// cookie, even at debug. (Adapted from guim31/gladys-speedport.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, baseConfig, createAll, createWorld, later } from './helpers/world.js';

/** Capture the lines of the SDK logger at the given LOG_LEVEL. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record =
    (stream) =>
    (...args) =>
      lines.push({
        stream,
        text: args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '),
      });
  t.mock.method(console, 'log', record('out'));
  t.mock.method(console, 'error', record('err'));
  return { lines, clear: () => lines.splice(0), texts: () => lines.map((line) => line.text) };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('a normal reading cycle writes nothing at info', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t, { deviceOptions: { cellular: 'cellular_lt500d.html' } });
  assert.ok(
    logs.texts().some((text) => text.includes('connected (firmware 2.5.30-20260826-170817)')),
    'the start is logged',
  );
  await createAll(w);
  logs.clear();
  for (let i = 0; i < 5; i += 1) {
    w.router.bars = i % 5;
    w.router.setConnected('aa:bb:cc:dd:ee:31', i % 2 === 0);
    await later(w, 1);
  }
  w.router.expireSessions();
  await later(w, 1);
  assert.deepEqual(logs.texts(), []);
});

test('a router that stays down is logged once, and once when it is back', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.router.offline = true;
  for (let i = 0; i < 6; i += 1) {
    await later(w, 1);
  }
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.equal(logs.lines[0].stream, 'err');
  logs.clear();
  w.router.offline = false;
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.lines[0].text, /connection restored/);
});

test('Gladys refusing the states is logged once', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  await createAll(w);
  logs.clear();
  w.gladys.publishStates = async () => {
    throw new Error('HTTP 500');
  };
  for (let i = 0; i < 4; i += 1) {
    w.router.setConnected('aa:bb:cc:dd:ee:31', i % 2 === 1);
    await later(w, 10);
  }
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.lines[0].text, /States refused/);
});

test('one line per transition of the Internet', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  logs.clear();
  w.router.setInternet(false);
  await later(w, 1);
  await later(w, 1);
  assert.equal(logs.lines.length, 1, logs.texts().join('\n'));
  assert.match(logs.texts()[0], /Internet is down/);
});

test('LOG_LEVEL=debug: no password, hash nor session cookie, ever', async (t) => {
  const logs = captureLogs(t, 'debug');
  const w = await world(t, { deviceOptions: { scheme: 'salted' } });
  await createAll(w);
  w.router.offline = true;
  await later(w, 1);
  await later(w, 1);
  w.router.offline = false;
  await later(w, 1);
  await w.fake.action('test_connection', {});
  await w.fake.sceneAction('read_router', {});
  await w.fake.configUpdated(baseConfig({ password: 'wrong-one' }));
  const text = logs.texts().join('\n');
  assert.match(text, /\[DEBUG\].*again/);
  assert.ok(!text.includes(PASSWORD), 'never the password');
  assert.ok(!text.includes('wrong-one'), 'never a refused password');
  assert.ok(!/[0-9a-f]{32}/.test(text), 'no hash, token nor session cookie');
  assert.ok(!text.includes('sysauth='), 'no cookie');
});
