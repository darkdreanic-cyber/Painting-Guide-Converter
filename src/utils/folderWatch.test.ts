import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settledArrivals } from './folderWatch.ts';

const file = (name: string, size: number) => ({ path: ['Tutorials', name], size, type: 'video/mp4' });

test('a new file is acted on once it has stopped growing, and only once', () => {
  const seen = new Set(['Tutorials/old.mp4']);
  const arriving = new Map<string, number>();

  // First look: a new file, still being copied in.
  assert.deepEqual(settledArrivals([file('old.mp4', 500), file('new.mp4', 100)], seen, arriving), []);
  // It has grown since: not yet.
  assert.deepEqual(settledArrivals([file('old.mp4', 500), file('new.mp4', 900)], seen, arriving), []);
  // The same size twice running: it has arrived.
  assert.deepEqual(settledArrivals([file('old.mp4', 500), file('new.mp4', 900)], seen, arriving), [file('new.mp4', 900)]);
  // And is not reported again.
  assert.deepEqual(settledArrivals([file('old.mp4', 500), file('new.mp4', 900)], seen, arriving), []);
  assert.equal(arriving.size, 0);
});

test('an empty file waits, and one that disappears is forgotten', () => {
  const seen = new Set<string>();
  const arriving = new Map<string, number>();
  assert.deepEqual(settledArrivals([file('a.mp4', 0)], seen, arriving), []);
  assert.deepEqual(settledArrivals([file('a.mp4', 0)], seen, arriving), [], 'created but not yet written');
  assert.deepEqual(settledArrivals([file('b.mp4', 50)], seen, arriving), []);
  assert.deepEqual([...arriving.keys()], ['Tutorials/b.mp4'], 'a.mp4 went away again');
  // Two files settle together.
  assert.deepEqual(settledArrivals([file('b.mp4', 50), file('c.mp4', 70)], seen, arriving), [file('b.mp4', 50)]);
  assert.deepEqual(settledArrivals([file('b.mp4', 50), file('c.mp4', 70)], seen, arriving), [file('c.mp4', 70)]);
});
