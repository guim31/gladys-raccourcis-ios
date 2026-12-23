// -----------------------------------------------------------------------------
// The receiver, run in the `receiver` sub-container (src/receiver-main.js):
// the only container of the integration with a published port (Gladys picks
// the host port). It answers the "Get Contents of URL" action of the iOS
// Shortcuts app and hands each shortcut to the main container over a private
// link, then returns the answer of the main container to the phone:
//
//   HTTP_PORT (8650, published)  GET or POST, any path, JSON answer
//   LINK_PORT (8651, private)    main container <-> receiver, one JSON per line:
//     main -> receiver  { type: 'config', token, language }
//                       { type: 'answer', id, status, body }
//     receiver -> main  { type: 'request', id, fields, at }
//                       { type: 'cancel', id } (the phone gave up)
//                       { type: 'stats', unauthorized, limited, malformed }
//
// The token travels in a `token` parameter (query or body) or as a bearer
// (`Authorization: Bearer <token>`); every candidate is compared in constant
// time; several different candidates are refused. A request without the right
// one gets a 401 and is never forwarded, and a sender out of refusal budget
// gets a 429 before any comparison.
// Before the main container has sent the configuration, or while the link is
// down, every request gets a 503: a shortcut must not run its scenes minutes
// later, so nothing is buffered.
//
// Limits: GET and POST only, URL ≤ 4 KB, body ≤ 16 KB, 50 fields, 32
// connections (8 per IP, idle keep-alive 5 s). Refused requests have their own
// small budget (1/s per IP, burst 5, 10/s in all), apart from the one of the
// real shortcuts (2/s per IP, burst 10, 10/s in all). Only the per-IP part of
// the refusal budget gates the token comparison: wrong tokens from other
// addresses never lock out a phone (behind a reverse proxy, every phone shares
// the address of the proxy, hence one budget). An answer the
// main container does not give within the longest wait + 5 s is a 504.
// (Adapted from guim31/gladys-geofency.)
//
// The private link port is reachable only on the private network of the
// integration (its own containers); one link at a time, the newest wins.
// -----------------------------------------------------------------------------

import http from 'node:http';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { MAX_WAIT_S, RateLimiter, readRequest, validToken } from './request.js';
import { errorAnswer } from './texts.js';

const logger = createLogger({ name: 'shortcuts-receiver' });

export const HTTP_PORT = 8650;
export const LINK_PORT = 8651;

const MAX_URL = 4 * 1024;
const MAX_BODY = 16 * 1024;
const MAX_CONNECTIONS = 32;
const MAX_CONNECTIONS_PER_IP = 8;
const MAX_IN_FLIGHT = 32;
const LINK_HIGH_WATER = 1024 * 1024;
const STATS_MS = 10_000;
const MAX_LINE = 64 * 1024;

export class Receiver {
  constructor({
    httpPort = HTTP_PORT,
    linkPort = LINK_PORT,
    host = '0.0.0.0',
    answerTimeoutMs = (MAX_WAIT_S + 5) * 1000,
    limiter,
    now = () => Date.now(),
  } = {}) {
    this.options = { httpPort, linkPort, host };
    this.answerTimeoutMs = answerTimeoutMs;
    this.now = now;
    this.limiter = limiter ?? new RateLimiter({ perKey: 2, burst: 10, total: 10, now });
    this.refusals = new RateLimiter({ perKey: 1, burst: 5, total: 10, now });
    this.connectionsByIp = new Map();
    this.token = null;
    this.language = 'fr';
    this.link = null;
    /** @type {Map<string, { res: http.ServerResponse, timer: NodeJS.Timeout }>} */
    this.inFlight = new Map();
    this.resetStats();
  }

  resetStats() {
    this.stats = { unauthorized: 0, limited: 0, malformed: 0 };
  }

  async start() {
    const { httpPort, linkPort, host } = this.options;
    this.http = http.createServer(
      { maxHeaderSize: MAX_URL + 4096, requestTimeout: 15_000, headersTimeout: 10_000 },
      (req, res) => this.handle(req, res),
    );
    this.http.maxConnections = MAX_CONNECTIONS;
    this.http.keepAliveTimeout = 5_000;
    this.http.on('connection', (socket) => {
      const ip = socket.remoteAddress ?? '';
      const count = (this.connectionsByIp.get(ip) ?? 0) + 1;
      if (count > MAX_CONNECTIONS_PER_IP) {
        socket.destroy();
        return;
      }
      this.connectionsByIp.set(ip, count);
      socket.once('close', () => {
        const left = (this.connectionsByIp.get(ip) ?? 1) - 1;
        if (left > 0) this.connectionsByIp.set(ip, left);
        else this.connectionsByIp.delete(ip);
      });
    });
    this.http.on('clientError', (err, socket) => {
      if (socket.writable) {
        socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      } else {
        socket.destroy();
      }
    });
    await listen(this.http, httpPort, host);
    this.linkServer = net.createServer((socket) => this.acceptLink(socket));
    await listen(this.linkServer, linkPort, host);
    for (const server of [this.http, this.linkServer]) {
      server.on('error', (err) => logger.error(`Server error: ${err.message}`));
    }
    this.statsTimer = setInterval(() => this.sendStats(), STATS_MS);
    this.statsTimer.unref();
    logger.info(`Listening for iOS shortcuts on HTTP port ${this.httpPort}`);
  }

  get httpPort() {
    return this.http.address().port;
  }

  get linkPort() {
    return this.linkServer.address().port;
  }

  async stop() {
    clearInterval(this.statsTimer);
    for (const id of [...this.inFlight.keys()]) {
      this.settle(id, errorAnswer('not_ready', this.language));
    }
    this.link?.destroy();
    this.http?.closeAllConnections?.();
    await Promise.all([
      new Promise((resolve) => (this.http ? this.http.close(() => resolve()) : resolve())),
      new Promise((resolve) =>
        this.linkServer ? this.linkServer.close(() => resolve()) : resolve(),
      ),
    ]);
  }

  reply(res, { status, body }) {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(body));
  }

  handle(req, res) {
    const ip = req.socket.remoteAddress ?? '';
    // A refusal spends the refusal budget, never the one of the shortcuts.
    const refuse = (code, stat = 'malformed', status) => {
      this.stats[stat] += 1;
      req.resume();
      if (!this.refusals.allow(ip)) {
        this.reply(res, errorAnswer('rate_limited', this.language));
        return;
      }
      const answer = errorAnswer(code, this.language);
      this.reply(res, status ? { ...answer, status } : answer);
    };
    if (req.method !== 'GET' && req.method !== 'POST') {
      refuse('bad_request', 'malformed', 405);
      return;
    }
    if ((req.url ?? '').length > MAX_URL) {
      refuse('bad_request', 'malformed', 414);
      return;
    }
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://receiver');
    } catch {
      refuse('bad_request');
      return;
    }
    if (this.token === null || !this.link) {
      refuse('not_ready');
      return;
    }
    if (Number(req.headers['content-length']) > MAX_BODY) {
      refuse('bad_request', 'malformed', 413);
      return;
    }
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', () => {});
    req.on('end', () => {
      if (tooLarge) {
        refuse('bad_request', 'malformed', 413);
        return;
      }
      const { fields, tokens } = readRequest({
        query: url.searchParams,
        body: Buffer.concat(chunks),
        contentType: req.headers['content-type'] ?? '',
        authorization: req.headers.authorization,
      });
      // A sender out of its own refusal budget is not even compared: guessing the
      // token stays at the pace of the refusals, the right one included.
      if (!this.refusals.peek(ip)) {
        // Counted as refused, not as "too many shortcuts": they are guesses.
        this.stats.unauthorized += 1;
        this.reply(res, errorAnswer('rate_limited', this.language));
        return;
      }
      if (!validToken(tokens, this.token ?? '')) {
        refuse('unauthorized', 'unauthorized');
        return;
      }
      if (!this.limiter.allow(ip)) {
        this.stats.limited += 1;
        this.reply(res, errorAnswer('rate_limited', this.language));
        return;
      }
      this.forward(fields, res);
    });
  }

  /** Hands the shortcut to the main container; its answer goes back to `res`. */
  forward(fields, res) {
    const link = this.link;
    if (!link || link.destroyed || link.writableLength > LINK_HIGH_WATER) {
      this.reply(res, errorAnswer('not_ready', this.language));
      return;
    }
    if (this.inFlight.size >= MAX_IN_FLIGHT) {
      this.reply(res, errorAnswer('busy', this.language));
      return;
    }
    const id = randomUUID();
    const timer = setTimeout(
      () => this.settle(id, errorAnswer('timeout', this.language)),
      this.answerTimeoutMs,
    );
    timer.unref?.();
    this.inFlight.set(id, { res, timer });
    // The phone gave up: nothing to answer any more (the scenes still run),
    // and a scene answer must go to a shortcut still waiting.
    res.once('close', () => {
      const entry = this.inFlight.get(id);
      if (entry?.res === res) {
        clearTimeout(entry.timer);
        this.inFlight.delete(id);
        if (this.link && !this.link.destroyed) {
          this.link.write(`${JSON.stringify({ type: 'cancel', id })}\n`);
        }
      }
    });
    link.write(`${JSON.stringify({ type: 'request', id, fields, at: this.now() })}\n`);
  }

  settle(id, answer) {
    const entry = this.inFlight.get(id);
    if (!entry) return;
    this.inFlight.delete(id);
    clearTimeout(entry.timer);
    this.reply(entry.res, answer);
  }

  acceptLink(socket) {
    // One main container: a new link replaces the previous one, and the
    // requests the old one carried will never be answered.
    for (const id of [...this.inFlight.keys()]) {
      this.settle(id, errorAnswer('not_ready', this.language));
    }
    this.link?.destroy();
    this.link = socket;
    socket.setEncoding('utf8');
    socket.setKeepAlive(true, 30_000);
    let pending = '';
    socket.on('data', (chunk) => {
      pending += chunk;
      let index;
      while ((index = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, index);
        pending = pending.slice(index + 1);
        this.command(line);
      }
      if (pending.length > MAX_LINE) {
        pending = '';
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      if (this.link === socket) {
        this.link = null;
        // The requests it carried will never be answered.
        for (const id of [...this.inFlight.keys()]) {
          this.settle(id, errorAnswer('not_ready', this.language));
        }
      }
    });
  }

  command(line) {
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      return;
    }
    if (item?.type === 'config') {
      this.token = typeof item.token === 'string' ? item.token : '';
      if (['en', 'fr', 'de', 'es'].includes(item.language)) this.language = item.language;
    } else if (item?.type === 'answer' && typeof item.id === 'string') {
      const status = Number.isInteger(item.status) && item.status >= 200 ? item.status : 200;
      const body = item.body && typeof item.body === 'object' ? item.body : { ok: true };
      this.settle(item.id, { status, body });
    }
  }

  sendStats() {
    const { unauthorized, limited, malformed } = this.stats;
    if (!this.link || !(unauthorized || limited || malformed)) {
      return;
    }
    this.link.write(`${JSON.stringify({ type: 'stats', ...this.stats })}\n`);
    this.resetStats();
  }
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
}
