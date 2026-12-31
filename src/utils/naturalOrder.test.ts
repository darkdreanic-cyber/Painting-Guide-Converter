import test from 'node:test';
import assert from 'node:assert/strict';
import { byName, byPath } from './naturalOrder.ts';

test('names are put in order by the numbers in them, as a series is numbered', () => {
  const names = ['part 10.mp4', 'part 2.mp4', 'Part 1.mp4', 'part 11.mp4', 'intro.mp4', 'part 2b.mp4'];
  assert.deepEqual([...names].sort(byName), ['intro.mp4', 'Part 1.mp4', 'part 2.mp4', 'part 2b.mp4', 'part 10.mp4', 'part 11.mp4']);
  // As text they would have come out of order.
  assert.deepEqual(['part 10', 'part 2'].sort(), ['part 10', 'part 2']);
  assert.deepEqual(['part 10', 'part 2'].sort(byName), ['part 2', 'part 10']);
  assert.deepEqual(['Ep 9 - Cloak', 'Ep 10 - Base', 'Ep 1 - Prime'].sort(byName), ['Ep 1 - Prime', 'Ep 9 - Cloak', 'Ep 10 - Base']);
});

test('paths are compared folder by folder, a folder\'s own files before those in the folders inside it', () => {
  const paths = [
    ['Series 10', 'part 1.mp4'],
    ['Series 2', 'part 10.mp4'],
    ['Series 2', 'part 2.mp4'],
    ['Series 2', 'extras', 'part 1.mp4'],
    ['readme.pdf'],
  ];
  assert.deepEqual([...paths].sort(byPath).map((path) => path.join('/')), [
    'readme.pdf',
    'Series 2/part 2.mp4',
    'Series 2/part 10.mp4',
    'Series 2/extras/part 1.mp4',
    'Series 10/part 1.mp4',
  ]);
});
