import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PaintingGuide } from '../types/paintingGuide';
import { askMessage, excerptsOf, questionWords, readAnswer, retrieveSteps } from './askLibrary';
import { buildGuideFromModelJson } from './guideExtraction';

function guide(title: string, instructor: string, steps: Array<object>): PaintingGuide {
  return buildGuideFromModelJson(
    JSON.stringify({ title, instructor, model: { name: title }, faction: { name: 'Ultramarines' }, steps, paints: [] }),
    { fileName: `${title}.mp4`, mimeType: 'video/mp4', fileSize: 1 },
    []
  );
}

const captain = guide('Captain', 'Duncan Rhodes', [
  { section: 'Armour', title: 'Basecoat the armour', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'] },
  { section: 'Leather', title: 'Worn leather pouches', instruction: 'Stipple a lighter brown on the edges of the pouches.', paintsUsed: ['Rhinox Hide', 'Gorthor Brown'], technique: 'Stippling', instructorTip: 'Keep the brush nearly dry.' },
  { section: 'Skin', variation: 'Dark skin', title: 'Basecoat', instruction: 'Catachan Fleshtone over the face.', paintsUsed: ['Catachan Fleshtone'], thinningRatio: '2:1' },
]);
const sergeant = guide('Sergeant', 'Louise Sugden', [
  { section: 'Belts', title: 'Leather belts', instruction: 'Basecoat brown, then glaze the leather darker towards the buckles.', paintsUsed: ['Mournfang Brown'] },
  { section: 'Base', title: 'Texture the base', instruction: 'Spread texture paste.', paintsUsed: ['Astrogranite'] },
]);

test('the words of a question that carry it', () => {
  assert.deepEqual(questionWords('How does Duncan do the worn leather on pouches?'), ['duncan', 'worn', 'leather', 'pouche']);
  assert.deepEqual(questionWords('what is the'), []);
});

test('the steps that bear on a question are found, the closest first, without needing every word', () => {
  const found = retrieveSteps([captain, sergeant], 'How does Duncan do worn leather?');
  assert.deepEqual(found.slice(0, 2).map((hit) => `${hit.guide.title}: ${hit.step.title}`), ['Captain: Worn leather pouches', 'Sergeant: Leather belts']);
  // Duncan's other steps follow: his name is in the question.
  assert.ok(found.length >= 3 && found.every((hit) => hit.guide.title === 'Captain' || hit.step.title === 'Leather belts'));
  assert.deepEqual(retrieveSteps([captain, sergeant], 'zenithal airbrushing'), []);
  assert.deepEqual(retrieveSteps([captain, sergeant], '   '), []);
  assert.equal(retrieveSteps([captain, sergeant], 'leather armour base skin', 2).length, 2);
});

test('excerpts tell a model where each step is from, and its reply is read back with its sources', () => {
  const hits = retrieveSteps([captain, sergeant], 'worn leather');
  const text = `${excerptsOf(hits)}\n\n${excerptsOf(retrieveSteps([captain], 'dark skin'))}`;
  assert.match(text, /^\[1\] From "Captain" \(Captain, Ultramarines; instructor: Duncan Rhodes\), step 2: Worn leather pouches\nPart: Leather\. Technique: Stippling\nPaints: Rhinox Hide, Gorthor Brown\nStipple a lighter brown/);
  assert.match(text, /Tip: Keep the brush nearly dry\./);
  assert.match(text, /Part: Skin · Dark skin\. Thinning: 2:1/);
  assert.match(askMessage('  How? ', hits), /^Question: How\?\n\nExcerpts:\n\n\[1\]/);

  const read = readAnswer({ answer: ' Duncan stipples the edges [1]. Louise glazes instead [2] [9]. ', used: [2, '1', 40, 'x'] }, hits);
  assert.equal(read.answer, 'Duncan stipples the edges [1]. Louise glazes instead [2] [9].');
  assert.deepEqual(read.sources.map((source) => [source.number, source.hit.step.title]), [[1, 'Worn leather pouches'], [2, 'Leather belts']]);
  assert.deepEqual(readAnswer(null, hits), { answer: '', sources: [] });
});
