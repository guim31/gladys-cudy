// -----------------------------------------------------------------------------
// The errors of the Cudy client, sorted into a few kinds the rest of the code
// (and the user) can act on. A message never carries the password, its hash,
// the session cookie nor the login challenge: the client builds it from an
// HTTP status, a path or a socket code.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers at this address (refused, timeout, no route).
  UNREACHABLE: 'unreachable',
  // Something answers, but not the LuCI web interface of a Cudy router.
  NOT_CUDY: 'not_cudy',
  // The router refused the login or the password.
  AUTH: 'auth',
  // The router answered something unexpected.
  PROTOCOL: 'protocol',
});

export class CudyError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message safe to log
   * @param {object} [extra] { code }
   */
  constructor(kind, message, { code = null } = {}) {
    super(message);
    this.name = 'CudyError';
    this.kind = kind;
    // The socket code (ECONNRESET…), when the network failed.
    this.code = code;
  }
}

// Node error codes of a peer that does not answer (or no longer does).
const UNREACHABLE_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EHOSTDOWN',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ECONNABORTED',
]);

/**
 * Turn a socket error into a CudyError.
 * @param {Error & { code?: string }} err
 * @param {string} where e.g. "GET /cgi-bin/luci/"
 */
export function networkError(err, where) {
  if (err instanceof CudyError) {
    return err;
  }
  const code = err?.code ?? '';
  if (UNREACHABLE_CODES.has(code)) {
    return new CudyError(ERROR_KINDS.UNREACHABLE, `${where}: no answer (${code})`, { code });
  }
  if (/^HPE_/.test(code) || /^ERR_SSL|^EPROTO$/.test(code)) {
    return new CudyError(ERROR_KINDS.NOT_CUDY, `${where}: not an HTTP answer (${code})`, {
      code,
    });
  }
  return new CudyError(
    ERROR_KINDS.UNREACHABLE,
    `${where}: ${code || err?.message || 'connection failed'}`,
    { code: code || null },
  );
}
