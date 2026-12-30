import test from 'node:test';
import assert from 'node:assert/strict';
import { GeminiBusyError, GeminiRateLimitError } from './geminiRetry';
import { HeldWork, isResumableFailure } from './heldWork';
import type { HeldStorage } from './heldWork';

test('work is kept only for failures that are likely to pass', () => {
  assert.ok(isResumableFailure(new GeminiBusyError()));
  assert.ok(isResumableFailure(new GeminiRateLimitError({ daily: false, tokens: false })));
  assert.ok(isResumableFailure(new GeminiRateLimitError({ daily: true, tokens: false })), 'tomorrow counts');
  assert.ok(isResumableFailure(new Error('Gemini is temporarily unavailable (503). Try again shortly.')));
  assert.ok(isResumableFailure(new TypeError('Failed to fetch')));
  assert.ok(!isResumableFailure(new Error('Gemini rejected the API key.')));
  assert.ok(!isResumableFailure(new Error('Gemini returned an empty response for this video.')));
  assert.ok(!isResumableFailure(Object.assign(new Error('Cancelled.'), { name: 'AbortError' })));
  assert.ok(!isResumableFailure('503'), 'only real errors');
});

test('held work is handed back once, and cleaned up when it is replaced, old, or crowded out', () => {
  let time = 0;
  const discarded: Array<string> = [];
  const held = new HeldWork<string>(1000, 2, (value) => discarded.push(value), () => time);

  held.put('a', 'file-a');
  assert.ok(held.has('a'));
  assert.equal(held.take('a'), 'file-a');
  assert.equal(held.take('a'), undefined, 'taken means gone, and now the taker\'s to clean up');
  assert.deepEqual(discarded, []);
  assert.equal(held.take(undefined), undefined);
  assert.ok(!held.has(undefined));

  // Replaced: the old one is cleaned up. Putting the same thing back is not a replacement.
  held.put('a', 'file-a1');
  held.put('a', 'file-a2');
  held.put('a', 'file-a2');
  assert.deepEqual(discarded, ['file-a1']);

  // Crowded out: the oldest goes.
  held.put('b', 'file-b');
  held.put('c', 'file-c');
  assert.deepEqual(discarded, ['file-a1', 'file-a2']);
  assert.ok(!held.has('a') && held.has('b') && held.has('c'));

  // Old: gone the next time anyone looks.
  time = 1500;
  assert.equal(held.take('b'), undefined);
  assert.deepEqual(discarded, ['file-a1', 'file-a2', 'file-b', 'file-c']);

  held.put('d', 'file-d');
  held.clear();
  assert.equal(discarded.at(-1), 'file-d');
  assert.ok(!held.has('d'));
});

/** A storage that keeps what it is given, as a file or localStorage would. */
function memoryStorage<T>(): HeldStorage<T> & { saved: string } {
  const storage = {
    saved: '[]',
    load: () => JSON.parse(storage.saved) as Array<[string, { value: T; until: number }]>,
    save: (entries: Array<[string, { value: T; until: number }]>) => {
      storage.saved = JSON.stringify(entries);
    },
  };
  return storage;
}

test('work in hand outlives a restart, minus whatever grew old meanwhile', () => {
  let time = 0;
  const storage = memoryStorage<string>();
  const before = new HeldWork<string>(1000, 4, () => {}, () => time);
  before.attach(storage);
  before.put('a', 'file-a');
  time = 600;
  before.put('b', 'file-b');
  assert.equal(before.get('a'), 'file-a', 'looking leaves it in place');
  before.take('a');
  time = 900;
  before.put('a', 'file-a');

  // The app is closed and opened again: a new store reads the same storage.
  time = 1200;
  const discarded: Array<string> = [];
  const after = new HeldWork<string>(1000, 4, (value) => discarded.push(value), () => time);
  after.attach(storage);
  assert.equal(after.get('a'), 'file-a');
  assert.equal(after.get('b'), 'file-b');

  // b was put at 600 and lasts until 1600.
  time = 1650;
  assert.ok(!after.has('b'));
  assert.deepEqual(discarded, ['file-b'], 'and what it stood for is cleaned up');
  assert.equal(storage.load().length, 1, 'the storage follows');

  after.take('a');
  assert.equal(storage.saved, '[]');
});

test('storage that cannot be read or written does not stop the work being held', () => {
  const broken: HeldStorage<string> = {
    load: () => {
      throw new Error('corrupt');
    },
    save: () => {
      throw new Error('disk full');
    },
  };
  const held = new HeldWork<string>(1000, 4);
  held.attach(broken);
  held.put('a', 'file-a');
  assert.equal(held.get('a'), 'file-a');
});
