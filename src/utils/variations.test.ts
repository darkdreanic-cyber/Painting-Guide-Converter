import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinSection, optionGroups, pathThrough, sectionLabel, splitSection } from './variations.ts';

test('an option is written into the section, and read back out of it', () => {
  assert.deepEqual(splitSection('Skin (option: Light skin)'), { part: 'Skin', option: 'Light skin' });
  assert.deepEqual(splitSection('  Skin(Option:  dark skin ) '), { part: 'Skin', option: 'dark skin' });
  // Brackets that are not an option are part of the name.
  assert.deepEqual(splitSection('Armour (shoulder pads)'), { part: 'Armour (shoulder pads)' });
  assert.deepEqual(splitSection('Stage 1: Basecoats'), { part: 'Stage 1: Basecoats' });
  assert.equal(joinSection('Skin', 'Light skin'), 'Skin (option: Light skin)');
  assert.equal(joinSection('Skin', '  '), 'Skin');
  assert.equal(sectionLabel('Skin (option: Light skin)'), 'Skin · Light skin');
  assert.equal(sectionLabel('Armour'), 'Armour');
  assert.deepEqual(splitSection(joinSection('Cloak', 'Red scheme')), { part: 'Cloak', option: 'Red scheme' });
});

const steps = [
  'Priming',
  'Skin (option: Light skin)', 'Skin (option: Light skin)',
  'Skin (option: Dark skin)', 'skin (option: dark skin)', 'Skin (option: Dark skin)',
  'Armour',
  // One named option alone is no choice.
  'Cloak (option: Red)',
  'Base (option: Snow)', 'Base (option: Desert)',
].map((section) => ({ section }));

test('a guide\'s forks are the parts that name two or more options', () => {
  const groups = optionGroups(steps);
  assert.deepEqual(groups.map((g) => `${g.part}: ${g.options.join(' / ')} @ ${g.steps.map((s) => s.index).join(',')}`), [
    'Skin: Light skin / Dark skin @ 1,2,3,4,5',
    'Base: Snow / Desert @ 8,9',
  ]);
  // However it was capitalised, a step belongs to the option as first written.
  assert.equal(groups[0].steps[3].option, 'Dark skin');
});

test('following a guide takes one option at each fork and skips the others', () => {
  assert.deepEqual(pathThrough(steps), [0, 1, 2, 6, 7, 8], 'the first of each, until something is chosen');
  assert.deepEqual(pathThrough(steps, { 1: 'Dark skin', 8: 'desert' }), [0, 3, 4, 5, 6, 7, 9]);
  assert.deepEqual(pathThrough(steps, { 1: 'An option that is gone' }), [0, 1, 2, 6, 7, 8]);
  assert.deepEqual(pathThrough([{ section: 'Armour' }, { section: 'Trim' }]), [0, 1]);
});
