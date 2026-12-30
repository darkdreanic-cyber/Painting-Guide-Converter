import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFacetSummary,
  classifyColorFamily,
  createEmptyDatabase,
  deleteGuideFromDb,
  exportGuideToMarkdown,
  extractPaintCatalog,
  filterGuides,
  formatBytes,
  formatDurationMs,
  generateSqlSchemaDdl,
  getDatabaseSchemaSpec,
  normalizeHexColor,
  parseTimestampToSeconds,
  sanitizeGuide,
  upsertGuideInDb,
  validateGuide,
} from './guideDb';
import type { PaintingGuide } from '../types/paintingGuide';

const sampleGuideA: PaintingGuide = {
  id: 'guide_ultra_1',
  title: 'Ultramarines 2nd Company Intercessor',
  instructor: 'Duncan Rhodes',
  sourceVideo: {
    driveFileId: 'drv_001',
    fileName: 'ultramarines-intercessor.mp4',
    folderPath: 'Warhammer / Space Marines',
    durationLabel: '18:42',
  },
  model: {
    name: 'Primaris Intercessor',
    unitType: 'Infantry',
    scale: '28mm',
    gameSystem: 'Warhammer 40,000',
  },
  faction: {
    name: 'Ultramarines',
    subfaction: '2nd Company',
    colorSchemeSummary: 'Deep cobalt armor with gold shoulder trim and bone purity seals.',
  },
  metadata: {
    difficulty: 'Beginner',
    estimatedTimeMinutes: 45,
    primer: 'Macragge Blue Spray',
    brushesAndTools: ['Size 1 Sable', 'Medium Shade Brush'],
    techniques: ['Recess Shading', 'Edge Highlighting'],
    basingNotes: 'Astrogranite Debris washed with Nuln Oil',
  },
  paints: [
    {
      id: 'p1',
      name: 'Macragge Blue',
      brand: 'Citadel',
      range: 'Base',
      finish: 'Matte',
      hexColor: '#1E3F7F',
      areaApplied: 'Power armor basecoat',
    },
    {
      id: 'p2',
      name: 'Retributor Armour',
      brand: 'Citadel',
      range: 'Base',
      finish: 'Metallic',
      hexColor: '#C99B3B',
      areaApplied: 'Shoulder trim and aquila',
    },
    {
      id: 'p3',
      name: 'Nuln Oil',
      brand: 'Citadel',
      range: 'Shade',
      finish: 'Wash / Shade',
      hexColor: '#1A1C1E',
      areaApplied: 'Armor recesses and metallics',
    },
  ],
  steps: [
    {
      stepNumber: 1,
      section: 'Armor',
      title: 'Basecoat Power Armor',
      timestamp: '01:12',
      instruction: 'Apply two thin coats of Macragge Blue over all armor plates.',
      paintsUsed: ['Macragge Blue'],
      technique: 'Basecoating',
      thinningRatio: '2:1 paint to water',
      instructorTip: 'Let each thin coat dry fully to avoid brush texture.',
    },
    {
      stepNumber: 2,
      section: 'Trim',
      title: 'Paint Gold Shoulder Trim',
      timestamp: '07:45',
      instruction: 'Coat the pauldrons and chest aquila in Retributor Armour.',
      paintsUsed: ['Retributor Armour'],
      technique: 'Layering',
    },
  ],
  finishedImages: [
    {
      id: 'img_ultra_front',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      caption: 'Completed Ultramarine Intercessor front view',
      angle: 'Front',
      timestamp: '18:10',
      source: 'video-frame',
    },
  ],
  tags: ['space-marines', 'power-armor'],
  createdAt: '2026-01-10T10:00:00.000Z',
  updatedAt: '2026-01-10T10:00:00.000Z',
};

const sampleGuideB: PaintingGuide = {
  id: 'guide_dg_2',
  title: 'Grimdark Plague Marine Armor',
  instructor: 'Vince Venturella',
  sourceVideo: {
    driveFileId: 'drv_002',
    fileName: 'plague-marine-grimdark.mp4',
  },
  model: {
    name: 'Plague Marine',
    unitType: 'Infantry',
    scale: '28mm',
    gameSystem: 'Warhammer 40,000',
  },
  faction: {
    name: 'Death Guard',
    subfaction: 'Mortarion Anvil',
    colorSchemeSummary: 'Desaturated olive green with verdigris brass and rust streaks.',
  },
  metadata: {
    difficulty: 'Advanced',
    estimatedTimeMinutes: 90,
    primer: 'Black with Ivory Zenithal',
    brushesAndTools: ['Size 0 Sable', 'Airbrush 0.3mm'],
    techniques: ['Zenithal Priming', 'Oil Wash'],
  },
  paints: [
    {
      id: 'p4',
      name: 'Death Guard Green',
      brand: 'Citadel',
      range: 'Base',
      finish: 'Matte',
      hexColor: '#6E7A4C',
      areaApplied: 'Corroded ceramite',
    },
    {
      id: 'p5',
      name: 'Burnt Umber',
      brand: 'AK Interactive',
      range: 'Oil',
      finish: 'Satin',
      hexColor: '#5B3A29',
      areaApplied: 'Grime wash and streaks',
    },
    {
      id: 'p6',
      name: 'Nuln Oil',
      brand: 'Citadel',
      range: 'Shade',
      finish: 'Wash / Shade',
      hexColor: '#1A1C1E',
      areaApplied: 'Bolter casing',
    },
  ],
  steps: [
    {
      stepNumber: 1,
      section: 'Armor',
      title: 'Airbrush Olive Midtone',
      timestamp: '02:00',
      instruction: 'Spray thinned Death Guard Green from a 45-degree angle.',
      paintsUsed: ['Death Guard Green'],
      technique: 'Airbrushing',
    },
  ],
  finishedImages: [],
  tags: ['chaos', 'grimdark'],
  createdAt: '2026-02-15T12:00:00.000Z',
  updatedAt: '2026-02-15T12:00:00.000Z',
};

test('hex normalization and color family classification', () => {
  assert.equal(normalizeHexColor('#abc'), '#AABBCC');
  assert.equal(normalizeHexColor('1e3f7f'), '#1E3F7F');
  assert.equal(normalizeHexColor('invalid'), '#64748B');

  assert.equal(classifyColorFamily('#1E3F7F', 'Matte'), 'Blue');
  assert.equal(classifyColorFamily('#6E7A4C', 'Matte'), 'Green');
  assert.equal(classifyColorFamily('#5B3A29', 'Satin'), 'Brown');
  assert.equal(classifyColorFamily('#C99B3B', 'Metallic'), 'Metallic');
  assert.equal(classifyColorFamily('#1A1C1E', 'Wash / Shade'), 'Black & White');
});

test('validation rejects missing required fields and accepts valid guides', () => {
  const invalid = validateGuide({
    title: '  ',
    instructor: '',
    model: { name: '', unitType: 'Infantry', scale: '28mm', gameSystem: '40k' },
    faction: { name: '', colorSchemeSummary: '' },
    paints: [],
    steps: [],
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.title);
  assert.ok(invalid.errors.instructor);
  assert.ok(invalid.errors.modelName);
  assert.ok(invalid.errors.factionName);
  assert.ok(invalid.errors.paints);
  assert.ok(invalid.errors.steps);

  const valid = validateGuide(sampleGuideA);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('database upsert, update, and delete preserve integrity', () => {
  let db = createEmptyDatabase();
  db = upsertGuideInDb(db, sampleGuideA);
  db = upsertGuideInDb(db, sampleGuideB);
  assert.equal(db.guides.length, 2);

  // Update existing guide
  db = upsertGuideInDb(db, { ...sampleGuideA, title: 'Updated Ultramarines Guide' });
  assert.equal(db.guides.length, 2);
  const updated = db.guides.find((g) => g.id === sampleGuideA.id);
  assert.equal(updated?.title, 'Updated Ultramarines Guide');
  assert.equal(updated?.createdAt, sampleGuideA.createdAt);

  // Delete guide
  db = deleteGuideFromDb(db, sampleGuideB.id);
  assert.equal(db.guides.length, 1);
  assert.equal(db.guides[0].id, sampleGuideA.id);
});

test('cleaning a guide keeps its edit time, and saving it moves the edit time forward', () => {
  assert.equal(sanitizeGuide(sampleGuideA).updatedAt, sampleGuideA.updatedAt);
  const saved = upsertGuideInDb(createEmptyDatabase(), sampleGuideA).guides[0];
  assert.ok(saved.updatedAt > sampleGuideA.updatedAt);
});

test('filterGuides searches accurately by model, faction, paint colour, brand, and color family', () => {
  const all = [sampleGuideA, sampleGuideB];

  // Search by model
  assert.equal(filterGuides(all, { modelQuery: 'Intercessor' }).length, 1);
  assert.equal(filterGuides(all, { modelQuery: 'Plague' })[0].id, sampleGuideB.id);

  // Filter by faction
  assert.equal(filterGuides(all, { faction: 'Death Guard' }).length, 1);
  assert.equal(filterGuides(all, { faction: 'Ultramarines' })[0].id, sampleGuideA.id);

  // Search by paint color name
  assert.equal(filterGuides(all, { paintQuery: 'Macragge' }).length, 1);
  assert.equal(filterGuides(all, { paintQuery: 'Nuln Oil' }).length, 2);

  // Filter by paint brand
  assert.equal(filterGuides(all, { paintBrand: 'AK Interactive' }).length, 1);
  assert.equal(filterGuides(all, { paintBrand: 'Citadel' }).length, 2);

  // Filter by color family
  assert.equal(filterGuides(all, { colorFamily: 'Metallic' }).length, 1);
  assert.equal(filterGuides(all, { colorFamily: 'Green' })[0].id, sampleGuideB.id);

  // Combined intersection (faction + paint)
  assert.equal(
    filterGuides(all, { faction: 'Death Guard', paintQuery: 'Macragge' }).length,
    0
  );
  assert.equal(
    filterGuides(all, { faction: 'Death Guard', paintQuery: 'Burnt Umber' }).length,
    1
  );

  // Free-text multi-token search across steps + instructor + model
  assert.equal(
    filterGuides(all, { searchText: 'Duncan pauldrons' })[0].id,
    sampleGuideA.id
  );
});

test('extractPaintCatalog aggregates shared paints across guides', () => {
  const catalog = extractPaintCatalog([sampleGuideA, sampleGuideB]);
  const nulnOil = catalog.find((p) => p.name === 'Nuln Oil');
  assert.ok(nulnOil);
  assert.equal(nulnOil.usageCount, 2);
  assert.deepEqual(nulnOil.factions.sort(), ['Death Guard', 'Ultramarines']);
  assert.equal(catalog.length, 5);
});

test('buildFacetSummary computes counts for models, factions, and brands', () => {
  const facets = buildFacetSummary([sampleGuideA, sampleGuideB]);
  assert.equal(facets.models.length, 2);
  assert.equal(facets.factions.length, 2);
  assert.equal(facets.paintBrands.find((b) => b.value === 'Citadel')?.count, 2);
  assert.equal(facets.paintBrands.find((b) => b.value === 'AK Interactive')?.count, 1);
});

test('Markdown export, schema spec, SQL DDL, timestamp parser, and formatters work cleanly', () => {
  const md = exportGuideToMarkdown(sampleGuideA);
  assert.match(md, /# Ultramarines 2nd Company Intercessor/);
  assert.match(md, /Macragge Blue/);
  assert.match(md, /Basecoat Power Armor/);
  assert.match(md, /## Finished Model Photos/);
  assert.match(md, /Completed Ultramarine Intercessor front view/);

  const spec = getDatabaseSchemaSpec();
  assert.equal(spec.length, 5);
  assert.ok(spec.some((e) => e.tableName === 'guide_images'));
  assert.match(generateSqlSchemaDdl(), /CREATE TABLE painting_guides/);
  assert.match(generateSqlSchemaDdl(), /CREATE TABLE guide_images/);
  assert.equal(parseTimestampToSeconds('14:32'), 872);
  assert.equal(parseTimestampToSeconds('1:02:05'), 3725);
  assert.equal(parseTimestampToSeconds('invalid'), null);
  assert.equal(formatDurationMs('1122000'), '18:42');
  assert.equal(formatBytes(1572864), '1.5 MB');
});
