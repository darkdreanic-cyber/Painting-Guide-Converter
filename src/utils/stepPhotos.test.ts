import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findStepPhoto,
  FRAMES_PER_SHEET,
  STEP_FRAME_WIDTH,
  finishedPhotos,
  isStepFrame,
  isStepSheet,
  MAX_STEP_PHOTOS,
  readStepSheet,
  sheetGrid,
  stepCandidateSeconds,
  stepFrameImage,
  stepFrameTaken,
  stepPhotoMoments,
  stepPhotoTaken,
  stepSheetImage,
} from './stepPhotos';
import type { FinishedModelImage } from '../types/paintingGuide';

/** Where each step is photographed, without who chose the moment. */
const whenTaken = (steps: unknown, duration: number | null) => stepPhotoMoments(steps, duration).map(({ timestamp, seconds }) => ({ timestamp, seconds }));

test('a step is photographed at the moment picked out for it, when that falls within the step', () => {
  const steps = [
    { timestamp: '0:10', photoTimestamp: '0:42' },
    // Just after the next step is said to begin: the result is often still on screen.
    { timestamp: '1:00', photoTimestamp: '2:05' },
    // Before its own step, far past it, or not a time at all: not believed.
    { timestamp: '2:00', photoTimestamp: '1:30' },
    { timestamp: '3:00', photoTimestamp: '4:40' },
    { timestamp: '4:00', photoTimestamp: 'near the end' },
  ];
  assert.deepEqual(whenTaken(steps, 300), [
    { timestamp: '0:10', seconds: 42 },
    { timestamp: '1:00', seconds: 125 },
    { timestamp: '2:00', seconds: 159 },
    { timestamp: '3:00', seconds: 219 },
    { timestamp: '4:00', seconds: 278.4 },
  ]);
});

test('with no moment picked out, a step is photographed part-way through: past the mixing, before the next paint', () => {
  const steps = [
    { timestamp: '0:10' },
    { timestamp: '1:00' },
    { timestamp: '1:01' },
    { title: 'no time given' },
    { timestamp: 'later' },
    { timestamp: '4:00' },
    { timestamp: '9:99:99' },
  ];
  assert.deepEqual(whenTaken(steps, 300), [
    // 65% of the way from 0:10 to 1:00: not the last seconds, when the palette is back on screen.
    { timestamp: '0:10', seconds: 42.5 },
    // The next step starts a second later: never before this one has begun.
    { timestamp: '1:00', seconds: 61 },
    { timestamp: '1:01', seconds: 177.4 },
    // The last step runs to the end of the video.
    { timestamp: '4:00', seconds: 278.4 },
  ]);
  // Never past the end of the video.
  assert.deepEqual(whenTaken([{ timestamp: '0:50', photoTimestamp: '0:54' }], 55), [{ timestamp: '0:50', seconds: 54 }]);
  // A length that is not known is no reason to go without.
  assert.deepEqual(whenTaken([{ timestamp: '0:50' }], null), [{ timestamp: '0:50', seconds: 69.5 }]);
  // Two steps sharing a timestamp share a photo.
  assert.equal(stepPhotoMoments([{ timestamp: '0:10' }, { timestamp: '0:10' }], 300).length, 1);
  assert.deepEqual(stepPhotoMoments('not a list', 300), []);
  assert.deepEqual(stepPhotoMoments([null, 3, {}], 300), []);
});

test('a guide with more steps than there is room for gets an even spread, first and last included', () => {
  // Forty-five steps: every one of them gets its photo.
  const long = stepPhotoMoments(Array.from({ length: 45 }, (_, i) => ({ timestamp: `${i}:00` })), 3000);
  assert.equal(long.length, 45);
  const steps = Array.from({ length: 90 }, (_, i) => ({ timestamp: `${i}:00` }));
  const moments = stepPhotoMoments(steps, 6000);
  assert.equal(moments.length, MAX_STEP_PHOTOS);
  assert.equal(moments[0].timestamp, '0:00');
  assert.equal(moments.at(-1)?.timestamp, '89:00');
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

test('the longest sheet caption still fits, and a sheet is four large pictures, two across', () => {
  const timestamps = Array.from({ length: 9 }, (_, i) => `1:${50 + i}:59`);
  assert.ok(stepSheetImage('x', { columns: 3, cellWidth: 480, cellHeight: 270, timestamps }).caption.length <= 200);
  // Sixty: one for every step of the longest guide the cloud keeps.
  assert.deepEqual([STEP_FRAME_WIDTH, FRAMES_PER_SHEET, MAX_STEP_PHOTOS], [640, 4, 60]);
  assert.deepEqual(sheetGrid(4), { columns: 2, rows: 2 });
  assert.deepEqual(sheetGrid(3), { columns: 2, rows: 2 });
  assert.deepEqual(sheetGrid(2), { columns: 2, rows: 1 });
  assert.deepEqual(sheetGrid(1), { columns: 1, rows: 1 });
  // A sheet made before, nine small pictures three across, is still read as it was laid out.
  const old = stepSheetImage('x', { columns: 3, cellWidth: 480, cellHeight: 270, timestamps: Array.from({ length: 9 }, (_, i) => `${i}:00`) });
  assert.deepEqual(findStepPhoto({ finishedImages: [old] }, { timestamp: '7:00' }), {
    image: old, columns: 3, rows: 3, column: 1, row: 2, cellWidth: 480, cellHeight: 270,
  });
});

test('a step\'s photo is taken before whichever step is filmed next, wherever that step is written', () => {
  // Grouped by area, the steps are not in the order they were filmed.
  const steps = [{ timestamp: '1:00' }, { timestamp: '5:00' }, { timestamp: '2:00' }];
  const moments = stepPhotoMoments(steps, 600);
  assert.equal(moments[0].seconds, 99, 'part-way to 2:00, not to 5:00');
  assert.equal(moments[2].seconds, 237, 'part-way from 2:00 to 5:00');
});

test('the last step is photographed soon after it begins, not far into the sign-off', () => {
  // Nine minutes into a twenty-minute video: part-way to the end would be 16:09.
  assert.deepEqual(whenTaken([{ timestamp: '9:00' }], 1200), [{ timestamp: '9:00', seconds: 598.5 }]);
});

test('the moment a photo was taken from, and who chose it, is kept with the photo', () => {
  // The author's choice is marked as such, and a reckoned moment as that.
  assert.deepEqual(stepPhotoMoments([{ timestamp: '0:10', photoTimestamp: '0:20' }, { timestamp: '1:00' }], 300).map((moment) => moment.chosen), [true, false]);

  const frame = stepFrameImage('0:10', 'data:image/jpeg;base64,AAAA', { seconds: 20, by: 'author' });
  assert.deepEqual(stepFrameTaken(frame), { seconds: 20, by: 'author' });
  assert.equal(stepFrameTaken(stepFrameImage('0:10', 'data:image/jpeg;base64,AAAA')), null);

  const taken = [{ seconds: 20, by: 'author' as const }, null, { seconds: 71.5, by: 'retaken' as const }, { seconds: 90, by: 'hand' as const }];
  const sheet = stepSheetImage('data:image/jpeg;base64,AAAA', { columns: 2, cellWidth: 640, cellHeight: 360, timestamps: ['0:10', '0:40', '1:00', '1:20'], taken });
  assert.equal(sheet.caption, 'Step photos|2|640x360|0:10,0:40,1:00,1:20|20m,,71.5r,90h');
  assert.ok(sheet.caption.length < 200, 'the cloud takes a caption of two hundred characters');
  assert.deepEqual(readStepSheet(sheet)?.taken, taken);
  assert.deepEqual(stepPhotoTaken({ finishedImages: [sheet] }, '1:00'), { seconds: 71.5, by: 'retaken' });
  assert.equal(stepPhotoTaken({ finishedImages: [sheet] }, '0:40'), null);

  // A sheet from before says nothing, reads as it always did, and is written as it always was.
  const old = stepSheetImage('data:image/jpeg;base64,AAAA', { columns: 2, cellWidth: 640, cellHeight: 360, timestamps: ['0:10', '0:40'] });
  assert.equal(old.caption, 'Step photos|2|640x360|0:10,0:40');
  assert.equal(readStepSheet(old)?.taken, undefined);
  assert.equal(stepPhotoTaken({ finishedImages: [old] }, '0:10'), null);
});

test('a step offers several moments to choose its photo from, the best guess first', () => {
  const steps = [{ timestamp: '1:00' }, { timestamp: '3:00' }];
  // Two minutes of step: the reckoned moment, then others across it.
  assert.deepEqual(stepCandidateSeconds(steps, 600, '1:00'), [138, 156, 120, 170.4, 102]);
  // The author's moment leads when there is one.
  assert.equal(stepCandidateSeconds([{ timestamp: '1:00', photoTimestamp: '1:30' }, { timestamp: '3:00' }], 600, '1:00')[0], 90);
  // A step of a few seconds has few moments worth telling apart.
  assert.ok(stepCandidateSeconds([{ timestamp: '1:00' }, { timestamp: '1:04' }], 600, '1:00').length <= 3);
  assert.deepEqual(stepCandidateSeconds(steps, 600, '9:99'), []);
});
