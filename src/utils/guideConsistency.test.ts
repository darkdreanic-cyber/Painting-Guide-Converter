import test from 'node:test';
import assert from 'node:assert/strict';
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { buildLibraryContext, reconcilePaints } from './guideConsistency';
import { findKnownPaint, KNOWN_PAINT_COUNT, paintKey } from './paintCatalog';

const paint = (name: string, brand = 'Citadel', extra: object = {}) => ({
  name,
  brand,
  finish: 'Matte' as const,
  hexColor: '#123456',
  areaApplied: 'Armour',
  ...extra,
});
const step = (paintsUsed: Array<string>, section = 'Armour'): GuideStep => ({
  stepNumber: 1,
  section,
  title: 'Step',
  instruction: 'Do it.',
  paintsUsed,
});

test('paint names are compared without spelling, case or brand noise', () => {
  assert.equal(paintKey('Citadel Retributor Armor (Base)'), 'retributor armour');
  assert.equal(paintKey("Bugman's Glow"), paintKey('bugmans glow'));
  assert.equal(paintKey('Waaagh! Flesh'), 'waaagh flesh');
  assert.equal(paintKey('Mechanicus Standard Gray'), paintKey('Mechanicus Standard Grey'));
  assert.equal(paintKey('  Nuln   Oil  '), 'nuln oil');
});

test('the catalogue knows common Citadel paints and files them correctly', () => {
  assert.ok(KNOWN_PAINT_COUNT > 180, `only ${KNOWN_PAINT_COUNT} paints`);
  assert.deepEqual(findKnownPaint('nuln oil'), {
    name: 'Nuln Oil', brand: 'Citadel', range: 'Shade', finish: 'Wash / Shade', hexColor: '#14100E',
  });
  assert.equal(findKnownPaint('Retributor Armor')?.finish, 'Metallic');
  assert.equal(findKnownPaint('Blood Angels Red')?.finish, 'Contrast / Speedpaint');
  assert.equal(findKnownPaint('Typhus Corrosion')?.finish, 'Technical');
  assert.equal(findKnownPaint('Macragge Blue', 'Games Workshop')?.range, 'Base');
  assert.equal(findKnownPaint('Macragge Blue', 'Other')?.brand, 'Citadel', 'an unstated maker is filled in');
  assert.equal(findKnownPaint('White Scar', 'Vallejo'), undefined, 'another maker’s paint is left alone');
  assert.equal(findKnownPaint('Made Up Mauve'), undefined);
});

test('known paints are corrected, duplicates merged, and unknown ones kept as given', () => {
  const { paints } = reconcilePaints(
    [
      paint('macragge blue', 'Citadel', { finish: 'Gloss', range: 'Layer' }),
      paint('Retributor Armor', 'citadel', { areaApplied: 'Trim' }),
      paint('Macragge Blue', 'Citadel', { areaApplied: 'Shoulder pads', alternatives: ['Kantor Blue'] }),
      paint('Bold Titanium White', 'Pro Acryl', { hexColor: '#FFFFFF' }),
    ],
    []
  );
  assert.deepEqual(paints.map((p) => p.name), ['Macragge Blue', 'Retributor Armour', 'Bold Titanium White']);
  const blue = paints[0];
  assert.deepEqual(
    [blue.range, blue.finish, blue.hexColor, blue.areaApplied, blue.alternatives],
    ['Base', 'Matte', '#0D407F', 'Armour, Shoulder pads', ['Kantor Blue']]
  );
  assert.equal(paints[1].finish, 'Metallic');
  assert.deepEqual([paints[2].brand, paints[2].hexColor], ['Pro Acryl', '#FFFFFF'], 'untouched');
});

test('steps use the paint list’s spelling, and a known paint only a step names joins the list', () => {
  const { paints, steps } = reconcilePaints(
    [paint('Macragge Blue'), paint('Speedy Shadow', 'Army Painter')],
    [
      step(['macragge blue', 'Citadel Nuln Oil', 'water', 'speedy shadow', 'Macragge Blue']),
      step(['Mystery Mix', ''], 'Basing'),
    ]
  );
  assert.deepEqual(steps[0].paintsUsed, ['Macragge Blue', 'Nuln Oil', 'Speedy Shadow']);
  assert.deepEqual(steps[1].paintsUsed, ['Mystery Mix'], 'an unknown name is kept, not guessed at');
  assert.deepEqual(paints.map((p) => p.name), ['Macragge Blue', 'Speedy Shadow', 'Nuln Oil']);
  const added = paints[2];
  assert.deepEqual([added.finish, added.areaApplied], ['Wash / Shade', 'Armour'], 'filed where it was used');
});

const guide = (over: Partial<PaintingGuide>): PaintingGuide =>
  ({
    instructor: 'Duncan Rhodes',
    model: { name: 'Intercessor', gameSystem: 'Warhammer 40,000', unitType: '', scale: '' },
    faction: { name: 'Ultramarines', subfaction: '2nd Company', colorSchemeSummary: '' },
    paints: [paint('Macragge Blue'), paint('Nuln Oil')],
    ...over,
  }) as PaintingGuide;

test('the library summary lists what is already there, most used first, and stays short', () => {
  assert.equal(buildLibraryContext([]), '');
  const context = buildLibraryContext([
    guide({}),
    guide({ instructor: 'Unknown Instructor', faction: { name: 'Orks', colorSchemeSummary: '' } }),
    guide({ instructor: 'Duncan Rhodes' }),
  ]);
  assert.match(context, /^Instructors: Duncan Rhodes$/m, 'placeholders are left out');
  assert.match(context, /^Factions: 2nd Company; Ultramarines; Orks$/m);
  assert.match(context, /^Paints: Macragge Blue \(Citadel\); Nuln Oil \(Citadel\)$/m);

  const many = Array.from({ length: 200 }, (_, i) =>
    guide({ instructor: `Instructor number ${i} with a long name`, model: { name: `Model ${i} ${'x'.repeat(60)}`, gameSystem: 'G', unitType: '', scale: '' } })
  );
  assert.ok(buildLibraryContext(many).length <= 1800);
});
