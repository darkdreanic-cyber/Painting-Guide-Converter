import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUnnamed, namedOnly, subjectFromTitle } from './naming.ts';

test('a name that only says it is not known is no name', () => {
  assert.ok(['', '  ', 'Unknown', 'unknown model', 'Unspecified Faction', 'N/A', 'Not shown', 'None'].every(isUnnamed));
  assert.ok(['Primaris Captain', 'Nonesuch', 'Infantry'].every((name) => !isUnnamed(name)));
  assert.equal(isUnnamed(undefined), true);
  // What is known is shown; what is not is left off, not printed as "Unknown".
  assert.equal(namedOnly(['Character / HQ', '28mm']), 'Character / HQ · 28mm');
  assert.equal(namedOnly(['Unknown', '28mm']), '28mm');
  assert.equal(namedOnly(['Unknown', 'Unknown']), '');
});

test('with no model named, a tutorial\'s title says what it paints', () => {
  assert.equal(subjectFromTitle('Painting Faces - Light Skin'), 'Faces - Light Skin');
  assert.equal(subjectFromTitle('Wet Blending - Citadel Masterclass'), 'Wet Blending');
  assert.equal(subjectFromTitle('Citadel Masterclass (Painting Faces - Dark Skin)'), 'Faces - Dark Skin');
  assert.equal(subjectFromTitle('How to paint a Space Marine helmet'), 'Space Marine helmet');
  assert.equal(subjectFromTitle('Tutorial: Painting the Red Gobbo'), 'Red Gobbo');
  // Nothing left to say: the title as it is, never an empty name.
  assert.equal(subjectFromTitle('Masterclass'), 'Masterclass');
});
