// -----------------------------------------------------------------------------
// The dashboard widget: empty, then the last shortcuts in a card-list, checked
// against the content vocabulary of the core (validateWidgetContent of the SDK).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { MAX_ITEMS, TEXT, WIDGET_KEY } from '../src/widgets.js';
import { createWorld } from './helpers/world.js';

const get = async (world, language = 'fr', settings = {}) => {
  const ack = await world.fake.widgetGet(WIDGET_KEY, { settings, language });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  return ack.data.content;
};

test('empty: says how to set up the shortcut', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const content = await get(world, 'de');
  assert.deepEqual(content.components, [{ type: 'text', variant: 'body', text: TEXT.empty.de }]);
});

test('the last shortcuts, newest first, with sender, text, number and answer', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await world.shortcut('get_simple');
  world.advance(60_000);
  const pending = world.shortcut('post_json_full');
  for (let i = 0; i < 1000 && world.fake.sceneEvents.length < 2; i += 1) await tick();
  await world.fake.sceneAction('answer_shortcut', { text: 'Il fait 21 °C.' });
  await pending;
  const [list] = (await get(world)).components;
  assert.equal(list.type, 'card-list');
  assert.deepEqual(list.items, [
    {
      title: 'Température',
      subtitle: '18:31 · iPhone de Alice',
      badge: { text: 'Répondu', color: list.items[0].badge.color },
      description: 'Quelle température fait-il dans le salon ?\nNombre : 21,5',
    },
    { title: 'Bonsoir', subtitle: '18:30' },
  ]);
  // Hidden for a shared dashboard.
  const [hidden] = (await get(world, 'en', { show_text: false })).components;
  assert.equal(hidden.items[0].description, undefined);
  assert.ok(world.fake.widgetRefreshes.length >= 2, 'refreshed at every shortcut');
});

test(`${MAX_ITEMS} items at most, long names cut to the vocabulary`, async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  for (let i = 0; i < 8; i += 1) {
    await world.shortcut({ shortcut: `${'N'.repeat(90)}${i}`, sender: 'S'.repeat(64) });
  }
  world.advance(2 * 86_400_000);
  const [list] = (await get(world, 'en')).components;
  assert.equal(list.items.length, MAX_ITEMS);
  assert.equal(list.items[0].title.length, 60);
  assert.match(list.items[0].subtitle, /^23\/12 18:30 · S+…$/);
});
