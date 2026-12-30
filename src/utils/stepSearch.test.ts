import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import type { PaintingGuide } from '../types/paintingGuide';
import { searchSteps, searchWords } from './stepSearch';

function guide(title: string, instructor: string, faction: string, steps: Array<object>, paints: Array<object> = []): PaintingGuide {
  return buildGuideFromModelJson(
    JSON.stringify({ title, instructor, model: { name: title }, faction: { name: faction }, steps, paints }),
    { fileName: `${title}.mp4`, mimeType: 'video/mp4', fileSize: 1 },
    []
  );
}

const captain = guide('Primaris Captain', 'Duncan Rhodes', 'Ultramarines', [
  { title: 'Basecoat the armour', section: 'Armour', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'] },
  { title: 'Gold trim', section: 'Details', instruction: 'Pick out the trim on the shoulder pads.', paintsUsed: ['Retributor Armour'], technique: 'Layering' },
  { title: 'Edge highlights', section: 'Armour', instruction: 'Run the side of the brush along the sharpest edges.', paintsUsed: ['Calgar Blue'], instructorTip: 'Less is more on the trim.' },
], [{ name: 'Retributor Armour', brand: 'Citadel', areaApplied: 'Shoulder trim and aquila' }]);
const stormcast = guide('Liberator', 'Louise Sugden', 'Stormcast Eternals', [
  { title: 'Armour', section: 'Gold', instruction: 'Basecoat all the armour gold.', paintsUsed: ['Retributor Armour'] },
  { title: 'Cloak', section: 'Cloth', instruction: 'A deep red, built up in thin layers.', paintsUsed: ['Khorne Red'] },
]);

const titles = (query: string) => searchSteps([captain, stormcast], query).map((hit) => `${hit.guide.title}: ${hit.step.title}`);

test('steps are found across guides, with what a step is ranked above what it mentions', () => {
  assert.deepEqual(titles('gold trim'), [
    // "Gold" and "trim" in the title.
    'Primaris Captain: Gold trim',
  ]);
  assert.deepEqual(titles('gold'), [
    'Primaris Captain: Gold trim',
    // The section is Gold, and the instruction says so too.
    'Liberator: Armour',
  ]);
  // A paint finds every step that uses it, in any guide.
  assert.deepEqual(new Set(titles('retributor')), new Set(['Primaris Captain: Gold trim', 'Liberator: Armour']));
  // The area a paint is for counts, even when the step does not say it.
  assert.deepEqual(titles('aquila'), ['Primaris Captain: Gold trim']);
  // A tip that mentions the word is the weakest match.
  assert.deepEqual(titles('trim'), ['Primaris Captain: Gold trim', 'Primaris Captain: Edge highlights']);
});

test('plurals, case and punctuation do not get in the way, and every word must be there', () => {
  assert.deepEqual(searchWords('  Edge-Highlights, please! '), ['edge', 'highlight', 'please']);
  assert.deepEqual(titles('EDGE highlight'), ['Primaris Captain: Edge highlights']);
  assert.deepEqual(titles('red cloak'), ['Liberator: Cloak']);
  assert.deepEqual(titles('red trim'), [], 'red is one guide, trim another');
  assert.deepEqual(titles(''), []);
  assert.deepEqual(titles('   '), []);
});

test('the guide a step belongs to narrows the search', () => {
  assert.deepEqual(titles('stormcast armour'), ['Liberator: Armour']);
  // Only the captain's steps, the one called armour first.
  assert.equal(titles('duncan armour')[0], 'Primaris Captain: Basecoat the armour');
  assert.ok(titles('duncan armour').every((title) => title.startsWith('Primaris Captain')));
  const [hit] = searchSteps([captain, stormcast], 'cloak');
  assert.equal(hit.index, 1, 'where the step is in its guide, for opening it there');
  assert.equal(searchSteps([captain, stormcast], 'armour', 1).length, 1);
});
