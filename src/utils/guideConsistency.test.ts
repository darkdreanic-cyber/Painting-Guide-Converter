import test from 'node:test';
import assert from 'node:assert/strict';
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';
import { buildLibraryContext, reconcilePaints } from './guideConsistency';
import { catalogPaint, editDistance, findKnownPaint, KNOWN_PAINT_COUNT, KNOWN_PAINT_NAMES, paintKey } from './paintCatalog';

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
    name: 'Nuln Oil', brand: 'Citadel', range: 'Shade', finish: 'Wash / Shade', hexColor: '#625956',
  });
  assert.equal(findKnownPaint('Retributor Armor')?.finish, 'Metallic');
  assert.equal(findKnownPaint('Blood Angels Red')?.finish, 'Contrast / Speedpaint');
  assert.equal(findKnownPaint('Typhus Corrosion')?.finish, 'Technical');
  assert.equal(findKnownPaint('Macragge Blue', 'Games Workshop')?.range, 'Base');
  assert.equal(findKnownPaint('Macragge Blue', 'Other')?.brand, 'Citadel', 'an unstated maker is filled in');
  assert.equal(findKnownPaint('White Scar', 'Vallejo'), undefined, 'another maker’s paint is left alone');
  assert.equal(findKnownPaint('Made Up Mauve'), undefined);
});

const filed = (name: string, brand?: string, line?: string) => {
  const paint = findKnownPaint(name, brand, line);
  return paint && `${paint.brand} | ${paint.range} | ${paint.finish}`;
};

test('the catalogue holds other makers\' ranges, and files a paint by the maker the guide gives', () => {
  assert.ok(KNOWN_PAINT_COUNT > 3000, `only ${KNOWN_PAINT_COUNT} paints`);
  assert.equal(filed('Bone White', 'Vallejo'), 'Vallejo | Vallejo Game Color | Matte');
  assert.equal(filed('bold titanium white', 'Pro Acryl'), 'Monument Hobbies | Pro Acryl | Matte');
  assert.equal(filed('Grim Black', 'The Army Painter', 'Speedpaint'), 'The Army Painter | Warpaints Fanatic | Contrast / Speedpaint');
  assert.equal(filed('Strong Tone', 'Army Painter'), 'The Army Painter | Warpaints Fanatic | Wash / Shade');
  // The line a guide names narrows a maker with several.
  assert.equal(catalogPaint('Black', 'Vallejo', 'Model Color')?.range, 'vallejo-model');
  assert.equal(catalogPaint('Black', 'Vallejo', 'Game Color')?.range, 'vallejo-game');
  // A misheard name is put right within the maker's own paints, never across to another's.
  assert.equal(findKnownPaint('Bold Titanum Wite', 'Monument Hobbies')?.name, 'Bold Titanium White');
  assert.equal(findKnownPaint('Bold Titanum Wite', 'Citadel'), undefined);
  // A maker the catalogue does not hold: its paints are left as the guide has them.
  assert.equal(findKnownPaint('Macragge Blue', 'Kimera'), undefined);

  // With no maker given: Citadel's paint of that name, or the only maker's that has it.
  assert.equal(filed('Bold Titanium White'), 'Monument Hobbies | Pro Acryl | Matte');
  assert.equal(findKnownPaint('Black'), undefined, 'a name several makers use is no one\'s');
  // Paints sold before 2012, under the names older guides use.
  assert.equal(filed('Boltgun Metal'), 'Citadel | Classic | Metallic');
  assert.equal(filed('Devlan Mud'), 'Citadel | Shade | Wash / Shade');
  // A name that is a pot, an airbrush paint and a spray: the pot, unless the guide says otherwise.
  assert.equal(filed('Macragge Blue', 'Citadel'), 'Citadel | Base | Matte');
  assert.equal(filed('Macragge Blue', 'Citadel', 'Air'), 'Citadel | Air | Matte');
  assert.equal(filed('Macragge Blue spray', 'Citadel'), 'Citadel | Spray | Primer');
  assert.equal(filed('Chaos Black'), 'Citadel | Spray | Primer');

  // What a model is told of spellings stays Citadel's pots: every range would crowd out the video.
  assert.ok(KNOWN_PAINT_NAMES.length > 250 && KNOWN_PAINT_NAMES.length < 450, `${KNOWN_PAINT_NAMES.length} names`);
  assert.ok(KNOWN_PAINT_NAMES.includes('Balor Brown') && !KNOWN_PAINT_NAMES.includes('Bone White'));
});

test('known paints are corrected, duplicates merged, and unknown ones kept as given', () => {
  const { paints } = reconcilePaints(
    [
      paint('macragge blue', 'Citadel', { finish: 'Gloss', range: 'Layer' }),
      paint('Retributor Armor', 'citadel', { areaApplied: 'Trim' }),
      paint('Macragge Blue', 'Citadel', { areaApplied: 'Shoulder pads', alternatives: ['Kantor Blue'] }),
      paint('Kimera Titanium White', 'Kimera Kolors', { hexColor: '#FFFFFF' }),
    ],
    []
  );
  assert.deepEqual(paints.map((p) => p.name), ['Macragge Blue', 'Retributor Armour', 'Kimera Titanium White']);
  const blue = paints[0];
  assert.deepEqual(
    [blue.range, blue.finish, blue.hexColor, blue.areaApplied, blue.alternatives],
    ['Base', 'Matte', '#31437B', 'Armour, Shoulder pads', ['Kantor Blue']]
  );
  assert.equal(paints[1].finish, 'Metallic');
  assert.deepEqual([paints[2].brand, paints[2].hexColor], ['Kimera Kolors', '#FFFFFF'], 'untouched');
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

test('the same name from two makers is two paints, and a maker written before a name is taken off', () => {
  const { paints, steps } = reconcilePaints(
    [paint('Glossy Black', 'Vallejo'), paint('Glossy Black', 'Scale75'), paint('glossy black', 'Vallejo', { areaApplied: 'Boots' }), paint('Glossy Black', 'Unknown')],
    [step(['Vallejo Glossy Black', 'Scale75 Glossy Black', 'glossy black'])]
  );
  assert.deepEqual(paints.map((p) => `${p.name} (${p.brand})`), ['Glossy Black (Vallejo)', 'Glossy Black (Scale75)']);
  assert.match(paints[0].areaApplied, /Boots/, 'the same maker\'s twice over is still one');
  // Both makers' are spelled as the list spells them, which is the same word.
  assert.deepEqual(steps[0].paintsUsed, ['Glossy Black']);
});

test('a mix written as one name is listed as the paints in it, when each is known', () => {
  const { paints, steps } = reconcilePaints(
    [paint('Mephiston Red'), paint('Speedy Shadow', 'Army Painter')],
    [
      step(['Mephiston Red + Evil Sunz Scarlet 1:1']),
      step(['2 parts mephiston red and 1 part Speedy Shadow, with water']),
      // Not every part is a paint anyone knows: left as written.
      step(['Mephiston Red + Secret Sauce']),
      step(['Black and White Mystery']),
    ]
  );
  assert.deepEqual(steps[0].paintsUsed, ['Mephiston Red', 'Evil Sunz Scarlet']);
  assert.deepEqual(steps[1].paintsUsed, ['Mephiston Red', 'Speedy Shadow']);
  assert.deepEqual(steps[2].paintsUsed, ['Mephiston Red + Secret Sauce']);
  assert.deepEqual(steps[3].paintsUsed, ['Black and White Mystery']);
  assert.ok(paints.some((p) => p.name === 'Evil Sunz Scarlet'), 'a known paint found in a mix joins the list');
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

const near = (name: string, brand = 'Citadel') => findKnownPaint(name, brand)?.name;

test('a misheard or misspelt name is taken to mean the one paint it is nearest to', () => {
  // One letter out, as a transcript writes them.
  assert.equal(near('Baelor Brown'), 'Balor Brown');
  assert.equal(near('Cantor Blue'), 'Kantor Blue');
  // The same letters, spaced differently.
  assert.equal(near('Agrax Earth Shade'), 'Agrax Earthshade');
  assert.equal(near('Lead Belcher'), 'Leadbelcher');
  // Two letters out in a longer name.
  assert.equal(near('Macrag Blue'), 'Macragge Blue');
  assert.equal(near('Retributer Armor'), 'Retributor Armour');
  // With no maker given it is still tried; another maker's paint is left alone.
  assert.equal(near('Baelor Brown', 'Other'), 'Balor Brown');
  assert.equal(near('Baelor Brown', 'Vallejo'), undefined);
  // Too far from anything, or too short to tell: left as written.
  assert.equal(near('Zzyzx Purple'), undefined);
  assert.equal(near('Blue'), undefined);
  assert.equal(near('Bold Titanium White'), undefined);

  assert.equal(editDistance('baelorbrown', 'balorbrown', 2), 1);
  assert.equal(editDistance('kitten', 'sitting', 3), 3);
  assert.equal(editDistance('kitten', 'sitting', 2), 3, 'gives up once past the limit');
  assert.equal(editDistance('abc', 'abcdefgh', 2), 3);

  const { paints, steps, respelled } = reconcilePaints(
    [
      { name: 'Baelor Brown', brand: 'Citadel', finish: 'Matte', hexColor: '#000000', areaApplied: 'Leather' },
      { name: 'Balor Brown', brand: 'Citadel', finish: 'Matte', hexColor: '#000000', areaApplied: 'Straps' },
      { name: 'macragge blue', brand: 'Citadel', finish: 'Matte', hexColor: '#000000', areaApplied: 'Armour' },
    ],
    [{ stepNumber: 1, section: 'Leather', title: 'Leather', instruction: 'x', paintsUsed: ['Baelor Brown', 'Balor Brown', 'Nolan Oil'] }]
  );
  // The two spellings are one paint, and only the name that needed mending is noted.
  assert.deepEqual(paints.map((p) => `${p.name}: ${p.areaApplied}`), ['Balor Brown: Leather, Straps', 'Macragge Blue: Armour', 'Nuln Oil: Leather']);
  assert.deepEqual(steps[0].paintsUsed, ['Balor Brown', 'Nuln Oil']);
  assert.deepEqual(respelled, ['Balor Brown']);
});
