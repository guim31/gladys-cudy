// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widgets (src/widgets.js):
// connection status, errors, the report of the configuration action, the
// errors of the scene action. Four languages, the four of the Gladys
// interface; German says "du", Spanish "usted". test/i18n.test.js checks every
// table. Brand names (Cudy, LuCI) stay as is.
// -----------------------------------------------------------------------------

import { ERROR_KINDS } from './cudy/errors.js';

/**
 * An action failure: Gladys shows the thrown message in red, the returned one
 * in green. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

export const CONNECTION_TEXT = {
  invalidHost: {
    en: 'Address not understood (local address of the router), e.g. 192.168.10.1',
    fr: 'Adresse incomprise (adresse locale du routeur), ex. 192.168.10.1',
    de: 'Adresse nicht verstanden (lokale Adresse des Routers), z. B. 192.168.10.1',
    es: 'Dirección no válida (dirección local del router), p. ej. 192.168.10.1',
  },
  noPassword: {
    en: 'Enter the password of the web interface of the router in the configuration.',
    fr: "Saisissez le mot de passe de l'interface web du routeur dans la configuration.",
    de: 'Gib das Passwort der Weboberfläche des Routers in der Konfiguration ein.',
    es: 'Introduzca la contraseña de la interfaz web del router en la configuración.',
  },
  connecting: {
    en: 'Connecting to the Cudy router…',
    fr: 'Connexion au routeur Cudy…',
    de: 'Verbindung zum Cudy-Router…',
    es: 'Conectando con el router Cudy…',
  },
};

// One short explanation per error kind (src/cudy/errors.js).
export const ERROR_TEXT = {
  [ERROR_KINDS.UNREACHABLE]: {
    en: 'the router does not answer at this address',
    fr: 'le routeur ne répond pas à cette adresse',
    de: 'der Router antwortet unter dieser Adresse nicht',
    es: 'el router no responde en esta dirección',
  },
  [ERROR_KINDS.NOT_CUDY]: {
    en: 'no Cudy web interface at this address',
    fr: "pas d'interface web Cudy à cette adresse",
    de: 'keine Cudy-Weboberfläche unter dieser Adresse',
    es: 'no hay interfaz web de Cudy en esta dirección',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'user name or password refused by the router',
    fr: 'identifiant ou mot de passe refusé par le routeur',
    de: 'Benutzername oder Passwort vom Router abgelehnt',
    es: 'usuario o contraseña rechazados por el router',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'unexpected answer from the router, see the logs',
    fr: 'réponse inattendue du routeur, voir les logs',
    de: 'unerwartete Antwort des Routers, sieh in den Protokollen nach',
    es: 'respuesta inesperada del router, consulte los registros',
  },
};

// The "Test the connection" report.
export const REPORT_TEXT = {
  en: {
    connected: (name, firmware) => `Connected to ${name} (firmware ${firmware}).`,
    wanOn: 'WAN: connected.',
    wanOff: 'WAN: disconnected.',
    publicIp: (ip) => `Public IP address: ${ip}.`,
    cellular: (network, bars) => `Mobile network: ${network}, signal ${bars}/4.`,
    cellularOff: 'Mobile network: disconnected.',
    devices: (count) => `Devices: ${count} connected.`,
  },
  fr: {
    connected: (name, firmware) => `Connecté à ${name} (firmware ${firmware}).`,
    wanOn: 'WAN : connecté.',
    wanOff: 'WAN : déconnecté.',
    publicIp: (ip) => `Adresse IP publique : ${ip}.`,
    cellular: (network, bars) => `Réseau mobile : ${network}, signal ${bars}/4.`,
    cellularOff: 'Réseau mobile : déconnecté.',
    devices: (count) => `Appareils : ${count} connectés.`,
  },
  de: {
    connected: (name, firmware) => `Verbunden mit ${name} (Firmware ${firmware}).`,
    wanOn: 'WAN: verbunden.',
    wanOff: 'WAN: getrennt.',
    publicIp: (ip) => `Öffentliche IP-Adresse: ${ip}.`,
    cellular: (network, bars) => `Mobilfunk: ${network}, Signal ${bars}/4.`,
    cellularOff: 'Mobilfunk: getrennt.',
    devices: (count) => `Geräte: ${count} verbunden.`,
  },
  es: {
    connected: (name, firmware) => `Conectado a ${name} (firmware ${firmware}).`,
    wanOn: 'WAN: conectada.',
    wanOff: 'WAN: desconectada.',
    publicIp: (ip) => `Dirección IP pública: ${ip}.`,
    cellular: (network, bars) => `Red móvil: ${network}, señal ${bars}/4.`,
    cellularOff: 'Red móvil: desconectada.',
    devices: (count) => `Dispositivos: ${count} conectados.`,
  },
};

export const LANGUAGE_FALLBACK = 'en';

/** The error text of a kind, as a sentence. */
export const errorMessage = (kind) => {
  const table = ERROR_TEXT[kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL];
  return Object.fromEntries(
    Object.entries(table).map(([language, text]) => [
      language,
      `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
    ]),
  );
};

export const pick = (table, language) => table?.[language] ?? table?.[LANGUAGE_FALLBACK] ?? '';
