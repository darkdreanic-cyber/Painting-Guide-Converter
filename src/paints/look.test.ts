import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findKnownPaint } from '../utils/paintCatalog.ts';
import { alternatives } from './data/alternatives.ts';
import { PAINTS, paintNamed, rangeOf } from './data/index.ts';
import { plateOf } from './data/plate.ts';
import { loadSurfaces, onSurfaces, surfaceOf, surfacesVersion } from './data/surface.ts';
import { knownPaint, lookOf } from './look.ts';

test('every paint in the catalogue is found again from the way a guide files it', () => {
  const lost = PAINTS.filter((paint) => {
    const filed = findKnownPaint(paint.name, paint.range === 'citadel' ? 'Citadel' : paint.brand, paint.range === 'citadel' ? paint.type : rangeOf(paint.range).label);
    const back = filed && knownPaint(filed);
    // The same paint, or one of the same name and colour: some pots are listed in two lines.
    return !back || back.name !== paint.name || (back.id !== paint.id && back.hex !== paint.hex && !paint.retired);
  });
  assert.deepEqual(lost.map((paint) => paint.id).slice(0, 12), []);
});

test('a guide\'s paint is shown in the catalogue\'s colour, and an unknown one in its own', () => {
  const blue = lookOf({ name: 'macragge blue', brand: 'Citadel', hexColor: '#0D407F' });
  assert.deepEqual([blue.known?.id, blue.hex, blue.fill], ['citadel:macragge-blue', '#31437B', '#31437b']);
  // A wash runs from its light tone to its dark one.
  const wash = lookOf({ name: 'Nuln Oil', brand: 'Citadel' });
  assert.match(wash.fill, /^linear-gradient\(135deg, #[0-9a-f]{6} 10%, #625956, #[0-9a-f]{6} 90%\)$/);
  assert.deepEqual(lookOf({ name: 'Kimera Red', brand: 'Kimera', hexColor: '#AA0000' }), { hex: '#AA0000', fill: '#AA0000' });
  assert.equal(lookOf(undefined).hex, '#94A3B8');
});

function named(name: string) {
  const paint = paintNamed(name);
  assert.ok(paint, name);
  return paint;
}

test('a paint is drawn as a plate of tiles: plain, metallic with its shine, or a wash that pools', async () => {
  // Before the measured numbers arrive a paint still has its plate, in its own colour.
  const early = paintNamed('Macragge Blue');
  assert.ok(early);
  assert.equal(surfaceOf(early.id), undefined);
  assert.equal(plateOf(early).style['--f'], '#31437b');
  const before = surfacesVersion();
  let told = 0;
  const stop = onSurfaces(() => {
    told += 1;
  });
  await loadSurfaces();
  stop();
  // Swatches already drawn are told once, and worked out again from the numbers.
  assert.equal(told, 1);
  assert.equal(surfacesVersion(), before + 1);
  await loadSurfaces();
  assert.equal(surfacesVersion(), before + 1, 'fetched once');
  const plain = plateOf(named('Macragge Blue'));
  assert.equal(plain.kind, 'paint');
  assert.deepEqual(Object.keys(plain.style).slice(0, 2), ['--f', '--g']);
  assert.equal(plain.style['--f'], '#31437b');
  assert.notEqual(plain.style['--g'], plain.style['--f'], 'the grooves are darker than the faces');

  const gold = plateOf(named('Retributor Armour'));
  assert.equal(gold.kind, 'metal');
  assert.ok(gold.style['--s'] && gold.style['--e'], 'a sweep of light and a bright edge');

  const wash = plateOf(named('Nuln Oil'));
  assert.equal(wash.kind, 'wash');
  assert.equal(wash.grain, false);
  assert.ok(wash.style['--a'] && wash.style['--c']);

  // Most paints were measured; one that was not still gets a plate, from paints like it.
  assert.ok(surfaceOf('citadel:macragge-blue'));
  const unmeasured = PAINTS.find((paint) => !surfaceOf(paint.id) && !paint.tones);
  assert.ok(unmeasured);
  assert.match(String(plateOf(unmeasured).style['--g']), /^#[0-9a-f]{6}$/);
});

test('stand-ins are the closest paints of other makers that do the same job', () => {
  const blue = paintNamed('Macragge Blue');
  assert.ok(blue);
  const stands = alternatives(blue);
  assert.ok(stands.length >= 2 && stands.length <= 3);
  assert.ok(stands.every((stand) => stand.paints[0].range !== 'citadel'), 'a Citadel paint gets other makers\' only');
  assert.ok(stands.every((stand) => (stand.distance ?? 0) < 6), 'all close in colour');
  // A wash is stood in for by washes; a metallic by metallics.
  const oil = paintNamed('Nuln Oil');
  assert.ok(oil);
  assert.ok(alternatives(oil).every((stand) => /wash|tone|ink/i.test(stand.paints[0].name) || stand.paints[0].type === 'Shade'));
  const gold = paintNamed('Retributor Armour');
  assert.ok(gold);
  assert.ok(alternatives(gold).every((stand) => stand.paints[0].metallic));
  // Another maker's paint gets the closest Citadel one first.
  const bone = knownPaint({ name: 'Bone White', brand: 'Vallejo' });
  assert.ok(bone);
  assert.equal(alternatives(bone)[0].paints[0].range, 'citadel');
});
