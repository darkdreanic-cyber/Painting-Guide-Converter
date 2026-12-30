import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { cleanGuide } from '../library/cleanGuide.ts';
import { namedParts, partKey, partsTag, withPartNamed } from './parts.ts';
import { recipesOf } from './recipes.ts';

const step = (section: string, title: string, part?: string) => ({ stepNumber: 1, section, title, instruction: '', paintsUsed: [], part });

test('what the model says each step paints is kept in one tag, a section being what most of its steps are', () => {
  const tag = partsTag([
    step('Details', 'Pick out the belts', 'leather'),
    step('Details', 'Shade them', 'leather'),
    step('Details', 'A stray lens', 'eyes'),
    step('The cape (option: Red)', 'Basecoat', 'cloth'),
    step('The cape (option: Blue)', 'Basecoat', 'cloth'),
    step('Finishing', 'Varnish', 'other'),
    step('Trim', 'Gold', 'not a part'),
  ]);
  assert.ok(tag);
  assert.match(tag, /^parts:[0-9a-z]{8}$/, 'two sections, four characters each, and nothing a tag list would split');
  const named = namedParts([tag, 'Ultramarines']);
  assert.equal(named.get(partKey('Details')), 'leather');
  // Every way of painting the part is the same part.
  assert.equal(named.get(partKey('The cape (option: Green)')), 'cloth');
  assert.equal(named.get(partKey('the CAPE')), 'cloth');
  // "other", and a word that is no part, say nothing.
  assert.equal(named.has(partKey('Finishing')), false);
  assert.equal(named.has(partKey('Trim')), false);
  assert.equal(partsTag([step('Trim', 'Gold')]), null);
  // Long guides: the tag still fits the cloud's 80 characters.
  const long = partsTag(Array.from({ length: 40 }, (_, i) => step(`Section ${i}`, 'x', 'armour')));
  assert.ok(long && long.length <= 80);
});

test('the recipe book files a recipe where the guide says, before guessing from its words', () => {
  const base = cleanGuide({ id: 'g', title: 'g', steps: [step('Details', 'Pick out the belts'), step('Armour', 'Basecoat the plates')] });
  assert.ok(base);
  const guide = (tags: Array<string>): PaintingGuide => ({ ...base, tags });
  // Guessed: "Details" says nothing, "belts" in a title says leather.
  assert.deepEqual(recipesOf(guide([])).map((recipe) => recipe.subject), ['leather', 'armour']);
  // The model said otherwise, and is believed.
  const said = partsTag([step('Details', '', 'eyes')]);
  assert.ok(said);
  assert.deepEqual(recipesOf(guide([said])).map((recipe) => recipe.subject), ['eyes', 'armour']);
  // Filed by hand, "Everything else" included; the other tags are left alone.
  const filed = withPartNamed(withPartNamed(guide([said, 'needs-review']), 'Details', 'weapons'), 'Armour', 'other');
  assert.deepEqual(recipesOf(filed).map((recipe) => recipe.subject), ['weapons', 'other']);
  assert.deepEqual(filed.tags.filter((tag) => !tag.startsWith('parts:')), ['needs-review']);
  assert.equal(filed.tags.filter((tag) => tag.startsWith('parts:')).length, 1);
  // A section renamed since goes back to being guessed.
  assert.deepEqual(recipesOf({ ...filed, steps: [step('Belts and pouches', 'Pick them out')] }).map((recipe) => recipe.subject), ['leather']);
});
