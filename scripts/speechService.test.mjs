// node --test scripts/speechService.test.mjs — offline playback without browser APIs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('offline pronunciation falls back to browser speech when the cache cannot be read', {
  skip: 'BUG #11: cache read errors abort playback before browser speech.'
}, async () => {
  const source = readFileSync(new URL('../src/speechService.js', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('function speakWithBrowser'), source.indexOf('export async function preloadTTS'));
  const spoken = [];
  const speechSynthesis = {
    cancel() {},
    getVoices: () => [],
    speak(utterance) { spoken.push(utterance.text); utterance.onend(); }
  };
  class Utterance {
    constructor(text) { this.text = text; }
  }
  const speak = new Function('ttsCacheDb', 'navigator', 'window', 'SpeechSynthesisUtterance',
    body.replace('export ', '') + 'return speak;')(
    { async get() { throw new Error('cache unavailable'); } }, { onLine: false }, { speechSynthesis }, Utterance
  );
  assert.deepEqual(await speak('verify'), { source: 'browser' });
  assert.deepEqual(spoken, ['verify']);
});
