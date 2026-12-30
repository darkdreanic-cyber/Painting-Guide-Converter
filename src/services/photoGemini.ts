// The Gemini side of photo clean-up, shared between the Express server and the browser.
// Must stay free of Node-only and DOM-only APIs.
import { describeGeminiError, GEMINI_FALLBACK_MODEL, isModelNotFoundError } from './guideExtraction.ts';
import { SDK_RETRY_CODES, withRateLimitRetry } from './geminiRetry.ts';
import { QUICK, withTuning } from './geminiTuning.ts';
import type { GenerationTuning } from './geminiTuning.ts';

/** Photo clean-up is optional, so it waits out a rate limit once and then lets the guide through. */
const PHOTO_RETRY = { maxWaits: 1 };

/** Image-editing models, tried in order. Used only for the opt-in glare repair. */
export const GLARE_REPAIR_MODELS = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

export interface PhotoInput {
  mimeType: string;
  /** Base64, without the data-URL prefix. */
  data: string;
}

type ImageInput = { type: 'image'; mime_type: string; data: string };

const LOCATE_SCHEMA = {
  type: 'object',
  properties: {
    boxes: {
      type: 'array',
      description: 'One entry per image, in the order the images were given.',
      items: {
        type: 'object',
        properties: {
          found: {
            type: 'boolean',
            description: 'Whether the finished painted miniature is visible in this image.',
          },
          usable: {
            type: 'boolean',
            description:
              'False if a logo, title card, caption, transition wipe or other graphic covers or cuts across the miniature, if it is badly blurred, or if a hand, brush or tool hides most of it.',
          },
          box_2d: {
            type: 'array',
            items: { type: 'integer' },
            description:
              'Bounding box of the whole miniature including its base, as [ymin, xmin, ymax, xmax] normalised to 0-1000.',
          },
        },
        required: ['found', 'usable', 'box_2d'],
      },
    },
  },
  required: ['boxes'],
};

interface LocateRequest extends GenerationTuning {
  model: string;
  system_instruction: string;
  input: Array<ImageInput | { type: 'text'; text: string }>;
  response_format: { type: 'text'; mime_type: 'application/json'; schema: typeof LOCATE_SCHEMA };
  store: false;
}

interface RepairRequest {
  model: string;
  input: Array<ImageInput | { type: 'text'; text: string }>;
  response_modalities: ['image'];
  store: false;
}

/** The parts of the GoogleGenAI client that photo clean-up uses. */
export interface PhotoGeminiClient {
  interactions: {
    create: (
      request: LocateRequest | RepairRequest,
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{
      output_text?: string;
      output_image?: { data?: string; mime_type?: string };
    }>;
  };
}

export interface PhotoGeminiOptions {
  ai: PhotoGeminiClient;
  /** Where the user can fix a rejected API key. */
  whereToFixKey: string;
  signal?: AbortSignal;
}

const LOCATE_INSTRUCTION = `You locate painted tabletop miniatures in pictures.
For each image, find the finished, painted miniature the caption describes and give one box around the whole of it, base included.
If several miniatures are shown, box the group the caption describes; if the caption does not help, box the most prominent one.
If the image is a page of a document, box only the miniature in the photo, not the photo's frame, text or swatches.
Set found to false, with a box of [0, 0, 1000, 1000], when no painted miniature is visible.
Set usable to false when the picture would make a poor reference photo: a logo, title card, caption, transition wipe or other graphic covers or cuts across the miniature, the miniature is badly blurred, or a hand, brush or tool hides most of it. A clean, unobstructed view is usable.`;

export interface LocatedModel {
  /** [ymin, xmin, ymax, xmax] on a 0-1000 scale, or null when no miniature was found. */
  box: Array<number> | null;
  /** False when the miniature is missing, or is covered by a graphic, blurred or hidden. */
  usable: boolean;
}

/** Asks where the miniature is in each photo, and whether the photo is a clear view of it. */
export async function locateModels(
  options: PhotoGeminiOptions & {
    model: string;
    photos: Array<PhotoInput>;
    /** What the photos should show, e.g. the model and faction of the guide. */
    subject: string;
  }
): Promise<Array<LocatedModel>> {
  const { ai, signal, photos, subject, whereToFixKey } = options;
  if (photos.length === 0) {return [];}
  const ask = (model: string) =>
    withRateLimitRetry(() => withTuning((tuned) => ai.interactions.create(
      {
        model,
        system_instruction: LOCATE_INSTRUCTION,
        input: [
          ...photos.map(
            (photo): ImageInput => ({ type: 'image', mime_type: photo.mimeType, data: photo.data })
          ),
          {
            type: 'text',
            text: `These ${photos.length} images should each show: ${subject}. Return one box per image, in order.`,
          },
        ],
        response_format: { type: 'text', mime_type: 'application/json', schema: LOCATE_SCHEMA },
        store: false,
        // Finding a model in a photo needs no deliberation.
        ...(tuned ? { generation_config: { thinking_level: QUICK } } : null),
      },
      { signal, retry_codes: SDK_RETRY_CODES }
    )), { ...PHOTO_RETRY, signal });

  let model = options.model;
  try {
    let answer;
    try {
      answer = await ask(model);
    } catch (error) {
      if (!isModelNotFoundError(error) || model === GEMINI_FALLBACK_MODEL) {throw error;}
      model = GEMINI_FALLBACK_MODEL;
      answer = await ask(model);
    }
    const parsed = JSON.parse(answer.output_text?.trim() || '{}') as {
      boxes?: Array<{ found?: unknown; usable?: unknown; box_2d?: unknown } | null>;
    } | null;
    const boxes = Array.isArray(parsed?.boxes) ? parsed.boxes : [];
    return photos.map((_, i) => {
      const entry = boxes[i];
      const box = entry?.box_2d;
      const found = entry?.found === true;
      return {
        box: found && Array.isArray(box) && box.length === 4 ? box.map(Number) : null,
        // An answer that leaves `usable` out is taken as a clear view.
        usable: found && entry.usable !== false,
      };
    });
  } catch (error) {
    throw describeGeminiError(error, model, whereToFixKey);
  }
}

const REPAIR_PROMPT = `This is a photo of a painted tabletop miniature, used as a colour reference.
Remove only the glare: the blown-out white reflections of the light on glossy paint and metal.
Fill those spots with the paint colour and detail immediately around them.
Do not change anything else: keep every paint colour, the sculpt, the pose, the framing, the background and the image size exactly as they are. Do not sharpen, restyle, repaint or add anything.`;

/**
 * Opt-in: asks an image-editing model to paint over glare. The result is AI-edited, so
 * callers must label it. Returns null when no image-editing model is available.
 */
export async function repairGlare(
  options: PhotoGeminiOptions & { photo: PhotoInput }
): Promise<PhotoInput | null> {
  const { ai, signal, photo, whereToFixKey } = options;
  let lastModel = GLARE_REPAIR_MODELS[0];
  try {
    for (const model of GLARE_REPAIR_MODELS) {
      lastModel = model;
      try {
        const answer = await withRateLimitRetry(
          () =>
            ai.interactions.create(
              {
                model,
                input: [
                  { type: 'image', mime_type: photo.mimeType, data: photo.data },
                  { type: 'text', text: REPAIR_PROMPT },
                ],
                response_modalities: ['image'],
                store: false,
              },
              { signal, retry_codes: SDK_RETRY_CODES }
            ),
          { ...PHOTO_RETRY, signal }
        );
        const image = answer.output_image;
        return image?.data ? { mimeType: image.mime_type || 'image/png', data: image.data } : null;
      } catch (error) {
        if (!isModelNotFoundError(error)) {throw error;}
      }
    }
    return null;
  } catch (error) {
    throw describeGeminiError(error, lastModel, whereToFixKey);
  }
}
