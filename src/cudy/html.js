// -----------------------------------------------------------------------------
// Just enough HTML reading for the pages of the Cudy web interface, without a
// parser dependency (the sandbox has 256 MB): table rows and cells, the text
// chunks of a cell, the attributes of a tag. The pages are rendered by LuCI
// templates, flat tables without nested tables, which these regular
// expressions follow; anything they do not understand reads as missing,
// never as a wrong value.
// -----------------------------------------------------------------------------

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
};

/** Decode the few entities LuCI writes. */
export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    const lower = name.toLowerCase();
    if (ENTITIES[lower] !== undefined) {
      return ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      return String.fromCodePoint(Number.parseInt(lower.slice(2), 16));
    }
    if (lower.startsWith('#')) {
      return String.fromCodePoint(Number(lower.slice(1)));
    }
    return match;
  });
}

const clean = (text) =>
  decodeEntities(text)
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

/** Remove scripts, styles and comments, whose content is no text. */
export function stripNoise(html) {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
}

/**
 * The text chunks of a fragment, as a browser would split them between tags
 * (`<br>` included), without blanks nor repeats: LuCI writes many values
 * twice, once for wide screens (`hidden-xs`) and once for phones (`visible-xs`).
 * @returns {string[]}
 */
export function chunks(fragment) {
  const parts = [];
  for (const raw of stripNoise(fragment).split(/<[^>]*>/)) {
    const text = clean(raw);
    if (text && !parts.includes(text)) {
      parts.push(text);
    }
  }
  return parts;
}

/** The whole text of a fragment, chunks joined by a space. */
export const textOf = (fragment) => chunks(fragment).join(' ');

/** The value of an attribute in an opening tag. */
export function attribute(tag, name) {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  if (!match) {
    return null;
  }
  return decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
}

/**
 * The rows of every table of a page.
 * @returns {Array<{ tag: string, html: string, cells: Array<{ tag: string, html: string, header: boolean }> }>}
 */
export function tableRows(html) {
  const rows = [];
  const source = stripNoise(html);
  for (const row of source.matchAll(/(<tr\b[^>]*>)([\s\S]*?)(?=<tr\b|<\/table>|$)/gi)) {
    const body = row[2].replace(/<\/tr>[\s\S]*$/i, '');
    const cells = [];
    for (const cell of body.matchAll(/(<(t[dh])\b[^>]*>)([\s\S]*?)(?=<t[dh]\b|$)/gi)) {
      cells.push({
        tag: cell[1],
        html: cell[3].replace(/<\/t[dh]>[\s\S]*$/i, ''),
        header: cell[2].toLowerCase() === 'th',
      });
    }
    rows.push({ tag: row[1], html: body, cells });
  }
  return rows;
}

/**
 * The label/value pairs of the status tables: in each row, the first cell
 * with text is the label, the next one the value. The first row of a label
 * wins (a page may repeat it lower down).
 * @returns {Map<string, { value: string, html: string }>} keyed by the lowercase label
 */
export function labelValues(html) {
  const pairs = new Map();
  for (const row of tableRows(html)) {
    const filled = row.cells.filter((cell) => chunks(cell.html).length > 0);
    if (filled.length < 2) {
      continue;
    }
    const label = chunks(filled[0].html)[0].replace(/:$/, '').trim().toLowerCase();
    if (!label || pairs.has(label)) {
      continue;
    }
    pairs.set(label, { value: textOf(filled[1].html), html: filled[1].html });
  }
  return pairs;
}

/** The first value found under one of the labels (lowercase). */
export function pickValue(pairs, labels) {
  for (const label of labels) {
    const entry = pairs.get(label);
    if (entry && entry.value) {
      return entry;
    }
  }
  return null;
}

/** The text of the header cells (`<th>`) of the page. */
export function headerTexts(html) {
  return [...stripNoise(html).matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)]
    .map((match) => textOf(match[1]))
    .filter(Boolean);
}
