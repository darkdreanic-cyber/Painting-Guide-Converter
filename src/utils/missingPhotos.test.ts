import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanGuide } from '../library/cleanGuide.ts';
import { guidesMissingPhotos, stepsMissingPhotos } from './missingPhotos.ts';
import { stepSheetImage } from './stepPhotos.ts';

const step = (title: string, timestamp?: string) => ({ title, instruction: 'Paint it.', paintsUsed: [], timestamp });
const guide = (extra: object) => {
  const made = cleanGuide({ id: 'g', title: 'Captain', sourceVideo: { fileName: 'captain.mp4' }, ...extra });
  if (!made) {throw new Error('not a guide');}
  return made;
};
const finished = { id: 'f1', dataUrl: 'data:image/jpeg;base64,AAAA', caption: 'Front', source: 'video-frame' };

test('a step with a time and no photo wants one; a step with no time cannot have one', () => {
  const sheet = stepSheetImage('data:image/jpeg;base64,AAAA', { columns: 1, cellWidth: 640, cellHeight: 360, timestamps: ['0:30'] });
  const whole = guide({ steps: [step('Basecoat', '0:30'), step('Shade', '2:10'), step('Varnish'), step('Shade again', '2:10')], finishedImages: [finished, sheet] });
  assert.deepEqual(stepsMissingPhotos(whole), ['2:10']);
  assert.deepEqual(guidesMissingPhotos([whole]).map((each) => [each.steps, each.noFinishedPhoto]), [[1, false]]);
});

test('a guide with every photo, a guide with no times and a PDF guide are not counted as damaged', () => {
  const sheet = stepSheetImage('data:image/jpeg;base64,AAAA', { columns: 1, cellWidth: 640, cellHeight: 360, timestamps: ['0:30'] });
  const whole = guide({ steps: [step('Basecoat', '0:30')], finishedImages: [finished, sheet] });
  const untimed = guide({ steps: [step('Basecoat')], finishedImages: [finished] });
  const pdf = guide({ sourceVideo: { fileName: 'captain.pdf' }, steps: [step('Basecoat', '0:30')] });
  assert.deepEqual(guidesMissingPhotos([whole, untimed, pdf]), []);
  // Everything gone: both kinds are counted.
  const stripped = guide({ steps: [step('Basecoat', '0:30'), step('Shade', '2:10')] });
  assert.deepEqual(guidesMissingPhotos([stripped]).map((each) => [each.steps, each.noFinishedPhoto]), [[2, true]]);
});
