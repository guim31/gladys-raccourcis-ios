// -----------------------------------------------------------------------------
// The receiver with real sockets on the loopback interface: the requests of
// the Shortcuts app in their formats (GET, JSON, form, bearer), wrong and
// missing tokens, bursts, oversized requests, and the private link
// (src/link.js) that carries the shortcuts to the main container and its
// answers back to the phone.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { ReceiverLink } from '../src/link.js';
import { Receiver } from '../src/receiver.js';
import {
  parseNumber,
  parseShortcut,
  RateLimiter,
  readRequest,
  sameToken,
  tokensOf,
  validToken,
} from '../src/request.js';
import { requestOf, TOKEN } from './helpers/world.js';

process.env.LOG_LEVEL ??= 'silent';

/**
 * A receiver and a link; `answer(item)` plays the main container (default:
 * echoes the fields).
 */
async function setup(t, { answer, ...options } = {}) {
  const receiver = new Receiver({ httpPort: 0, linkPort: 0, host: '127.0.0.1', ...options });
  await receiver.start();
  const link = new ReceiverLink({ host: '127.0.0.1', port: receiver.linkPort, minDelayMs: 20 });
  const requests = [];
  link.on('request', async (item) => {
    requests.push(item);
    const reply = answer ? await answer(item) : { status: 200, body: { ok: true, ...item.fields } };
    if (reply) link.answer(item.id, reply);
  });
  t.after(async () => {
    link.stop();
    await receiver.stop();
  });
  const base = `http://127.0.0.1:${receiver.httpPort}`;
  const request = async (path, init) => {
    const res = await fetch(`${base}${path}`, init);
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, type: res.headers.get('content-type'), body };
  };
  const fixture = (name, token) => {
    const { path, init } = requestOf(name, token);
    return request(path, init);
  };
  const connect = async (token = TOKEN, language = 'en') => {
    link.configure({ token, language });
    const up = once(link, 'up');
    link.start();
    await up;
    for (let i = 0; i < 50 && receiver.token === null; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  return { receiver, link, requests, request, fixture, connect };
}

test('token: query, body or bearer, compared in constant time', () => {
  assert.deepEqual(tokensOf({ query: new URLSearchParams('token=abc') }), ['abc']);
  assert.deepEqual(tokensOf({ body: { token: 'abc' } }), ['abc']);
  assert.deepEqual(tokensOf({ authorization: 'Bearer abc' }), ['abc']);
  assert.deepEqual(tokensOf({ authorization: 'Basic abc' }), []);
  assert.equal(sameToken('abc', 'abc'), true);
  assert.equal(sameToken('abd', 'abc'), false);
  assert.equal(sameToken('', ''), false, 'an empty token never matches');
  assert.equal(validToken(['abc', 'abc'], 'abc'), true, 'the same value twice is one token');
  assert.equal(validToken(['nope', 'abc'], 'abc'), false, 'one guess per request');
  assert.equal(validToken([], 'abc'), false);
});

test('parameters: query and body merged, the token never forwarded', () => {
  const { fields, tokens } = readRequest({
    query: new URLSearchParams('shortcut=Q&token=t1&text=from-query'),
    body: '{"text":"from-body","token":"t2","nested":{"a":1},"number":3}',
    contentType: 'application/json',
  });
  assert.deepEqual(fields, { shortcut: 'Q', text: 'from-body', number: 3 });
  assert.deepEqual(tokens, ['t1', 't2']);
  // A Gladys Plus query object.
  assert.deepEqual(readRequest({ query: { shortcut: ['A', 'B'], token: 'x' }, body: {} }).fields, {
    shortcut: 'B',
  });
});

test('numbers: dot or comma, empty is none, garbage is an error', () => {
  assert.equal(parseNumber('21,5'), 21.5);
  assert.equal(parseNumber(' -3 '), -3);
  assert.equal(parseNumber(4), 4);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber(undefined), null);
  assert.ok(Number.isNaN(parseNumber('1e999')));
  assert.ok(Number.isNaN(parseNumber('12 apples')));
  assert.equal(parseShortcut({ shortcut: 'A', wait: 60 }).shortcut.wait, 25, 'capped');
  assert.equal(parseShortcut({ shortcut: 'A', wait: 60 }, { maxWait: 4 }).shortcut.wait, 4);
  assert.equal(
    parseShortcut({ shortcut: ' Bonne\tnuit \n' }).shortcut.name,
    'Bonne nuit',
    'one line',
  );
  assert.equal(parseShortcut({ shortcut: 'A', text: 'a\n\n\n\nb' }).shortcut.text, 'a\n\nb');
});

test('rate limiter: per key and in all', () => {
  let now = 0;
  const limiter = new RateLimiter({ perKey: 1, burst: 2, total: 3, now: () => now });
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('a'), true);
  assert.equal(limiter.allow('a'), false, 'burst of a spent');
  assert.equal(limiter.allow('b'), true);
  assert.equal(limiter.allow('c'), false, 'total spent');
  now += 1000;
  assert.equal(limiter.allow('a'), true);
});

test('before the main container: 503, nothing forwarded', async (t) => {
  const { fixture, requests } = await setup(t);
  const res = await fixture('get_simple');
  assert.equal(res.status, 503);
  assert.match(res.type, /application\/json/);
  assert.equal(res.body.error, 'not_ready');
  assert.equal(requests.length, 0);
});

test('the four request formats reach the main container, the answer reaches the phone', async (t) => {
  const { fixture, connect, requests } = await setup(t);
  await connect();
  const get = await fixture('get_simple');
  assert.equal(get.status, 200);
  assert.deepEqual(get.body, { ok: true, shortcut: 'Bonsoir' });
  const json = await fixture('post_json_full');
  assert.equal(json.body.shortcut, 'Température');
  assert.equal(json.body.number, 21.5);
  assert.equal(json.body.wait, 5);
  const inBody = await fixture('post_json_token_in_body');
  assert.equal(inBody.status, 200);
  const form = await fixture('post_form');
  assert.equal(form.status, 200);
  assert.equal(form.body.number, '12,5', 'parsed by the main container');
  assert.equal(requests.length, 4);
  for (const item of requests) {
    assert.ok(!JSON.stringify(item).includes(TOKEN), 'the token is never forwarded');
  }
});

test('wrong or missing token: 401 in the language of the configuration, never forwarded', async (t) => {
  const { request, fixture, connect, requests, receiver } = await setup(t);
  await connect(TOKEN, 'fr');
  const wrong = await fixture('get_simple', 'not-the-token');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, {
    ok: false,
    error: 'unauthorized',
    text: 'Jeton absent ou incorrect.',
  });
  assert.equal((await request('/shortcut?shortcut=A')).status, 401);
  assert.equal(
    (await request('/shortcut?shortcut=A', { headers: { Authorization: 'Bearer nope' } })).status,
    401,
  );
  assert.equal(requests.length, 0);
  assert.equal(receiver.stats.unauthorized, 3);
});

test('a token not configured refuses everything', async (t) => {
  const { request, connect, requests } = await setup(t);
  await connect('');
  assert.equal((await request('/shortcut?shortcut=A&token=')).status, 401);
  assert.equal(requests.length, 0);
});

test('burst: 429 beyond the budget, refusals on their own budget', async (t) => {
  const { request, connect, requests } = await setup(t);
  await connect();
  const statuses = [];
  for (let i = 0; i < 13; i += 1) {
    statuses.push((await request(`/shortcut?shortcut=B${i}&token=${TOKEN}`)).status);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(200));
  assert.ok(statuses.slice(10).includes(429), statuses.join());
  assert.equal(requests.length, statuses.filter((status) => status === 200).length);
  // Wrong tokens: 401 five times, then 429; they never ate the real budget.
  const refused = [];
  for (let i = 0; i < 7; i += 1) {
    refused.push((await request('/shortcut?shortcut=X&token=wrong-token-123')).status);
  }
  assert.deepEqual(refused.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.ok(refused.slice(5).every((status) => status === 429));
});

test('method, size and URL limits', async (t) => {
  const { request, connect, requests } = await setup(t);
  await connect();
  assert.equal((await request(`/shortcut?token=${TOKEN}`, { method: 'PUT' })).status, 405);
  const big = await request(`/shortcut?token=${TOKEN}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shortcut: 'A', text: 'x'.repeat(20_000) }),
  });
  assert.equal(big.status, 413);
  assert.equal((await request(`/shortcut?shortcut=${'x'.repeat(5000)}`)).status, 414);
  assert.equal(requests.length, 0);
});

test('the main container answering late: 504; the link lost: 503', async (t) => {
  const { request, connect } = await setup(t, { answer: () => null, answerTimeoutMs: 100 });
  await connect();
  const res = await request(`/shortcut?shortcut=A&token=${TOKEN}`);
  assert.equal(res.status, 504);
  assert.equal(res.body.error, 'timeout');
});

test('the link lost while a shortcut waits: 503 at once', async (t) => {
  let link;
  const { request, connect, ...rest } = await setup(t, {
    answer: () => {
      link.stop();
      return null;
    },
  });
  link = rest.link;
  await connect();
  const res = await request(`/shortcut?shortcut=A&token=${TOKEN}`);
  assert.equal(res.status, 503);
});

test('a phone that gives up frees its slot', async (t) => {
  const { receiver, connect, ...rest } = await setup(t, { answer: () => null });
  await connect();
  const controller = new AbortController();
  const pending = fetch(
    `http://127.0.0.1:${receiver.httpPort}/shortcut?shortcut=A&token=${TOKEN}`,
    {
      signal: controller.signal,
    },
  ).catch(() => 'aborted');
  for (let i = 0; i < 100 && rest.requests.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  controller.abort();
  assert.equal(await pending, 'aborted');
  for (let i = 0; i < 100 && receiver.inFlight.size > 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(receiver.inFlight.size, 0);
});

test('the link sends the configuration again after a reconnection', async (t) => {
  const { receiver, connect, link } = await setup(t);
  await connect();
  receiver.link.destroy();
  await once(link, 'up');
  for (let i = 0; i < 50 && !receiver.link; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(receiver.token, TOKEN);
});

test('out of refusal budget, even the right token gets 429: guessing stays slow', async (t) => {
  const { request, connect, requests } = await setup(t);
  await connect();
  for (let i = 0; i < 6; i += 1) await request(`/shortcut?shortcut=X&token=guess-number-${i}`);
  const right = await request(`/shortcut?shortcut=A&token=${TOKEN}`);
  assert.equal(right.status, 429);
  assert.equal(requests.length, 0);
});

test('several different tokens in one request are refused', async (t) => {
  const { request, connect, requests } = await setup(t);
  await connect();
  const res = await request(`/shortcut?shortcut=A&token=wrong-1&token=${TOKEN}`);
  assert.equal(res.status, 401);
  const same = await request(`/shortcut?shortcut=A&token=${TOKEN}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  assert.equal(same.status, 200, 'the same token twice is fine');
  assert.equal(requests.length, 1);
});

test('a phone that gives up is cancelled on the main container side', async (t) => {
  const { receiver, connect, link, requests } = await setup(t, { answer: () => null });
  const cancelled = [];
  link.on('cancel', (item) => cancelled.push(item.id));
  await connect();
  const controller = new AbortController();
  const pending = fetch(
    `http://127.0.0.1:${receiver.httpPort}/shortcut?shortcut=A&token=${TOKEN}`,
    {
      signal: controller.signal,
    },
  ).catch(() => 'aborted');
  for (let i = 0; i < 100 && requests.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  controller.abort();
  await pending;
  for (let i = 0; i < 100 && cancelled.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.deepEqual(cancelled, [requests[0].id]);
});

test('a link replaced by a new one: its waiting requests get 503 at once', async (t) => {
  const { receiver, request, connect } = await setup(t, { answer: () => null });
  await connect();
  const pending = request(`/shortcut?shortcut=A&token=${TOKEN}`);
  for (let i = 0; i < 100 && receiver.inFlight.size === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const other = new ReceiverLink({ host: '127.0.0.1', port: receiver.linkPort });
  t.after(() => other.stop());
  other.start();
  const res = await pending;
  assert.equal(res.status, 503);
});

test('wrong tokens from other addresses never lock out a phone', async () => {
  let now = 0;
  const { Receiver: R } = await import('../src/receiver.js');
  const receiver = new R({ now: () => now });
  for (let i = 0; i < 50; i += 1) receiver.refusals.allow(`198.51.100.${i}`);
  assert.equal(receiver.refusals.peek('192.0.2.10'), true, 'a clean address still passes');
  for (let i = 0; i < 5; i += 1) receiver.refusals.allow('192.0.2.10');
  assert.equal(receiver.refusals.peek('192.0.2.10'), false);
  now += 1000;
  assert.equal(receiver.refusals.peek('192.0.2.10'), true, 'one more try a second later');
});
