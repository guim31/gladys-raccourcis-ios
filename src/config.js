// -----------------------------------------------------------------------------
// DEFAULT_CONFIG mirrors the manifest defaults (test/manifest.test.js checks
// it), normalizeConfig turns what Gladys returns into checked values.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// The token is the only thing between the network and the scenes: long enough
// not to be guessed under the rate limit of the receiver.
export const MIN_TOKEN_LENGTH = 12;

export const DEFAULT_CONFIG = {
  token: '',
  language: 'fr',
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const token = text(source.token);
  return {
    token,
    tokenValid: token.length >= MIN_TOKEN_LENGTH,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
