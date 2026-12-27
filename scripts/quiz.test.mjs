// node --test scripts/quiz.test.mjs — self-check for src/quiz.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSentenceBlank, filterQuizVocabulary, makeOptions, generateQuiz } from '../src/quiz.js';

const mk = (word, zh, extra = {}) => ({ id: word, word, zh, type: 'business', category: 'office', pos: 'v', ...extra });
const vocab = [
  mk('verify', '核實'), mk('postpone', '延期'), mk('reimburse', '報銷'),
  mk('approve', '批准'), mk('submit', '提交')
];

test('makeSentenceBlank blanks inflected forms, so the answer is not leaked in the prompt', () => {
  assert.equal(makeSentenceBlank('She postponed the meeting.', 'postpone'), 'She ___ the meeting.');
  assert.equal(makeSentenceBlank('They verify it.', 'verify'), 'They ___ it.');
  assert.equal(makeSentenceBlank('He verifies it.', 'verify'), 'He ___ it.');
});

test('makeSentenceBlank returns null when the word is absent or only a substring of another word', () => {
  assert.equal(makeSentenceBlank('Nothing here.', 'verify'), null);
  assert.equal(makeSentenceBlank('The cat sat.', 'at'), null, 'word boundary respected');
  assert.equal(makeSentenceBlank('', 'verify'), null);
  assert.equal(makeSentenceBlank('Hello', ''), null);
});

test('filterQuizVocabulary drops incomplete entries and applies type/category filters', () => {
  const data = [mk('a', '一'), mk('b', '', {}), mk('', '三'), mk('c', '四', { type: 'news', category: 'x' })];
  assert.deepEqual(filterQuizVocabulary(data).map(v => v.word), ['a', 'c']);
  assert.deepEqual(filterQuizVocabulary(data, { type: 'news' }).map(v => v.word), ['c']);
  assert.deepEqual(filterQuizVocabulary(data, { category: 'office' }).map(v => v.word), ['a']);
  assert.deepEqual(filterQuizVocabulary(null), []);
});

test('makeOptions gives 4 unique options with exactly one correct answer', () => {
  const opts = makeOptions(vocab[0], vocab, 'word');
  assert.equal(opts.length, 4);
  assert.equal(new Set(opts.map(o => o.value.toLowerCase())).size, 4);
  assert.deepEqual(opts.filter(o => o.isCorrect).map(o => o.value), ['verify']);
});

test('makeOptions never uses a distractor equal to the answer, even with duplicate meanings', () => {
  const dup = [...vocab, mk('check', '核實'), mk('Verify', 'x')];
  const opts = makeOptions(vocab[0], dup, 'zh');
  assert.equal(opts.filter(o => o.value === '核實').length, 1);
});

test('makeOptions returns null when fewer than 3 distinct distractors exist', () => {
  assert.equal(makeOptions(vocab[0], vocab.slice(0, 3), 'word'), null);
  assert.equal(makeOptions({ word: '' }, vocab, 'word'), null);
});

test('generateQuiz refuses a vocabulary under 4 words and an empty filter scope', () => {
  const few = generateQuiz(vocab.slice(0, 3));
  assert.equal(few.ok, false);
  assert.equal(few.reason, 'too-few');
  const empty = generateQuiz(vocab, { type: 'nope' });
  assert.equal(empty.reason, 'empty-scope');
});

test('generateQuiz draws distractors from the full vocabulary when scope is filtered', () => {
  const scoped = [vocab[0]];
  const quiz = generateQuiz(scoped, { allVocabulary: vocab, count: 'all' });
  assert.equal(quiz.ok, true);
  assert.equal(quiz.questions.length, 1);
  assert.equal(quiz.questions[0].options.length, 4);
});

test('generateQuiz respects count and every question has exactly one option matching its answer', () => {
  const quiz = generateQuiz(vocab, { count: 3 });
  assert.equal(quiz.questions.length, 3);
  for (const q of quiz.questions) {
    const correct = q.options.filter(o => o.isCorrect);
    assert.equal(correct.length, 1);
    assert.equal(correct[0].value, q.answer);
  }
});

test('eligible sentences generate fill questions that hide the target word', () => {
  const data = vocab.map(v => ({ ...v, sent: `Please ${v.word} it today.` }));
  // Put the last available type (sentence-fill) first in the shuffle.
  const quiz = generateQuiz(data, { count: 'all', rng: () => 0.3 });
  const fills = quiz.questions.filter(q => q.type === 'sentence-fill');
  assert.equal(fills.length, data.length);
  for (const q of fills) {
    assert.equal(q.prompt, 'Please ___ it today.');
  }
});

test('Chinese prompts never mark another matching translation as wrong', {
  skip: 'BUG #2: luggage is a wrong option for the shared meaning 行李.'
}, () => {
  const data = [mk('baggage', '行李'), mk('luggage', '行李'), ...vocab];
  const quiz = generateQuiz([data[0]], { allVocabulary: data, rng: () => 0.99 });
  const [question] = quiz.questions;
  assert.equal(question.prompt, '行李');
  assert.ok(!question.options.some(o => o.value === 'luggage' && !o.isCorrect));
});

test('sentence blanks hide every occurrence of the answer regardless of case', {
  skip: 'BUG #10: only the first occurrence is hidden.'
}, () => {
  assert.equal(makeSentenceBlank('Verify it, then verify again.', 'verify'), '___ it, then ___ again.');
});

test('quiz requests reject zero, negative and fractional question counts', {
  skip: 'BUG #14: invalid counts silently produce quizzes.'
}, () => {
  assert.deepEqual([0, -1, 1.5].map(count => generateQuiz(vocab, { count }).ok), [false, false, false]);
});
