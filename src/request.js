// -----------------------------------------------------------------------------
// What a shortcut sends, whichever way it arrives (the local receiver or the
// Gladys Plus webhook): the token, the parameters, the rate limit.
//
// Parameters, in the query, a JSON body or a form body (the body wins):
//   shortcut  name of the shortcut, required, 100 characters at most: the scene
//             trigger filters on it (exact name)
//   text      free text (a dictated sentence...), cut at 1000 characters
//   number    a number ("21,5" accepted)
//   sender    who runs it (a person, a phone), cut at 64 characters
//   wait      seconds to wait for the answer of a scene (0 by default)
//   token     the secret token (or the header Authorization: Bearer <token>)
// -----------------------------------------------------------------------------

import { createHash, timingSafeEqual } from 'node:crypto';

export const MAX_SHORTCUT = 100;
export const MAX_TEXT = 1000;
export const MAX_SENDER = 64;
export const MAX_FIELDS = 50;
// The local receiver keeps a request open 25 s at most for the answer of a
// scene. Through Gladys Plus, the core gives the integration 5 s to answer.
export const MAX_WAIT_S = 25;
export const MAX_WAIT_PLUS_S = 4;

const digest = (text) => createHash('sha256').update(String(text)).digest();

/** Constant-time comparison of two tokens (hashed first: no length leak). */
export function sameToken(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || expected === '') {
    return false;
  }
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * The tokens a request carries: `token` of the query and of the body, the
 * bearer of the Authorization header.
 */
export function tokensOf({ query = new URLSearchParams(), body = {}, authorization } = {}) {
  const tokens = query.getAll('token').slice(0, 4);
  if (typeof body.token === 'string') tokens.push(body.token);
  const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? '');
  if (match) tokens.push(match[1]);
  return tokens.filter(Boolean);
}

/**
 * The request carries exactly one token (the same value may come twice), and
 * it is the expected one. Several different candidates are refused: each
 * request is one guess, never six.
 */
export function validToken(tokens, expected) {
  const distinct = new Set(tokens);
  if (distinct.size !== 1) return false;
  return sameToken([...distinct][0], expected);
}

/** A body -> its fields (JSON object or form); anything else -> {}. */
export function fieldsOfBody(body, contentType = '') {
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    return Array.isArray(body) ? {} : body;
  }
  const raw = Buffer.isBuffer(body) ? body.toString('utf8') : String(body ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (/json/i.test(contentType) || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  const fields = {};
  let count = 0;
  for (const [key, value] of new URLSearchParams(trimmed)) {
    if (++count > MAX_FIELDS) break;
    fields[key] = value;
  }
  return fields;
}

/**
 * The query and the body of a request, merged (the body wins), scalars only.
 * The token stays apart: it is never forwarded nor stored.
 * @returns {{ fields: Record<string, string|number|boolean|null>, tokens: string[] }}
 */
export function readRequest({ query, body, contentType, authorization }) {
  const params =
    query instanceof URLSearchParams ? query : new URLSearchParams(flattenQuery(query));
  const fromBody = fieldsOfBody(body, contentType ?? '');
  const tokens = tokensOf({ query: params, body: fromBody, authorization });
  const fields = Object.create(null);
  let count = 0;
  for (const [key, value] of params) {
    if (key === 'token') continue;
    if (++count > MAX_FIELDS) break;
    fields[key] = value;
  }
  for (const [key, value] of Object.entries(fromBody).slice(0, MAX_FIELDS)) {
    if (key === 'token') continue;
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      fields[key] = value;
    }
  }
  return { fields: { ...fields }, tokens };
}

/** The query object of a Gladys Plus webhook -> URLSearchParams entries. */
function flattenQuery(query) {
  const entries = [];
  for (const [key, value] of Object.entries(query ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null && typeof item !== 'object') {
        entries.push([key, String(item)]);
      }
    }
  }
  return entries;
}

const scalarText = (value) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : '';

/** One line, no control characters, trimmed. */
const clean = (value) =>
  scalarText(value)
    // One form for the accents: the trigger filter compares exactly.
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A number of a shortcut: 21.5, "21,5", " 3 "; "" -> null; garbage -> NaN. */
export function parseNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const text = String(value).trim().replace(/\s/g, '');
  if (text === '') return null;
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(text)) return NaN;
  return Number(text.replace(',', '.'));
}

/**
 * The fields of a request -> the shortcut, or the error code.
 * @param {Record<string, unknown>} fields
 * @param {{ maxWait?: number }} [options]
 * @returns {{ shortcut?: { name: string, text: string, number: number|null,
 *   sender: string, wait: number }, error?: string }}
 */
export function parseShortcut(fields, { maxWait = MAX_WAIT_S } = {}) {
  const name = clean(fields.shortcut);
  if (!name) return { error: 'missing_shortcut' };
  if (name.length > MAX_SHORTCUT) return { error: 'shortcut_too_long' };
  // A dictated text keeps its line breaks; the rest is one line.
  const text = scalarText(fields.text)
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
    .replace(/\n\s*\n(\s*\n)+/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT);
  const number = parseNumber(fields.number);
  if (Number.isNaN(number)) return { error: 'number_invalid' };
  const waitValue = parseNumber(fields.wait);
  if (Number.isNaN(waitValue) || (waitValue !== null && waitValue < 0)) {
    return { error: 'wait_invalid' };
  }
  const wait = Math.min(waitValue ?? 0, maxWait);
  return {
    shortcut: {
      name,
      text,
      number,
      sender: clean(fields.sender).slice(0, MAX_SENDER),
      wait,
    },
  };
}

/** Token bucket per key, plus one for all. (From guim31/gladys-geofency.) */
export class RateLimiter {
  constructor({ perKey = 1, burst = 5, total = 5, now = () => Date.now() } = {}) {
    this.perKey = perKey;
    this.burst = burst;
    this.total = total;
    this.now = now;
    this.buckets = new Map();
    this.all = { tokens: total, at: now() };
  }

  refill(bucket, rate, capacity) {
    const now = this.now();
    bucket.tokens = Math.min(capacity, bucket.tokens + ((now - bucket.at) / 1000) * rate);
    bucket.at = now;
  }

  take(bucket, rate, capacity) {
    this.refill(bucket, rate, capacity);
    if (bucket.tokens < 1) {
      return false;
    }
    bucket.tokens -= 1;
    return true;
  }

  /**
   * Whether the budget of `key` alone has a token left, without spending
   * anything. The shared budget is left out on purpose: other senders must not
   * lock this one out.
   */
  peek(key) {
    const bucket = this.buckets.get(key);
    if (!bucket) return this.burst >= 1;
    this.refill(bucket, this.perKey, this.burst);
    return bucket.tokens >= 1;
  }

  allow(key) {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= 1000) {
        // Evict the oldest sender, not everyone's limits.
        this.buckets.delete(this.buckets.keys().next().value);
      }
      bucket = { tokens: this.burst, at: this.now() };
      this.buckets.set(key, bucket);
    }
    return (
      this.take(bucket, this.perKey, this.burst) && this.take(this.all, this.total, this.total)
    );
  }
}
