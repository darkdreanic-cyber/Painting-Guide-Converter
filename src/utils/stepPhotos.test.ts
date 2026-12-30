import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findStepPhoto,
  finishedPhotos,
  isStepFrame,
  isStepSheet,
  MAX_STEP_PHOTOS,
  readStepSheet,
  sheetGrid,
  stepFrameImage,
  stepPhotoMoments,
  stepSheetImage,
} from './stepPhotos';
import type { FinishedModelImage } from '../types/paintingGuide';

test('each step is photographed just before the next begins, when its result is on the model', () => {
  const steps = [
    { timestamp: '0:10' },
    { timestamp: '1:00' },
    { timestamp: '1:01' },
    { title: 'no time given' },
    { timestamp: 'later' },
    { timestamp: '4:00' },
    { timestamp: '9:99:99' },
  ];
  assert.deepEqual(stepPhotoMoments(steps, 300), [
    { timestamp: '0:10', seconds: 58 },
    // The next step starts a second later: never before this one has begun.
    { timestamp: '1:00', seconds: 61 },
    { timestamp: '1:01', seconds: 238 },
    // The last step: a little after it starts.
    { timestamp: '4:00', seconds: 252 },
  ]);
  // Never past the end of the video.
  assert.deepEqual(stepPhotoMoments([{ timestamp: '0:50' }], 55), [{ timestamp: '0:50', seconds: 54 }]);
  // A length that is not known is no reason to go without.
  assert.deepEqual(stepPhotoMoments([{ timestamp: '0:50' }], null), [{ timestamp: '0:50', seconds: 62 }]);
  // Two steps sharing a timestamp share a photo.
  assert.equal(stepPhotoMoments([{ timestamp: '0:10' }, { timestamp: '0:10' }], 300).length, 1);
  assert.deepEqual(stepPhotoMoments('not a list', 300), []);
  assert.deepEqual(stepPhotoMoments([null, 3, {}], 300), []);
});

test('a guide with more steps than there is room for gets an even spread, first and last included', () => {
  const steps = Array.from({ length: 40 }, (_, i) => ({ timestamp: `${i}:00` }));
  const moments = stepPhotoMoments(steps, 3000);
  assert.equal(moments.length, MAX_STEP_PHOTOS);
  assert.equal(moments[0].timestamp, '0:00');
  assert.equal(moments.at(-1)?.timestamp, '39:00');
  assert.equal(new Set(moments.map((m) => m.timestamp)).size, MAX_STEP_PHOTOS, 'no step twice');
});

test('a sheet says how it is laid out, and each step finds its own cell', () => {
  const layout = { columns: 3, cellWidth: 480, cellHeight: 270, timestamps: ['0:10', '1:00', '1:01', '4:00', '5:30'] };
  const sheet = stepSheetImage('data:image/jpeg;base64,AAAA', layout);
  assert.deepEqual(readStepSheet(sheet), layout);
  assert.ok(sheet.caption.length <= 200, 'fits where captions are kept');
  assert.ok(isStepSheet(sheet));

  const photo: FinishedModelImage = { id: 'img_1', dataUrl: 'data:image/jpeg;base64,BBBB', caption: 'Front view', source: 'video-frame' };
  const frame = stepFrameImage('0:10', 'data:image/jpeg;base64,CCCC');
  assert.ok(isStepFrame(frame) && !isStepFrame(photo) && !isStepSheet(photo));
  const guide = { finishedImages: [photo, sheet, frame] };
  assert.deepEqual(finishedPhotos(guide), [photo], 'sheets and raw frames are not photos of the finished model');

  assert.deepEqual(findStepPhoto(guide, { timestamp: '4:00' }), {
    image: sheet, columns: 3, rows: 2, column: 0, row: 1, cellWidth: 480, cellHeight: 270,
  });
  assert.equal(findStepPhoto(guide, { timestamp: ' 1:01 ' })?.column, 2);
  assert.equal(findStepPhoto(guide, { timestamp: '2:00' }), null);
  assert.equal(findStepPhoto(guide, {}), null);
  // A caption that only looks like a layout is an ordinary photo.
  assert.equal(readStepSheet({ ...photo, caption: 'Step photos of my army' }), null);
  assert.equal(readStepSheet({ ...photo, caption: 'Step photos|0|480x270|0:10' }), null);
});

test('the longest sheet caption still fits, and grids are three across', () => {
  const timestamps = Array.from({ length: 9 }, (_, i) => `1:${50 + i}:59`);
  assert.ok(stepSheetImage('x', { columns: 3, cellWidth: 480, cellHeight: 270, timestamps }).caption.length <= 200);
  assert.deepEqual(sheetGrid(9), { columns: 3, rows: 3 });
  assert.deepEqual(sheetGrid(5), { columns: 3, rows: 2 });
  assert.deepEqual(sheetGrid(2), { columns: 2, rows: 1 });
  assert.deepEqual(sheetGrid(1), { columns: 1, rows: 1 });
});
