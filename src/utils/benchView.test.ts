import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { BENCH_VIEW_KEY, DEFAULT_BENCH_VIEW, rememberBenchView, storedBenchView } from './benchView';

function memory(initial: { [key: string]: string } = {}) {
  const held = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => {
      held.set(key, value);
    },
  };
}

test('the bench opens on the whole guide until a view is chosen, then on the one last used', () => {
  const storage = memory();
  assert.equal(DEFAULT_BENCH_VIEW, 'whole');
  assert.equal(storedBenchView(storage), null);
  rememberBenchView(storage, 'one');
  assert.equal(storedBenchView(storage), 'one');
  rememberBenchView(storage, 'whole');
  assert.equal(storedBenchView(storage), 'whole');
});

test('a view that was never one of the two, or storage that refuses, is treated as no choice', () => {
  assert.equal(storedBenchView(memory({ [BENCH_VIEW_KEY]: 'sideways' })), null);
  assert.equal(storedBenchView(undefined), null);
  const refusing = {
    getItem: (): string => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(storedBenchView(refusing), null);
  assert.doesNotThrow(() => rememberBenchView(refusing, 'one'));
});
