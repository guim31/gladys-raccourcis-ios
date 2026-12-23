// -----------------------------------------------------------------------------
// The hub: the shortcuts received, the scene events, the answers to the
// shortcuts, the device states, the link to the receiver sub-container and the
// connection status.
//
// Two ways in, the same handling (`handle`):
// - the local receiver (src/receiver.js, published port), which checks the
//   token and the rate, and forwards the request over the private link;
// - the Gladys Plus webhook `shortcut` (manifest `webhooks`, mode sync), for a
//   phone away from home: the public URL built by Gladys holds the Open API
//   key, and the token of the integration is required on top of it.
//
// A shortcut fires the scene trigger `shortcut_received`. With `wait`, the
// request stays open until a scene answers it with the action "Answer the
// shortcut" (or the wait ends): the answer is the `text` of the JSON returned
// to the phone, which the shortcut can show or have Siri say. The waiting
// request is registered before the scene event is fired, so an answer given
// at once is never missed.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { buildDevice, buildStates, deviceIds } from './devices.js';
import { ProblemLog } from './problems.js';
import {
  MAX_SENDER,
  MAX_SHORTCUT,
  MAX_TEXT,
  MAX_WAIT_PLUS_S,
  MAX_WAIT_S,
  parseShortcut,
  RateLimiter,
  readRequest,
  validToken,
} from './request.js';
import {
  ACTION_DONE,
  ACTION_ERRORS,
  ANSWERS,
  CONNECTION_TEXT,
  errorAnswer,
  fill,
  formatTime,
  pick,
} from './texts.js';

const logger = createLogger({ name: 'shortcuts' });

export const RECEIVER_CONTAINER = 'receiver';
export const WIDGET_KEY = 'shortcuts';
export const WEBHOOK_KEY = 'shortcut';
export const TRIGGERS = ['shortcut_received'];
export const MAX_HISTORY = 20;
export const MAX_WAITING = 10;

const HEARTBEAT_MS = 12 * 60 * 60 * 1000;

export const DEFAULT_TIMINGS = {
  heartbeatCheckMs: 30 * 60 * 1000,
  restartAfterFailures: 3,
  restartIntervalMs: 5 * 60 * 1000,
};

/** An error whose message is the multi-language object (shown red by Gladys). */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export class ShortcutsHub {
  constructor({ gladys, store, link, timers = true, timings, now = () => Date.now() }) {
    this.gladys = gladys;
    this.store = store;
    this.link = link;
    this.timers = timers;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.problems = new ProblemLog(logger);
    /** @type {{ name: string, text: string, number: number|null, sender: string, at: number, answered: boolean }[]} newest first */
    this.history = [];
    this.lastText = '';
    /** @type {{ name: string, resolve: (text: string) => void }[]} oldest first */
    this.waiting = [];
    // Gladys Plus requests all come from the gateway: one budget for all, and
    // a smaller one for the refused ones.
    this.plusLimiter = new RateLimiter({ perKey: 2, burst: 10, total: 10, now });
    this.plusRefusals = new RateLimiter({ perKey: 1, burst: 5, total: 5, now });
    this.config = null;
    this.status = null;
    this.restartAt = -Infinity;
    // The receiver counts as down only after a few failed connections: at
    // start, the link is still connecting.
    this.linkDown = false;
    this.stopped = false;
    this.queue = Promise.resolve();
    this.intervals = [];
  }

  // --- lifecycle --------------------------------------------------------------

  async start(config) {
    this.config = config;
    this.#restore(await this.store.load());
    this.link.on('request', (item) => {
      this.onLinkRequest(item).catch((err) => logger.error('Shortcut failed', err));
    });
    this.link.on('cancel', ({ id }) => this.cancel(id));
    this.link.on('stats', (stats) => this.handleStats(stats));
    this.link.on('up', () => this.onLinkUp());
    this.link.on('down', (info) => this.onLinkDown(info));
    this.#configureLink();
    this.link.start();
    if (this.timers) {
      const timer = setInterval(() => this.flush().catch(() => {}), this.timings.heartbeatCheckMs);
      timer.unref?.();
      this.intervals.push(timer);
    }
    await this.publishDevices();
    await this.updateStatus();
    // The restored states again (Gladys may have restarted too).
    await this.flush();
    logger.info('iOS Shortcuts integration started');
  }

  /** Gladys restarted: send again what it may have lost. */
  async resync(config) {
    this.config = config;
    this.#configureLink();
    this.gladys.forgetPublishedStates?.();
    await this.publishDevices();
    this.status = null;
    await this.updateStatus();
    await this.flush();
  }

  async reconfigure(config) {
    this.config = config;
    this.#configureLink();
    await this.publishDevices();
    await this.updateStatus();
  }

  async stop() {
    this.stopped = true;
    for (const timer of this.intervals) clearInterval(timer);
    // The shortcuts still waiting get the default answer now.
    for (const waiter of this.waiting.splice(0)) waiter.resolve(null);
    this.link.stop();
    await this.queue;
    await this.store.flush();
  }

  #configureLink() {
    this.link.configure({
      token: this.config.tokenValid ? this.config.token : '',
      language: this.#lang,
    });
  }

  get #lang() {
    return this.config?.language ?? 'fr';
  }

  // --- shortcuts --------------------------------------------------------------

  /** A request forwarded by the receiver (token and rate already checked). */
  async onLinkRequest({ id, fields, at }) {
    const when = Math.min(Number(at) || this.now(), this.now());
    const answer = await this.handle(fields ?? {}, { maxWait: MAX_WAIT_S, at: when, id });
    this.link.answer(id, answer);
  }

  /** The Gladys Plus webhook (sync): the same JSON answer as the receiver. */
  async handleWebhook({ query, body, contentType } = {}) {
    // Gladys Plus relays a status of 200 to 499 only: a 5xx (Gladys refusing
    // the event, stopping) becomes 424 Failed Dependency.
    const json = ({ status, body: answer }) => ({
      status: status > 499 ? 424 : status,
      contentType: 'application/json',
      body: JSON.stringify(answer),
    });
    const { fields, tokens } = readRequest({ query, body, contentType });
    const expected = this.config?.tokenValid ? this.config.token : '';
    // Out of refusal budget: not even compared (see src/receiver.js).
    if (!this.plusRefusals.peek('plus')) {
      return json(errorAnswer('rate_limited', this.#lang));
    }
    if (!validToken(tokens, expected)) {
      this.plusRefusals.allow('plus');
      this.problems.fail('unauthorized', 'Requests refused: wrong or missing token');
      return json(errorAnswer('unauthorized', this.#lang));
    }
    if (!this.plusLimiter.allow('plus')) {
      this.problems.fail('limited', 'Too many shortcuts: requests refused (HTTP 429)');
      return json(errorAnswer('rate_limited', this.#lang));
    }
    return json(await this.handle(fields, { maxWait: MAX_WAIT_PLUS_S }));
  }

  /** Action `simulate_shortcut` of the Configuration screen: tests the scenes. */
  async simulate(fields = {}) {
    const answer = await this.handle(
      { shortcut: fields.shortcut, text: fields.text, sender: 'Gladys' },
      { maxWait: 0 },
    );
    if (!answer.body.ok) {
      throw new ActionFailure(ANSWERS[answer.body.error] ?? ANSWERS.gladys_error);
    }
    logger.info(`Shortcut "${answer.body.shortcut}" simulated from the configuration`);
    return fill(ACTION_DONE.simulated, answer.body.shortcut);
  }

  /**
   * One shortcut, whichever way it came.
   * @returns {Promise<{ status: number, body: object }>}
   */
  async handle(fields, { maxWait, at = this.now(), id = null }) {
    // The wait counts from here: through Gladys Plus the core gives 5 s in all.
    const started = this.now();
    const language = this.#lang;
    if (this.stopped) return errorAnswer('not_ready', language);
    const { shortcut, error } = parseShortcut(fields, { maxWait });
    if (error) {
      logger.debug(`Shortcut refused (${error})`);
      return errorAnswer(error, language);
    }
    if (shortcut.wait > 0 && this.waiting.length >= MAX_WAITING) {
      return errorAnswer('busy', language);
    }
    const entry = {
      name: shortcut.name,
      text: shortcut.text,
      number: shortcut.number,
      sender: shortcut.sender,
      at,
      answered: false,
    };
    logger.debug(`Shortcut "${entry.name}" received (wait ${shortcut.wait} s)`);

    // Registered before the event: a scene may answer before it returns.
    let waiter = null;
    let answered = null;
    if (shortcut.wait > 0) {
      answered = new Promise((resolve) => {
        waiter = { name: entry.name, id, resolve };
      });
      this.waiting.push(waiter);
    }

    this.#record(entry);
    // States first: a scene started by the event reads the new ones.
    await this.flush();
    try {
      await this.gladys.publishSceneEvent('shortcut_received', {
        shortcut: entry.name,
        sender: entry.sender,
        text: entry.text,
        number: entry.number,
        time: formatTime(at, language, this.now()),
      });
      this.problems.recover('scene', 'Scene events accepted by Gladys again');
    } catch (err) {
      this.problems.fail('scene', `Scene event refused by Gladys: ${err.message}`);
      this.#unwait(waiter);
      return errorAnswer('gladys_error', language);
    }
    this.refreshWidget();

    let text = null;
    if (waiter) {
      let timer;
      const timeout = new Promise((resolve) => {
        // Not unref'd: a phone is waiting, the process stays up for it (25 s at most).
        const left = Math.max(0, shortcut.wait * 1000 - (this.now() - started));
        timer = setTimeout(() => resolve(null), left);
      });
      text = await Promise.race([answered, timeout]);
      clearTimeout(timer);
      this.#unwait(waiter);
    }
    if (text !== null) {
      entry.answered = true;
      this.#save();
    }
    return {
      status: 200,
      body: {
        ok: true,
        shortcut: entry.name,
        text: text ?? pick(ANSWERS.sent, language),
        answered: text !== null,
      },
    };
  }

  /** The phone gave up (receiver): its shortcut no longer waits for an answer. */
  cancel(id) {
    const waiter = this.waiting.find((item) => item.id === id);
    if (!waiter) return;
    this.#unwait(waiter);
    waiter.resolve(null);
  }

  #unwait(waiter) {
    const index = this.waiting.indexOf(waiter);
    if (index >= 0) this.waiting.splice(index, 1);
  }

  /**
   * Scene action `answer_shortcut`: the oldest shortcut still waiting (of the
   * given name, if any) gets `text` as its answer.
   */
  answer({ text, shortcut } = {}) {
    const answer = typeof text === 'string' ? text.trim().slice(0, MAX_TEXT) : '';
    if (!answer) throw new ActionFailure(ACTION_ERRORS.empty_reply);
    const name = typeof shortcut === 'string' ? shortcut.trim() : '';
    const waiter = this.waiting.find((item) => !name || item.name === name);
    if (!waiter) throw new ActionFailure(ACTION_ERRORS.nothing_waiting);
    this.#unwait(waiter);
    waiter.resolve(answer);
    logger.debug(`Shortcut "${waiter.name}" answered by a scene`);
    return {};
  }

  #record(entry) {
    this.history.unshift(entry);
    this.history.length = Math.min(this.history.length, MAX_HISTORY);
    if (entry.text) this.lastText = entry.text;
    this.#save();
  }

  // --- states -----------------------------------------------------------------

  /** The states of the device, if it was added to Gladys (deduplicated by the SDK). */
  flush() {
    return this.#serialized(async () => {
      const ids = deviceIds(this.gladys);
      if (!(this.gladys.devices ?? []).some((device) => device.external_id === ids.device)) {
        return;
      }
      const states = buildStates(this.gladys, {
        last: this.history[0] ?? null,
        lastText: this.lastText,
      });
      if (!states.length) return;
      try {
        await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
        this.problems.recover('states', 'States accepted by Gladys again');
      } catch (err) {
        this.problems.fail('states', `States refused by Gladys: ${err.message}`);
      }
    });
  }

  /** The device just added (or updated) in Gladys: every state, at once. */
  async onDeviceCreated(device) {
    if (device?.external_id === deviceIds(this.gladys).device) {
      this.gladys.forgetPublishedStates?.();
      await this.flush();
    }
  }

  async publishDevices() {
    try {
      await this.gladys.publishDiscoveredDevices([
        buildDevice(this.gladys, { language: this.#lang }),
      ]);
      this.problems.recover('discovery');
    } catch (err) {
      this.problems.fail('discovery', `Discovered device refused by Gladys: ${err.message}`);
    }
  }

  // --- receiver link and status ----------------------------------------------------

  async onLinkUp() {
    this.problems.recover('link', 'Receiver reachable again');
    this.linkDown = false;
    await this.updateStatus();
  }

  async onLinkDown({ wasConnected, failures, error }) {
    // The receiver answered 503 to the requests the link carried: their waits
    // are over (a scene answer must not go to them).
    for (const waiter of this.waiting.filter((item) => item.id !== null)) {
      this.cancel(waiter.id);
    }
    const reason = error?.code ?? error?.message ?? 'closed';
    if (wasConnected) {
      this.problems.fail('link', `Lost the link to the receiver (${reason})`);
    } else {
      logger.debug(`Receiver not reachable (${reason}), attempt ${failures}`);
    }
    if (failures < this.timings.restartAfterFailures) return;
    this.problems.fail('link', 'The receiver does not answer');
    this.linkDown = true;
    await this.updateStatus();
    const now = this.now();
    if (now - this.restartAt < this.timings.restartIntervalMs) return;
    this.restartAt = now;
    try {
      await this.gladys.startContainer(RECEIVER_CONTAINER);
      logger.info('Receiver container started again');
    } catch (err) {
      logger.warn(`Cannot start the receiver container: ${err.message}`);
    }
  }

  handleStats({ unauthorized = 0, limited = 0, malformed = 0 }) {
    if (unauthorized) {
      this.problems.fail('unauthorized', 'Requests refused: wrong or missing token');
    } else {
      this.problems.recover('unauthorized');
    }
    if (limited) {
      this.problems.fail('limited', 'Too many shortcuts: requests refused (HTTP 429)');
    } else {
      this.problems.recover('limited');
    }
    if (malformed) logger.debug(`${malformed} malformed request(s) refused`);
  }

  async updateStatus() {
    let connected = this.link.connected;
    let message;
    if (!this.config.tokenValid) {
      connected = false;
      message = CONNECTION_TEXT.noToken;
    } else if (!connected) {
      // Still connecting: the next `up` or `down` of the link says.
      if (!this.linkDown) return;
      message = CONNECTION_TEXT.receiverDown;
    }
    const key = JSON.stringify([connected, message && pick(message, 'en')]);
    if (key === this.status) return;
    try {
      await this.gladys.setConnectionStatus(connected, message);
      this.status = key;
      this.problems.recover('status');
    } catch (err) {
      this.problems.fail('status', `Connection status refused: ${err.message}`);
    }
  }

  refreshWidget() {
    Promise.resolve(this.gladys.requestWidgetRefresh(WIDGET_KEY)).catch(() => {});
  }

  // --- persistence ----------------------------------------------------------------

  #restore(saved) {
    const str = (value, max) => (typeof value === 'string' && value.length <= max ? value : null);
    const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    for (const item of Array.isArray(saved.history) ? saved.history.slice(0, MAX_HISTORY) : []) {
      const name = str(item?.name, MAX_SHORTCUT);
      const at = number(item?.at);
      if (!name || at === null) continue;
      this.history.push({
        name,
        text: str(item.text, MAX_TEXT) ?? '',
        number: number(item.number),
        sender: str(item.sender, MAX_SENDER) ?? '',
        at,
        answered: item.answered === true,
      });
    }
    this.lastText = str(saved.lastText, MAX_TEXT) ?? '';
  }

  #save() {
    this.store.save({ version: 1, history: this.history, lastText: this.lastText });
  }

  /** Runs fn after the previous publications: states stay in order. */
  #serialized(fn) {
    const run = this.queue.then(() => (this.stopped ? undefined : fn()));
    this.queue = run.catch((err) => logger.error('States update failed', err));
    return run;
  }
}
