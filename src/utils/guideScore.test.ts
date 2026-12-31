import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerKeyOf, scoreGuide } from './guideScore.ts';
import type { ScoredGuide } from './guideScore.ts';

const KEY: ScoredGuide = {
  title: 'Captain',
  instructor: 'Duncan Rhodes',
  model: { name: 'Primaris Captain' },
  faction: { name: 'Ultramarines' },
  paints: [
    { name: 'Macragge Blue', brand: 'Citadel' }, { name: 'Nuln Oil', brand: 'Citadel' }, { name: 'Calgar Blue', brand: 'Citadel' },
    { name: 'Retributor Armour', brand: 'Citadel' },
  ],
  steps: [
    { title: 'Basecoat the armour', instruction: 'Two thin coats of Macragge Blue over all the armour panels.', paintsUsed: ['Macragge Blue'], timestamp: '0:30' },
    { title: 'Shade the recesses', instruction: 'Run Nuln Oil into the recesses between the plates.', paintsUsed: ['Nuln Oil'], timestamp: '2:10' },
    { title: 'Edge highlight', instruction: 'Pick out the sharpest edges with Calgar Blue.', paintsUsed: ['Calgar Blue'], timestamp: '4:00' },
    { title: 'Gold trim', instruction: 'Paint the shoulder trim and the aquila gold.', paintsUsed: ['Retributor Armour'], timestamp: '6:15' },
  ],
};

test('the answer key scores full marks against itself, however its paints are spelled', () => {
  const same = scoreGuide(KEY, { ...KEY, paints: KEY.paints?.map((paint) => ({ ...paint, name: paint.name.toUpperCase() })) });
  assert.equal(same.overall, 100);
  assert.deepEqual([same.paints.f1, same.steps.f1, same.stepPaints, same.times, same.names.score], [1, 1, 1, 1, 1]);
  assert.deepEqual([same.paints.missed, same.paints.extra, same.steps.missed, same.steps.repeated], [[], [], [], 0]);
});

test('what a guide got wrong is counted, and named', () => {
  const made: ScoredGuide = {
    instructor: 'Unknown Instructor',
    model: { name: 'Captain in Gravis armour' },
    faction: { name: 'Blood Angels' },
    paints: [
      { name: 'Macragge Blue', brand: 'Citadel' },
      { name: 'Nuln Oil', brand: 'Vallejo' }, // Not Citadel's Nuln Oil: another paint altogether.
      { name: 'Retributer Armor', brand: 'Citadel' }, // Misspelt: still the paint.
      { name: 'Mephiston Red', brand: 'Citadel' }, // Never used.
    ],
    steps: [
      // In another order, and worded differently: still found.
      { title: 'Trim in gold', instruction: 'The shoulder trim and aquila are painted gold.', paintsUsed: ['Retributor Armour'], timestamp: '6:20' },
      { title: 'Basecoat armour', instruction: 'Two thin coats of Macragge Blue on the armour panels.', paintsUsed: ['Macragge Blue'], timestamp: '1:30' },
      { title: 'Basecoat armour', instruction: 'Two thin coats of Macragge Blue on the armour panels.', paintsUsed: ['Macragge Blue'], timestamp: '1:30' },
      { title: 'Varnish', instruction: 'Spray with matt varnish outdoors.', paintsUsed: [] },
    ],
  };
  const score = scoreGuide(KEY, made);
  assert.deepEqual(score.paints.missed, ['Nuln Oil', 'Calgar Blue']);
  assert.deepEqual(score.paints.extra, ['Nuln Oil', 'Mephiston Red']);
  assert.equal(score.paints.recall, 0.5);
  assert.deepEqual([score.steps.matched, score.steps.expected, score.steps.made, score.steps.repeated], [2, 4, 4, 1]);
  assert.deepEqual(score.steps.missed, ['Shade the recesses', 'Edge highlight']);
  // The gold step is on time; the basecoat is a minute out.
  assert.equal(score.times, 0.5);
  assert.deepEqual(score.names, { model: true, faction: false, instructor: false, score: 1 / 3 });
  assert.ok(score.overall > 30 && score.overall < 60, `overall ${score.overall}`);
  assert.ok(scoreGuide(KEY, {}).overall < 6, 'an empty guide scores next to nothing');
});

test('an answer key is the scored parts of a guide and the name of its video', () => {
  const key = answerKeyOf({ ...KEY, sourceVideo: { fileName: 'captain.mp4' } });
  assert.equal(key.video, 'captain.mp4');
  assert.deepEqual(Object.keys(key.expected), ['title', 'instructor', 'model', 'faction', 'paints', 'steps']);
  assert.equal(scoreGuide(key.expected, KEY).overall, 100);
});

test('a step folded into another is told from one left out', () => {
  const [basecoat, shade, edge, trim] = KEY.steps ?? [];
  const made = scoreGuide(KEY, {
    ...KEY,
    steps: [
      basecoat,
      // The shade and the edge highlight written as one step: it reads as the shade, and carries the highlight's paint too.
      { ...shade, instruction: `${shade.instruction} Then edge highlight.`, paintsUsed: ['Nuln Oil', 'Calgar Blue'] },
      // The gold trim is simply not there.
    ],
  });
  assert.deepEqual(made.steps.missed, ['Edge highlight', 'Gold trim']);
  assert.deepEqual(made.steps.merged, ['Edge highlight'], 'merged: its paint went into another step');
  assert.ok(!made.steps.merged.includes('Gold trim'), 'missing: its paint is in no step that was made');

  // The same paint used again much later in the video is not that step folded in.
  const far = scoreGuide(KEY, {
    ...KEY,
    steps: [basecoat, { ...shade, paintsUsed: ['Nuln Oil', 'Retributor Armour'], timestamp: '2:10' }, edge],
  });
  assert.deepEqual(far.steps.missed, ['Gold trim']);
  assert.deepEqual(far.steps.merged, [], 'four minutes apart: left out, not merged');
  // Nothing missed, nothing merged.
  assert.deepEqual(scoreGuide(KEY, KEY).steps.merged, []);
  assert.ok(trim);
});
