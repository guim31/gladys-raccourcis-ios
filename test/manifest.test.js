// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// (Adapted from guim31/gladys-geofency.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate as tick } from 'node:timers/promises';
import { DEFAULT_CONFIG, LANGUAGES } from '../src/config.js';
import { RECEIVER_CONTAINER, TRIGGERS, WEBHOOK_KEY, WIDGET_KEY } from '../src/hub.js';
import { HTTP_PORT, LINK_PORT } from '../src/receiver.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { WIDGETS } from '../src/widgets.js';
import { createWorld } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

// Every list of form fields the manifest can declare (same field grammar).
const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

// Webhooks and port placeholders came with Gladys 5.2.0.
const CAPABILITY_FIELDS = ['scene_triggers', 'scene_actions', 'widgets', 'webhooks'];
const CAPABILITY_MIN_GLADYS_VERSION = [5, 2, 0];
const CATEGORIES_MIN_GLADYS_VERSION = [4, 86, 0];

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

function isAtLeast(version, required) {
  for (let i = 0; i < required.length; i += 1) {
    if (version[i] !== required[i]) {
      return version[i] > required[i];
    }
  }
  return true;
}

test('identity: name, image, cover, local transport, categories', () => {
  assert.equal(manifest.name, 'iOS Shortcuts');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-raccourcis-ios:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-raccourcis-ios/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['assistants']);
});

test('the receiver sub-container runs the same image, publishes the HTTP port only', () => {
  assert.equal(manifest.containers.length, 1);
  const [receiver] = manifest.containers;
  assert.equal(receiver.name, RECEIVER_CONTAINER);
  assert.equal(receiver.docker_image, manifest.docker_image, 'follows the releases');
  assert.deepEqual(receiver.command, ['node', 'src/receiver-main.js']);
  assert.deepEqual(
    receiver.ports.map((p) => [p.container_port, p.protocol, p.name, p.browsable]),
    [[HTTP_PORT, 'tcp', 'shortcuts_http', false]],
  );
  assert.ok(!receiver.ports.some((p) => p.container_port === LINK_PORT), 'the link stays private');
  assert.ok(HTTP_PORT > 1024, 'no root needed to listen');
  const steps = manifest.config_schema.find((f) => f.key === 'steps').description;
  for (const text of Object.values(steps)) {
    assert.match(text, /http:\/\/\{\{gladys_host\}\}:\{\{port:shortcuts_http\}\}\/shortcut\?/);
  }
});

test('the Gladys Plus webhook answers in sync mode (the JSON answer reaches the phone)', () => {
  assert.deepEqual(
    manifest.webhooks.map((w) => [w.key, w.mode]),
    [[WEBHOOK_KEY, 'sync']],
  );
});

test('every manifest action has a handler', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.deepEqual(keysOf(manifest.actions), ['simulate_shortcut']);
  const ack = await world.fake.action('simulate_shortcut', { shortcut: 'Test' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
});

test('every scene action has a handler; a success and a failure', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_actions), Object.keys(SCENE_ACTIONS));
  const world = await createWorld();
  t.after(() => world.app.stop());
  const failed = await world.fake.sceneAction('answer_shortcut', { text: 'Hello' });
  assert.equal(failed.success, false);
  assert.ok(failed.error.fr && failed.error.de && failed.error.es);
  const pending = world.shortcut({ shortcut: 'A', wait: 5 });
  for (let i = 0; i < 1000 && !world.fake.sceneEvents.length; i += 1) await tick();
  const ack = await world.fake.sceneAction('answer_shortcut', { text: 'Hello' });
  assert.equal(ack.success, true);
  assert.equal((await pending).body.text, 'Hello');
  for (const action of manifest.scene_actions) {
    assert.equal(action.outputs, undefined, 'no output: the answer goes to the phone');
  }
});

test('declaring catalog categories requires Gladys >= 4.86.0', () => {
  assert.ok(manifest.categories.length >= 1 && manifest.categories.length <= 3);
  assert.ok(isAtLeast(minGladysVersion(), CATEGORIES_MIN_GLADYS_VERSION));
});

test('scene triggers, widgets, webhooks and port placeholders: Gladys >= 5.2.0', () => {
  const declared = CAPABILITY_FIELDS.filter((field) => manifest[field] !== undefined);
  assert.deepEqual(declared, CAPABILITY_FIELDS);
  assert.ok(isAtLeast(minGladysVersion(), CAPABILITY_MIN_GLADYS_VERSION));
});

test('the scene triggers are the ones the hub fires, with their filters and variables', async (t) => {
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), [...TRIGGERS].sort());
  const world = await createWorld();
  t.after(() => world.app.stop());
  await world.shortcut('post_json_full', { wait: 0 });
  const fired = new Map(world.fake.sceneEvents.map((event) => [event.key, event.data]));
  for (const trigger of manifest.scene_triggers) {
    const data = fired.get(trigger.key);
    assert.ok(data, `${trigger.key} was fired`);
    for (const key of [...keysOf(trigger.fields), ...keysOf(trigger.variables)]) {
      assert.ok(key in data, `${trigger.key}: "${key}" is in the event data`);
    }
    for (const [key, value] of Object.entries(data)) {
      const variable = trigger.variables.find((v) => v.key === key);
      assert.ok(variable || keysOf(trigger.fields).includes(key), `${trigger.key}: "${key}"`);
      if (variable) {
        assert.equal(typeof value, variable.type, `${trigger.key}.${key}`);
      }
    }
  }
});

test('every widgets key has a handler', async (t) => {
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  assert.deepEqual(Object.keys(WIDGETS), [WIDGET_KEY]);
  const world = await createWorld();
  t.after(() => world.app.stop());
  const ack = await world.fake.widgetGet(WIDGET_KEY, { settings: {} });
  assert.equal(ack.success, true, ack.error);
  const setting = manifest.widgets[0].settings.find((s) => s.key === 'show_text');
  assert.equal(setting.default, true);
});

test('config_schema defaults and options stay consistent with the code', () => {
  for (const field of manifest.config_schema) {
    if (field.default !== undefined) {
      assert.equal(
        DEFAULT_CONFIG[field.key],
        field.default,
        `DEFAULT_CONFIG.${field.key} must match the manifest default`,
      );
    }
  }
  const options = (key) =>
    manifest.config_schema.find((f) => f.key === key).options.map((o) => o.value);
  assert.deepEqual(options('language'), LANGUAGES);
  assert.deepEqual(
    Object.keys(DEFAULT_CONFIG).sort(),
    manifest.config_schema
      .filter((f) => f.type !== 'section')
      .map((f) => f.key)
      .sort(),
  );
});

test('section fields are purely presentational', () => {
  const sections = manifest.config_schema.filter((f) => f.type === 'section');
  assert.ok(sections.length > 0);
  for (const section of sections) {
    assert.equal(section.required, undefined);
    assert.equal(section.default, undefined);
    assert.equal(section.placeholder, undefined);
    assert.ok(!(section.key in DEFAULT_CONFIG));
  }
});

test('trigger filters are never boolean (no "any" state)', () => {
  for (const trigger of manifest.scene_triggers) {
    for (const field of trigger.fields ?? []) {
      assert.notEqual(field.type, 'boolean');
    }
  }
});

test('actions declare no secret field, no required field (no default is applied)', () => {
  // Gladys#3154/#3155: a secret in an action form cannot be filled, and an
  // action applies no default while enforcing `required`.
  for (const action of manifest.actions ?? []) {
    for (const field of action.fields ?? []) {
      assert.notEqual(field.type, 'secret');
      assert.notEqual(field.required, true);
    }
  }
});

test('field placeholders are multi-language objects', () => {
  for (const field of allFields.filter((f) => f.placeholder !== undefined)) {
    assert.equal(typeof field.placeholder, 'object', `field "${field.key}": placeholder`);
    assert.ok(field.placeholder.en);
  }
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version, 'manifest version must match package.json');
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(
      text.length >= 10 && text.length <= 100,
      `description.${lang} has ${text.length} characters (10 to 100 allowed)`,
    );
  }
});
