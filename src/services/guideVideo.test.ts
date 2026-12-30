import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepStretch } from './guideVideo';

test('a step\'s stretch of the video runs to the next step that starts later', () => {
  const steps = [{ timestamp: '0:05' }, { timestamp: '0:12' }, { timestamp: undefined }, { timestamp: '0:12' }, { timestamp: '1:00' }];
  assert.deepEqual(stepStretch(steps, 0), { start: 5, end: 12 });
  // Two steps said to start together share the stretch up to whatever comes after them.
  assert.deepEqual(stepStretch(steps, 1), { start: 12, end: 60 });
  assert.deepEqual(stepStretch(steps, 3), { start: 12, end: 60 });
  assert.equal(stepStretch(steps, 2), null, 'a step with no time has no stretch');
  assert.deepEqual(stepStretch(steps, 4), { start: 60 }, 'the last runs to the end');
  // Alternatives told out of order: the next later time, not the next step in the list.
  assert.deepEqual(stepStretch([{ timestamp: '2:00' }, { timestamp: '0:30' }, { timestamp: '1:00' }], 1), { start: 30, end: 60 });
  assert.equal(stepStretch(steps, 9), null);
});
