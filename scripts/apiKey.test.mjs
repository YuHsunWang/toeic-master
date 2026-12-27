// node --test scripts/apiKey.test.mjs — self-check for src/apiKey.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/apiKey.js', import.meta.url), 'utf8');

// Supply Vite's module environment without loading any local credentials.
function loadKey(env) {
  return import('data:text/javascript,' + encodeURIComponent(`import.meta.env = ${JSON.stringify(env)};\n${source}`));
}

test('missing and whitespace-only keys disable Gemini and report the setup message', async () => {
  for (const key of [undefined, '  \t']) {
    const api = await loadKey({ VITE_GEMINI_API_KEY: key });
    assert.equal(api.hasGeminiApiKey(), false);
    assert.throws(api.getGeminiApiKey, { message: api.MISSING_GEMINI_API_KEY_MESSAGE });
  }
});

test('Gemini requests use the configured key without surrounding whitespace', async () => {
  const api = await loadKey({ VITE_GEMINI_API_KEY: ' demo-key\n' });
  assert.equal(api.hasGeminiApiKey(), true);
  assert.equal(api.getGeminiApiKey(), 'demo-key');
});
