import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintNamed } from './data/index.ts';
import { coverageOf, ownedKey, ownedKeyOf, ownedPaints, searchCatalogue, swapFor } from './swap.ts';

const citadel = (name: string) => ({ name, brand: 'Citadel' });

test('a guide\'s paint is rewritten in another range: the closest paint that does the same job', () => {
  const blue = swapFor(citadel('Macragge Blue'), { kind: 'range', range: 'vallejo-game' });
  assert.ok(blue?.to && !blue.same);
  assert.equal(blue.to.range, 'vallejo-game');
  assert.ok((blue.distance ?? 99) < 12, `${blue.to.name} at ${blue.distance}`);
  // A wash is swapped for a wash and a metallic for a metallic, never for a paint of the same colour.
  const oil = swapFor(citadel('Nuln Oil'), { kind: 'range', range: 'army-painter' });
  assert.match(oil?.to?.type ?? '', /Shade|Contrast|Instant|Glaze|Transparent/);
  assert.equal(swapFor(citadel('Retributor Armour'), { kind: 'range', range: 'vallejo-model' })?.to?.metallic, true);
  // A paint of the target range is itself; one the catalogue lacks has no colour to match.
  assert.deepEqual(
    [swapFor(citadel('Macragge Blue'), { kind: 'range', range: 'citadel' })?.same, swapFor({ name: 'Kimera Red', brand: 'Kimera' }, { kind: 'range', range: 'citadel' })],
    [true, null]
  );
});

test('owned paints are remembered the way a guide files them, whichever way they were ticked', () => {
  const kantor = paintNamed('Kantor Blue');
  const bone = paintNamed('Vallejo GC: Bone White');
  assert.ok(kantor && bone);
  assert.equal(ownedKeyOf(kantor), 'citadel::kantor blue');
  assert.equal(ownedKeyOf(kantor), ownedKey(citadel('Kantor Blue')));
  assert.equal(ownedKeyOf(bone), 'vallejo::bone white');
  assert.deepEqual(ownedPaints(['citadel::kantor blue', 'vallejo::bone white', 'kimera::kimera red', 'nonsense']).map((p) => p.id), [kantor.id, bone.id]);
});

test('how much of a guide someone has: on the shelf, close enough, or to buy', () => {
  const guide = [citadel('Macragge Blue'), citadel('Retributor Armour'), citadel('Nuln Oil'), citadel('Mephiston Red'), { name: 'Kimera Red', brand: 'Kimera' }];
  // Nothing owned: everything is to buy.
  assert.deepEqual(coverageOf(guide, new Set()), { have: 0, close: 0, need: 5, total: 5 });
  const shelf = new Set([
    'citadel::macragge blue', // The very paint.
    'kimera::kimera red', // Owned, though the catalogue does not know it.
    ownedKey({ name: swapFor(citadel('Mephiston Red'), { kind: 'range', range: 'vallejo-game' })?.to?.name ?? '', brand: 'Vallejo' }), // Another maker's red.
  ]);
  const coverage = coverageOf(guide, shelf);
  assert.equal(coverage.have, 2);
  assert.equal(coverage.have + coverage.close + coverage.need, 5);
  assert.ok(coverage.need >= 2, 'no gold and no black wash on the shelf');
  // With the shelf as the target, the owned red stands in for Mephiston Red; there is no wash to stand in for Nuln Oil.
  assert.equal(swapFor(citadel('Mephiston Red'), { kind: 'owned', keys: shelf })?.to?.range, 'vallejo-game');
  assert.equal(swapFor(citadel('Nuln Oil'), { kind: 'owned', keys: shelf })?.to, undefined);
});

test('a paint is found in the catalogue by any of its words, to tick it as owned', () => {
  assert.deepEqual(searchCatalogue('macragge blue citadel base').map((p) => p.id), ['citadel:macragge-blue']);
  assert.ok(searchCatalogue('pro acryl white').some((p) => p.name === 'Bold Titanium White'));
  assert.equal(searchCatalogue('blue').length, 40, 'no more than a screenful');
  assert.deepEqual(searchCatalogue('  '), []);
});
