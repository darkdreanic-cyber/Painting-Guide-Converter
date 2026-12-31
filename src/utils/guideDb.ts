import { isRedoCandidate } from './guideMaker';
import { colourFamily } from '../paints/colour.ts';
import { lookOf } from '../paints/look.ts';
import { sectionLabel } from './variations.ts';
import { paintMismatches } from '../paints/mismatch.ts';
import type {
  ColorFamily,
  FacetItem,
  FacetSummary,
  FinishedModelImage,
  GuideFilterQuery,
  GuideValidationResult,
  PaintCatalogEntry,
  PaintColor,
  PaintingGuide,
  SchemaEntitySpec,
} from '../types/paintingGuide';

export const DATABASE_SCHEMA_VERSION = '1.0.0';
export const DRIVE_DATABASE_FILENAME = 'brushwork-codex-guides.json';

export function normalizeHexColor(input: string | undefined): string {
  if (!input) {return '#64748B';}
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return '#64748B';
}

/** What each of the colour words stands under in the Paint Index, first match first. */
const FAMILY_OF: Array<[RegExp, ColorFamily]> = [
  [/black|white/, 'Black & White'],
  [/^grey$|bone|cream/, 'Neutral / Grey'],
  [/flesh|khaki|sand|brown|ochre/, 'Brown'],
  [/orange/, 'Orange'],
  [/yellow/, 'Yellow'],
  [/olive|green/, 'Green'],
  [/turquoise|teal/, 'Cyan'],
  [/purple|violet/, 'Purple'],
  [/blue/, 'Blue'],
  [/red|crimson|pink|magenta/, 'Red'],
];

/**
 * The colour family a paint stands under. Worked out the way the eye sees colour
 * (lightness, strength and hue in CIELAB), so a bone is not an orange and a dark teal
 * is not a grey.
 */
export function classifyColorFamily(hexInput: string, finish?: string): ColorFamily {
  if (finish === 'Metallic') {
    return 'Metallic';
  }
  const words = colourFamily(normalizeHexColor(hexInput).toLowerCase());
  return FAMILY_OF.find(([word]) => word.test(words))?.[1] ?? 'Neutral / Grey';
}

export function generateId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`;
}

/**
 * Parses "MM:SS" / "HH:MM:SS" into seconds. Tolerates what models actually
 * write: ranges ("1:20-1:35" uses the start), brackets, a trailing "s", time
 * spelt out ("4m35s", "1h 2m"), and bare seconds ("95"). A time written as a
 * clock is taken before any other number beside it: "Frame 12, at 4:35" is
 * 4:35, not twelve seconds.
 */
export function parseTimestampToSeconds(timestamp?: string): number | null {
  if (!timestamp) {return null;}
  const clock = /\d+(?::\d+){1,2}(?:\.\d+)?/.exec(timestamp);
  if (!clock) {
    const spelt = /(?:(\d+)\s*h(?:(?:ou)?rs?)?\b\s*)?(\d+)\s*m(?:in(?:ute)?s?)?(?:\b|(?=\d))\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?\b)?/i.exec(timestamp);
    if (spelt) {return Number(spelt[1] ?? 0) * 3600 + Number(spelt[2]) * 60 + Number(spelt[3] ?? 0);}
  }
  const match = clock ?? /\d+(?:\.\d+)?/.exec(timestamp);
  if (!match) {return null;}
  const parts = match[0].split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {return null;}
  if (parts.length === 1) {return parts[0];}
  if (parts.length === 2) {return parts[0] * 60 + parts[1];}
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export function validateGuide(guide: Partial<PaintingGuide>): GuideValidationResult {
  const errors: Record<string, string> = {};

  if (!guide.title || !guide.title.trim()) {
    errors.title = 'Guide title is required.';
  }
  if (!guide.instructor || !guide.instructor.trim()) {
    errors.instructor = 'Instructor name is required.';
  }
  if (!guide.model?.name || !guide.model.name.trim()) {
    errors.modelName = 'Model name is required.';
  }
  if (!guide.faction?.name || !guide.faction.name.trim()) {
    errors.factionName = 'Faction name is required.';
  }
  if (!guide.paints || guide.paints.length === 0) {
    errors.paints = 'Add at least one paint colour used in the guide.';
  } else {
    const hasInvalidPaint = guide.paints.some((p) => !p.name?.trim());
    if (hasInvalidPaint) {
      errors.paints = 'Every paint entry must have a paint name.';
    }
  }
  if (!guide.steps || guide.steps.length === 0) {
    errors.steps = 'Add at least one painting step.';
  } else {
    const hasInvalidStep = guide.steps.some((s) => !s.title?.trim() || !s.instruction?.trim());
    if (hasInvalidStep) {
      errors.steps = 'Every step must include a title and instruction.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/** Cleans a guide's fields. Not an edit, so an existing updatedAt is preserved. */
export function sanitizeGuide(raw: PaintingGuide): PaintingGuide {
  const now = new Date().toISOString();
  const paints: Array<PaintColor> = (raw.paints || []).map((paint, idx) => ({
    id: paint.id?.trim() || generateId(`paint_${idx + 1}`),
    name: paint.name.trim(),
    brand: paint.brand?.trim() || 'Other',
    range: paint.range?.trim() || undefined,
    finish: paint.finish || 'Matte',
    hexColor: normalizeHexColor(paint.hexColor),
    areaApplied: paint.areaApplied?.trim() || 'General',
    alternatives: (paint.alternatives || []).map((a) => a.trim()).filter(Boolean),
  }));

  const steps = (raw.steps || []).map((step, idx) => ({
    stepNumber: idx + 1,
    section: step.section?.trim() || 'General',
    title: step.title.trim(),
    timestamp: step.timestamp?.trim() || undefined,
    instruction: step.instruction.trim(),
    paintsUsed: (step.paintsUsed || []).map((p) => p.trim()).filter(Boolean),
    technique: step.technique?.trim() || undefined,
    thinningRatio: step.thinningRatio?.trim() || undefined,
    instructorTip: step.instructorTip?.trim() || undefined,
  }));

  const finishedImages: Array<FinishedModelImage> = (raw.finishedImages || [])
    .filter((img) => img && typeof img.dataUrl === 'string' && img.dataUrl.trim().length > 0)
    .map((img, idx) => ({
      id: img.id?.trim() || generateId(`img_${idx + 1}`),
      dataUrl: img.dataUrl.trim(),
      caption: img.caption?.trim() || `Finished model view ${idx + 1}`,
      angle: img.angle?.trim() || 'Showcase',
      timestamp: img.timestamp?.trim() || undefined,
      source: img.source || 'uploaded',
      driveFileId: img.driveFileId?.trim() || undefined,
    }));

  const collections = Array.from(
    new Set((raw.collections || []).map((c) => c.trim()).filter(Boolean))
  );
  const stepsDone = Math.floor(Number(raw.progress?.stepNumber));
  const progress =
    raw.progress && Number.isFinite(stepsDone)
      ? {
          stepNumber: Math.min(Math.max(stepsDone, 0), steps.length),
          at: raw.progress.at || now,
        }
      : undefined;

  return {
    id: raw.id?.trim() || generateId('guide'),
    title: raw.title.trim(),
    instructor: raw.instructor.trim(),
    sourceVideo: {
      driveFileId: raw.sourceVideo?.driveFileId?.trim() || undefined,
      fileName: raw.sourceVideo?.fileName?.trim() || 'Manual entry',
      folderPath: raw.sourceVideo?.folderPath?.trim() || undefined,
      mimeType: raw.sourceVideo?.mimeType?.trim() || undefined,
      sizeBytes: raw.sourceVideo?.sizeBytes,
      webViewLink: raw.sourceVideo?.webViewLink?.trim() || undefined,
      durationLabel: raw.sourceVideo?.durationLabel?.trim() || undefined,
      analyzedAt: raw.sourceVideo?.analyzedAt || undefined,
    },
    model: {
      name: raw.model.name.trim(),
      unitType: raw.model.unitType?.trim() || 'Infantry',
      scale: raw.model.scale?.trim() || '28mm',
      gameSystem: raw.model.gameSystem?.trim() || 'Tabletop Miniatures',
    },
    faction: {
      name: raw.faction.name.trim(),
      subfaction: raw.faction.subfaction?.trim() || undefined,
      colorSchemeSummary: raw.faction.colorSchemeSummary?.trim() || '',
    },
    metadata: {
      difficulty: raw.metadata?.difficulty || 'Intermediate',
      estimatedTimeMinutes: raw.metadata?.estimatedTimeMinutes,
      primer: raw.metadata?.primer?.trim() || 'Not specified',
      brushesAndTools: (raw.metadata?.brushesAndTools || []).map((t) => t.trim()).filter(Boolean),
      techniques: (raw.metadata?.techniques || []).map((t) => t.trim()).filter(Boolean),
      basingNotes: raw.metadata?.basingNotes?.trim() || undefined,
      additionalNotes: raw.metadata?.additionalNotes?.trim() || undefined,
    },
    paints,
    steps,
    finishedImages,
    tags: Array.from(new Set((raw.tags || []).map((t) => t.trim()).filter(Boolean))),
    ...(progress ? { progress } : null),
    ...(collections.length > 0 ? { collections } : null),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

/**
 * Marks a guide Gemini extracted that nobody has checked yet. Stored as an
 * ordinary tag so it syncs everywhere without a schema change.
 */
export const REVIEW_TAG = 'needs-review';
/** Tags that note what a reviewer should check (see reviewNotes.ts, which cannot be imported here: it depends on this file). */
const REVIEW_NOTE_PREFIX = 'unseen-paint:';

export function needsReview(guide: PaintingGuide): boolean {
  return guide.tags.includes(REVIEW_TAG);
}

export function withReviewFlag(guide: PaintingGuide, flagged: boolean): PaintingGuide {
  const tags = guide.tags.filter((t) => t !== REVIEW_TAG);
  // Once someone has checked the guide, the notes on what to check have done their job.
  return { ...guide, tags: flagged ? [...tags, REVIEW_TAG] : tags.filter((t) => !t.startsWith(REVIEW_NOTE_PREFIX)) };
}

export function filterGuides(
  guides: Array<PaintingGuide>,
  query: GuideFilterQuery
): Array<PaintingGuide> {
  const searchTokens = (query.searchText || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const modelToken = (query.modelQuery || '').trim().toLowerCase();
  const factionFilter = (query.faction || '').trim().toLowerCase();
  const gameSystemFilter = (query.gameSystem || '').trim().toLowerCase();
  const instructorFilter = (query.instructor || '').trim().toLowerCase();
  const paintToken = (query.paintQuery || '').trim().toLowerCase();
  const brandFilter = (query.paintBrand || '').trim().toLowerCase();
  const colorFamilyFilter = query.colorFamily || '';
  const difficultyFilter = query.difficulty || '';

  const matched = guides.filter((guide) => {
    if (query.needsReview && !needsReview(guide)) {return false;}
    // Being painted means started and with steps left.
    if (
      query.inProgress &&
      !(guide.progress && guide.progress.stepNumber < guide.steps.length)
    ) {
      return false;
    }
    if (query.backupModel && !isRedoCandidate(guide)) {return false;}
    if (query.paintMismatch && paintMismatches(guide).length === 0) {return false;}

    if (modelToken) {
      const modelHaystack = [
        guide.model.name,
        guide.model.unitType,
        guide.model.gameSystem,
        guide.model.scale,
      ]
        .join(' ')
        .toLowerCase();
      if (!modelHaystack.includes(modelToken)) {return false;}
    }

    if (factionFilter) {
      const matchesFaction =
        guide.faction.name.toLowerCase() === factionFilter ||
        (guide.faction.subfaction || '').toLowerCase() === factionFilter ||
        guide.faction.name.toLowerCase().includes(factionFilter);
      if (!matchesFaction) {return false;}
    }

    if (gameSystemFilter) {
      if (guide.model.gameSystem.toLowerCase() !== gameSystemFilter) {return false;}
    }

    if (instructorFilter) {
      if (guide.instructor.toLowerCase() !== instructorFilter) {return false;}
    }

    if (difficultyFilter && guide.metadata.difficulty !== difficultyFilter) {
      return false;
    }

    if (paintToken) {
      const matchesPaint = guide.paints.some((paint) => {
        const hay = [
          paint.name,
          paint.brand,
          paint.range || '',
          paint.areaApplied,
          ...(paint.alternatives || []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(paintToken);
      });
      if (!matchesPaint) {return false;}
    }

    if (brandFilter) {
      const hasBrand = guide.paints.some(
        (p) => p.brand.toLowerCase() === brandFilter
      );
      if (!hasBrand) {return false;}
    }

    if (colorFamilyFilter) {
      const hasColorFamily = guide.paints.some(
        (p) => classifyColorFamily(lookOf(p).hex, p.finish) === colorFamilyFilter
      );
      if (!hasColorFamily) {return false;}
    }

    if (searchTokens.length > 0) {
      const fullSearchCorpus = [
        guide.title,
        guide.instructor,
        guide.model.name,
        guide.model.unitType,
        guide.model.gameSystem,
        guide.faction.name,
        guide.faction.subfaction || '',
        guide.faction.colorSchemeSummary,
        guide.metadata.primer,
        guide.metadata.basingNotes || '',
        guide.metadata.additionalNotes || '',
        ...guide.metadata.techniques,
        ...guide.metadata.brushesAndTools,
        ...guide.tags,
        ...guide.paints.flatMap((p) => [
          p.name,
          p.brand,
          p.range || '',
          p.areaApplied,
          ...(p.alternatives || []),
        ]),
        ...guide.steps.flatMap((s) => [
          s.section,
          s.title,
          s.instruction,
          s.technique || '',
          s.instructorTip || '',
        ]),
      ]
        .join(' ')
        .toLowerCase();

      const allMatch = searchTokens.every((token) =>
        fullSearchCorpus.includes(token)
      );
      if (!allMatch) {return false;}
    }

    return true;
  });

  const sortBy = query.sortBy || 'updatedDesc';
  return [...matched].sort((a, b) => {
    switch (sortBy) {
      case 'titleAsc':
        return a.title.localeCompare(b.title);
      case 'modelAsc':
        return a.model.name.localeCompare(b.model.name);
      case 'factionAsc':
        return a.faction.name.localeCompare(b.faction.name);
      case 'stepsDesc':
        return b.steps.length - a.steps.length;
      case 'updatedDesc':
      default:
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }
  });
}

function countMap(values: Array<string>): Array<FacetItem> {
  const map = new Map<string, number>();
  for (const raw of values) {
    const val = raw.trim();
    if (!val) {continue;}
    map.set(val, (map.get(val) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function buildFacetSummary(guides: Array<PaintingGuide>): FacetSummary {
  const models = countMap(guides.map((g) => g.model.name));
  const factions = countMap(guides.map((g) => g.faction.name));
  const gameSystems = countMap(guides.map((g) => g.model.gameSystem));
  const instructors = countMap(guides.map((g) => g.instructor));

  const brandList: Array<string> = [];
  const paintNameList: Array<string> = [];
  const familyCounts = new Map<ColorFamily, number>();

  for (const guide of guides) {
    const seenBrandsInGuide = new Set<string>();
    const seenPaintsInGuide = new Set<string>();
    const seenFamiliesInGuide = new Set<ColorFamily>();

    for (const paint of guide.paints) {
      if (paint.brand && !seenBrandsInGuide.has(paint.brand)) {
        seenBrandsInGuide.add(paint.brand);
        brandList.push(paint.brand);
      }
      if (paint.name && !seenPaintsInGuide.has(paint.name)) {
        seenPaintsInGuide.add(paint.name);
        paintNameList.push(paint.name);
      }
      const family = classifyColorFamily(paint.hexColor, paint.finish);
      if (!seenFamiliesInGuide.has(family)) {
        seenFamiliesInGuide.add(family);
        familyCounts.set(family, (familyCounts.get(family) || 0) + 1);
      }
    }
  }

  const colorFamilies = Array.from(familyCounts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

  return {
    models,
    factions,
    gameSystems,
    instructors,
    paintBrands: countMap(brandList),
    paintNames: countMap(paintNameList),
    colorFamilies,
  };
}

export function extractPaintCatalog(guides: Array<PaintingGuide>): Array<PaintCatalogEntry> {
  const catalog = new Map<string, PaintCatalogEntry>();

  for (const guide of guides) {
    for (const paint of guide.paints) {
      const key = `${paint.brand.toLowerCase()}::${paint.name.toLowerCase()}`;
      const existing = catalog.get(key);
      if (existing) {
        if (!existing.guideIds.includes(guide.id)) {
          existing.guideIds.push(guide.id);
          existing.usageCount += 1;
        }
        if (guide.faction.name && !existing.factions.includes(guide.faction.name)) {
          existing.factions.push(guide.faction.name);
        }
        if (guide.model.name && !existing.models.includes(guide.model.name)) {
          existing.models.push(guide.model.name);
        }
      } else {
        catalog.set(key, {
          key,
          name: paint.name,
          brand: paint.brand,
          range: paint.range,
          finish: paint.finish,
          // The catalogue's measured colour where it knows the paint, so a paint looks the same in every guide.
          hexColor: normalizeHexColor(lookOf(paint).hex),
          colorFamily: classifyColorFamily(lookOf(paint).hex, paint.finish),
          usageCount: 1,
          guideIds: [guide.id],
          factions: guide.faction.name ? [guide.faction.name] : [],
          models: guide.model.name ? [guide.model.name] : [],
        });
      }
    }
  }

  return Array.from(catalog.values()).sort(
    (a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name)
  );
}

export function exportGuideToMarkdown(guide: PaintingGuide): string {
  const lines: Array<string> = [
    `# ${guide.title}`,
    '',
    `- **Instructor:** ${guide.instructor}`,
    `- **Model:** ${guide.model.name} (${guide.model.unitType}, ${guide.model.scale})`,
    `- **Game System:** ${guide.model.gameSystem}`,
    `- **Faction:** ${guide.faction.name}${guide.faction.subfaction ? ` — ${guide.faction.subfaction}` : ''}`,
    `- **Difficulty:** ${guide.metadata.difficulty}`,
    `- **Primer:** ${guide.metadata.primer}`,
  ];

  if (guide.faction.colorSchemeSummary) {
    lines.push(`- **Colour Scheme:** ${guide.faction.colorSchemeSummary}`);
  }
  if (guide.metadata.estimatedTimeMinutes) {
    lines.push(`- **Estimated Time:** ${guide.metadata.estimatedTimeMinutes} min`);
  }
  if (guide.sourceVideo.fileName) {
    lines.push(`- **Source Video:** ${guide.sourceVideo.fileName}`);
  }

  lines.push(
    '',
    '## Paint List',
    '',
    '| Paint | Brand | Range | Finish | Hex | Area Applied |',
    '| --- | --- | --- | --- | --- | --- |'
  );
  for (const paint of guide.paints) {
    lines.push(
      `| ${paint.name} | ${paint.brand} | ${paint.range || '—'} | ${paint.finish} | \`${paint.hexColor}\` | ${paint.areaApplied} |`
    );
  }

  lines.push('', '## Step-by-Step Instructions', '');
  for (const step of guide.steps) {
    const timeTag = step.timestamp ? ` (${step.timestamp})` : '';
    lines.push(
      `### ${step.stepNumber}. ${sectionLabel(step.section)}: ${step.title}${timeTag}`,
      '',
      step.instruction
    );
    if (step.paintsUsed.length > 0) {
      lines.push(`- **Paints:** ${step.paintsUsed.join(', ')}`);
    }
    if (step.technique) {
      lines.push(`- **Technique:** ${step.technique}`);
    }
    if (step.thinningRatio) {
      lines.push(`- **Thinning:** ${step.thinningRatio}`);
    }
    if (step.instructorTip) {
      lines.push(`- **Instructor Tip:** ${step.instructorTip}`);
    }
    lines.push('');
  }

  // Sheets of step photos are not photos of the finished model; their captions are layout notes.
  const photos = (guide.finishedImages || []).filter((img) => !img.caption.startsWith('Step photos|'));
  if (photos.length > 0) {
    lines.push('## Finished Model Photos', '');
    for (const img of photos) {
      const meta = [img.angle, img.timestamp ? `@ ${img.timestamp}` : null]
        .filter(Boolean)
        .join(' ');
      lines.push(`- **${img.caption}**${meta ? ` (${meta})` : ''}`);
    }
    lines.push('');
  }
  if (guide.metadata.brushesAndTools.length > 0) {
    lines.push('## Brushes & Tools', '', guide.metadata.brushesAndTools.map((t) => `- ${t}`).join('\n'), '');
  }
  if (guide.metadata.basingNotes) {
    lines.push('## Basing Notes', '', guide.metadata.basingNotes, '');
  }
  if (guide.metadata.additionalNotes) {
    lines.push('## Additional Notes', '', guide.metadata.additionalNotes, '');
  }

  return lines.join('\n').trim() + '\n';
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDurationMs(durationMillis?: string): string {
  if (!durationMillis) {return '—';}
  const totalSeconds = Math.floor(Number(durationMillis) / 1000);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {return '—';}
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function formatBytes(bytesInput?: string | number): string {
  const bytes = typeof bytesInput === 'string' ? Number(bytesInput) : bytesInput;
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) {return '—';}
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function getDatabaseSchemaSpec(): Array<SchemaEntitySpec> {
  return [
    {
      tableName: 'painting_guides',
      displayName: 'Painting Guides',
      description: 'Core catalogue entity storing each extracted video tutorial with model, faction, instructor, and preparation metadata.',
      primaryKey: 'id',
      fields: [
        { name: 'id', type: 'string (UUID)', required: true, indexed: true, description: 'Unique guide identifier.' },
        { name: 'title', type: 'string', required: true, indexed: true, description: 'Full tutorial guide title.' },
        { name: 'instructor', type: 'string', required: true, indexed: true, description: 'Painter or channel instructor name.' },
        { name: 'model.name', type: 'string', required: true, indexed: true, description: 'Miniature kit or unit name (e.g. Primaris Intercessor).' },
        { name: 'model.unitType', type: 'string', required: true, indexed: false, description: 'Infantry, Character, Vehicle, Monster, Terrain, or Bust.' },
        { name: 'model.scale', type: 'string', required: true, indexed: false, description: 'Miniature scale (28mm, 32mm, 54mm, 75mm).' },
        { name: 'model.gameSystem', type: 'string', required: true, indexed: true, description: 'Tabletop setting or publisher line.' },
        { name: 'faction.name', type: 'string', required: true, indexed: true, description: 'Primary army, chapter, guild, or warband.' },
        { name: 'faction.subfaction', type: 'string', required: false, indexed: true, description: 'Company, sept, regiment, or colour variant.' },
        { name: 'faction.colorSchemeSummary', type: 'string', required: false, indexed: false, description: 'Summary of primary palette and contrast.' },
        { name: 'metadata.difficulty', type: 'enum', required: true, indexed: true, description: 'Beginner | Intermediate | Advanced | Display.' },
        { name: 'metadata.primer', type: 'string', required: true, indexed: false, description: 'Undercoat or zenithal priming recipe.' },
        { name: 'metadata.techniques', type: 'string[]', required: false, indexed: true, description: 'Key painting methods demonstrated.' },
        { name: 'metadata.brushesAndTools', type: 'string[]', required: false, indexed: false, description: 'Brushes, airbrush needles, and mediums.' },
        { name: 'progress.stepNumber', type: 'integer', required: false, indexed: false, description: 'Last step finished while the guide is being painted; absent otherwise.' },
        { name: 'progress.at', type: 'ISO-8601 timestamp', required: false, indexed: false, description: 'When the painting progress last changed.' },
        { name: 'collections', type: 'string[]', required: false, indexed: true, description: 'The owner\'s own sets this guide belongs to.' },
        { name: 'updatedAt', type: 'ISO-8601 timestamp', required: true, indexed: true, description: 'Last modification timestamp.' },
      ],
    },
    {
      tableName: 'guide_paints',
      displayName: 'Paint Colours',
      description: 'Normalised paint colour records linked to each guide, enabling exact search by paint name, manufacturer, finish, or colour family.',
      primaryKey: 'id',
      foreignKey: 'guideId -> painting_guides.id',
      fields: [
        { name: 'id', type: 'string', required: true, indexed: true, description: 'Unique paint usage identifier.' },
        { name: 'name', type: 'string', required: true, indexed: true, description: 'Exact paint colour name (e.g. Macragge Blue).' },
        { name: 'brand', type: 'string', required: true, indexed: true, description: 'Manufacturer (Citadel, Vallejo, AK, Pro Acryl, Army Painter).' },
        { name: 'range', type: 'string', required: false, indexed: false, description: 'Product range (Base, Layer, Shade, Contrast, Model Color).' },
        { name: 'finish', type: 'enum', required: true, indexed: true, description: 'Matte, Satin, Gloss, Metallic, Wash / Shade, Contrast, Technical, Primer.' },
        { name: 'hexColor', type: 'string (#RRGGBB)', required: true, indexed: true, description: 'Hex swatch used for visual preview and colour-family indexing.' },
        { name: 'areaApplied', type: 'string', required: true, indexed: false, description: 'Miniature surface area where the paint is applied.' },
        { name: 'alternatives', type: 'string[]', required: false, indexed: false, description: 'Equivalent substitute paints mentioned by the instructor.' },
      ],
    },
    {
      tableName: 'guide_steps',
      displayName: 'Instructor Steps',
      description: 'Ordered sequence of painting steps with video timestamps, paints applied, dilution ratios, and instructor commentary.',
      primaryKey: 'stepNumber',
      foreignKey: 'guideId -> painting_guides.id',
      fields: [
        { name: 'stepNumber', type: 'integer', required: true, indexed: true, description: 'Sequential execution order (1..N).' },
        { name: 'section', type: 'string', required: true, indexed: false, description: 'Surface group (Armour, Metallics, Skin, Lenses, Basing).' },
        { name: 'title', type: 'string', required: true, indexed: false, description: 'Concise step headline.' },
        { name: 'timestamp', type: 'string (MM:SS)', required: false, indexed: false, description: 'Video timecode where the step begins.' },
        { name: 'instruction', type: 'string', required: true, indexed: false, description: 'Detailed brush/airbrush execution instructions.' },
        { name: 'paintsUsed', type: 'string[]', required: false, indexed: true, description: 'Paint names referenced in this specific step.' },
        { name: 'technique', type: 'string', required: false, indexed: false, description: 'Application technique (glaze, edge highlight, drybrush, wash).' },
        { name: 'thinningRatio', type: 'string', required: false, indexed: false, description: 'Water or medium dilution ratio.' },
        { name: 'instructorTip', type: 'string', required: false, indexed: false, description: 'Callout advice or pitfall warning from the instructor.' },
      ],
    },
    {
      tableName: 'guide_images',
      displayName: 'Finished Model Images',
      description: 'Finished miniature reference photographs captured automatically from video showcase frames or uploaded by the hobbyist.',
      primaryKey: 'id',
      foreignKey: 'guideId -> painting_guides.id',
      fields: [
        { name: 'id', type: 'string', required: true, indexed: true, description: 'Unique image identifier.' },
        { name: 'dataUrl', type: 'string (URI / Base64 JPEG)', required: true, indexed: false, description: 'Compressed JPEG still or image URL of the finished model.' },
        { name: 'caption', type: 'string', required: true, indexed: false, description: 'Description of the finished view or focal detail.' },
        { name: 'angle', type: 'string', required: false, indexed: false, description: 'Front, Back, Side, Close-up, Squad, or Showcase.' },
        { name: 'timestamp', type: 'string (MM:SS)', required: false, indexed: false, description: 'Video timestamp where the still frame was captured.' },
        { name: 'source', type: 'enum', required: true, indexed: false, description: 'video-frame | uploaded | drive | url.' },
      ],
    },
    {
      tableName: 'source_videos',
      displayName: 'Source Videos (Google Drive)',
      description: 'Provenance record linking each extracted guide back to the original painting video stored in Google Drive.',
      primaryKey: 'driveFileId',
      foreignKey: 'guideId -> painting_guides.id',
      fields: [
        { name: 'driveFileId', type: 'string', required: false, indexed: true, description: 'Google Drive file ID for direct reference and deduplication.' },
        { name: 'fileName', type: 'string', required: true, indexed: true, description: 'Original video filename.' },
        { name: 'folderPath', type: 'string', required: false, indexed: false, description: 'Folder hierarchy inside Google Drive.' },
        { name: 'webViewLink', type: 'string (URL)', required: false, indexed: false, description: 'Direct link to open the video in Google Drive.' },
        { name: 'durationLabel', type: 'string', required: false, indexed: false, description: 'Formatted video length.' },
        { name: 'analyzedAt', type: 'ISO-8601 timestamp', required: false, indexed: false, description: 'Timestamp when Gemini extracted the guide.' },
      ],
    },
  ];
}

export function generateSqlSchemaDdl(): string {
  return `-- Brushwork Codex — Relational Painting Guides Schema (v${DATABASE_SCHEMA_VERSION})
CREATE TABLE painting_guides (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  instructor TEXT NOT NULL,
  model_name TEXT NOT NULL,
  model_unit_type TEXT NOT NULL,
  model_scale TEXT NOT NULL,
  game_system TEXT NOT NULL,
  faction_name TEXT NOT NULL,
  subfaction TEXT,
  color_scheme_summary TEXT,
  difficulty TEXT NOT NULL,
  estimated_time_minutes INTEGER,
  primer TEXT NOT NULL,
  basing_notes TEXT,
  additional_notes TEXT,
  source_drive_file_id TEXT,
  source_file_name TEXT NOT NULL,
  source_web_view_link TEXT,
  created_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL
);

CREATE TABLE guide_paints (
  id TEXT PRIMARY KEY,
  guide_id TEXT NOT NULL REFERENCES painting_guides(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  paint_range TEXT,
  finish TEXT NOT NULL,
  hex_color CHAR(7) NOT NULL,
  color_family TEXT NOT NULL,
  area_applied TEXT NOT NULL
);

CREATE TABLE guide_steps (
  guide_id TEXT NOT NULL REFERENCES painting_guides(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL,
  section TEXT NOT NULL,
  title TEXT NOT NULL,
  video_timestamp TEXT,
  instruction TEXT NOT NULL,
  technique TEXT,
  thinning_ratio TEXT,
  instructor_tip TEXT,
  PRIMARY KEY (guide_id, step_number)
);

CREATE TABLE guide_images (
  id TEXT PRIMARY KEY,
  guide_id TEXT NOT NULL REFERENCES painting_guides(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL,
  angle TEXT,
  video_timestamp TEXT,
  source TEXT NOT NULL
);

CREATE INDEX idx_guides_model ON painting_guides (model_name, game_system);
CREATE INDEX idx_guides_faction ON painting_guides (faction_name, subfaction);
CREATE INDEX idx_paints_search ON guide_paints (name, brand, color_family);
CREATE INDEX idx_images_guide ON guide_images (guide_id);`;
}
