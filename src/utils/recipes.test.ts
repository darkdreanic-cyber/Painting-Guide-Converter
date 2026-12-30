import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import type { PaintingGuide } from '../types/paintingGuide';
import { buildRecipeBook, recipesOf, searchRecipes, subjectCounts } from './recipes';

const paint = (name: string, areaApplied: string, brand = 'Citadel') => ({ name, brand, areaApplied });
const step = (section: string, title: string, paintsUsed: Array<string>) => ({ section, title, instruction: `${title}.`, paintsUsed });

function guide(instructor: string, steps: Array<object>, paints: Array<object>): PaintingGuide {
  return buildGuideFromModelJson(
    JSON.stringify({ title: 'Captain', instructor, model: { name: 'Primaris Captain' }, faction: { name: 'Ultramarines' }, steps, paints }),
    { fileName: 'captain.mp4', mimeType: 'video/mp4', fileSize: 1 },
    []
  );
}

const PAINTS = [
  paint('Macragge Blue', 'Armour'), paint('Nuln Oil', 'Recesses'), paint('Calgar Blue', 'Armour edges'),
  paint('Retributor Armour', 'Trim'), paint('Reikland Fleshshade', 'Trim'),
  paint('Rhinox Hide', 'Pouches and belt'), paint('Mephiston Red', 'Cloak'),
];
const captain = guide('Duncan', [
  step('Armour', 'Basecoat', ['Macragge Blue']),
  step('Armour', 'Shade', ['Nuln Oil']),
  step('armour ', 'Edge highlight', ['Calgar Blue', 'Macragge Blue']),
  step('Trim', 'Gold trim', ['Retributor Armour']),
  step('Trim', 'Shade the gold', ['Reikland Fleshshade']),
  // A section that says nothing of what it is: the titles and where the paints go do.
  step('Details', 'Pick out the pouches', ['Rhinox Hide']),
  step('Cloak', 'Basecoat', ['Mephiston Red', 'Kimera Kolors Crimson']),
  // Back to the armour later on: a recipe of its own, not joined to the first.
  step('Armour', 'Final highlight', ['Calgar Blue']),
  // The same part painted two ways: each way is a recipe of its own.
  step('Skin (option: Light skin)', 'Basecoat', ['Rhinox Hide']),
  step('Skin (option: Dark skin)', 'Basecoat', ['Rhinox Hide']),
], PAINTS);

test('a guide\'s steps are cut into recipes where it moves on to another part of the model', () => {
  const recipes = recipesOf(captain);
  assert.deepEqual(
    recipes.map((r) => `${r.section} | ${r.subject} | ${r.colour} | ${r.steps.map((s) => s.index).join(',')} | ${r.paints.map((p) => p.name).join(', ')}`),
    [
      'Armour | armour | Blue | 0,1,2 | Macragge Blue, Nuln Oil, Calgar Blue',
      'Trim | armour | Metallic | 3,4 | Retributor Armour, Reikland Fleshshade',
      'Details | leather | Brown | 5 | Rhinox Hide',
      'Cloak | cloth | Red | 6 | Mephiston Red, Kimera Kolors Crimson',
      'Armour | armour | Blue | 7 | Calgar Blue',
      'Skin · Light skin | skin | Brown | 8 | Rhinox Hide',
      'Skin · Dark skin | skin | Brown | 9 | Rhinox Hide',
    ]
  );
  assert.equal(recipes[0].id, `${captain.id}:0`);
  // A paint a step names that the guide does not list is still shown, by name.
  assert.deepEqual(recipes[3].paints[1], { name: 'Kimera Kolors Crimson' });
});

test('recipes are counted by subject and found by any of their words', () => {
  const peachy = guide('Peachy', [step('Faces', 'Flesh basecoat', ['Rhinox Hide'])], PAINTS);
  const book = buildRecipeBook([captain, peachy]);
  assert.deepEqual(subjectCounts(book).map((s) => `${s.label}: ${s.count}`), ['Skin & flesh: 3', 'Leather & straps: 1', 'Cloth & robes: 1', 'Armour: 3']);
  assert.deepEqual(searchRecipes(book, 'calgar armour').map((r) => r.id), [`${captain.id}:0`, `${captain.id}:7`]);
  assert.deepEqual(searchRecipes(book, 'peachy').map((r) => r.id), [`${peachy.id}:0`]);
  assert.deepEqual(searchRecipes(book, 'red cloak').map((r) => r.section), ['Cloak']);
  assert.deepEqual(searchRecipes(book, 'dark skin').map((r) => r.section), ['Skin · Dark skin']);
  assert.equal(searchRecipes(book, '  ').length, book.length);
  assert.deepEqual(searchRecipes(book, 'zzz'), []);
});
