import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellRect, clockLabel, coverCrop, stepPhotoPlace } from './framePick.ts';
import { FRAMES_PER_SHEET, MAX_STEP_SHEETS, stepSheetImage } from './stepPhotos.ts';

test('a cell is found by its share of the sheet, whatever size the sheet was stored at', () => {
  // Five cells, three to a row: two rows.
  assert.deepEqual(cellRect(0, 5, 3, 900, 400), { x: 0, y: 0, width: 300, height: 200 });
  assert.deepEqual(cellRect(4, 5, 3, 900, 400), { x: 300, y: 200, width: 300, height: 200 });
  // The same sheet stored at two-thirds the size.
  assert.deepEqual(cellRect(4, 5, 3, 600, 266), { x: 200, y: 133, width: 200, height: 133 });
  assert.deepEqual(cellRect(0, 1, 1, 480, 270), { x: 0, y: 0, width: 480, height: 270 });
});

test('a frame of another shape fills its place from its middle', () => {
  assert.deepEqual(coverCrop(1920, 1080, 480, 270), { x: 0, y: 0, width: 1920, height: 1080 }, 'the same shape: all of it');
  // A wide frame into a square: the sides go.
  assert.deepEqual(coverCrop(1920, 1080, 300, 300), { x: 420, y: 0, width: 1080, height: 1080 });
  // An upright frame into a wide cell: the top and bottom go.
  assert.deepEqual(coverCrop(1080, 1920, 480, 270), { x: 0, y: 656.25, width: 1080, height: 607.5 });
});

test('moments are written the way the guide writes them', () => {
  assert.equal(clockLabel(0), '0:00');
  assert.equal(clockLabel(125.9), '2:05');
  assert.equal(clockLabel(3725), '1:02:05');
});

const sheet = (timestamps: Array<string>) => stepSheetImage('data:image/jpeg;base64,AAAA', { columns: 3, cellWidth: 480, cellHeight: 270, timestamps });

test('what can be done for a step\'s photo depends on the sheets the guide has', () => {
  /** A full sheet, its times starting with `n`. */
  const full = (n: number) => sheet(Array.from({ length: FRAMES_PER_SHEET }, (_, i) => `${n}${i}:00`));
  const all = Array.from({ length: MAX_STEP_SHEETS }, (_, n) => full(n));
  const finished = { id: 'a', dataUrl: 'data:', caption: 'Front', source: 'video-frame' as const };

  assert.equal(stepPhotoPlace([finished], '0:30'), 'add', 'no sheet yet: one is made');
  assert.equal(stepPhotoPlace([finished, sheet(['0:30', '1:10'])], '0:30'), 'replace');
  assert.equal(stepPhotoPlace([sheet(['0:30', '1:10'])], '2:00'), 'add');
  assert.equal(stepPhotoPlace([full(0)], '9:30'), 'add', 'one full sheet: another is started');
  assert.equal(stepPhotoPlace(all, '9:30'), 'full', 'as many sheets as a guide keeps, all full');
  assert.equal(stepPhotoPlace(all, '02:00'), 'replace', 'one it already has can always be changed');
  // A sheet from before, nine to the sheet, counts as full too: it is not added to.
  assert.equal(stepPhotoPlace([sheet(Array.from({ length: 9 }, (_, i) => `${i}:00`))], '9:30'), 'add');
});
