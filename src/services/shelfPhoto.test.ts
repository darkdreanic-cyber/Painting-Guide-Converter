import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchShelf } from './shelfPhoto';

test('labels read off a shelf are matched to the paint library, each paint once', () => {
  const finds = matchShelf({
    paints: [
      { name: 'Macragge Blue', brand: 'Citadel' },
      { name: 'MACRAGGE BLUE', brand: '' }, // A second pot of the same.
      { name: 'Bone White', brand: 'Vallejo Game Color' },
      { name: 'Mephistan Red', brand: 'Citadel' }, // Misread by a letter.
      { name: 'Bold Titanium White', brand: '' }, // No maker read: only one has it.
      { name: 'Wonder Glue', brand: 'Kimera' }, // Not a paint the library holds.
      { name: 'ab', brand: '' },
      null,
    ],
  });
  assert.deepEqual(
    finds.map((find) => `${find.read.name} -> ${find.paint ? `${find.paint.name} [${find.paint.range}]` : 'unknown'}${find.guessed ? ' (guess)' : ''}`),
    [
      'Macragge Blue -> Macragge Blue [citadel]',
      'Bone White -> Bone White [vallejo-game]',
      'Mephistan Red -> Mephiston Red [citadel] (guess)',
      'Bold Titanium White -> Bold Titanium White [pro-acryl]',
      'Wonder Glue -> unknown',
    ]
  );
  assert.deepEqual(matchShelf(null), []);
  assert.deepEqual(matchShelf({ paints: 'none' }), []);
});
