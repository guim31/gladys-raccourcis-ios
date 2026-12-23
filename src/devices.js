// -----------------------------------------------------------------------------
// The one device of the integration, "iOS Shortcuts": what the last shortcut
// received was, for the dashboard and the history of Gladys.
//
// Couples chosen among those the Gladys front knows (test/gladys-rules.test.js):
// two text/text (two features of one couple: the dashboard shows their names).
// - last shortcut: its name, and who ran it when the shortcut says it;
// - last text received: the `text` parameter of the last shortcut that sent
//   one (a text/text state is never empty, Gladys would ignore it).
// The scenes do not need the device: the trigger "Shortcut received" carries
// everything.
//
// Feature keys are forever: never renamed.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
} from '@gladysassistant/integration-sdk';
import { NAMES } from './texts.js';

export const DEVICE_TYPE = 'shortcuts';
export const DEVICE_ID = 'ios';
// What a text/text state shows without cutting it everywhere.
export const MAX_STATE_TEXT = 200;

export const FEATURES = {
  last_shortcut: { category: CAT.TEXT, type: TYPE.TEXT.TEXT, min: 0, max: 0 },
  last_text: { category: CAT.TEXT, type: TYPE.TEXT.TEXT, min: 0, max: 0 },
};

export function deviceIds(gladys) {
  return gladys.externalIds(DEVICE_TYPE, DEVICE_ID);
}

/** @param {object} gladys @param {{ language: string }} options */
export function buildDevice(gladys, { language }) {
  const names = NAMES[language] ?? NAMES.en;
  const ids = deviceIds(gladys);
  return {
    name: names.device,
    external_id: ids.device,
    selector: ids.device,
    model: 'Shortcuts',
    // Pushed by the shortcuts: never polled.
    should_poll: false,
    features: Object.entries(FEATURES).map(([key, { category, type, min, max }]) => ({
      name: names[key],
      external_id: ids.feature(key),
      selector: ids.feature(key),
      category,
      type,
      min,
      max,
      read_only: true,
      has_feedback: false,
    })),
  };
}

const cut = (text) =>
  text.length > MAX_STATE_TEXT ? `${text.slice(0, MAX_STATE_TEXT - 1)}…` : text;

/**
 * The states of the device for the last shortcut and the last text received.
 * @param {{ name: string, sender: string } | null} last the last shortcut
 * @param {string} lastText the last non-empty text
 */
export function buildStates(gladys, { last, lastText }) {
  const ids = deviceIds(gladys);
  const states = [];
  if (last) {
    const label = last.sender ? `${last.name} (${last.sender})` : last.name;
    states.push({ device_feature_external_id: ids.feature('last_shortcut'), text: cut(label) });
  }
  if (lastText) {
    states.push({ device_feature_external_id: ids.feature('last_text'), text: cut(lastText) });
  }
  return states;
}
