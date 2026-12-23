// -----------------------------------------------------------------------------
// A test world: the SDK's fake Gladys, the real wiring (src/app.js), a fake
// link to the receiver driven by the test, a controlled clock, a /data in a
// temporary folder. No timers: the tests call hub.flush() themselves.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { readRequest } from '../../src/request.js';
import { Store } from '../../src/store.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Paris';

export const TOKEN = 'a-long-secret-token';

export const REQUESTS = JSON.parse(
  readFileSync(new URL('../fixtures/shortcuts/requests.json', import.meta.url), 'utf8'),
);

/** A fixture with its token, as `fetch` init and path. */
export function requestOf(name, token = TOKEN) {
  const { method, path, headers = {}, body } = REQUESTS[name];
  const swap = (text) => text?.replaceAll('TOKEN', token);
  return {
    path: swap(path),
    init: {
      method,
      headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, swap(v)])),
      ...(body === undefined ? {} : { body: swap(body) }),
    },
  };
}

/** A fixture -> the fields the receiver forwards (query merged with body). */
export function fieldsOf(name, overrides = {}) {
  const { path, init } = requestOf(name);
  const url = new URL(path, 'http://receiver');
  const { fields } = readRequest({
    query: url.searchParams,
    body: init.body ?? '',
    contentType: init.headers['Content-Type'] ?? '',
    authorization: init.headers.Authorization,
  });
  return { ...fields, ...overrides };
}

// 23/12/2026 18:30 Paris.
export const T0 = Date.parse('2026-12-23T17:30:00Z');

export class FakeLink extends EventEmitter {
  constructor() {
    super();
    this.connected = false;
    this.configs = [];
    this.answers = new Map();
  }

  configure(config) {
    this.configs.push(config);
  }

  start() {
    this.connected = true;
  }

  stop() {
    this.connected = false;
  }

  answer(id, answer) {
    this.answers.set(id, answer);
  }
}

export async function createWorld({ config = {}, devices = [], dataDir, timings } = {}) {
  const clock = { now: T0 };
  const fake = createFakeGladys({
    config: { language: 'en', token: TOKEN, ...config },
    devices,
  });
  const link = new FakeLink();
  const directory = dataDir ?? mkdtempSync(join(tmpdir(), 'gladys-shortcuts-'));
  const app = registerHandlers(fake, {
    store: new Store(directory),
    link,
    timers: false,
    now: () => clock.now,
    timings,
  });
  await fake.connect();
  await app.ready;
  let next = 0;
  const world = {
    fake: fake.fake,
    gladys: fake,
    app,
    hub: app.hub,
    link,
    clock,
    directory,
    /**
     * A shortcut forwarded by the receiver: a fixture name (or fields), with
     * overrides. Resolves with the answer the receiver gets.
     */
    async shortcut(nameOrFields, overrides = {}) {
      const fields =
        typeof nameOrFields === 'string' ? fieldsOf(nameOrFields, overrides) : nameOrFields;
      const id = `request-${(next += 1)}`;
      await world.hub.onLinkRequest({ id, fields, at: clock.now });
      return link.answers.get(id);
    },
    advance(ms) {
      clock.now += ms;
    },
    /** Adds every discovered device to Gladys, as the user would. */
    async addAll() {
      for (const device of fake.fake.discoveredDevices) {
        if (!fake.fake.devices.some((d) => d.external_id === device.external_id)) {
          await fake.fake.deviceCreated(device);
        }
      }
    },
    /** The last published state of a feature key. */
    state(key) {
      const states = fake.fake.states.filter((s) =>
        s.device_feature_external_id.endsWith(`:${key}`),
      );
      const last = states[states.length - 1];
      return last ? (last.text ?? last.state) : undefined;
    },
    /** The scene events fired, as [key, data]. */
    events() {
      return fake.fake.sceneEvents.map((event) => [event.key, event.data]);
    },
  };
  return world;
}
