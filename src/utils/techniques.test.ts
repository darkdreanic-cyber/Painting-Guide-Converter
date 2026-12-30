import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import { stepsUsing, techniqueCounts, TECHNIQUES } from './techniques';

const guide = buildGuideFromModelJson(
  JSON.stringify({
    title: 'Captain',
    model: { name: 'Captain' },
    paints: [],
    steps: [
      { title: 'Prime black', instruction: 'Spray the model.', paintsUsed: [] },
      { title: 'Armour', instruction: 'Basecoat with two thin coats, then drybrush the cloak lightly.', paintsUsed: ['Macragge Blue'] },
      { title: 'Recesses', instruction: 'Run a dark wash into the lines.', paintsUsed: ['Nuln Oil'], technique: 'Recess shading' },
      { title: 'Edge highlights', instruction: 'Along every sharp edge.', paintsUsed: ['Calgar Blue'] },
      { title: 'Cloak', instruction: 'Several thin glazes towards the folds.', paintsUsed: ['Mephiston Red'], technique: 'Glazing' },
      { title: 'Tidy up', instruction: 'Fix any mistakes.', paintsUsed: [] },
    ],
  }),
  { fileName: 'captain.mp4', mimeType: 'video/mp4', fileSize: 1 },
  []
);

const technique = (id: string) => {
  const found = TECHNIQUES.find((each) => each.id === id);
  assert.ok(found, id);
  return found;
};

const titles = (id: string) => stepsUsing([guide], technique(id)).map((each) => each.step.title);

test('a step uses a technique when it names it, in its technique, title or instruction', () => {
  assert.deepEqual(titles('priming'), ['Prime black']);
  assert.deepEqual(titles('basecoat'), ['Armour']);
  assert.deepEqual(titles('drybrush'), ['Armour']);
  assert.deepEqual(titles('shade'), ['Recesses']);
  assert.deepEqual(titles('glaze'), ['Cloak']);
  // An edge highlight is a highlight too; it is listed first under the name it carries.
  assert.deepEqual(titles('edge'), ['Edge highlights']);
  assert.deepEqual(titles('highlight'), ['Edge highlights']);
  assert.deepEqual(titles('nmm'), []);
});

test('techniques are counted across the library, and every one says what it is', () => {
  assert.deepEqual(
    techniqueCounts([guide, guide]).map(({ technique: each, count }) => `${each.name}: ${count}`),
    ['Priming & undercoat: 2', 'Basecoat: 2', 'Shade & wash: 2', 'Edge highlight: 2', 'Highlight: 2', 'Drybrush: 2', 'Glaze: 2']
  );
  assert.ok(TECHNIQUES.every((each) => each.means.length > 60 && each.means.length < 320), 'a sentence or two each');
  assert.equal(new Set(TECHNIQUES.map((each) => each.id)).size, TECHNIQUES.length);
});
