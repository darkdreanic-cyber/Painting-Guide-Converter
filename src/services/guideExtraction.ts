// Shared between the Express server (server.ts) and the in-browser analyzer
// (browserAnalysis.ts). Must stay free of Node-only and DOM-only APIs.
import {
  generateId,
  normalizeHexColor,
  parseTimestampToSeconds,
  sanitizeGuide,
} from '../utils/guideDb.ts';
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
          description: 'Specific miniature model, kit, or character name.',
        },
        unitType: {
          type: 'string',
          description:
            'Category such as Infantry, Character / HQ, Vehicle, Monster, Terrain, or Bust.',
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
              'Part of the miniature where this paint is applied (e.g. Armor panels, Gold trim, Recesses).',
          },
          alternatives: {
            type: 'array',
            items: { type: 'string' },
            description: 'Alternative paints mentioned by the instructor.',
          },
        },
        required: ['name', 'brand', 'finish', 'hexColor', 'areaApplied'],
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
              'Stage or area (e.g. Priming, Armor, Trim & Metallics, Skin, Lenses, Weathering, Basing).',
          },
          title: {
            type: 'string',
            description: 'Short clear title for this step.',
          },
          timestamp: {
            type: 'string',
            description: 'Approximate MM:SS timestamp in the video.',
          },
          instruction: {
            type: 'string',
            description:
              'Actionable step instruction detailing where and how the instructor applies the paint.',
          },
          paintsUsed: {
            type: 'array',
            items: { type: 'string' },
            description: 'Paint names used during this step.',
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
        required: ['stepNumber', 'section', 'title', 'instruction', 'paintsUsed'],
      },
    },
    finishedModelShowcase: {
      type: 'array',
      description:
        'Up to 4 exact timestamps in the video where the finished, fully painted miniature is clearly showcased on camera (e.g. final turntable, hero intro, front/back/close-up reveal).',
      items: {
        type: 'object',
        properties: {
          timestamp: {
            type: 'string',
            description: 'Exact MM:SS timestamp showing the finished model clearly.',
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
Watch and listen carefully to the provided painting tutorial video from start to finish.
Extract a complete, accurate, structured painting guide that captures:
1. The instructor's name (spoken, shown on title cards, watermarks, or inferred from file context; use "Unknown Instructor" only if genuinely absent).
2. The exact miniature model, unit type, scale, game system, faction, and subfaction.
3. Every single paint colour shown, spoken, or listed on screen — including exact brand, range, finish, an accurate hex swatch (#RRGGBB) representing the real pigment, and which part of the miniature it is applied to.
4. Every chronological step demonstrated by the instructor, grouped cleanly by section (Priming, Armor, Metallics, Details, Weathering, Basing, etc.), with approximate MM:SS timestamps, dilution/thinning ratios, techniques, and instructor tips.
5. Up to 4 exact MM:SS timestamps in finishedModelShowcase where the completed, fully painted miniature is clearly visible in focus (such as the final showcase spin, closing glamour shots, or opening finished reveal).
6. Preparation details including primer, brushes/tools, sub-assembly advice, basing notes, and varnish notes.
Do not invent paints or steps that do not appear in the video. Return strictly valid JSON matching the schema.`;

export interface GuideSourceParams {
  mimeType: string;
  fileSize: number;
  fileName: string;
  folderPath?: string;
  instructorHint?: string;
  driveFileId?: string;
  webViewLink?: string;
  durationLabel?: string;
}

export function buildContextPrompt(params: GuideSourceParams): string {
  return [
    `Source video filename: ${params.fileName}`,
    params.folderPath ? `Folder context: ${params.folderPath}` : '',
    params.instructorHint
      ? `User-provided instructor hint: ${params.instructorHint}`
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
  paints?: Array<Partial<PaintColor>>;
  steps?: Array<Partial<GuideStep>>;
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

/** Picks the moments to grab finished-model frames from, clamped to the video length. */
export function buildShowcaseCandidates(
  showcaseList: unknown,
  duration: number | null
): Array<ShowcaseCandidate> {
  const candidates: Array<ShowcaseCandidate> = [];

  if (Array.isArray(showcaseList)) {
    for (const item of showcaseList.slice(0, 4)) {
      if (!item || typeof item !== 'object') {continue;}
      const rec = item as UncheckedShowcaseItem;
      const tsStr = typeof rec.timestamp === 'string' ? rec.timestamp.trim() : '';
      const sec = parseTimestampToSeconds(tsStr);
      if (sec !== null) {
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
export const ALTERNATE_OFFSETS = [-3, 3, -6];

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

/** Turns Gemini's raw JSON answer into a sanitized PaintingGuide. */
export function buildGuideFromModelJson(
  rawJson: string,
  params: GuideSourceParams,
  finishedImages: Array<FinishedModelImage>
): PaintingGuide {
  const parsed = JSON.parse(rawJson) as GeneratedGuideJson;
  const now = new Date().toISOString();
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
    paints: Array.isArray(parsed.paints)
      ? parsed.paints.map((p, idx) => ({
          id: generateId(`paint_${idx + 1}`),
          name: String(p.name || 'Unnamed Paint'),
          brand: String(p.brand || 'Other'),
          range: p.range ? String(p.range) : undefined,
          finish: p.finish || 'Matte',
          hexColor: normalizeHexColor(p.hexColor ? String(p.hexColor) : undefined),
          areaApplied: String(p.areaApplied || 'General'),
          alternatives: Array.isArray(p.alternatives)
            ? p.alternatives.map(String)
            : [],
        }))
      : [],
    steps: Array.isArray(parsed.steps)
      ? parsed.steps.map((s, idx) => ({
          stepNumber: idx + 1,
          section: String(s.section || 'Painting'),
          title: String(s.title || `Step ${idx + 1}`),
          timestamp: s.timestamp ? String(s.timestamp) : undefined,
          instruction: String(s.instruction || ''),
          paintsUsed: Array.isArray(s.paintsUsed)
            ? s.paintsUsed.map(String)
            : [],
          technique: s.technique ? String(s.technique) : undefined,
          thinningRatio: s.thinningRatio ? String(s.thinningRatio) : undefined,
          instructorTip: s.instructorTip ? String(s.instructorTip) : undefined,
        }))
      : [],
    finishedImages,
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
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

/** Rate limits and temporary overloads: worth waiting and trying again. */
export function isRetryableErrorMessage(message: string): boolean {
  return /\b(429|500|502|503|504)\b|rate.?limit|quota|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|try again later|network error|failed to fetch/i.test(
    message
  );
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
    return new Error('Gemini rate limit reached (429). Waiting a little and retrying usually works.');
  }
  if (status !== undefined && status >= 500) {
    return new Error(`Gemini is temporarily unavailable (${status}). Try again shortly.`);
  }
  // Google's own explanation, when the error body carries one.
  const googleMessage = /"message"\s*:\s*"((?:[^"\\]|\\.)+)"/.exec(text)?.[1];
  if (googleMessage) {
    return new Error(`Gemini error${status ? ` (${status})` : ''}: ${googleMessage}`);
  }
  if (status === 400) {
    return new Error(
      `Gemini rejected the request (400). This is usually an invalid API key or an unsupported video format. ${whereToFixKey}`
    );
  }
  return err instanceof Error ? err : new Error(text.trim());
}
