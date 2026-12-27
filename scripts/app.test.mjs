// node --test scripts/app.test.mjs — self-check for src/App.jsx
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Load the private helpers without evaluating React imports or JSX in Node.
const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const helpers = source.match(/const MAX_AI_WORDS[\s\S]*?(?=export default function App)/)?.[0];
assert.ok(helpers, 'Expected the vocabulary helpers before App');
const { validateGeneratedWords, flattenForQuiz } = await import(
  'data:text/javascript,' + encodeURIComponent(helpers + 'export { validateGeneratedWords, flattenForQuiz };')
);

const word = { word: 'file', type: 'Reading', senses: [{ zh: '檔案' }] };

test('AI batches must be arrays with at least one usable word', () => {
  assert.throws(() => validateGeneratedWords(word), /not a valid word array/);
  assert.throws(() => validateGeneratedWords([null, { ...word, senses: [] }]), /no valid words/);
});

test('AI imports count blank words, unsupported types and example-only senses as skipped entries', () => {
  const { items, skipped } = validateGeneratedWords([
    { ...word, word: '  ' }, { ...word, type: 'Writing' },
    { ...word, senses: [{ example: 'Please file it.' }] }, word
  ]);
  assert.equal(skipped, 3);
  assert.deepEqual(items.map(item => item.word), ['file']);
});

test('AI imports trim fields, cap word length and keep definitions in either language', () => {
  const [item] = validateGeneratedWords([{
    word: ' ' + 'a'.repeat(81), type: ' Both ', ipa: 42,
    senses: [null, { en: ' submit ' }, { zh: ' 檔案 ' }]
  }]).items;
  assert.equal(item.word, 'a'.repeat(80));
  assert.equal(item.type, 'Both');
  assert.equal(item.ipa, '');
  assert.deepEqual(item.senses, [
    { en: 'submit', zh: '', example: '' }, { en: '', zh: '檔案', example: '' }
  ]);
});

test('AI imports keep the first ten words and the first three senses in order', () => {
  const senses = ['one', 'two', 'three', 'four'].map(en => ({ en }));
  const batch = Array.from({ length: 11 }, (_, i) => ({ ...word, word: 'word' + i, senses }));
  const { items, skipped } = validateGeneratedWords(batch);
  assert.equal(skipped, 1);
  assert.deepEqual(items.map(item => item.word), batch.slice(0, 10).map(item => item.word));
  assert.deepEqual(items[0].senses.map(s => s.en), ['one', 'two', 'three']);
});

test('legacy AI entries convert flat translations and sentences into a sense', () => {
  const [item] = validateGeneratedWords([{ word: 'file', type: 'Listening', zh: '檔案', sent: 'Open the file.' }]).items;
  assert.deepEqual(item.senses, [{ en: '', zh: '檔案', example: 'Open the file.' }]);
});

test('legacy AI entries without a definition in either language are rejected', {
  skip: 'BUG #9: the legacy importer creates a sense even when both definitions are empty.'
}, () => {
  assert.throws(() => validateGeneratedWords([{ word: 'file', type: 'Reading' }]), /no valid words/);
});

test('quizzes use the first meaning and the earliest available example across senses', () => {
  const item = { ...word, id: 'a', zh: 'old', sent: 'Old example.', senses: [
    { en: 'document', zh: '檔案', example: '' },
    { en: 'submit', zh: '提出', example: 'File a claim.' },
    { example: 'File a report.' }
  ] };
  assert.deepEqual(flattenForQuiz(item), { ...item, en: 'document', zh: '檔案', sent: 'File a claim.' });
});

test('quizzes preserve legacy translations and default missing fields to empty strings', () => {
  const item = { word: 'file', zh: '檔案', sent: 'Open the file.' };
  assert.deepEqual(flattenForQuiz(item), { ...item, en: '' });
  assert.deepEqual(flattenForQuiz({}), { zh: '', en: '', sent: '' });
});

test('AI imports preserve valid Unicode when shortening Chinese definitions', {
  skip: 'BUG #13: truncation splits a supplementary character.'
}, () => {
  const zh = '字'.repeat(159) + '𠮷';
  const [item] = validateGeneratedWords([{ ...word, senses: [{ zh }] }]).items;
  assert.ok(item.senses[0].zh.isWellFormed());
});

test('theme initialization uses the default when storage access is denied', {
  skip: 'BUG #5: a storage SecurityError prevents startup.'
}, () => {
  const constants = source.match(/const THEME_STORAGE_KEY[\s\S]*?\];/)[0];
  const initializer = source.match(/const \[theme, setTheme\] = useState\(([\s\S]*?)\);\n  const \[isGenerating/)[1];
  const initialize = new Function('window', constants + `return (${initializer})();`);
  assert.equal(initialize({
    get localStorage() { throw new DOMException('Denied', 'SecurityError'); }
  }), 'warm-sand');
});

test('a failed progress write keeps a correct story answer open for retry', {
  skip: 'BUG #4: the story accepts the answer even when saving fails.'
}, async () => {
  const panel = readFileSync(new URL('../src/StoryPanel.jsx', import.meta.url), 'utf8');
  const handlers = panel.match(/const resolve = async[\s\S]*?(?=const pickRescue)/)[0];
  // Observe the detached write so its rejection cannot escape the test.
  const makePick = new Function('scene', 'setPicked', 'storyDb', 'observe',
    handlers.replace('const resolve = async', 'const save = async') +
    'const resolve = firstTry => observe(save(firstTry)); return pick;');
  let picked = null;
  let write;
  const failure = new Error('write failed');
  const pick = makePick({ word: 'verify', answer: 'verify' }, value => { picked = value; },
    { async updateWord() { throw failure; } },
    promise => { write = promise.catch(error => assert.equal(error, failure)); return promise; });
  await pick('verify');
  await write;
  assert.equal(picked, null);
});
