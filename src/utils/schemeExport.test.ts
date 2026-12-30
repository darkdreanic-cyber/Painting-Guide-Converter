import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import { guideAsScheme } from './schemeExport';

const guide = buildGuideFromModelJson(
  JSON.stringify({
    title: 'Captain in blue',
    instructor: 'Duncan Rhodes',
    model: { name: 'Primaris Captain' },
    paints: [{ name: 'Macragge Blue', brand: 'Citadel' }, { name: 'Nuln Oil', brand: 'Citadel' }, { name: 'Abaddon Black', brand: 'Citadel' }, { name: 'Kimera Red', brand: 'Kimera' }],
    steps: [
      { section: 'Armour', title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], thinningRatio: '2:1' },
      { section: 'Armour', title: 'Recess shade', instruction: 'Into the lines only.', paintsUsed: ['Nuln Oil'], instructorTip: 'Let it dry fully.' },
      { section: 'Lenses', title: 'Red lenses', instruction: 'A dot of red.', paintsUsed: ['Kimera Red'] },
      { section: 'armour', title: 'Shadows', instruction: 'Mix the blue and black and glaze the lower panels.', paintsUsed: ['Macragge Blue', 'Abaddon Black'] },
      { section: 'Skin', variation: 'Dark skin', title: 'Basecoat the face', instruction: 'Smooth coat.', paintsUsed: ['Macragge Blue'] },
    ],
  }),
  { fileName: 'captain.mp4', mimeType: 'video/mp4', fileSize: 1 },
  []
);

test('a guide becomes a scheme the dashboard can read: zones by part, steps by paint id', () => {
  const scheme = guideAsScheme(guide, '2026-01-01T00:00:00.000Z');
  assert.deepEqual([scheme.schemaVersion, scheme.name, scheme.createdAt], [3, 'Primaris Captain (Duncan Rhodes)', '2026-01-01T00:00:00.000Z']);
  assert.deepEqual(scheme.zones.map((zone) => `${zone.name}: ${zone.steps.length}`), ['Armour: 3', 'Lenses: 0', 'Skin · Dark skin: 1']);

  const [basecoat, shade, shadows] = scheme.zones[0].steps;
  assert.deepEqual([basecoat.paintId, basecoat.techniques, basecoat.note], ['citadel:macragge-blue', ['Basecoat'], 'Basecoat. Two thin coats. Thinning: 2:1.']);
  assert.deepEqual([shade.paintId, shade.techniques], ['citadel:nuln-oil', ['Recess Shade', 'Wash']]);
  assert.match(shade.note, /Tip: Let it dry fully\.$/);
  // A mix: the first paint, with the others mixed in.
  assert.deepEqual([shadows.paintId, shadows.mix, shadows.techniques], ['citadel:macragge-blue', ['citadel:abaddon-black'], ['Glaze']]);
  // A paint the shared list does not hold cannot be a step there: what the guide said is kept as a note.
  assert.equal(scheme.zones[1].notes, 'Red lenses. A dot of red.');
  // Every id is its own, as the dashboard expects.
  const ids = [scheme.id, ...scheme.zones.flatMap((zone) => [zone.id, ...zone.steps.map((step) => step.id)])];
  assert.equal(new Set(ids).size, ids.length);
});
