// -----------------------------------------------------------------------------
// The hub against the SDK's fake Gladys: shortcuts in their formats, the scene
// trigger, the answer of a scene, the wait, the errors, the device states, the
// persistence, the Gladys Plus webhook, the Configuration-screen action, the
// connection status and the quiet logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { GladysApiError } from '@gladysassistant/integration-sdk';
import { MAX_WAITING } from '../src/hub.js';
import { CONNECTION_TEXT } from '../src/texts.js';
import { createWorld, TOKEN } from './helpers/world.js';

async function addedWorld(options) {
  const world = await createWorld(options);
  await world.addAll();
  return world;
}

/** Resolves once `count` scene events were fired. */
async function events(world, count) {
  for (let i = 0; i < 1000 && world.fake.sceneEvents.length < count; i += 1) await tick();
  assert.equal(world.fake.sceneEvents.length, count);
}

test('a GET shortcut fires the trigger and gets the default answer at once', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const answer = await world.shortcut('get_simple');
  assert.deepEqual(answer, {
    status: 200,
    body: { ok: true, shortcut: 'Bonsoir', text: 'Sent to Gladys.', answered: false },
  });
  assert.deepEqual(world.events(), [
    [
      'shortcut_received',
      { shortcut: 'Bonsoir', sender: '', text: '', number: null, time: '18:30' },
    ],
  ]);
});

test('JSON, form and bearer: name, text, number and sender reach the scene', async (t) => {
  const world = await createWorld({ config: { language: 'fr' } });
  t.after(() => world.app.stop());
  // `wait` is in the fixture: a scene answers at once.
  const pending = world.shortcut('post_json_full');
  await events(world, 1);
  const ack = await world.fake.sceneAction('answer_shortcut', { text: 'Il fait 21,5 °C.' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(await pending, {
    status: 200,
    body: { ok: true, shortcut: 'Température', text: 'Il fait 21,5 °C.', answered: true },
  });
  assert.deepEqual((await world.shortcut('post_form')).body.text, 'Transmis à Gladys.');
  assert.deepEqual(world.events(), [
    [
      'shortcut_received',
      {
        shortcut: 'Température',
        sender: 'iPhone de Alice',
        text: 'Quelle température fait-il dans le salon ?',
        number: 21.5,
        time: '18:30',
      },
    ],
    [
      'shortcut_received',
      { shortcut: 'Arrosage', sender: '', text: 'Pelouse du fond', number: 12.5, time: '18:30' },
    ],
  ]);
});

test('without an answer, the wait ends with the default text', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const started = Date.now();
  const answer = await world.shortcut('get_simple', { wait: '0.1' });
  assert.ok(Date.now() - started >= 90, 'it waited');
  assert.deepEqual(answer.body, {
    ok: true,
    shortcut: 'Bonsoir',
    text: 'Sent to Gladys.',
    answered: false,
  });
  assert.equal(world.hub.waiting.length, 0);
  // Too late: nobody waits any more, the action fails (red in Gladys).
  const late = await world.fake.sceneAction('answer_shortcut', { text: 'Too late' });
  assert.equal(late.success, false);
  assert.match(late.error.fr, /Aucun raccourci/);
});

test('the answer goes to the oldest waiting shortcut, or to the one named', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const first = world.shortcut({ shortcut: 'One', wait: 5 });
  const second = world.shortcut({ shortcut: 'Two', wait: 5 });
  await events(world, 2);
  assert.equal(
    (await world.fake.sceneAction('answer_shortcut', { text: 'For two', shortcut: 'Two' })).success,
    true,
  );
  assert.equal(
    (await world.fake.sceneAction('answer_shortcut', { text: 'For one' })).success,
    true,
  );
  assert.equal((await first).body.text, 'For one');
  assert.equal((await second).body.text, 'For two');
});

test('an empty answer is an error, not a silence', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const pending = world.shortcut({ shortcut: 'One', wait: 5 });
  await events(world, 1);
  const ack = await world.fake.sceneAction('answer_shortcut', { text: '   ' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'La réponse est vide.');
  await world.fake.sceneAction('answer_shortcut', { text: 'OK' });
  assert.equal((await pending).body.text, 'OK');
});

test('wrong parameters get a 400 with a text the shortcut can show', async (t) => {
  const world = await createWorld({ config: { language: 'de' } });
  t.after(() => world.app.stop());
  const cases = [
    [{}, 'missing_shortcut'],
    [{ shortcut: '   ' }, 'missing_shortcut'],
    [{ shortcut: 'x'.repeat(101) }, 'shortcut_too_long'],
    [{ shortcut: 'A', number: 'twelve' }, 'number_invalid'],
    [{ shortcut: 'A', wait: 'soon' }, 'wait_invalid'],
    [{ shortcut: 'A', wait: -1 }, 'wait_invalid'],
  ];
  for (const [fields, code] of cases) {
    const answer = await world.shortcut(fields);
    assert.equal(answer.status, 400, code);
    assert.equal(answer.body.ok, false);
    assert.equal(answer.body.error, code);
    assert.ok(answer.body.text.length > 0);
  }
  assert.equal((await world.shortcut({})).body.text, 'Der Parameter shortcut fehlt.');
  assert.deepEqual(world.events(), [], 'nothing reached the scenes');
});

test('Gladys refusing the scene event: a 503, and nobody left waiting', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  t.mock.method(world.gladys, 'publishSceneEvent', async () => {
    throw new GladysApiError(429, 'TOO_MANY_REQUESTS', 'max 300 events per minute');
  });
  const answer = await world.shortcut({ shortcut: 'A', wait: 5 });
  assert.equal(answer.status, 503);
  assert.equal(answer.body.error, 'gladys_error');
  assert.equal(world.hub.waiting.length, 0);
});

test(`${MAX_WAITING} shortcuts waiting at most`, async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const pending = [];
  for (let i = 0; i < MAX_WAITING; i += 1) {
    pending.push(world.shortcut({ shortcut: `S${i}`, wait: 0.3 }));
  }
  await events(world, MAX_WAITING);
  const answer = await world.shortcut({ shortcut: 'One more', wait: 1 });
  assert.equal(answer.status, 429);
  assert.equal(answer.body.error, 'busy');
  // Without wait it still goes through.
  assert.equal((await world.shortcut({ shortcut: 'No wait' })).status, 200);
  await Promise.all(pending);
});

test('the device states follow the last shortcut, once the device is added', async (t) => {
  const world = await createWorld({ config: { language: 'fr' } });
  t.after(() => world.app.stop());
  const [device] = world.fake.discoveredDevices;
  assert.equal(device.name, 'Raccourcis iOS');
  await world.shortcut('get_simple');
  assert.equal(world.fake.states.length, 0, 'nothing for a device not added');
  await world.addAll();
  assert.equal(world.state('last_shortcut'), 'Bonsoir', 'published at the creation');
  await world.shortcut('post_json_full', { wait: 0 });
  assert.equal(world.state('last_shortcut'), 'Température (iPhone de Alice)');
  assert.equal(world.state('last_text'), 'Quelle température fait-il dans le salon ?');
  // A shortcut without text keeps the last text.
  await world.shortcut('get_simple');
  assert.equal(world.state('last_shortcut'), 'Bonsoir');
  assert.equal(world.state('last_text'), 'Quelle température fait-il dans le salon ?');
  // Only changes are published.
  const count = world.fake.states.length;
  await world.hub.flush();
  assert.equal(world.fake.states.length, count);
});

test('a long text is cut in the state, kept whole in the scene', async (t) => {
  const world = await addedWorld();
  t.after(() => world.app.stop());
  const text = 'word '.repeat(150).trim();
  await world.shortcut({ shortcut: 'Note', text });
  assert.equal(world.state('last_text').length, 200);
  assert.equal(world.events()[0][1].text, text);
  await world.shortcut({ shortcut: 'Note', text: 'y'.repeat(1500) });
  assert.equal(world.events()[1][1].text.length, 1000);
});

test('the history and the states survive a restart', async (t) => {
  const first = await addedWorld();
  await first.shortcut('post_json_full', { wait: 0 });
  await first.app.stop();
  const world = await createWorld({ dataDir: first.directory, devices: first.fake.devices });
  t.after(() => world.app.stop());
  assert.equal(world.hub.history.length, 1);
  assert.equal(world.state('last_shortcut'), 'Température (iPhone de Alice)');
  assert.equal(world.state('last_text'), 'Quelle température fait-il dans le salon ?');
});

test('a broken history file is ignored', async (t) => {
  const { writeFileSync } = await import('node:fs');
  const first = await createWorld();
  await first.app.stop();
  writeFileSync(
    `${first.directory}/shortcuts-history.json`,
    JSON.stringify({ history: [{ name: 42 }, { name: 'Ok', at: 1 }, 'x'], lastText: 7 }),
  );
  const world = await createWorld({ dataDir: first.directory });
  t.after(() => world.app.stop());
  assert.deepEqual(
    world.hub.history.map((entry) => entry.name),
    ['Ok'],
  );
  assert.equal(world.hub.lastText, '');
});

test('Gladys Plus: token required, same JSON answer, rate limited', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const call = async (query, body) => {
    const ack = await world.fake.webhook(
      'shortcut',
      { method: 'POST', query, body, contentType: 'application/json' },
      { mode: 'sync' },
    );
    assert.equal(ack.success, true);
    return { ...ack.data, json: JSON.parse(ack.data.body) };
  };
  const ok = await call({ token: TOKEN }, { shortcut: 'Away' });
  assert.equal(ok.status, 200);
  assert.equal(ok.content_type, 'application/json');
  assert.deepEqual(ok.json, {
    ok: true,
    shortcut: 'Away',
    text: 'Sent to Gladys.',
    answered: false,
  });
  // The gateway relays the raw body.
  const inBody = await call({}, JSON.stringify({ shortcut: 'Away', token: TOKEN }));
  assert.equal(inBody.status, 200);
  assert.equal((await call({ token: 'wrong-token-123' }, { shortcut: 'Away' })).status, 401);
  assert.equal((await call({}, { shortcut: 'Away' })).status, 401);
  assert.equal(world.events().length, 2, 'refused requests fire nothing');
  const statuses = [];
  for (let i = 0; i < 12; i += 1) {
    statuses.push((await call({ token: TOKEN }, { shortcut: 'Burst' })).status);
  }
  assert.ok(statuses.includes(429), statuses.join());
});

test('Gladys Plus: a 5xx becomes 424 (the relay takes 200 to 499 only)', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  t.mock.method(world.gladys, 'publishSceneEvent', async () => {
    throw new GladysApiError(503, 'SERVICE_UNAVAILABLE', 'down');
  });
  const ack = await world.fake.webhook(
    'shortcut',
    { method: 'GET', query: { shortcut: 'A', token: TOKEN } },
    { mode: 'sync' },
  );
  assert.equal(ack.data.status, 424);
  assert.equal(JSON.parse(ack.data.body).error, 'gladys_error');
});

test('Gladys Plus refuses everything while the token is not set', async (t) => {
  const world = await createWorld({ config: { token: '' } });
  t.after(() => world.app.stop());
  const ack = await world.fake.webhook(
    'shortcut',
    { method: 'GET', query: { shortcut: 'A', token: '' } },
    { mode: 'sync' },
  );
  assert.equal(ack.data.status, 401);
});

test('the Configuration-screen action simulates a shortcut', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const ack = await world.fake.action('simulate_shortcut', { shortcut: 'Bonsoir', text: 'test' });
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.fr, 'Raccourci « Bonsoir » transmis aux scènes.');
  assert.deepEqual(world.events()[0][1], {
    shortcut: 'Bonsoir',
    sender: 'Gladys',
    text: 'test',
    number: null,
    time: '18:30',
  });
  const failed = await world.fake.action('simulate_shortcut', {});
  assert.equal(failed.success, false);
  assert.equal(failed.error.fr, 'Le paramètre shortcut manque.');
});

test('connection status: token missing or too short, receiver down', async (t) => {
  const world = await createWorld({ config: { token: 'short' } });
  t.after(() => world.app.stop());
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.deepEqual(world.fake.connectionStatus.message, CONNECTION_TEXT.noToken);
  assert.deepEqual(world.link.configs.at(-1), { token: '', language: 'en' });
  await world.fake.configUpdated({ token: TOKEN, language: 'es' });
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.deepEqual(world.link.configs.at(-1), { token: TOKEN, language: 'es' });
  world.link.connected = false;
  await world.hub.onLinkDown({ wasConnected: true, failures: 3, error: { code: 'ECONNREFUSED' } });
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.deepEqual(world.fake.connectionStatus.message, CONNECTION_TEXT.receiverDown);
});

test('a stopped hub answers 503 and releases the waiting shortcuts', async (t) => {
  const world = await createWorld();
  const pending = world.shortcut({ shortcut: 'A', wait: 10 });
  await events(world, 1);
  await world.app.stop();
  assert.equal((await pending).body.answered, false);
  t.after(() => {});
  assert.equal((await world.hub.handle({ shortcut: 'B' }, { maxWait: 0 })).status, 503);
});

test('quiet logs: normal shortcuts write nothing at info', async (t) => {
  const lines = [];
  const original = process.stdout.write.bind(process.stdout);
  const originalErr = process.stderr.write.bind(process.stderr);
  const previous = process.env.LOG_LEVEL;
  const world = await addedWorld();
  t.after(() => world.app.stop());
  process.env.LOG_LEVEL = 'info';
  process.stdout.write = (chunk) => {
    lines.push(String(chunk));
    return true;
  };
  process.stderr.write = process.stdout.write;
  try {
    await world.shortcut('get_simple');
    await world.shortcut('post_form');
    const pending = world.shortcut('post_json_full');
    await events(world, 3);
    await world.fake.sceneAction('answer_shortcut', { text: 'OK' });
    await pending;
    await world.hub.flush();
    await world.fake.widgetGet('shortcuts', { settings: {}, language: 'en' });
  } finally {
    process.stdout.write = original;
    process.stderr.write = originalErr;
    process.env.LOG_LEVEL = previous;
  }
  assert.deepEqual(lines, []);
});

test('a link still connecting is not reported down, a link that gave up is', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const count = () => world.fake.connectionStatuses.length;
  const before = count();
  world.link.connected = false;
  await world.hub.onLinkDown({ wasConnected: false, failures: 1 });
  await world.hub.updateStatus();
  assert.equal(count(), before, 'nothing while connecting');
  await world.hub.onLinkDown({ wasConnected: false, failures: 3 });
  assert.equal(world.fake.connectionStatus.connected, false);
  world.link.connected = true;
  await world.hub.onLinkUp();
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('a cancelled request no longer takes the answer of a scene', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const gone = world.shortcut({ shortcut: 'A', wait: 5 });
  await events(world, 1);
  world.link.emit('cancel', { id: 'request-1' });
  assert.equal((await gone).body.answered, false);
  const live = world.shortcut({ shortcut: 'B', wait: 5 });
  await events(world, 2);
  await world.fake.sceneAction('answer_shortcut', { text: 'For B' });
  assert.equal((await live).body.text, 'For B');
});

test('accents: a decomposed name matches the one typed in the scene editor', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await world.shortcut({ shortcut: 'Tempe\u0301rature' });
  assert.equal(world.events()[0][1].shortcut, 'Température');
});

test('Gladys Plus: out of refusal budget, even the right token gets 429', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const call = async (token) => {
    const ack = await world.fake.webhook(
      'shortcut',
      { method: 'GET', query: { shortcut: 'A', token } },
      { mode: 'sync' },
    );
    return ack.data.status;
  };
  for (let i = 0; i < 6; i += 1) await call(`guess-${i}`);
  assert.equal(await call(TOKEN), 429);
  assert.equal(world.events().length, 0);
});

test('a first start that failed is tried again', async (t) => {
  const { createFakeGladys } = await import('@gladysassistant/integration-sdk/testing');
  const { registerHandlers } = await import('../src/app.js');
  const { FakeLink } = await import('./helpers/world.js');
  const { Store } = await import('../src/store.js');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const fake = createFakeGladys({ config: { token: TOKEN } });
  let calls = 0;
  const getConfig = fake.getConfig.bind(fake);
  fake.getConfig = async () => {
    calls += 1;
    // Call 1 is the resync of the SDK itself, call 2 the start of the hub.
    if (calls === 2) throw new Error('Gladys busy');
    return getConfig();
  };
  const link = new FakeLink();
  const app = registerHandlers(fake, {
    store: new Store(mkdtempSync(`${tmpdir()}/gladys-shortcuts-`)),
    link,
    timers: false,
    retryMs: 20,
  });
  t.after(() => app.stop());
  await fake.connect();
  await app.ready;
  assert.equal(link.connected, false, 'not started');
  for (let i = 0; i < 100 && !link.connected; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(link.connected, true, 'started on the retry');
  assert.equal(calls, 3);
});

test('a link that drops ends the waits of the requests it carried', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const gone = world.shortcut({ shortcut: 'A', wait: 5 });
  await events(world, 1);
  world.link.connected = false;
  await world.hub.onLinkDown({ wasConnected: true, failures: 1 });
  assert.equal((await gone).body.answered, false);
  assert.equal(world.hub.waiting.length, 0);
  // A simulated shortcut (no request id) is not concerned.
  const simulated = world.hub.handle({ shortcut: 'B', wait: 5 }, { maxWait: 5 });
  await events(world, 2);
  await world.hub.onLinkDown({ wasConnected: false, failures: 2 });
  assert.equal(world.hub.waiting.length, 1);
  await world.fake.sceneAction('answer_shortcut', { text: 'OK' });
  assert.equal((await simulated).body.text, 'OK');
});
