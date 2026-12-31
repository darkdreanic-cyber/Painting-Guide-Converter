// Shared between the Express server (server.ts) and the in-browser analyzer
// (browserAnalysis.ts). Must stay free of Node-only and DOM-only APIs.
import {
  generateId,
  normalizeHexColor,
  parseTimestampToSeconds,
  sanitizeGuide,
} from '../utils/guideDb.ts';
import { PART_IDS, partsTag } from '../utils/parts.ts';
import { joinSection } from '../utils/variations.ts';
import type {
  FactionSpec,
  FinishedModelImage,
  GuideMetadata,
  GuideStep,
  ModelSpec,
  PaintColor,
  PaintingGuide,
} from '../types/paintingGuide.ts';

import { GeminiRateLimitError } from './geminiRetry.ts';
import { reconcilePaints } from '../utils/guideConsistency.ts';
import { PAINT_EVIDENCE, unseenPaintTags } from '../utils/reviewNotes.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';

export const GUIDE_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Clear descriptive title for this miniature painting guide.',
    },
    instructor: {
      type: 'string',
      description:
        'Name of the painting instructor or studio channel mentioned or visible in the video.',
    },
    model: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description:
            'Specific miniature model, kit, or character name. When none is named, what is being painted, as a painter would call it ("Space Marine head", "Chaos sorcerer\'s axe"). Never "Unknown".',
        },
        unitType: {
          type: 'string',
          description:
            'Category such as Infantry, Character / HQ, Vehicle, Monster, Terrain, or Bust. "Part of a model" when only a head, a weapon or another piece is painted.',
        },
        scale: {
          type: 'string',
          description: 'Estimated miniature scale (e.g. 28mm, 32mm, 54mm, 75mm).',
        },
        gameSystem: {
          type: 'string',
          description:
            'Tabletop game system or range (e.g. Warhammer 40,000, Age of Sigmar, Horus Heresy, Marvel: Crisis Protocol, Historical, Fantasy).',
        },
      },
      required: ['name', 'unitType', 'scale', 'gameSystem'],
    },
    faction: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Primary faction, army, chapter, or warband name.',
        },
        subfaction: {
          type: 'string',
          description:
            'Optional subfaction, company, sept, regiment, or chapter variant.',
        },
        colorSchemeSummary: {
          type: 'string',
          description: 'Brief 1-sentence summary of the overall colour scheme.',
        },
      },
      required: ['name', 'colorSchemeSummary'],
    },
    metadata: {
      type: 'object',
      properties: {
        difficulty: {
          type: 'string',
          enum: ['Beginner', 'Intermediate', 'Advanced', 'Display'],
        },
        estimatedTimeMinutes: {
          type: 'integer',
          description: 'Estimated hobby painting time in minutes.',
        },
        primer: {
          type: 'string',
          description:
            'Undercoat, primer spray, or zenithal priming recipe used.',
        },
        brushesAndTools: {
          type: 'array',
          items: { type: 'string' },
          description: 'Brushes, airbrushes, sponges, mediums, or tools used.',
        },
        techniques: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Techniques demonstrated (e.g. Edge Highlighting, Glazing, Drybrushing, Oil Wash, NMM, Slapchop).',
        },
        basingNotes: {
          type: 'string',
          description: 'Basing materials and paints if shown or mentioned.',
        },
        additionalNotes: {
          type: 'string',
          description:
            'Any other helpful guidance, varnishes, decals, or assembly/sub-assembly notes.',
        },
      },
      required: ['difficulty', 'primer', 'brushesAndTools', 'techniques'],
    },
    paints: {
      type: 'array',
      description: 'Exhaustive list of every paint colour used in the video.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Exact paint name (e.g. Macragge Blue, Nuln Oil).',
          },
          brand: {
            type: 'string',
            description:
              'Paint manufacturer (Citadel, Vallejo, AK Interactive, Army Painter, Pro Acryl, Two Thin Coats, Scale75, etc.).',
          },
          range: {
            type: 'string',
            description:
              'Product range if known (Base, Layer, Shade, Contrast, Model Color, Game Color, Technical, Air).',
          },
          finish: {
            type: 'string',
            enum: [
              'Matte',
              'Satin',
              'Gloss',
              'Metallic',
              'Wash / Shade',
              'Contrast / Speedpaint',
              'Technical',
              'Primer',
            ],
          },
          hexColor: {
            type: 'string',
            description:
              'Accurate 6-digit hex colour swatch matching this paint (e.g. #1E3F7F).',
          },
          areaApplied: {
            type: 'string',
            description:
              'Part of the miniature where this paint is applied (e.g. Armour panels, Gold trim, Recesses).',
          },
          alternatives: {
            type: 'array',
            items: { type: 'string' },
            description: 'Alternative paints mentioned by the instructor.',
          },
          evidence: {
            type: 'string',
            enum: [...PAINT_EVIDENCE],
            description:
              'How the name is known. "label": read off the pot or bottle. "on-screen": in a caption, list or other text on screen. "spoken": only said aloud. "seen": neither named nor written; judged from the colour.',
          },
        },
        required: ['name', 'brand', 'finish', 'hexColor', 'areaApplied', 'evidence'],
      },
    },
    steps: {
      type: 'array',
      description:
        'Chronological step-by-step painting guide following the instructor.',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          section: {
            type: 'string',
            description:
              'Stage or area (e.g. Priming, Armour, Trim & Metallics, Skin, Lenses, Weathering, Basing).',
          },
          variation: {
            type: 'string',
            description:
              'Only when the source shows alternative ways to paint this same part (light skin and dark skin; a red scheme and a blue one): the name of the alternative this step belongs to, e.g. "Light skin". Empty for a step every painter does.',
          },
          part: {
            type: 'string',
            enum: [...PART_IDS],
            description:
              'What this step paints, by the thing painted and not the paint: gold trim on armour is "gold", a leather belt is "leather", the ground the model stands on is "base". "other" only when nothing on the list fits.',
          },
          title: {
            type: 'string',
            description: 'Short clear title for this step: the action and the area, starting with the verb.',
          },
          timestamp: {
            type: 'string',
            description: 'MM:SS when this step starts in the video. Every step has one.',
          },
          photoTimestamp: {
            type: 'string',
            description:
              'MM:SS of a moment during this step, or just after it, when the miniature itself is in view and shows the result of the step. Never a moment showing the palette, paint being mixed, a paint pot, a brush being loaded, or a title card.',
          },
          instruction: {
            type: 'string',
            description:
              'What to do, where, how much, and what it should look like when right, written as a direction to the painter.',
          },
          paintsUsed: {
            type: 'array',
            items: { type: 'string' },
            description: 'The one paint this step puts on, or each paint of its mix, spelled as in the paint list.',
          },
          technique: {
            type: 'string',
            description: 'Technique used in this step.',
          },
          thinningRatio: {
            type: 'string',
            description:
              'Water or medium dilution ratio if stated (e.g. 1:1 with water, 1:3 Lahmian Medium).',
          },
          instructorTip: {
            type: 'string',
            description:
              'Specific tip, brushstroke advice, or warning shared by the instructor.',
          },
        },
        // The timestamp is what a step's photo is taken from, so it is not optional.
        required: ['stepNumber', 'section', 'title', 'timestamp', 'photoTimestamp', 'instruction', 'paintsUsed'],
      },
    },
    finishedModelShowcase: {
      type: 'array',
      description:
        'Up to 6 moments, best first, where a still frame would be a clear reference photo of the finished, fully painted miniature: steady, in focus, unobstructed, with no title, logo or transition over it. Different views rather than repeats.',
      items: {
        type: 'object',
        properties: {
          timestamp: {
            type: 'string',
            description: 'MM:SS of the middle of the shot, never its first or last second.',
          },
          angle: {
            type: 'string',
            description: 'Front, Back, Side, Close-up, or Showcase.',
          },
          caption: {
            type: 'string',
            description: 'Short description of the finished model view shown at this moment.',
          },
        },
        required: ['timestamp', 'angle', 'caption'],
      },
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concise searchable hobby tags.',
    },
  },
  required: [
    'title',
    'instructor',
    'model',
    'faction',
    'metadata',
    'paints',
    'steps',
    'finishedModelShowcase',
    'tags',
  ],
};

export const SYSTEM_INSTRUCTION = `You are a master tabletop miniature painting archivist and technical writer.
Watch and listen to the whole tutorial, start to finish, and write the painting guide a hobbyist could follow at the workbench without rewatching it.

Where things disagree, trust in this order: text on screen (captions, paint lists, labels on pots), then what the instructor says, then what you can only see.

IDENTITY
- Instructor: the person or channel teaching, from speech, title cards, watermarks or the file name. Use "Unknown Instructor" only when nothing identifies them.
- Model, unit type, scale, game system, faction and subfaction: as named in the video or on the box. Do not guess a subfaction from the colour scheme alone.
- Title: "<what is painted> - <scheme or technique>", not the video's clickbait title.

PAINTS
- List every paint actually applied to the model or its base, once each, with the exact name on the pot or caption.
- Brand and range as shown (for example Citadel Base, Layer, Shade, Contrast, Technical, Dry; Vallejo Model Color, Game Color; Army Painter Speedpaint; Pro Acryl; AK; Scale75). If the brand is never shown or said, give the brand as "Unknown" rather than guessing.
- areaApplied: every part of the model it goes on, most important first.
- evidence: how you know the name. Be strict: "label" or "on-screen" only if you actually read it; a name you only heard is "spoken", however sure you are.
- alternatives: only substitutes the instructor names.
- Leave out paints that are only mentioned, compared, or shown on a shelf. Mediums, primers and varnishes go in the list only when they are part of the method.
- Mixes: list each paint in the mix separately, and give the ratio in the step.

STEPS
- One paint on one area is one step, in the order done. A different paint (or mix), or a different part of the model, starts a new step. Never join two into one, however briefly the video shows them.
- Further coats of the same paint on the same area, and the wait to dry, go in that step's instruction, not in steps of their own. Coming back to an area after other work is a new step.
- Masking, texture paste, tufts and varnish are steps in the same way. So are a touch-up and the tidying of a mistake, when shown or said.
- title: the action and the area, starting with the verb ("Basecoat the armour", "Shade the recesses").
- instruction: what to do, where, how much, and what it should look like when right. Write it as a direction to the painter, starting with the verb ("Basecoat the armour panels with..."), never as a description of the video ("The instructor applies..."). How much means, when shown or said: coats, paint on the brush, the ratio of a mix or of thinning, drying time.
- Each step is read on its own at the workbench: name the paint and the area again rather than writing "the same colour" or "as before".
- timestamp: when the step starts.
- photoTimestamp: when to photograph the step: the miniature in view, with this step's paint on it. Tutorials cut to the palette or the paint pot between steps; never choose one of those moments. Usually late in the step, before the next paint is picked up.
- thinningRatio, technique, brush or tool: fill in whenever stated or plainly shown.
- instructorTip: advice, warnings and reasons the instructor gives, in their sense, not invented.
- paintsUsed: paint names spelled exactly as in the paint list.
- part: what the step paints, chosen from the list by the thing painted, not by the paint or the technique.
- Alternatives: when the same part is shown painted more than one way (light skin, then dark skin; two colour schemes; a quick way and an advanced way), keep the ways apart. Give each its own steps under the same section, with the name of the way in variation, and never blend two ways into one sequence. Steps that every way shares have an empty variation. In the paint list, say in areaApplied which way a paint is for.
- Leave out intros, sponsor reads, recaps and chat that carry no method.

FINISHED MODEL PHOTOS
Give up to 6 moments in finishedModelShowcase where a still frame would make a good reference photo of the finished paint job. A good moment has all of these:
- the fully painted model, not one still in progress;
- the whole model, or the whole area being shown, in frame and in focus;
- held steady, with no hand, brush, tool or packaging across it;
- nothing drawn over the picture: no title, caption, logo, subscribe prompt or transition.
Prefer the final showcase or turntable. Choose different views (front, back, each side, a close-up of the best detail) rather than several of the same one. Give the middle of each shot, never its first or last second, and never a moment inside a cut, fade or wipe. If the finished model is only seen behind graphics, give fewer moments rather than poor ones. List the best first.

PREPARATION
Primer, brushes and tools, sub-assemblies, basing and varnish, when shown or said.

Write only what is in the video. If something is not shown or said, leave it out rather than fill the gap. Return strictly valid JSON matching the schema.`;

export interface GuideSourceParams {
  mimeType: string;
  fileSize: number;
  fileName: string;
  folderPath?: string;
  instructorHint?: string;
  driveFileId?: string;
  webViewLink?: string;
  durationLabel?: string;
  /** What is already in the user's library, for consistent names. See buildLibraryContext. */
  libraryContext?: string;
}

export function buildContextPrompt(params: GuideSourceParams): string {
  return [
    `Source video filename: ${params.fileName}`,
    params.folderPath ? `Folder context: ${params.folderPath}` : '',
    params.instructorHint
      ? `User-provided instructor hint: ${params.instructorHint}`
      : '',
    params.libraryContext
      ? `Already in this painter's library. Where the video means one of these, use exactly this spelling; do not use any of them unless the video does:\n${params.libraryContext}`
      : '',
    'Extract the full step-by-step miniature painting guide with all paints, colours, model, faction, and instructor tips.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Gemini's JSON answer. The model can omit any field, so all are optional. */
export interface GeneratedGuideJson {
  title?: string;
  instructor?: string;
  model?: Partial<ModelSpec>;
  faction?: Partial<FactionSpec>;
  metadata?: Partial<GuideMetadata>;
  paints?: Array<Partial<PaintColor> & { evidence?: unknown }>;
  steps?: Array<Partial<GuideStep> & { photoTimestamp?: unknown; variation?: unknown; part?: unknown }>;
  finishedModelShowcase?: Array<Partial<Omit<ShowcaseCandidate, 'seconds'>>>;
  tags?: Array<string>;
}

export interface ShowcaseCandidate {
  seconds: number;
  timestamp: string;
  angle: string;
  caption: string;
}

interface UncheckedShowcaseItem {
  timestamp?: unknown;
  angle?: unknown;
  caption?: unknown;
}

/** How many moments Gemini may suggest. Photo clean-up keeps the best few. */
export const MAX_SHOWCASE_MOMENTS = 6;

/** Picks the moments to grab finished-model frames from, clamped to the video length. */
export function buildShowcaseCandidates(
  showcaseList: unknown,
  duration: number | null
): Array<ShowcaseCandidate> {
  const candidates: Array<ShowcaseCandidate> = [];

  if (Array.isArray(showcaseList)) {
    for (const item of showcaseList) {
      // Only moments that can be used count towards the most taken.
      if (candidates.length >= MAX_SHOWCASE_MOMENTS) {break;}
      if (!item || typeof item !== 'object') {continue;}
      const rec = item as UncheckedShowcaseItem;
      const tsStr = typeof rec.timestamp === 'string' ? rec.timestamp.trim() : '';
      const sec = parseTimestampToSeconds(tsStr);
      // A moment after the video has ended was never in it. Moved back to the end it
      // would show the end card, and stop the closing shot being looked for instead.
      if (sec !== null && (duration === null || sec <= duration)) {
        const clampedSec =
          duration !== null ? Math.min(Math.max(0, sec), Math.max(0, duration - 0.5)) : sec;
        candidates.push({
          seconds: clampedSec,
          timestamp: tsStr,
          angle: typeof rec.angle === 'string' && rec.angle.trim() ? rec.angle.trim() : 'Showcase',
          caption:
            typeof rec.caption === 'string' && rec.caption.trim()
              ? rec.caption.trim()
              : 'Finished model showcase frame',
        });
      }
    }
  }

  // Fallback: if Gemini returned no showcase timestamps, grab a closing showcase frame at ~92% of the video
  if (candidates.length === 0 && duration !== null && duration >= 2) {
    const closingSec = Math.max(0, Math.floor(duration * 0.92));
    const mins = Math.floor(closingSec / 60);
    const secs = closingSec % 60;
    candidates.push({
      seconds: closingSec,
      timestamp: `${mins}:${String(secs).padStart(2, '0')}`,
      angle: 'Showcase',
      caption: 'Finished model frame captured near end of tutorial',
    });
  }
  return candidates;
}

export function candidateToImage(
  c: ShowcaseCandidate,
  index: number,
  dataUrl: string
): FinishedModelImage {
  return {
    id: generateId(`frame_${index + 1}`),
    dataUrl,
    caption: c.caption,
    angle: c.angle,
    timestamp: c.timestamp,
    source: 'video-frame',
  };
}

/** Ids of stand-in frames start with this. They follow the photo they could replace. */
export const ALTERNATE_PREFIX = 'alt';
/**
 * Seconds either side of a named moment to grab stand-in frames from, nearest first.
 * Far enough apart to get clear of a title card or a transition between shots.
 */
export const ALTERNATE_OFFSETS = [-2.5, 2.5];

/**
 * A stand-in for the photo before it, taken a few seconds away. Photo clean-up swaps one
 * in when the named moment turns out to be covered by a logo or title, then removes the
 * rest, so none are ever saved.
 */
export function alternateImage(c: ShowcaseCandidate, dataUrl: string): FinishedModelImage {
  return { ...candidateToImage(c, 0, dataUrl), id: generateId(ALTERNATE_PREFIX) };
}

export function isAlternateImage(image: FinishedModelImage): boolean {
  return image.id.startsWith(`${ALTERNATE_PREFIX}_`);
}

/**
 * Where the finished model most often appears whatever the video's own moments say:
 * the opening seconds (the reveal before the tutorial starts) and the closing stretch.
 */
const SPARE_POSITIONS = [0.04, 0.86, 0.92, 0.97];
const SPARE_PREFIX = `${ALTERNATE_PREFIX}_spare`;

/**
 * Extra moments to capture as a safety net. A lighter model's choice of moments is
 * sometimes wrong for every one of them, and without these the guide has no photo.
 * Skips any that fall close to a moment already being captured.
 */
export function buildSpareCandidates(
  duration: number | null,
  taken: Array<ShowcaseCandidate>
): Array<ShowcaseCandidate> {
  if (duration === null || duration < 20) {return [];}
  return SPARE_POSITIONS.flatMap((position) => {
    const seconds = Math.floor(duration * position);
    if (taken.some((c) => Math.abs(c.seconds - seconds) < 4)) {return [];}
    return [{
      seconds,
      timestamp: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
      angle: 'Showcase',
      caption: 'Finished model',
    }];
  });
}

/**
 * A safety-net frame. Like a stand-in it is working material and is never saved as it
 * is; photo clean-up uses one only when the video's own moments gave too few photos.
 */
export function spareImage(c: ShowcaseCandidate, dataUrl: string): FinishedModelImage {
  return { ...candidateToImage(c, 0, dataUrl), id: generateId(SPARE_PREFIX) };
}

export function isSpareImage(image: FinishedModelImage): boolean {
  return image.id.startsWith(`${SPARE_PREFIX}_`);
}

/** The id a spare frame takes once it has been chosen as one of the guide's photos. */
export function promotedSpareId(image: FinishedModelImage): string {
  return image.id.replace(`${SPARE_PREFIX}_`, 'frame_spare_');
}

/** Turns Gemini's raw JSON answer into a sanitized PaintingGuide. */
export function buildGuideFromModelJson(
  rawJson: string,
  params: GuideSourceParams,
  finishedImages: Array<FinishedModelImage>
): PaintingGuide {
  const parsed = JSON.parse(rawJson) as GeneratedGuideJson;
  const now = new Date().toISOString();
  // Paints and steps are made to agree with each other and with the paint catalogue.
  const { paints, steps, respelled } = reconcilePaints(
    Array.isArray(parsed.paints)
      ? parsed.paints.map((p) => ({
          name: String(p.name || 'Unnamed Paint'),
          brand: !p.brand || /^unknown$/i.test(String(p.brand)) ? 'Other' : String(p.brand),
          range: p.range ? String(p.range) : undefined,
          finish: p.finish || 'Matte',
          hexColor: normalizeHexColor(p.hexColor ? String(p.hexColor) : undefined),
          areaApplied: String(p.areaApplied || 'General'),
          alternatives: Array.isArray(p.alternatives) ? p.alternatives.map(String) : [],
        }))
      : [],
    Array.isArray(parsed.steps)
      ? parsed.steps.map((step, idx) => ({
          stepNumber: idx + 1,
          // An alternative way of painting the part is kept in the section: see utils/variations.
          section: joinSection(String(step.section || 'Painting'), typeof step.variation === 'string' ? step.variation : undefined),
          title: String(step.title || `Step ${idx + 1}`),
          timestamp: step.timestamp ? String(step.timestamp) : undefined,
          instruction: String(step.instruction || ''),
          paintsUsed: Array.isArray(step.paintsUsed) ? step.paintsUsed.map(String) : [],
          technique: step.technique ? String(step.technique) : undefined,
          thinningRatio: step.thinningRatio ? String(step.thinningRatio) : undefined,
          instructorTip: step.instructorTip ? String(step.instructorTip) : undefined,
        }))
      : []
  );
  return sanitizeGuide({
    id: generateId('guide'),
    title: parsed.title || params.fileName.replace(/\.[^.]+$/, ''),
    instructor: parsed.instructor || params.instructorHint || 'Unknown Instructor',
    sourceVideo: {
      driveFileId: params.driveFileId,
      fileName: params.fileName,
      folderPath: params.folderPath,
      mimeType: params.mimeType,
      sizeBytes: params.fileSize,
      webViewLink: params.webViewLink,
      durationLabel: params.durationLabel,
      analyzedAt: now,
    },
    model: {
      name: parsed.model?.name || 'Miniature Model',
      unitType: parsed.model?.unitType || 'Infantry',
      scale: parsed.model?.scale || '28mm',
      gameSystem: parsed.model?.gameSystem || 'Tabletop Miniatures',
    },
    faction: {
      name: parsed.faction?.name || 'Unspecified Faction',
      subfaction: parsed.faction?.subfaction || undefined,
      colorSchemeSummary: parsed.faction?.colorSchemeSummary || '',
    },
    metadata: {
      difficulty: parsed.metadata?.difficulty || 'Intermediate',
      estimatedTimeMinutes: parsed.metadata?.estimatedTimeMinutes,
      primer: parsed.metadata?.primer || 'Not specified',
      brushesAndTools: Array.isArray(parsed.metadata?.brushesAndTools)
        ? parsed.metadata.brushesAndTools
        : [],
      techniques: Array.isArray(parsed.metadata?.techniques)
        ? parsed.metadata.techniques
        : [],
      basingNotes: parsed.metadata?.basingNotes || undefined,
      additionalNotes: parsed.metadata?.additionalNotes || undefined,
    },
    paints: paints.map((paint, idx) => ({ ...paint, id: generateId(`paint_${idx + 1}`) })),
    steps,
    finishedImages,
    tags: [
      ...(Array.isArray(parsed.tags) ? parsed.tags.map(String) : []),
      // Paints whose names were never seen written down, for whoever reviews the guide.
      ...unseenPaintTags(Array.isArray(parsed.paints) ? parsed.paints : [], paints, respelled),
      // What the model said each part of the guide paints, for the recipe book.
      ...[partsTag(Array.isArray(parsed.steps) ? parsed.steps.map((step) => ({ section: String(step.section || 'Painting'), part: step.part })) : [])].filter((tag) => tag !== null),
    ],
    createdAt: now,
    updatedAt: now,
  });
}

/** Tried automatically when the configured model does not exist for this API key. */
export const GEMINI_FALLBACK_MODEL = 'gemini-flash-latest';

function errorStatus(err: unknown): number | undefined {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

function errorText(err: unknown): string {
  const rec = (err ?? {}) as { message?: unknown; body?: unknown };
  const body = typeof rec.body === 'string' ? rec.body : '';
  return `${typeof rec.message === 'string' ? rec.message : String(err)} ${body}`;
}

export function isAbortError(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'APIUserAbortError';
}

export function isModelNotFoundError(err: unknown): boolean {
  return (
    errorStatus(err) === 404 ||
    /NOT_FOUND|is not found|not supported for|unknown model/i.test(errorText(err))
  );
}

/**
 * A connection that dropped, as each browser and Node word it (Chrome's "Failed to
 * fetch", Firefox's "NetworkError when attempting to fetch resource", Safari's "Load
 * failed", Node's "fetch failed" and "terminated"), and the app's own word for its
 * connection to the browser closing. Only Chrome's was recognised, so a moment without
 * Wi-Fi elsewhere failed the video for good and threw away its download and upload.
 */
const DROPPED_CONNECTION =
  /network ?error|failed to fetch|fetch failed|load failed|\bterminated\b|connection[^.]{0,40}closed|socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN|EPIPE/i;

/**
 * A failure that is likely to pass: the same thing is worth trying again after a wait.
 * The error says so itself, so its words can be changed without anything else changing.
 * Every such failure the app words for itself is one of these.
 */
export class PassingFailure extends Error {
  readonly passing = true;
  constructor(message: string) {
    super(message);
    this.name = 'PassingFailure';
  }
}

/**
 * Rate limits, temporary overloads and dropped connections, told by their words. Only for
 * messages that come from outside the app (Gemini, the browser, Node), which carry
 * nothing else to tell them by. The app's own failures say it themselves: see isWorthRetrying.
 */
export function isRetryableErrorMessage(message: string): boolean {
  return (
    /\b(429|500|502|503|504)\b|rate.?limit|quota|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|try again later/i.test(message) ||
    DROPPED_CONNECTION.test(message)
  );
}

/** Whether a failure is likely to pass: it says so itself, or it came from outside in words that do. */
export function isWorthRetrying(error: unknown): boolean {
  if ((error as { passing?: unknown } | null)?.passing === true) {return true;}
  if (isAbortError(error)) {return false;}
  return error instanceof Error && isRetryableErrorMessage(error.message);
}

/** Turns a raw Gemini SDK error into a message a person can act on. */
export function describeGeminiError(
  err: unknown,
  model: string,
  whereToFixKey: string
): Error {
  if (isAbortError(err)) {return err as Error;}
  // Already in plain words, and the queue needs to recognise it.
  if (err instanceof GeminiRateLimitError) {return err;}
  const status = errorStatus(err);
  const text = errorText(err);
  if (/API key not valid|API_KEY_INVALID|API key expired/i.test(text) || status === 401) {
    return new Error(`Gemini rejected the API key. ${whereToFixKey}`);
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(text)) {
    return new Error(
      `Gemini refused this request (403). The API key may not have access to the Gemini API. ${whereToFixKey}`
    );
  }
  if (isModelNotFoundError(err)) {
    return new Error(`Gemini model "${model}" is not available for this API key.`);
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(text)) {
    return new PassingFailure('Gemini’s rate limit for this key is reached (429). Wait a minute and try again.');
  }
  if (status !== undefined && status >= 500) {
    return new PassingFailure(`Gemini is not answering at the moment (${status}). Try again in a few minutes.`);
  }
  // Google's own explanation, when the error body carries one.
  const googleMessage = /"message"\s*:\s*"((?:[^"\\]|\\.)+)"/.exec(text)?.[1];
  if (googleMessage) {
    return new Error(`Gemini could not do this${status ? ` (${status})` : ''}. It said: ${googleMessage}`);
  }
  if (status === 400) {
    return new Error(
      `Gemini rejected the request (400). The API key may be wrong, or the video in a format Gemini does not take. ${whereToFixKey}`
    );
  }
  return err instanceof Error ? err : new Error(text.trim());
}
