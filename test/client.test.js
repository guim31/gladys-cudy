// -----------------------------------------------------------------------------
// The client of the Cudy web interface against the fake router: the three
// login schemes, one password sent per login, the session kept and renewed,
// the errors sorted into kinds, and never a secret in an error message.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CudyClient, PATHS, saltedProof, sha256 } from '../src/cudy/client.js';
import { CudyError, ERROR_KINDS } from '../src/cudy/errors.js';
import { FakeCudy, createNetwork, fixture } from './helpers/fakeCudy.js';

const HOST = '192.0.2.1';
const PASSWORD = 'pa ss&wörd=1';

function setup(options = {}, clientOptions = {}) {
  const router = new FakeCudy({ password: PASSWORD, ...options });
  const network = createNetwork({ [HOST]: router });
  const client = new CudyClient({
    host: HOST,
    username: 'admin',
    password: PASSWORD,
    request: network.request,
    now: () => Date.UTC(2026, 11, 1),
    ...clientOptions,
  });
  return { router, client, network };
}

const kindOf = async (promise) => {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof CudyError, err.stack);
    return err;
  }
  assert.fail('no error');
};

for (const scheme of ['challenge', 'salted', 'plain']) {
  test(`${scheme} scheme: one login, then the pages in the session`, async () => {
    const { router, client } = setup({ scheme });
    const page = await client.page(PATHS.DEVICES);
    assert.match(page, /Gaming PC/);
    await client.page(PATHS.WAN);
    assert.equal(router.logins, 1);
    assert.equal(router.failedLogins, 0);
    assert.equal(client.scheme, scheme);
    assert.match(client.cookie, /^sysauth=[0-9a-f]+$/);
    assert.equal(client.identity.model, scheme === 'salted' ? 'P5' : 'WR3600H');
  });
}

test('challenge scheme without nonce: the second, slow hash of the older 2.5 pages', async () => {
  const { router, client } = setup({ scheme: 'challenge', nonce: false, kdfiter: 0 });
  await client.page(PATHS.DEVICES);
  assert.equal(router.failedLogins, 0);
});

test('the salted proof is SHA-256(SHA-256(password + salt) + token)', () => {
  assert.equal(saltedProof('pw', 'salt', 'token'), sha256(`${sha256('pwsalt')}token`));
  assert.equal(saltedProof('pw', 'salt', ''), sha256('pwsalt'));
});

for (const scheme of ['challenge', 'salted', 'plain']) {
  test(`${scheme} scheme: a wrong password is sent once, and is an AUTH error`, async () => {
    const { router, client } = setup({ scheme }, { password: 'wrong' });
    const err = await kindOf(client.page(PATHS.DEVICES));
    assert.equal(err.kind, ERROR_KINDS.AUTH);
    assert.equal(router.logins, 1, 'never a second password in a row');
    assert.ok(!err.message.includes('wrong'));
  });
}

test('a wrong user name is refused too', async () => {
  const { client } = setup({}, { username: 'root' });
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.AUTH);
});

for (const expiredAsLoginPage of [false, true]) {
  test(`an expired session (${expiredAsLoginPage ? 'login page' : '403'}) logs in again once`, async () => {
    const { router, client } = setup({ expiredAsLoginPage });
    await client.page(PATHS.DEVICES);
    router.expireSessions();
    assert.match(await client.page(PATHS.DEVICES), /Tablet/);
    assert.equal(router.logins, 2);
  });
}

test('a session refused right after a login is an AUTH error, not a loop', async () => {
  const { router, client } = setup();
  router.handle = new Proxy(router.handle, {
    apply(target, self, args) {
      if (args[0].includes('/admin/network')) {
        return { status: 403, headers: {}, body: fixture('wr3600h_login.html') };
      }
      return Reflect.apply(target, self, args);
    },
  });
  const err = await kindOf(client.page(PATHS.DEVICES));
  assert.equal(err.kind, ERROR_KINDS.AUTH);
  assert.equal(router.logins, 2);
});

test('nothing at the address: UNREACHABLE; another web server: NOT_CUDY', async () => {
  const { router, client } = setup();
  router.offline = true;
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.UNREACHABLE);
  router.offline = false;
  router.handle = async () => ({ status: 404, headers: {}, body: 'Not Found' });
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.NOT_CUDY);
  router.handle = async () => ({ status: 200, headers: {}, body: '<html>NAS</html>' });
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.NOT_CUDY);
});

test('a missing optional page is null; another HTTP error is PROTOCOL', async () => {
  const { router, client } = setup({ cellular: null });
  assert.equal(await client.page(PATHS.CELLULAR, { optional: true }), null);
  const handle = router.handle.bind(router);
  router.handle = async (url, options) =>
    url.includes('devlist') ? { status: 500, headers: {}, body: '' } : handle(url, options);
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.PROTOCOL);
});

test('the router redirecting to HTTPS is followed for the login page, never elsewhere', async () => {
  const { router, client } = setup();
  const handle = router.handle.bind(router);
  const urls = [];
  router.handle = async (url, options) => {
    urls.push(url);
    if (url.startsWith('http://')) {
      return { status: 301, headers: { location: `https://${HOST}/cgi-bin/luci/` }, body: '' };
    }
    return handle(url, options);
  };
  await client.page(PATHS.DEVICES);
  assert.equal(client.secure, true);
  assert.ok(urls.slice(1).every((url) => url.startsWith(`https://${HOST}/`)));

  const other = setup();
  other.router.handle = async () => ({
    status: 302,
    headers: { location: 'http://198.51.100.9/cgi-bin/luci/' },
    body: '',
  });
  assert.equal((await kindOf(other.client.page(PATHS.DEVICES))).kind, ERROR_KINDS.NOT_CUDY);
});

test('the login form carries the user, the time zone, the time and English', async () => {
  const { router, client } = setup({ scheme: 'plain' }, { timeZone: 'Europe/Paris' });
  const bodies = [];
  const handle = router.handle.bind(router);
  router.handle = async (url, options) => {
    if (options.method === 'POST') {
      bodies.push(new URLSearchParams(options.body));
    }
    return handle(url, options);
  };
  await client.login();
  const form = bodies.at(-1);
  assert.equal(form.get('luci_username'), 'admin');
  assert.equal(form.get('luci_password'), PASSWORD);
  assert.equal(form.get('zonename'), 'Europe/Paris');
  assert.equal(form.get('timeclock'), String(Date.UTC(2026, 11, 1) / 1000));
  assert.equal(form.get('luci_language'), 'en');
  assert.equal(form.get('_csrf'), 'csrf-token');
});

test('a challenge firmware that gives no challenge: PROTOCOL, never a weaker scheme', async () => {
  const { router, client } = setup();
  const handle = router.handle.bind(router);
  router.handle = async (url, options) =>
    url.endsWith('/admin/login')
      ? { status: 429, headers: {}, body: 'Too Many Requests' }
      : handle(url, options);
  assert.equal((await kindOf(client.page(PATHS.DEVICES))).kind, ERROR_KINDS.PROTOCOL);
  assert.equal(router.logins, 0, 'no password sent');
});

test('the older firmware answering its login page to the challenge: plain login', async () => {
  const { router, client } = setup({ scheme: 'plain' });
  const handle = router.handle.bind(router);
  const page = fixture('wr3600h_login.html').replace(/sysauth\.js|jsencrypt[^"]*/g, 'x.js');
  router.handle = async (url, options) => {
    if (url.endsWith('/admin/login')) {
      return { status: 403, headers: {}, body: page };
    }
    const answer = await handle(url, options);
    return url.endsWith('/cgi-bin/luci/') && options.method !== 'POST'
      ? { ...answer, body: page }
      : answer;
  };
  await client.page(PATHS.DEVICES);
  assert.equal(client.scheme, 'plain');
});

test('an optional page refused right after a login is absent, not a session loop', async () => {
  const { router, client } = setup();
  const handle = router.handle.bind(router);
  router.handle = async (url, options) =>
    url.includes('gcom')
      ? { status: 403, headers: {}, body: fixture('wr3600h_login.html') }
      : handle(url, options);
  assert.equal(await client.page(PATHS.CELLULAR, { optional: true }), null);
  assert.equal(router.logins, 1);
});

for (const status of [200, 403]) {
  test(`the salted P5 answering its login page (${status}) to the challenge logs in salted`, async () => {
    const { router, client } = setup({ scheme: 'salted' });
    const handle = router.handle.bind(router);
    router.handle = async (url, options) =>
      url.endsWith('/admin/login')
        ? { status, headers: {}, body: fixture('p5_login_salt.html') }
        : handle(url, options);
    await client.page(PATHS.DEVICES);
    assert.equal(client.scheme, 'salted');
    assert.equal(router.failedLogins, 0);
  });
}
