// -----------------------------------------------------------------------------
// What the pages of the Cudy web interface say, as plain values. Each parser
// takes the HTML of one page and returns null for what it cannot read: a
// firmware that renames a label loses that value, never fakes it.
//
// The page layouts follow the answers of real Cudy routers published by the
// Home Assistant integrations `cudy_router` (corebonts/hass-cudy-router,
// usersaynoso/ha-cudy-router, GPL-3.0; only the facts are reused, see the
// README): the login form, the device list (`devlist?detail=1`, two
// layouts), the WAN status and the 4G/5G modem status (`gcom/status`).
// -----------------------------------------------------------------------------

import {
  attribute,
  chunks,
  headerTexts,
  labelValues,
  pickValue,
  stripNoise,
  tableRows,
  textOf,
} from './html.js';

const MAC =
  /^([0-9a-f]{2})[:-]([0-9a-f]{2})[:-]([0-9a-f]{2})[:-]([0-9a-f]{2})[:-]([0-9a-f]{2})[:-]([0-9a-f]{2})$/i;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const NO_VALUE = new Set(['', '-', '--', '---', 'n/a', 'unknown', '*']);

/** "AA-BB-CC-DD-EE-01" → "aa:bb:cc:dd:ee:01"; null when it is no MAC address. */
export function normalizeMac(value) {
  const match = MAC.exec(String(value ?? '').trim());
  return match ? match.slice(1).join(':').toLowerCase() : null;
}

const isIpv4 = (value) => {
  const match = IPV4.exec(value);
  return Boolean(match) && match.slice(1).every((part) => Number(part) <= 255);
};

const present = (value) => {
  const text = String(value ?? '').trim();
  return NO_VALUE.has(text.toLowerCase()) ? null : text;
};

/** "-95", "12 dB" → -95, 12; null otherwise. */
export function integer(value) {
  const match = /^\s*(-?\d+)(?:\.\d+)?\b/.exec(String(value ?? ''));
  return match ? Number(match[1]) : null;
}

/** "15 Mbps", "800 Kbps", "1.2 Gbps" → Mbit/s; null when not a rate. */
export function parseRate(value) {
  const match = /(\d+(?:\.\d+)?)\s*([kmg]?)bps/i.exec(String(value ?? ''));
  if (!match) {
    return null;
  }
  const factor = { '': 1e-6, k: 1e-3, m: 1, g: 1e3 }[match[2].toLowerCase()];
  return Math.round(Number(match[1]) * factor * 100) / 100;
}

/**
 * "71 Day 05:12:32", "00:10:30", "2 Hours", "15 Minutes" → seconds; null otherwise.
 * A month counts 30 days and a year 365 (the router writes no date).
 */
export function parseDuration(value) {
  const text = String(value ?? '')
    .toLowerCase()
    .trim();
  if (!text) {
    return null;
  }
  const units = [
    [/(\d+)\s*years?/, 365 * 86_400],
    [/(\d+)\s*months?/, 30 * 86_400],
    [/(\d+)\s*weeks?/, 7 * 86_400],
    [/(\d+)\s*days?/, 86_400],
    [/(\d+)\s*hours?/, 3600],
    [/(\d+)\s*min(?:ute)?s?/, 60],
    [/(\d+)\s*sec(?:ond)?s?/, 1],
  ];
  let seconds = 0;
  let found = false;
  for (const [pattern, factor] of units) {
    const match = pattern.exec(text);
    if (match) {
      seconds += Number(match[1]) * factor;
      found = true;
    }
  }
  const clock = /(\d+):(\d{2}):(\d{2})/.exec(text);
  if (clock) {
    seconds += Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
    found = true;
  }
  return found ? seconds : null;
}

// --- Login page -----------------------------------------------------------------

/**
 * The login form of LuCI, and what the page says about the router: the model
 * (title, "HW:" in the footer) and the firmware ("FW:" in the footer).
 * @returns {{ form: object|null, model: string|null, hardware: string|null, firmware: string|null }}
 */
export function parseLoginPage(html) {
  const source = stripNoise(html);
  let form = null;
  for (const match of source.matchAll(/(<form\b[^>]*>)([\s\S]*?)<\/form>/gi)) {
    const body = match[2];
    if (!/name\s*=\s*["']?luci_password\b/i.test(body)) {
      continue;
    }
    const inputs = new Map();
    for (const input of body.matchAll(/<input\b[^>]*>/gi)) {
      const name = attribute(input[0], 'name');
      if (name && !inputs.has(name)) {
        inputs.set(name, attribute(input[0], 'value') ?? '');
      }
    }
    // The language of the session: English when offered, so that the labels
    // of the pages are the ones the parsers know.
    const select = /<select\b[^>]*name\s*=\s*["']?luci_language[^>]*>([\s\S]*?)<\/select>/i.exec(
      body,
    );
    const languages = select
      ? [...select[1].matchAll(/<option\b[^>]*>/gi)].map((option) => ({
          value: attribute(option[0], 'value') ?? '',
          selected: /\sselected\b/i.test(option[0]),
        }))
      : [];
    const language =
      languages.find((option) => option.value === 'en')?.value ??
      languages.find((option) => option.selected)?.value ??
      languages[0]?.value ??
      'en';
    form = {
      action: attribute(match[1], 'action') ?? '',
      csrf: inputs.get('_csrf') ?? '',
      token: inputs.get('token') ?? '',
      salt: inputs.get('salt') ?? '',
      language,
    };
    break;
  }
  const footer = (label) => {
    const match = new RegExp(`${label}:\\s*([^<\\n]+)`, 'i').exec(source);
    return match ? present(textOf(match[1])) : null;
  };
  const hardware = footer('HW');
  const title = /<title>([\s\S]*?)<\/title>/i.exec(source);
  const titleText = title ? present(textOf(title[1])) : null;
  // The title is the model on Cudy firmware; "LuCI" or a host name elsewhere.
  const model =
    hardware?.replace(/\s+V\d+(\.\d+)*$/i, '') ??
    (titleText && !/luci|openwrt/i.test(titleText) ? titleText : null);
  return {
    form,
    model: model ? model.slice(0, 40) : null,
    hardware: hardware ? hardware.slice(0, 40) : null,
    firmware: footer('FW')?.slice(0, 40) ?? null,
    cudy: /cudy/i.test(source),
  };
}

/** A login form is back: the session is over, or the login was refused. */
export const isLoginPage = (html) => parseLoginPage(html).form !== null;

// --- Device list ------------------------------------------------------------------

const speedPair = (text) => {
  const up = /up\s*:?\s*([\d.]+\s*[kmg]?bps)/i.exec(text);
  const down = /down\s*:?\s*([\d.]+\s*[kmg]?bps)/i.exec(text);
  return { up: up ? parseRate(up[1]) : null, down: down ? parseRate(down[1]) : null };
};

/**
 * The devices connected to the router (`admin/network/devices/devlist?detail=1`).
 * Two layouts are known: rows of `<div id="…-ipmac|-speed|-hostname|-iface">`
 * (older firmware, RE1800) and rows of plain cells (newer firmware: name and
 * link, IP and MAC, "Up: … Down: …", signal, time online).
 * @returns {Array<{ mac: string, ip: string|null, name: string|null, link: string|null, up: number|null, down: number|null }>}
 */
export function parseDevices(html) {
  const devices = new Map();
  for (const row of tableRows(html)) {
    const cells = row.cells.filter((cell) => !cell.header);
    if (cells.length === 0) {
      continue;
    }
    const divs = new Map();
    for (const div of row.html.matchAll(
      /<div\b[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/div>/gi,
    )) {
      const suffix = /-(ipmac|speed|hostname|iface|online|signal)$/i.exec(div[1])?.[1];
      if (suffix) {
        divs.set(suffix.toLowerCase(), chunks(div[2]));
      }
    }
    let mac = null;
    let ip = null;
    let name;
    let link;
    let up = null;
    let down = null;
    if (divs.has('ipmac')) {
      // Older layout: IP and MAC on two lines, upload and download on two lines.
      for (const part of divs.get('ipmac')) {
        mac ??= normalizeMac(part);
        ip ??= isIpv4(part) ? part : null;
      }
      const speeds = divs.get('speed') ?? [];
      const labelled = speedPair(speeds.join(' '));
      up = labelled.up ?? parseRate(speeds[0]);
      down = labelled.down ?? parseRate(speeds[1]);
      const host = divs.get('hostname') ?? [];
      name = present(host[0]);
      link = present(host[1]) ?? present((divs.get('iface') ?? [])[0]);
    } else {
      // Newer layout: the cells hold the values, found by their shape.
      const parts = cells.map((cell) => chunks(cell.html));
      // A device row holds its IP and its MAC in one cell (a status table
      // may show a MAC alone: the MAC of the WAN port).
      const addressCell = parts.findIndex(
        (list) => list.some((part) => normalizeMac(part)) && list.some(isIpv4),
      );
      if (addressCell < 0) {
        continue;
      }
      for (const part of parts[addressCell]) {
        mac ??= normalizeMac(part);
        ip ??= isIpv4(part) ? part : null;
      }
      // The name and the link are in the first cell with letters before the
      // address (the first cell is the row number).
      const hostCell = parts
        .slice(0, addressCell)
        .find((list) => list.length > 0 && !/^\d+$/.test(list[0]) && list[0] !== 'ignore');
      name = present(hostCell?.[0]);
      link = present(hostCell?.[1]);
      const speedText = parts.find((list) => /up\s*:?.*bps/i.test(list.join(' ')));
      if (speedText) {
        ({ up, down } = speedPair(speedText.join(' ')));
      }
    }
    if (!mac) {
      continue;
    }
    const known = devices.get(mac);
    devices.set(mac, {
      mac,
      ip: known?.ip ?? ip,
      name: (known?.name ?? name)?.slice(0, 60) ?? null,
      link: (known?.link ?? link)?.slice(0, 40) ?? null,
      up: known?.up ?? up,
      down: known?.down ?? down,
    });
  }
  return [...devices.values()];
}

// --- WAN and modem status ------------------------------------------------------------

const UP_WORDS = /^(connected|online|up)$/i;
const DOWN_WORDS = /^(disconnected|offline|down|connecting|not connected|no sim)$/i;

/**
 * The state written in the header of a status table ("Status | Connected").
 * @returns {boolean|null}
 */
function headerState(html) {
  for (const text of headerTexts(html)) {
    if (UP_WORDS.test(text)) {
      return true;
    }
    if (DOWN_WORDS.test(text)) {
      return false;
    }
  }
  return null;
}

const publicIp = (pairs) => {
  const entry = pickValue(pairs, ['public ip', 'public ipv4', 'wan public ip']);
  // "203.0.113.35 *": the star marks the address the router sees outside.
  const value = entry?.value.replace(/\s*\*$/, '').trim();
  return value && isIpv4(value) ? value : null;
};

const localIp = (pairs) => {
  const value = pickValue(pairs, ['ip address', 'ipv4 address', 'wan ip', 'ip'])?.value.trim();
  return value && isIpv4(value) && value !== '0.0.0.0' ? value : null;
};

/**
 * The WAN status (`admin/network/wan/status?detail=1&iface=wan`).
 * The link is up when the header says "Connected", else when the WAN has an
 * address; down when the header says so, or when the page names a protocol
 * but gives no address.
 * @returns {{ connected: boolean|null, protocol: string|null, publicIp: string|null, ip: string|null, connectedSeconds: number|null }|null}
 */
export function parseWan(html) {
  const pairs = labelValues(html);
  if (pairs.size === 0) {
    return null;
  }
  const protocol = present(
    pickValue(pairs, ['protocol', 'connection type', 'wan protocol'])?.value,
  );
  const ip = localIp(pairs);
  const connectedTime = pickValue(pairs, ['connected time', 'connect time', 'connection time']);
  let connected = headerState(html);
  if (connected === null) {
    if (ip) {
      connected = true;
    } else if (protocol) {
      connected = false;
    }
  }
  if (connected === null && !protocol && !ip) {
    return null; // no WAN field: not a WAN status page
  }
  return {
    connected,
    protocol: protocol?.slice(0, 40) ?? null,
    publicIp: publicIp(pairs),
    ip,
    connectedSeconds: connected === false ? 0 : parseDuration(connectedTime?.value),
  };
}

const GENERATION = /(?<![0-9a-z])([2-5]G(?:[- ](?:NSA|SA))?)(?![0-9a-z])/i;

/**
 * The 4G/5G modem status (`admin/network/gcom/status`, with `?detail=1&iface=4g`
 * appended on the LT and P models). "Network Type" holds the operator and the
 * generation ("Movistar 4G", "EE 5G-NSA"); an icon class `icon-4g2` gives the
 * signal in bars (0 to 4), else the RSSI index does.
 * @returns {object|null} null when the page has no modem field
 */
export function parseCellular(html) {
  const pairs = labelValues(html);
  const network = pairs.get('network type');
  const rsrp = integer(pairs.get('rsrp')?.value);
  const rssi = integer(pairs.get('rssi')?.value);
  if (!network && rsrp === null && rssi === null) {
    return null;
  }
  const label = (network?.value ?? '').replace(/\s*\.\.\.$/, '').trim();
  const generationMatch = GENERATION.exec(label);
  const generation = generationMatch ? generationMatch[1].toUpperCase().replace(' ', '-') : null;
  const operator = present(
    generationMatch ? label.replace(generationMatch[0], ' ').replace(/\s+/g, ' ').trim() : label,
  );
  let bars = null;
  // The icon of the Network Type row first, then any signal icon of the page.
  for (const source of [network?.html ?? '', html]) {
    const icon = /icon-([2-5])g([0-4])\b/i.exec(source);
    if (icon) {
      bars = Number(icon[2]);
      break;
    }
  }
  if (bars === null && rssi !== null && rssi >= 0 && rssi <= 31) {
    // The RSSI of the modem is an index (0 to 31), as the Cudy interface shows
    // it; a value in dBm gives no bars rather than wrong ones.
    bars = rssi > 20 ? 4 : rssi > 15 ? 3 : rssi > 10 ? 2 : rssi > 5 ? 1 : 0;
  }
  let connected = headerState(html);
  if (connected === null && localIp(pairs)) {
    connected = true;
  }
  return {
    connected,
    operator: operator?.slice(0, 40) ?? null,
    generation,
    bars,
    rsrp,
    rsrq: integer(pairs.get('rsrq')?.value),
    sinr: integer(pairs.get('sinr')?.value),
    publicIp: publicIp(pairs),
  };
}
