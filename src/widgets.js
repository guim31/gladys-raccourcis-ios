// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `shortcuts`.
//
// The last shortcuts received, newest first, in a `card-list`: the name of the
// shortcut, the time and who ran it in the subtitle, the text and the number
// it sent in the description (hidden by the setting `show_text`, for a
// dashboard others see), and a badge when a scene answered it.
//
// In a `card-list`, a `date` replaces the subtitle (core front, v5.2.0): the
// time is written in the subtitle instead.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { formatNumber, formatTime, pick } from './texts.js';

export { WIDGET_KEY };

// A `list` card-list shows 8 items at most; 5 keep the card short.
export const MAX_ITEMS = 5;
// Bounds of the core vocabulary (card-list item).
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 2000;

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export const TEXT = {
  empty: {
    en: 'No shortcut received yet: set up the "Get Contents of URL" action in the Shortcuts app.',
    fr: "Aucun raccourci reçu pour l'instant : ajoutez l'action « Obtenir le contenu de l'URL » dans l'app Raccourcis.",
    de: 'Noch kein Kurzbefehl empfangen: Richte die Aktion „Inhalte von URL abrufen“ in der App Kurzbefehle ein.',
    es: 'Ningún atajo recibido todavía: añada la acción «Obtener contenido de URL» en la app Atajos.',
  },
  answered: { en: 'Answered', fr: 'Répondu', de: 'Beantwortet', es: 'Respondido' },
  number: { en: 'Number', fr: 'Nombre', de: 'Zahl', es: 'Número' },
};

function description(entry, language) {
  const parts = [];
  if (entry.text) parts.push(entry.text);
  if (entry.number !== null) {
    const colon = language === 'fr' ? ' : ' : ': ';
    parts.push(`${pick(TEXT.number, language)}${colon}${formatNumber(entry.number, language)}`);
  }
  return cut(parts.join('\n'), MAX_DESCRIPTION);
}

/**
 * @param {object} hub
 * @param {{ language?: string, settings?: { show_text?: boolean } }} request
 */
export function buildContent(hub, { language = 'en', settings = {} } = {}) {
  const lang = ['en', 'fr', 'de', 'es'].includes(language) ? language : 'en';
  const showText = settings?.show_text !== false;
  if (hub.history.length === 0) {
    return {
      ttl_seconds: 300,
      components: [{ type: 'text', variant: 'body', text: pick(TEXT.empty, lang) }],
    };
  }
  const now = hub.now();
  const items = hub.history.slice(0, MAX_ITEMS).map((entry) => {
    const time = formatTime(entry.at, lang, now);
    const item = {
      title: cut(entry.name, MAX_TITLE),
      subtitle: cut(entry.sender ? `${time} · ${entry.sender}` : time, MAX_TITLE),
    };
    if (entry.answered) {
      item.badge = { text: pick(TEXT.answered, lang), color: WIDGET_COLORS.SUCCESS };
    }
    const text = showText ? description(entry, lang) : '';
    if (text) item.description = text;
    return item;
  });
  // The hub asks for a refresh at every shortcut.
  return { ttl_seconds: 300, components: [{ type: 'card-list', display: 'list', items }] };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get(hub, request) {
      return buildContent(hub, request ?? {});
    },
  },
};
