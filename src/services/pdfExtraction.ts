// Scans a PDF for painting guides with Gemini. Shared between the Express server
// (server.ts) and the in-browser analyzer (pdfAnalysis.ts), so it must stay free of
// Node-only and DOM-only APIs. Photos are added afterwards, in the browser (pdfPages.ts).
import type { PaintingGuide } from '../types/paintingGuide.ts';
import {
  buildGuideFromModelJson,
  describeGeminiError,
  GUIDE_EXTRACTION_SCHEMA,
  PassingFailure,
} from './guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction.ts';
import type { AnalysisCallbacks, GeminiClient } from './geminiExtraction.ts';
import { clientScope } from './geminiKeys.ts';
import { rateLimitGate, SDK_RETRY_CODES, waitMessage, withRateLimitRetry } from './geminiRetry.ts';
import { askFirstAvailable, extractionModels, standInNote } from './geminiModels.ts';
import { CAREFUL, withTuning } from './geminiTuning.ts';
import type { GenerationTuning } from './geminiTuning.ts';

export const PDF_MIME_TYPE = 'application/pdf';
/** A PDF can hold a whole book of schemes; more than this is almost certainly a misread. */
export const MAX_GUIDES_PER_PDF = 20;
const MAX_PAGES_PER_GUIDE = 4;
const PROCESSING_TIMEOUT_MS = 300_000;

const {
  finishedModelShowcase: _videoShowcase,
  steps: videoSteps,
  ...sharedProperties
} = GUIDE_EXTRACTION_SCHEMA.properties;

const PDF_GUIDE_SCHEMA = {
  type: 'object',
  properties: {
    ...sharedProperties,
    steps: {
      ...videoSteps,
      items: {
        ...videoSteps.items,
        properties: {
          ...videoSteps.items.properties,
          timestamp: {
            type: 'string',
            description: 'The page this step is on, written like "p. 4".',
          },
        },
      },
    },
    finishedModelPages: {
      type: 'array',
      description: `Up to ${MAX_PAGES_PER_GUIDE} pages of the PDF that show a photo of the finished, fully painted miniature for this guide.`,
      items: {
        type: 'object',
        properties: {
          page: {
            type: 'integer',
            description: 'Page number in the PDF file, counting the first page as 1.',
          },
          angle: {
            type: 'string',
            description: 'Front, Back, Side, Close-up, or Showcase.',
          },
          caption: {
            type: 'string',
            description: 'Short description of the finished model photo on this page.',
          },
        },
        required: ['page', 'angle', 'caption'],
      },
    },
  },
  required: GUIDE_EXTRACTION_SCHEMA.required.map((key) =>
    key === 'finishedModelShowcase' ? 'finishedModelPages' : key
  ),
};

export const PDF_GUIDES_SCHEMA = {
  type: 'object',
  properties: {
    guides: {
      type: 'array',
      description:
        'One entry per separate painting guide in the PDF. Empty if the PDF holds no painting guide.',
      items: PDF_GUIDE_SCHEMA,
    },
  },
  required: ['guides'],
};

export const PDF_SYSTEM_INSTRUCTION = `You are a master tabletop miniature painting archivist and technical writer.
Read the provided PDF from the first page to the last, including photos, swatches, tables and captions.
Find every separate miniature painting guide in it. A PDF may hold one guide, several (for example one per model, unit or colour scheme), or none.
Treat variations of the same scheme on the same model as one guide. Split guides only where the model or the colour scheme genuinely changes.
For each guide, extract:
1. The author or instructor (from the cover, header, footer, watermark or credits; use "Unknown Instructor" only if genuinely absent).
2. The exact miniature model, unit type, scale, game system, faction, and subfaction.
3. Every paint that guide applies, once each, with the exact name as printed, brand and range as printed (give the brand as "Unknown" if it is never stated, rather than guessing), finish, a hex swatch (#RRGGBB), and every part of the miniature it goes on. For a mix, list each paint separately and give the ratio in the step.
4. Every step in the order written. One paint on one area is one step; a different paint (or mix), or a different part of the miniature, starts a new step, and two are never joined into one. Further coats of the same paint on the same area belong to that step. Something that is not a paint (texture paste, tufts, varnish) is a step in the same way. Group the steps by section (Priming, Armour, Metallics, Details, Weathering, Basing, etc.), and give each the page it is on, dilution/thinning ratios, techniques, and tips. Write each instruction as a direction to the painter, starting with the verb: what to do, where, how much (coats, ratios, drying time, when the guide gives them), and what it should look like when right. Name the paint and the area in every step rather than writing "as before". Spell paint names in paintsUsed exactly as in the paint list. Where the guide shows the same part painted more than one way (light skin and dark skin, two colour schemes), keep the ways apart: the same section for each, with the name of the way in variation, never blended into one sequence.
5. Up to ${MAX_PAGES_PER_GUIDE} page numbers in finishedModelPages where a photo of the finished miniature for that guide appears. Count pages from 1 at the start of the file, ignoring any numbers printed on the pages.
6. Preparation details including primer, brushes/tools, sub-assembly advice, basing notes, and varnish notes.
Do not invent paints or steps that are not in the PDF. If the PDF contains no painting guide, return an empty guides list. Return strictly valid JSON matching the schema.`;

/** A page of the PDF to turn into a photo of the finished model. */
export interface PdfPagePick {
  page: number;
  angle: string;
  caption: string;
}

/** A guide found in a PDF, before its photos are added. */
export interface PdfGuideDraft {
  guide: PaintingGuide;
  pages: Array<PdfPagePick>;
}

type DocumentInput = { type: 'document'; mime_type: string } & ({ data: string } | { uri: string });

interface PdfScanRequest extends GenerationTuning {
  model: string;
  system_instruction: string;
  input: Array<DocumentInput | { type: 'text'; text: string }>;
  response_format: {
    type: 'text';
    mime_type: 'application/json';
    schema: typeof PDF_GUIDES_SCHEMA;
  };
  store: false;
}

/** The parts of the GoogleGenAI client that PDF scanning uses. */
export interface PdfGeminiClient {
  files: GeminiClient['files'];
  interactions: {
    create: (
      request: PdfScanRequest,
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{ output_text?: string }>;
  };
}

/** Small PDFs go inline as base64 `data`; otherwise `file` is uploaded first. */
export type GeminiPdf = { data: string } | { file: string | Blob; sizeBytes: number };

export interface PdfScanOptions extends AnalysisCallbacks {
  ai: PdfGeminiClient;
  model: string;
  /** Called when `model` does not exist for this key and another one worked instead. */
  onModelReplaced: (model: string) => void;
  /** Where the user can fix a rejected API key. */
  whereToFixKey: string;
  /** Describes the PDF. */
  source: GuideSourceParams;
  pdf: GeminiPdf;
  pollIntervalMs?: number;
}

interface UncheckedPagePick {
  page?: unknown;
  angle?: unknown;
  caption?: unknown;
}

/** Keeps the page picks that are usable: whole page numbers from 1, each page once. */
export function cleanPagePicks(list: unknown): Array<PdfPagePick> {
  if (!Array.isArray(list)) {return [];}
  const picks: Array<PdfPagePick> = [];
  for (const item of list as Array<UncheckedPagePick | null>) {
    const page = Number(item?.page);
    if (!Number.isInteger(page) || page < 1 || picks.some((p) => p.page === page)) {continue;}
    picks.push({
      page,
      angle: typeof item?.angle === 'string' && item.angle.trim() ? item.angle.trim() : 'Showcase',
      caption:
        typeof item?.caption === 'string' && item.caption.trim()
          ? item.caption.trim()
          : 'Finished model',
    });
    if (picks.length === MAX_PAGES_PER_GUIDE) {break;}
  }
  return picks;
}

/** Turns Gemini's answer for a whole PDF into guide drafts. Throws if it is not JSON. */
export function buildPdfGuideDrafts(rawJson: string, source: GuideSourceParams): Array<PdfGuideDraft> {
  const parsed = JSON.parse(rawJson) as {
    guides?: Array<(GeneratedGuideJson & { finishedModelPages?: unknown }) | null>;
  } | null;
  const found = Array.isArray(parsed?.guides) ? parsed.guides : [];
  return found
    .filter((item) => item !== null && typeof item === 'object')
    .slice(0, MAX_GUIDES_PER_PDF)
    .map((item) => ({
      guide: buildGuideFromModelJson(JSON.stringify(item), source, []),
      pages: cleanPagePicks(item.finishedModelPages),
    }));
}

function buildPdfContextPrompt(source: GuideSourceParams): string {
  return [
    `Source PDF filename: ${source.fileName}`,
    source.folderPath ? `Folder context: ${source.folderPath}` : '',
    source.instructorHint ? `User-provided instructor hint: ${source.instructorHint}` : '',
    source.libraryContext
      ? `Already in this painter's library. Where the PDF means one of these, use exactly this spelling; do not use any of them unless the PDF does:\n${source.libraryContext}`
      : '',
    'Find every miniature painting guide in this PDF and extract each one in full.',
  ]
    .filter(Boolean)
    .join('\n');
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) {return;}
  const error = new Error('Cancelled.');
  error.name = 'AbortError';
  throw error;
}

/** Sends a PDF to Gemini and returns every painting guide found in it, without photos. */
export async function scanPdfForGuides({
  ai,
  model,
  onModelReplaced,
  whereToFixKey,
  source,
  pdf,
  onProgress,
  onWarning,
  signal,
  pollIntervalMs = 1000,
}: PdfScanOptions): Promise<Array<PdfGuideDraft>> {
  let uploadedName: string | undefined;
  let usedModel = model;

  const uploadPdf = async (file: string | Blob, sizeBytes: number) => {
    onProgress?.(`Uploading ${(sizeBytes / 1024 / 1024).toFixed(1)} MB to Gemini...`, 'upload');
    let current = await ai.files.upload({
      file,
      config: {
        abortSignal: signal,
        mimeType: PDF_MIME_TYPE,
        displayName: source.fileName.slice(0, 120),
      },
    });
    uploadedName = current.name;

    onProgress?.('Gemini is reading the PDF...', 'process');
    const started = Date.now();
    while (current.state === 'PROCESSING' && current.name) {
      if (Date.now() - started > PROCESSING_TIMEOUT_MS) {
        throw new PassingFailure('Gemini took too long to read the PDF. Try again.');
      }
      await new Promise((resolve) => {
        setTimeout(resolve, pollIntervalMs);
      });
      throwIfCancelled(signal);
      current = await ai.files.get({ name: current.name });
    }
    if (current.state === 'FAILED') {
      throw new Error('Gemini could not read this PDF. It may be damaged or password-protected.');
    }
    if (!current.uri) {throw new Error('Gemini did not keep the uploaded PDF. Try again.');}
    return current.uri;
  };

  const askGemini = async (document: DocumentInput) => {
    const send = () =>
      withTuning((tuned) =>
        ai.interactions.create(
          {
            model: usedModel,
            system_instruction: PDF_SYSTEM_INSTRUCTION,
            input: [document, { type: 'text', text: buildPdfContextPrompt(source) }],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: PDF_GUIDES_SCHEMA,
            },
            store: false,
            ...(tuned ? { generation_config: { thinking_level: CAREFUL } } : null),
          },
          { signal, retry_codes: SDK_RETRY_CODES }
        ),
        usedModel
      );
    // A rate limit is waited out here, and only this request is sent again.
    const ask = () =>
      withRateLimitRetry(send, {
        gate: rateLimitGate(clientScope(ai)),
        signal,
        onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
      });
    // Each model has its own daily allowance: when one is used up, the next carries on.
    const choice = await askFirstAvailable(extractionModels(model), (candidate) => {
      usedModel = candidate;
      return ask();
    }, Date.now, clientScope(ai));
    if (choice.reason === 'unavailable') {onModelReplaced(choice.model);}
    if (choice.reason === 'daily-limit' || choice.reason === 'busy') {
      onWarning?.(standInNote(choice.model, model, choice.reason));
    }
    return choice.value;
  };

  try {
    throwIfCancelled(signal);
    const document: DocumentInput =
      'data' in pdf
        ? { type: 'document', mime_type: PDF_MIME_TYPE, data: pdf.data }
        : { type: 'document', mime_type: PDF_MIME_TYPE, uri: await uploadPdf(pdf.file, pdf.sizeBytes) };

    throwIfCancelled(signal);
    onProgress?.('Looking for painting guides in the PDF...', 'extract');
    const answer = await askGemini(document);
    const rawJson = answer.output_text?.trim();
    if (!rawJson) {throw new Error('Gemini gave no answer for this PDF. Try again.');}
    return buildPdfGuideDrafts(rawJson, source);
  } catch (error) {
    throw describeGeminiError(error, usedModel, whereToFixKey);
  } finally {
    if (uploadedName) {
      // Gemini expires uploads by itself, so a failed cleanup is harmless.
      ai.files.delete({ name: uploadedName }).catch(() => {});
    }
  }
}
