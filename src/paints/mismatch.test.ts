import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PaintColor, PaintingGuide } from '../types/paintingGuide.ts';
import { paintNamed } from './data/index.ts';
import { paintMismatches, withPaintFixed, withPaintKept } from './mismatch.ts';

const paint = (name: string, brand: string, more: Partial<PaintColor> = {}): PaintColor => ({
  id: `p_${name}`, name, brand, finish: 'Matte', hexColor: '#888888', areaApplied: 'Armour', ...more,
});
const guide = (paints: Array<PaintColor>, steps: Array<Array<string>> = [], tags: Array<string> = []) =>
  ({ id: 'g', paints, steps: steps.map((paintsUsed, i) => ({ stepNumber: i + 1, section: 'Armour', title: `Step ${i + 1}`, instruction: '', paintsUsed })), tags }) as PaintingGuide;

test('a paint that does not agree with the library is flagged, with what was probably meant', () => {
  const found = paintMismatches(
    guide([
      paint('Macragge Blue', 'Citadel'), // Right.
      paint('Bone White', 'Vallejo', { range: 'Vallejo Game Color' }), // Right.
      paint('Mephistan Red', 'Citadel'), // Misspelt.
      paint('Mournfang Brown', 'Vallejo'), // A Citadel paint, filed under another maker.
      paint('Retributor Armour', 'Unknown'), // No maker given.
      paint('Sunburst Zest', 'Citadel', { hexColor: '#F2C12E' }), // No such paint: nearest by colour.
      paint('Kimera Violet', 'Kimera Kolors'), // A maker the library does not hold: left alone.
    ])
  );
  assert.deepEqual(
    found.map((each) => `${each.paint.name}: ${each.kind}${each.byColour ? ' (by colour)' : ''} -> ${each.suggestions.map((s) => `${s.name} [${s.range}]`).join(', ')}`).slice(0, 3),
    [
      'Mephistan Red: spelling -> Mephiston Red [citadel]',
      'Mournfang Brown: not-found -> Mournfang Brown [citadel]',
      'Retributor Armour: maker -> Retributor Armour [citadel]',
    ]
  );
  const zest = found[3];
  assert.deepEqual([zest.paint.name, zest.kind, zest.byColour, zest.suggestions.length], ['Sunburst Zest', 'not-found', true, 3]);
  assert.ok(zest.suggestions.every((s) => s.range === 'citadel' || s.range === 'tone-pro'), 'from the maker the guide names');
  assert.match(zest.suggestions[0].name, /Yellow|Sunset|Yriel|Flash|Gold|Phalanx|Averland/);
  assert.equal(found.length, 4);
});

test('accepting a suggestion puts the paint right in the list and in every step', () => {
  const red = paintNamed('Mephiston Red');
  assert.ok(red);
  const before = guide(
    [paint('Mephistan Red', 'Citadel', { areaApplied: 'Cloak', hexColor: '#FF0000' }), paint('Nuln Oil', 'Citadel', { finish: 'Wash / Shade' })],
    [['Mephistan Red'], ['mephistan red', 'Nuln Oil']]
  );
  const after = withPaintFixed(before, 'p_Mephistan Red', red);
  assert.deepEqual(after.paints.map((p) => [p.name, p.brand, p.range, p.hexColor, p.areaApplied]), [
    ['Mephiston Red', 'Citadel', 'Base', red.hex.toUpperCase(), 'Cloak'],
    ['Nuln Oil', 'Citadel', undefined, '#888888', 'Armour'],
  ]);
  assert.deepEqual(after.steps.map((s) => s.paintsUsed), [['Mephiston Red'], ['Mephiston Red', 'Nuln Oil']]);
  assert.deepEqual(paintMismatches(after), []);

  // The guide already lists the right paint as well: the two become one, with both areas.
  const doubled = guide([paint('Mephiston Red', 'Citadel', { areaApplied: 'Cloak' }), paint('Mephistan Red', 'Citadel', { areaApplied: 'Plume' })], [['Mephistan Red', 'Mephiston Red']]);
  const merged = withPaintFixed(doubled, 'p_Mephistan Red', red);
  assert.deepEqual(merged.paints.map((p) => [p.name, p.areaApplied]), [['Mephiston Red', 'Cloak, Plume']]);
  assert.deepEqual(merged.steps[0].paintsUsed, ['Mephiston Red']);
  assert.equal(withPaintFixed(before, 'no such paint', red), before);
});

test('a paint kept as written is not flagged again', () => {
  const before = guide([paint('Mephistan Red', 'Citadel')]);
  assert.equal(paintMismatches(before).length, 1);
  const kept = withPaintKept(before, 'Mephistan Red');
  assert.deepEqual(kept.tags, ['kept-paint:mephistan red']);
  assert.deepEqual(paintMismatches(kept), []);
  assert.equal(withPaintKept(kept, 'Mephistan Red'), kept, 'once is enough');
});
