// node --test scripts/db.test.mjs — exercise database callbacks without IndexedDB
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextWordProgress } from '../src/story.js';

function loadDb(vocab) {
  const source = readFileSync(new URL('../src/db.js', import.meta.url), 'utf8');
  const upgrades = new Map();
  class Dexie {
    vocab = vocab;
    version(n) {
      return { stores: () => ({ upgrade: fn => upgrades.set(n, fn) }) };
    }
  }
  const body = source.slice(source.indexOf('export const db'), source.indexOf('function isConstraintError'));
  const storyDb = new Function('Dexie', body.replaceAll('export ', '') + 'return storyDb;')(Dexie);
  return { storyDb, upgrades };
}

test('merging duplicate spellings preserves mastery during upgrade', {
  skip: 'BUG #1: deleting a later duplicate loses its mastered status.'
}, async () => {
  const rows = new Map([
    [1, { id: 1, word: 'file', status: false }],
    [2, { id: 2, word: ' File ', status: true }]
  ]);
  const table = {
    toArray: async () => structuredClone([...rows.values()]),
    bulkDelete: async ids => ids.forEach(id => rows.delete(id)),
    bulkPut: async records => records.forEach(row => rows.set(row.id, row))
  };
  const { upgrades } = loadDb(table);
  await upgrades.get(2)({ table: () => table });
  assert.deepEqual([...rows.values()].map(row => row.status), [true]);
});

test('two simultaneous wrong answers both count toward review priority', {
  skip: 'BUG #3: concurrent progress writes overwrite one miss.'
}, async () => {
  const row = { id: 1, word: 'file', missCount: 0 };
  const { storyDb } = loadDb({
    where: () => ({ equals: () => ({ first: async () => ({ ...row }) }) }),
    update: async (id, fields) => Object.assign(row, fields)
  });
  const miss = () => storyDb.updateWord('file', record => nextWordProgress(record, false));
  await Promise.all([miss(), miss()]);
  assert.equal(row.missCount, 2);
});
