import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_RATE_LIMIT_HOLDS, rateLimitHoldMs } from './extractionQueue.ts';

test('a key that goes on being refused is tried a few more times, longer apart, and then left alone', () => {
  const holds = Array.from({ length: MOST_RATE_LIMIT_HOLDS + 3 }, (_, strikes) => rateLimitHoldMs(strikes));
  assert.deepEqual(holds.slice(0, MOST_RATE_LIMIT_HOLDS).map((ms) => (ms ?? 0) / 60_000), [2, 5, 15, 15, 15]);
  // About an hour in all, and then no more by itself, however long the page stays open.
  assert.deepEqual(holds.slice(MOST_RATE_LIMIT_HOLDS), [null, null, null]);
});
