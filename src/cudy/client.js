// -----------------------------------------------------------------------------
// A client of the web interface of Cudy routers (LuCI, customised by Cudy), as
// the router's own login page speaks to it. Three login schemes are known, and
// the client picks the one the router offers, so that a password is sent once
// per login and a refused password is never retried in a loop:
//
//   1. challenge (firmware 2.5.x and later, sysauth.js): POST
//      `admin/login` with the user name gives `{ salt, kdfiter, nonce, key }`;
//      the password is hashed (PBKDF2-SHA256 over the salt when kdfiter > 0,
//      else SHA-256 of password + salt), then SHA-256 with the nonce, and
//      encrypted with the RSA key (OAEP, SHA-256 for the hash and MGF1);
//   2. salted (LT and P 4G/5G models): the form carries `token` and `salt`,
//      and the password is SHA-256(SHA-256(password + salt) + token);
//   3. plain (older firmware): the password itself in the form.
//
// A successful login sets the `sysauth` cookie (or `sysauth_http`,
// `sysauth_https`), sent with every page. A page answering 403, a redirect or
// the login form again means the session is over: the client logs in again
// once, then gives up (AUTH).
//
// The network goes through the `request` seam (src/cudy/http.js in
// production, an in-memory router in the tests).
// (Protocol: usersaynoso/ha-cudy-router and corebonts/hass-cudy-router.)
// -----------------------------------------------------------------------------

import { createHash, pbkdf2, publicEncrypt, constants } from 'node:crypto';
import { promisify } from 'node:util';
import { CudyError, ERROR_KINDS, networkError } from './errors.js';
import { httpRequest } from './http.js';
import { isLoginPage, parseLoginPage } from './parse.js';

const pbkdf2Async = promisify(pbkdf2);

export const PATHS = Object.freeze({
  LOGIN_PAGE: '/cgi-bin/luci/',
  CHALLENGE: '/cgi-bin/luci/admin/login',
  DEVICES: '/cgi-bin/luci/admin/network/devices/devlist?detail=1',
  WAN: '/cgi-bin/luci/admin/network/wan/status?detail=1&iface=wan',
  CELLULAR: '/cgi-bin/luci/admin/network/gcom/status',
  CELLULAR_DETAIL: '/cgi-bin/luci/admin/network/gcom/status?detail=1&iface=4g',
});

const COOKIE_NAMES = ['sysauth', 'sysauth_http', 'sysauth_https'];
// The legacy firmware without nonce asks for a second, slow hash (as its page does).
const LEGACY_KDF_ITERATIONS = 1_000_000;
const MAX_REDIRECTS = 3;

export const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

/** The hash of the challenge scheme, as sysauth.js computes it. */
export async function challengeHash(password, salt, kdfiter) {
  if (kdfiter > 0) {
    const key = await pbkdf2Async(
      Buffer.from(password, 'utf8'),
      Buffer.from(salt, 'hex'),
      kdfiter,
      32,
      'sha256',
    );
    return key.toString('hex');
  }
  return sha256(`${password}${salt}`);
}

/** The value of the password field in the challenge scheme. */
export async function challengeProof(password, challenge) {
  const kdfiter = Number(challenge.kdfiter) || 0;
  let hash = await challengeHash(password, challenge.salt, kdfiter);
  if (challenge.nonce) {
    hash = sha256(`${hash}${challenge.nonce}`);
  } else {
    hash = `${hash}:${await challengeHash(password, challenge.salt, LEGACY_KDF_ITERATIONS)}`;
  }
  const pem = Buffer.from(challenge.key, 'base64').toString('utf8');
  return publicEncrypt(
    { key: pem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(hash, 'utf8'),
  ).toString('base64');
}

/** The value of the password field in the salted scheme. */
export const saltedProof = (password, salt, token) => {
  const first = sha256(`${password}${salt}`);
  return token ? sha256(`${first}${token}`) : first;
};

const formBody = (fields) =>
  Object.entries(fields)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');

const headerList = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/** The session cookie set by an answer, if any. */
function sessionCookie(response) {
  for (const line of headerList(response.headers?.['set-cookie'])) {
    const [pair] = line.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (COOKIE_NAMES.includes(name) && value && value !== 'deleted') {
      return `${name}=${value}`;
    }
  }
  return null;
}

export class CudyClient {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number|null} [options.port]
   * @param {boolean} [options.secure] https
   * @param {string} options.username
   * @param {string} options.password
   * @param {Function} [options.request] network seam (src/cudy/http.js)
   * @param {number} [options.timeoutMs]
   * @param {() => number} [options.now]
   * @param {string} [options.timeZone] sent with the login, as the browser does
   */
  constructor({
    host,
    port = null,
    secure = false,
    username,
    password,
    request = httpRequest,
    timeoutMs = 15_000,
    now = () => Date.now(),
    timeZone = process.env.TZ || 'UTC',
  }) {
    this.host = host;
    this.port = port;
    this.secure = secure;
    this.username = username;
    this.password = password;
    this.request = request;
    this.timeoutMs = timeoutMs;
    this.now = now;
    this.timeZone = timeZone;
    this.cookie = null;
    /** What the login page says: { model, hardware, firmware }. */
    this.identity = null;
    /** The login scheme that worked: 'challenge', 'salted' or 'plain'. */
    this.scheme = null;
  }

  origin() {
    const host = this.host.includes(':') ? `[${this.host}]` : this.host;
    return `${this.secure ? 'https' : 'http'}://${host}${this.port ? `:${this.port}` : ''}`;
  }

  async send(path, { method = 'GET', body, headers = {}, where } = {}) {
    const label = where ?? `${method} ${path.split('?')[0]}`;
    try {
      return await this.request(`${this.origin()}${path}`, {
        method,
        body,
        headers: {
          'accept-language': 'en',
          'user-agent': 'Mozilla/5.0 (Gladys Assistant)',
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...headers,
        },
        timeoutMs: this.timeoutMs,
      });
    } catch (err) {
      throw networkError(err, label);
    }
  }

  /**
   * The login page, redirects followed (http → https included): where the form
   * is posted, and what the page says about the router.
   */
  async loginPage() {
    let path = PATHS.LOGIN_PAGE;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await this.send(path, { where: 'GET login page' });
      if (response.status >= 300 && response.status < 400 && response.headers?.location) {
        const target = new URL(response.headers.location, `${this.origin()}${path}`);
        if (target.hostname.replace(/^\[(.*)\]$/, '$1') !== this.host) {
          break; // never follow the router elsewhere
        }
        this.secure = target.protocol === 'https:';
        this.port = target.port ? Number(target.port) : null;
        path = `${target.pathname}${target.search}`;
        continue;
      }
      if (response.status !== 200) {
        throw new CudyError(
          ERROR_KINDS.NOT_CUDY,
          `GET login page: HTTP ${response.status}, no LuCI interface`,
        );
      }
      const page = parseLoginPage(response.body);
      if (!page.form) {
        throw new CudyError(ERROR_KINDS.NOT_CUDY, 'GET login page: no LuCI login form');
      }
      this.identity = {
        model: page.model ?? this.identity?.model ?? null,
        hardware: page.hardware ?? this.identity?.hardware ?? null,
        firmware: page.firmware ?? this.identity?.firmware ?? null,
      };
      const action = new URL(page.form.action || path, `${this.origin()}${path}`);
      return {
        ...page,
        path,
        actionPath: `${action.pathname}${action.search}`,
        // The page of the challenge firmware loads sysauth.js and jsencrypt.
        challengePage: /sysauth\.js|jsencrypt/i.test(response.body),
      };
    }
    throw new CudyError(ERROR_KINDS.NOT_CUDY, 'GET login page: too many redirects');
  }

  /** The challenge of the newest scheme, or null when the firmware has none. */
  async challenge(page) {
    const response = await this.send(PATHS.CHALLENGE, {
      method: 'POST',
      body: formBody({ username: this.username }),
      headers: {
        accept: 'application/json, text/javascript, */*; q=0.01',
        'x-requested-with': 'XMLHttpRequest',
        referer: `${this.origin()}${page.path}`,
      },
      where: 'POST login challenge',
    });
    const html = /^\s*</.test(response.body ?? '');
    // No such endpoint: a 404, or the login page (LuCI answers it, in 403 or
    // 200, for any admin path without session) on the older firmware.
    // The salted form (LT, P) loads the same scripts: its token and salt tell
    // it apart, and its scheme is hashed, so falling back on it is safe.
    if (
      response.status === 404 ||
      response.status === 405 ||
      page.form.salt ||
      (html && !page.challengePage)
    ) {
      return null;
    }
    if (response.status !== 200 || html) {
      // The firmware uses the challenge but did not give one (busy, limited):
      // never fall back on a weaker scheme, which would send the password.
      throw new CudyError(
        ERROR_KINDS.PROTOCOL,
        `POST login challenge: HTTP ${response.status}, no challenge`,
      );
    }
    let data;
    try {
      data = JSON.parse(response.body);
    } catch {
      data = null;
    }
    if (!data || typeof data.salt !== 'string' || typeof data.key !== 'string' || !data.salt) {
      throw new CudyError(ERROR_KINDS.PROTOCOL, 'POST login challenge: unexpected answer');
    }
    return data;
  }

  /** Log in, with the scheme the router offers. Throws a CudyError. */
  async login() {
    this.cookie = null;
    const page = await this.loginPage();
    const { form } = page;
    let scheme = 'plain';
    let password = this.password;
    const challenge = await this.challenge(page);
    if (challenge) {
      scheme = 'challenge';
      try {
        password = await challengeProof(this.password, challenge);
      } catch (err) {
        throw new CudyError(
          ERROR_KINDS.PROTOCOL,
          `login challenge not usable (${err.code ?? 'bad key'})`,
        );
      }
    } else if (form.salt) {
      scheme = 'salted';
      password = saltedProof(this.password, form.salt, form.token);
    }
    const fields = {
      _csrf: form.csrf,
      ...(scheme === 'salted' ? { token: form.token, salt: form.salt } : {}),
      zonename: this.timeZone,
      timeclock: String(Math.floor(this.now() / 1000)),
      luci_language: form.language,
      luci_username: this.username,
      luci_password: password,
    };
    const response = await this.send(page.actionPath, {
      method: 'POST',
      body: formBody(fields),
      headers: { referer: `${this.origin()}${page.path}`, origin: this.origin() },
      where: 'POST login form',
    });
    const cookie = sessionCookie(response);
    if (!cookie) {
      if (response.status === 403 || response.status === 200) {
        throw new CudyError(ERROR_KINDS.AUTH, `login refused (${scheme} scheme)`);
      }
      throw new CudyError(
        ERROR_KINDS.PROTOCOL,
        `login: HTTP ${response.status} without session cookie (${scheme} scheme)`,
      );
    }
    this.cookie = cookie;
    this.scheme = scheme;
  }

  /**
   * A page of the interface, in the session (logged in first if needed).
   * @param {string} path
   * @param {object} [options]
   * @param {boolean} [options.optional] a 404 returns null instead of throwing
   * @returns {Promise<string|null>}
   */
  async page(path, { optional = false } = {}) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let fresh = false;
      if (!this.cookie) {
        await this.login();
        fresh = true;
      }
      const response = await this.send(path);
      const expired =
        response.status === 403 ||
        response.status === 401 ||
        (response.status >= 300 && response.status < 400) ||
        (response.status === 200 && isLoginPage(response.body));
      if (expired && optional && fresh) {
        // Refused right after a login: this account or model has no such page.
        return null;
      }
      if (expired) {
        this.cookie = null;
        continue;
      }
      if (response.status === 404 && optional) {
        return null;
      }
      if (response.status !== 200) {
        throw new CudyError(
          ERROR_KINDS.PROTOCOL,
          `GET ${path.split('?')[0]}: HTTP ${response.status}`,
        );
      }
      return response.body;
    }
    throw new CudyError(ERROR_KINDS.AUTH, `GET ${path.split('?')[0]}: session refused`);
  }

  /** Forget the session (a new configuration). */
  reset() {
    this.cookie = null;
  }
}
