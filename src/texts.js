// -----------------------------------------------------------------------------
// Every text the integration produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted" (choice of the maintainer).
// The language is the `language` field of the configuration: a device
// integration does not receive the one of the user.
// -----------------------------------------------------------------------------

export const LANGS = ['en', 'fr', 'de', 'es'];

/** The text of `language` in a multi-language object (English fallback). */
export function pick(text, language) {
  return text[language] ?? text.en;
}

/** A multi-language object with %s replaced in every language. */
export function fill(text, ...values) {
  const out = {};
  for (const [language, value] of Object.entries(text)) {
    let index = 0;
    out[language] = value.replace(/%s/g, () => String(values[index++] ?? ''));
  }
  return out;
}

// Device and feature names (frozen at creation in Gladys).
export const NAMES = {
  en: { device: 'iOS Shortcuts', last_shortcut: 'Last shortcut', last_text: 'Last text received' },
  fr: {
    device: 'Raccourcis iOS',
    last_shortcut: 'Dernier raccourci',
    last_text: 'Dernier texte reçu',
  },
  de: {
    device: 'iOS-Kurzbefehle',
    last_shortcut: 'Letzter Kurzbefehl',
    last_text: 'Zuletzt empfangener Text',
  },
  es: {
    device: 'Atajos de iOS',
    last_shortcut: 'Último atajo',
    last_text: 'Último texto recibido',
  },
};

// The `text` of the JSON answer: what the shortcut can show or have Siri say.
export const ANSWERS = {
  sent: {
    en: 'Sent to Gladys.',
    fr: 'Transmis à Gladys.',
    de: 'An Gladys gesendet.',
    es: 'Enviado a Gladys.',
  },
  missing_shortcut: {
    en: 'The shortcut parameter is missing.',
    fr: 'Le paramètre shortcut manque.',
    de: 'Der Parameter shortcut fehlt.',
    es: 'Falta el parámetro shortcut.',
  },
  shortcut_too_long: {
    en: 'The shortcut name is too long (100 characters at most).',
    fr: 'Le nom du raccourci est trop long (100 caractères au plus).',
    de: 'Der Name des Kurzbefehls ist zu lang (höchstens 100 Zeichen).',
    es: 'El nombre del atajo es demasiado largo (100 caracteres como máximo).',
  },
  number_invalid: {
    en: 'The number parameter is not a number.',
    fr: "Le paramètre number n'est pas un nombre.",
    de: 'Der Parameter number ist keine Zahl.',
    es: 'El parámetro number no es un número.',
  },
  wait_invalid: {
    en: 'The wait parameter must be a number of seconds.',
    fr: 'Le paramètre wait doit être un nombre de secondes.',
    de: 'Der Parameter wait muss eine Anzahl Sekunden sein.',
    es: 'El parámetro wait debe ser un número de segundos.',
  },
  unauthorized: {
    en: 'Wrong or missing token.',
    fr: 'Jeton absent ou incorrect.',
    de: 'Token fehlt oder ist falsch.',
    es: 'Token ausente o incorrecto.',
  },
  rate_limited: {
    en: 'Too many shortcuts at once: try again in a few seconds.',
    fr: 'Trop de raccourcis à la fois : réessayez dans quelques secondes.',
    de: 'Zu viele Kurzbefehle auf einmal: Versuche es in ein paar Sekunden erneut.',
    es: 'Demasiados atajos a la vez: vuelva a intentarlo en unos segundos.',
  },
  busy: {
    en: 'Too many shortcuts are waiting for an answer.',
    fr: 'Trop de raccourcis attendent une réponse.',
    de: 'Zu viele Kurzbefehle warten auf eine Antwort.',
    es: 'Demasiados atajos esperan una respuesta.',
  },
  not_ready: {
    en: 'The Shortcuts integration of Gladys is not ready.',
    fr: "L'intégration Raccourcis de Gladys n'est pas prête.",
    de: 'Die Kurzbefehle-Integration von Gladys ist nicht bereit.',
    es: 'La integración Atajos de Gladys no está lista.',
  },
  gladys_error: {
    en: 'Gladys did not accept the shortcut.',
    fr: "Gladys n'a pas accepté le raccourci.",
    de: 'Gladys hat den Kurzbefehl nicht angenommen.',
    es: 'Gladys no ha aceptado el atajo.',
  },
  bad_request: {
    en: 'Request refused: GET or POST, 16 KB at most.',
    fr: 'Requête refusée : GET ou POST, 16 Ko au plus.',
    de: 'Anfrage abgelehnt: GET oder POST, höchstens 16 KB.',
    es: 'Solicitud rechazada: GET o POST, 16 KB como máximo.',
  },
  timeout: {
    en: 'Gladys did not answer in time.',
    fr: "Gladys n'a pas répondu à temps.",
    de: 'Gladys hat nicht rechtzeitig geantwortet.',
    es: 'Gladys no ha respondido a tiempo.',
  },
};

// HTTP status of each answer.
export const ANSWER_STATUS = {
  sent: 200,
  missing_shortcut: 400,
  shortcut_too_long: 400,
  number_invalid: 400,
  wait_invalid: 400,
  bad_request: 400,
  unauthorized: 401,
  rate_limited: 429,
  busy: 429,
  not_ready: 503,
  gladys_error: 503,
  timeout: 504,
};

/** An error answer: `{ status, body }`, the body being the JSON object. */
export function errorAnswer(code, language) {
  return {
    status: ANSWER_STATUS[code] ?? 400,
    body: { ok: false, error: code, text: pick(ANSWERS[code], language) },
  };
}

// Connection status of the integration (Integrations page).
export const CONNECTION_TEXT = {
  noToken: {
    en: 'Choose a secret token of 12 characters at least in the configuration.',
    fr: 'Choisissez un jeton secret de 12 caractères au moins dans la configuration.',
    de: 'Wähle in der Konfiguration ein geheimes Token mit mindestens 12 Zeichen.',
    es: 'Elija un token secreto de 12 caracteres como mínimo en la configuración.',
  },
  receiverDown: {
    en: 'The receiver of the shortcuts does not answer: restart the integration.',
    fr: "Le récepteur des raccourcis ne répond pas : redémarrez l'intégration.",
    de: 'Der Empfänger der Kurzbefehle antwortet nicht: Starte die Integration neu.',
    es: 'El receptor de los atajos no responde: reinicie la integración.',
  },
  initFailed: {
    en: 'The integration could not start: see its logs.',
    fr: "L'intégration n'a pas pu démarrer : consultez ses journaux.",
    de: 'Die Integration konnte nicht starten: Sieh dir ihre Protokolle an.',
    es: 'La integración no ha podido iniciarse: consulte sus registros.',
  },
};

// Errors of the scene action and of the Configuration-screen action (red).
export const ACTION_ERRORS = {
  nothing_waiting: {
    en: 'No shortcut is waiting for an answer: add the wait parameter to the shortcut.',
    fr: "Aucun raccourci n'attend de réponse : ajoutez le paramètre wait au raccourci.",
    de: 'Kein Kurzbefehl wartet auf eine Antwort: Füge dem Kurzbefehl den Parameter wait hinzu.',
    es: 'Ningún atajo espera una respuesta: añada el parámetro wait al atajo.',
  },
  empty_reply: {
    en: 'The answer is empty.',
    fr: 'La réponse est vide.',
    de: 'Die Antwort ist leer.',
    es: 'La respuesta está vacía.',
  },
};

// Successes of the Configuration-screen action (green).
export const ACTION_DONE = {
  simulated: {
    en: 'Shortcut "%s" sent to the scenes.',
    fr: 'Raccourci « %s » transmis aux scènes.',
    de: 'Kurzbefehl „%s“ an die Szenen gesendet.',
    es: 'Atajo «%s» enviado a las escenas.',
  },
};

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/**
 * A time for a scene or the widget: "14:05" today, "23/12 14:05" before. In
 * the time zone of Gladys (TZ, injected by the supervisor).
 */
export function formatTime(at, language, now) {
  const locale = LOCALES[language] ?? LOCALES.en;
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(at);
  const day = (value) =>
    new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit' }).format(value);
  return day(at) === day(now) && Math.abs(now - at) < 86_400_000 ? time : `${day(at)} ${time}`;
}

/** A number as written in `language` (21,5 in French). */
export function formatNumber(value, language) {
  return new Intl.NumberFormat(LOCALES[language] ?? LOCALES.en, {
    maximumFractionDigits: 6,
  }).format(value);
}
