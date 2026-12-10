// -----------------------------------------------------------------------------
// An in-memory Cudy router, faithful to the pages and login schemes of the
// real firmware as the Home Assistant integrations recorded them
// (test/fixtures/cudy/): the LuCI login page, the three login schemes
// (challenge with RSA-OAEP, salted SHA-256, plain), the `sysauth` session
// cookie, the device list, the WAN status and the 4G/5G modem status. It
// checks the password the way the router does (it decrypts the challenge
// answer with its private key), and can be cut off, expire its sessions or
// refuse everything.
//
// `handle()` is also served over real HTTP by the Docker check of the
// integration (see the pull request), hence no dependency on node:test here.
// -----------------------------------------------------------------------------

import { generateKeyPairSync, privateDecrypt, constants, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { challengeHash, saltedProof, sha256 } from '../../src/cudy/client.js';

export const fixture = (name) =>
  readFileSync(new URL(`../fixtures/cudy/${name}`, import.meta.url), 'utf8');

// One RSA key for every fake router of a run (generating one takes a while).
let keyPair = null;
const keys = () => {
  keyPair ??= generateKeyPairSync('rsa', { modulusLength: 2048 });
  return keyPair;
};

// The devices of the default router: the rows of the real "modern" device
// list (test/fixtures/cudy/modern_devices.html and guest_devices.html).
export const DEFAULT_DEVICES = [
  {
    name: 'Gaming PC',
    link: 'wired',
    ip: '192.0.2.30',
    mac: 'AA-BB-CC-DD-EE-30',
    up: '15 Mbps',
    down: '120 Mbps',
  },
  {
    name: 'Tablet',
    link: 'wifi',
    ip: '192.0.2.31',
    mac: 'AA:BB:CC:DD:EE:31',
    up: '0.5 Mbps',
    down: '5 Mbps',
  },
  {
    name: 'Upstairs Speaker',
    link: 'Mesh',
    ip: '192.0.2.32',
    mac: 'AA:BB:CC:DD:EE:32',
    up: '1 Mbps',
    down: '2 Mbps',
  },
  {
    name: 'Visitor Laptop',
    link: '2.4G Guest Network',
    ip: '198.51.100.103',
    mac: '26:81:A6:00:00:03',
    up: '800 Kbps',
    down: '2 Mbps',
  },
];

/** The device list in the layout of the newer firmware (modern_devices.html). */
export function deviceListPage(devices) {
  const rows = devices.map(
    (device, index) => `    <tr id="cbi-table-${index + 1}">
      <td>${index + 1}</td>
      <td>
        <p class="hidden-xs">
          ${device.name ?? '---'}
          <span>${device.link}</span>
        </p>
      </td>
      <td>ignore</td>
      <td>ignore</td>
      <td>
        <p class="hidden-xs">
          ${device.ip}
          <span>${device.mac}</span>
        </p>
      </td>
      <td>
        <p class="hidden-xs">Up: ${device.up} Down: ${device.down}</p>
      </td>
      <td>
        <p class="hidden-xs">-54 dBm</p>
      </td>
      <td>
        <p class="hidden-xs">2 Hours</p>
      </td>
    </tr>`,
  );
  return `<table class="table">\n  <tbody>\n${rows.join('\n')}\n  </tbody>\n</table>\n`;
}

const LOGIN_PAGES = {
  challenge: 'wr3600h_login.html',
  salted: 'p5_login_salt.html',
  plain: 'wr3600h_login.html',
};

const parseForm = (body = '') =>
  Object.fromEntries(
    String(body)
      .split('&')
      .filter(Boolean)
      .map((pair) => pair.split('=').map((part) => decodeURIComponent(part.replace(/\+/g, ' ')))),
  );

export class FakeCudy {
  /**
   * @param {object} [options]
   * @param {string} [options.username]
   * @param {string} options.password
   * @param {'challenge'|'salted'|'plain'} [options.scheme] the login of the firmware
   * @param {number} [options.kdfiter] challenge scheme: PBKDF2 iterations (0 = SHA-256)
   * @param {boolean} [options.nonce] challenge scheme: a nonce in the challenge
   * @param {string|null} [options.cellular] fixture of the modem page, null without modem
   * @param {string} [options.wan] fixture of the WAN page
   * @param {string|null} [options.devicesFixture] a raw device list fixture instead of DEFAULT_DEVICES
   * @param {boolean} [options.expiredAsLoginPage] an expired session answers the login page (200), not 403
   */
  constructor({
    username = 'admin',
    password,
    scheme = 'challenge',
    kdfiter = 1000,
    nonce = true,
    cellular = null,
    wan = 'wan_wr3000s_detail.html',
    devicesFixture = null,
    expiredAsLoginPage = false,
  } = {}) {
    this.username = username;
    this.password = password;
    this.scheme = scheme;
    this.kdfiter = kdfiter;
    this.withNonce = nonce;
    this.cellularFixture = cellular;
    this.wanFixture = wan;
    this.devicesFixture = devicesFixture;
    this.expiredAsLoginPage = expiredAsLoginPage;
    this.devices = DEFAULT_DEVICES.map((device) => ({ ...device }));
    this.wanConnected = true;
    this.cellularConnected = true;
    this.publicIp = '203.0.113.35';
    this.bars = null;
    this.offline = false;
    this.sessions = new Set();
    this.challenges = new Map();
    this.calls = [];
    this.logins = 0;
    this.failedLogins = 0;
  }

  // --- Test controls -------------------------------------------------------------

  setConnected(mac, connected) {
    const normalized = mac.toLowerCase().replace(/-/g, ':');
    const index = this.devices.findIndex(
      (device) => device.mac.toLowerCase().replace(/-/g, ':') === normalized,
    );
    if (connected && index < 0) {
      this.devices.push({
        name: null,
        link: 'wifi',
        ip: '192.0.2.99',
        mac: normalized.toUpperCase(),
        up: '0 Kbps',
        down: '0 Kbps',
      });
    } else if (!connected && index >= 0) {
      this.devices.splice(index, 1);
    }
  }

  setInternet(connected) {
    this.wanConnected = connected;
    this.cellularConnected = connected;
  }

  expireSessions() {
    this.sessions.clear();
  }

  // --- Pages ----------------------------------------------------------------------

  loginPage() {
    return fixture(LOGIN_PAGES[this.scheme]);
  }

  wanPage() {
    let page = fixture(this.wanFixture).replaceAll('203.0.113.35', this.publicIp);
    if (!this.wanConnected) {
      page = page
        .replace('>Connected</th>', '>Disconnected</th>')
        .replace(/<tr id="cbi-table-[2-9]">[\s\S]*?<\/tr>/g, '');
    }
    return page;
  }

  cellularPage(detail) {
    let page = fixture(this.cellularFixture);
    if (this.bars !== null) {
      page = page.replace(/icon-4g\d/g, `icon-4g${this.bars}`);
    }
    if (!this.cellularConnected) {
      page = page.replace('>Connected</th>', '>Disconnected</th>');
    }
    // The detail page repeats the rows of the summary, with more of them on
    // a real router; the fixture holds them all.
    return detail ? page : page.replace(/<tr id="cbi-table-[4-8]">[\s\S]*?<\/tr>/g, '');
  }

  // --- HTTP -------------------------------------------------------------------------

  response(status, body = '', headers = {}) {
    return { status, headers: { 'content-type': 'text/html', ...headers }, body };
  }

  verify(form) {
    if (form.luci_username !== this.username) {
      return false;
    }
    if (this.scheme === 'plain') {
      return form.luci_password === this.password;
    }
    if (this.scheme === 'salted') {
      const page = this.loginPage();
      const token = /name="token"[^>]*value="([^"]*)"/.exec(page)[1];
      const salt = /name="salt"[^>]*value="([^"]*)"/.exec(page)[1];
      return (
        form.token === token &&
        form.salt === salt &&
        form.luci_password === saltedProof(this.password, salt, token)
      );
    }
    let plain;
    try {
      plain = privateDecrypt(
        { key: keys().privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        Buffer.from(form.luci_password ?? '', 'base64'),
      ).toString('utf8');
    } catch {
      return false;
    }
    const challenge = this.challenges.get(form.luci_username);
    this.challenges.delete(form.luci_username);
    return challenge?.expected === plain;
  }

  async handle(url, { method = 'GET', body, headers = {} } = {}) {
    if (this.offline) {
      const error = new Error('connect ECONNREFUSED');
      error.code = 'ECONNREFUSED';
      throw error;
    }
    const target = new URL(url);
    const path = `${target.pathname}${target.search}`;
    this.calls.push({ method, path });
    const cookie = /sysauth=([0-9a-f]+)/.exec(headers.cookie ?? '')?.[1];
    const authenticated = cookie && this.sessions.has(cookie);

    if (path === '/cgi-bin/luci/' && method === 'GET') {
      return this.response(200, this.loginPage());
    }
    if (path === '/cgi-bin/luci/admin/login' && method === 'POST') {
      if (this.scheme === 'salted') {
        // As LuCI answers any admin path without session: the login page.
        return this.response(403, this.loginPage());
      }
      if (this.scheme !== 'challenge') {
        return this.response(404, '<h1>Not Found</h1>');
      }
      const form = parseForm(body);
      const salt = randomBytes(16).toString('hex');
      const nonce = this.withNonce ? randomBytes(16).toString('hex') : null;
      let expected = await challengeHash(this.password, salt, this.kdfiter);
      expected = nonce
        ? sha256(`${expected}${nonce}`)
        : `${expected}:${await challengeHash(this.password, salt, 1_000_000)}`;
      this.challenges.set(form.username, { expected });
      const key = Buffer.from(
        keys().publicKey.export({ type: 'spki', format: 'pem' }),
        'utf8',
      ).toString('base64');
      return {
        status: 200,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ salt, kdfiter: this.kdfiter, nonce, key }),
      };
    }
    if (path === '/cgi-bin/luci/' && method === 'POST') {
      this.logins += 1;
      if (!this.verify(parseForm(body))) {
        this.failedLogins += 1;
        return this.response(403, this.loginPage());
      }
      const session = randomBytes(16).toString('hex');
      this.sessions.add(session);
      return this.response(302, '', {
        location: '/cgi-bin/luci/admin/panel',
        'set-cookie': [`sysauth=${session}; path=/cgi-bin/luci/; HttpOnly`],
      });
    }
    if (path.startsWith('/cgi-bin/luci/admin/')) {
      if (!authenticated) {
        return this.expiredAsLoginPage
          ? this.response(200, this.loginPage())
          : this.response(403, this.loginPage());
      }
      if (path === '/cgi-bin/luci/admin/network/devices/devlist?detail=1') {
        return this.response(
          200,
          this.devicesFixture ? fixture(this.devicesFixture) : deviceListPage(this.devices),
        );
      }
      if (path === '/cgi-bin/luci/admin/network/wan/status?detail=1&iface=wan') {
        return this.response(200, this.wanPage());
      }
      if (path.startsWith('/cgi-bin/luci/admin/network/gcom/status') && this.cellularFixture) {
        return this.response(200, this.cellularPage(path.includes('detail=1')));
      }
    }
    return this.response(404, '<h1>Not Found</h1>');
  }
}

/** A fake network: host → router. Unknown hosts do not answer. */
export function createNetwork(routers) {
  return {
    routers,
    async request(url, options = {}) {
      const { hostname } = new URL(url);
      const router = routers[hostname];
      if (!router) {
        const error = new Error(`connect EHOSTUNREACH ${hostname}`);
        error.code = 'EHOSTUNREACH';
        throw error;
      }
      return router.handle(url, options);
    },
  };
}
