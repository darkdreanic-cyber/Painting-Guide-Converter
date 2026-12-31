// The Gemini side of video analysis, shared between the Express server (server.ts) and
// the in-browser analyzer (browserAnalysis.ts). Must stay free of Node-only and DOM-only APIs.
import { SECOND_PASS_SCHEMA, SECOND_PASS_SYSTEM, withSecondPass } from './secondPass.ts';
import type {
  FinishedModelImage,
  ExtractionReader,
  ExtractionStage,
  PaintingGuide,
} from '../types/paintingGuide.ts';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  describeGeminiError,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction.ts';
import { parseRateLimit, SDK_RETRY_CODES, waitMessage, withRateLimitRetry } from './geminiRetry.ts';
import { askFirstAvailable, extractionModels, standInNote } from './geminiModels.ts';
import { HeldWork, isResumableFailure } from './heldWork.ts';
import type { HeldStorage } from './heldWork.ts';
import { withMaker } from '../utils/guideMaker.ts';
import { CAREFUL, QUICK, QUICK_SCAN_FPS, withTuning } from './geminiTuning.ts';
import type { GenerationTuning } from './geminiTuning.ts';

const PROCESSING_TIMEOUT_MS = 300_000;

interface GeminiFile {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: string;
}

type VideoInput = {
  type: 'video';
  mime_type: string;
  resolution?: 'low';
  /** How densely Gemini samples the video. */
  processing?: { type: 'static'; fps: number };
} & (
  | { data: string }
  | { uri: string }
);

interface ExtractionRequest extends GenerationTuning {
  model: string;
  system_instruction: string;
  input: Array<VideoInput | { type: 'text'; text: string }>;
  response_format: {
    type: 'text';
    mime_type: 'application/json';
    schema: object;
  };
  store: false;
}

/** The parts of the GoogleGenAI client that extraction uses. */
export interface GeminiClient {
  files: {
    upload: (params: {
      file: string | Blob;
      config: { mimeType: string; displayName: string; abortSignal?: AbortSignal };
    }) => Promise<GeminiFile>;
    get: (params: { name: string }) => Promise<GeminiFile>;
    delete: (params: { name: string }) => Promise<object>;
  };
  interactions: {
    create: (
      request: ExtractionRequest,
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{ output_text?: string }>;
  };
}

export interface CapturedStills {
  images: Array<FinishedModelImage>;
  /** Why there are fewer photos than expected, in words for the user. */
  problem?: string;
}

/**
 * The video as sent to Gemini, which may be a compressed copy of the source.
 * Small ones can go inline as base64 `data`; otherwise `file` is uploaded first.
 */
export type GeminiVideo = { mimeType: string } & (
  | { data: string }
  | { file: string | Blob; sizeBytes: number }
);

export interface AnalysisCallbacks {
  /** `reader` is given when the model on this computer has taken the job over. */
  onProgress?: (message: string, stage?: ExtractionStage, reader?: ExtractionReader) => void;
  /** Something non-fatal the user should know about (e.g. photos skipped). */
  onWarning?: (message: string) => void;
  signal?: AbortSignal;
  /**
   * Quick scan: have Gemini watch the video at low detail from the start. Much less for
   * it to process, so faster and lighter on rate limits, but small text can be missed.
   */
  lowDetail?: boolean;
}

export interface GeminiExtractionOptions extends AnalysisCallbacks {
  ai: GeminiClient;
  model: string;
  /** Called when `model` does not exist for this key and another one worked instead. */
  onModelReplaced: (model: string) => void;
  /** Where the user can fix a rejected API key. */
  whereToFixKey: string;
  /** Describes the original video. */
  source: GuideSourceParams;
  video: GeminiVideo;
  /**
   * Grabs stills of the finished model at the moments Gemini picked out, and a small
   * frame for each step.
   */
  captureStills: (showcaseList: unknown, steps?: unknown) => Promise<CapturedStills>;
  pollIntervalMs?: number;
  /**
   * Names this video across attempts. With it, an upload survives a failure that is
   * likely to pass (Gemini overloaded, a rate limit), and the next attempt for the same
   * key carries on from it instead of uploading again.
   */
  resumeKey?: string;
  /**
   * Also keep the upload when the attempt is cancelled. For the server, where a
   * cancelled request may only mean that the browser was closed mid-video.
   */
  keepOnCancel?: boolean;
}

/** Gemini keeps an upload for 48 hours; half that leaves a wide margin. */
const UPLOAD_HOLD_MS = 24 * 60 * 60 * 1000;

/**
 * Uploads in hand, by resume key: the name Gemini gave each one. Recorded as soon as an
 * upload exists and removed when its guide is made, so an attempt that fails for a
 * passing reason, or is cut off by the app closing, can be carried on from. Dropped
 * entries need no cleaning up: Gemini expires uploads by itself.
 */
const heldUploads = new HeldWork<string>(UPLOAD_HOLD_MS, 8);

/** Keeps the record of uploads in `storage`, so it outlives the page or the app being closed. */
export function persistHeldUploads(storage: HeldStorage<string>): void {
  heldUploads.attach(storage);
}

/** True when an earlier attempt's upload is being kept for this key. */
export function hasHeldUpload(resumeKey: string | undefined): boolean {
  return heldUploads.has(resumeKey);
}

/** For tests: forget every kept upload. */
export function resetHeldUploads(): void {
  heldUploads.clear();
}

/** The video type to report, falling back to MP4 when it is missing or not a video. */
export function videoMimeType(hint: string | null | undefined): string {
  return hint?.startsWith('video/') ? hint : 'video/mp4';
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) {return;}
  const error = new Error('Cancelled.');
  error.name = 'AbortError';
  throw error;
}

/** Sends a video to Gemini and turns the answer into a painting guide. */
export async function extractGuideWithGemini({
  ai,
  model,
  onModelReplaced,
  whereToFixKey,
  source,
  video,
  captureStills,
  onProgress,
  onWarning,
  signal,
  lowDetail: startLowDetail = false,
  pollIntervalMs = 1000,
  resumeKey,
  keepOnCancel = false,
}: GeminiExtractionOptions): Promise<PaintingGuide> {
  let uploadedName: string | undefined;
  let usedModel = model;
  let madeByStandIn = false;
  const discardUpload = (name: string) => {
    // Gemini expires uploads by itself, so a failed cleanup is harmless.
    ai.files.delete({ name }).catch(() => {});
  };

  /** The upload an earlier attempt left behind, if Gemini still has it. */
  const earlierUpload = async () => {
    const name = heldUploads.get(resumeKey);
    if (!name) {return null;}
    try {
      const file = await ai.files.get({ name });
      if (file.name && file.state !== 'FAILED') {return file;}
    } catch {
      // Expired or deleted: upload again.
    }
    heldUploads.take(resumeKey);
    return null;
  };

  const uploadVideo = async (file: string | Blob, sizeBytes: number) => {
    let current = await earlierUpload();
    if (current) {
      onProgress?.('Carrying on from the earlier upload...', 'process');
    } else {
      onProgress?.(`Uploading ${(sizeBytes / 1024 / 1024).toFixed(1)} MB to Gemini...`, 'upload');
      current = await ai.files.upload({
        file,
        config: {
          abortSignal: signal,
          mimeType: video.mimeType,
          displayName: source.fileName.slice(0, 120),
        },
      });
      onProgress?.('Gemini is processing the video...', 'process');
    }
    uploadedName = current.name;
    // On record from now: whatever stops this attempt, the next can carry on from here.
    if (resumeKey && current.name) {heldUploads.put(resumeKey, current.name);}

    const started = Date.now();
    while (current.state === 'PROCESSING' && current.name) {
      if (Date.now() - started > PROCESSING_TIMEOUT_MS) {
        throw new Error('Timed out waiting for Gemini to process the uploaded video.');
      }
      await new Promise((resolve) => {
        setTimeout(resolve, pollIntervalMs);
      });
      throwIfCancelled(signal);
      current = await ai.files.get({ name: current.name });
    }
    if (current.state === 'FAILED') {
      throw new Error(
        'Gemini could not process this video file format. Try an MP4 or WebM video.'
      );
    }
    if (!current.uri) {throw new Error('Uploaded video did not return a playable URI.');}
    return { uri: current.uri, mime_type: current.mimeType || video.mimeType };
  };

  // The model asked first. Once one has turned out not to exist, the second look does not try it again.
  let preferred = model;
  // Once a video has had to be watched at low detail, the second look watches it that way too.
  let lowDetail = startLowDetail;
  const askGemini = async (videoInput: VideoInput, about: { system: string; text: string; schema: object }) => {
    const send = async () => {
      try {
        return await withTuning((tuned) =>
          ai.interactions.create(
            {
              model: usedModel,
              system_instruction: about.system,
              input: [
                {
                  ...videoInput,
                  ...(lowDetail ? { resolution: 'low' as const } : null),
                  // Quick scan also looks at fewer frames.
                  ...(tuned && startLowDetail
                    ? { processing: { type: 'static' as const, fps: QUICK_SCAN_FPS } }
                    : null),
                },
                { type: 'text', text: about.text },
              ],
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: about.schema,
              },
              store: false,
              // Less private reasoning before the answer: the bulk of the wait in this step.
              ...(tuned
                ? { generation_config: { thinking_level: startLowDetail ? QUICK : CAREFUL } }
                : null),
            },
            { signal, retry_codes: SDK_RETRY_CODES }
          ),
          usedModel
        );
      } catch (error) {
        // Too much video for the per-minute allowance: the next try sends it at low
        // detail, which costs about a third as much.
        if (!lowDetail && parseRateLimit(error)?.tokens) {
          lowDetail = true;
          onWarning?.(
            'Watched at low detail to fit this API key’s rate limit. Small text, such as paint pot labels, may have been missed.'
          );
        }
        throw error;
      }
    };
    // A rate limit is waited out here, and only this request is sent again: the upload
    // and everything before it stay done.
    const ask = () =>
      withRateLimitRetry(send, {
        signal,
        onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
      });
    // Each model has its own daily allowance: when one is used up, the next carries on.
    const choice = await askFirstAvailable(extractionModels(preferred), (candidate) => {
      usedModel = candidate;
      return ask();
    });
    if (choice.reason === 'unavailable') {
      onModelReplaced(choice.model);
      preferred = choice.model;
    }
    if (choice.reason === 'daily-limit' || choice.reason === 'busy') {
      // Said once, though both looks at the video may have fallen to the stand-in.
      if (!madeByStandIn) {onWarning?.(standInNote(choice.model, model, choice.reason));}
      madeByStandIn = true;
    }
    return choice.value;
  };

  try {
    throwIfCancelled(signal);
    const videoInput: VideoInput =
      'data' in video
        ? { type: 'video', mime_type: video.mimeType, data: video.data }
        : { type: 'video', ...(await uploadVideo(video.file, video.sizeBytes)) };

    throwIfCancelled(signal);
    onProgress?.('Extracting steps, paints, model, and faction...', 'extract');
    const answer = await askGemini(videoInput, { system: SYSTEM_INSTRUCTION, text: buildContextPrompt(source), schema: GUIDE_EXTRACTION_SCHEMA });
    const firstJson = answer.output_text?.trim();
    if (!firstJson) {throw new Error('Gemini returned an empty response for this video.');}

    throwIfCancelled(signal);
    onProgress?.('Going through the video again for steps missed or merged...', 'check');
    const rawJson = await withSecondPass(
      firstJson,
      async (text) => (await askGemini(videoInput, { system: SECOND_PASS_SYSTEM, text, schema: SECOND_PASS_SCHEMA })).output_text,
      { signal, onWarning }
    );

    throwIfCancelled(signal);
    onProgress?.('Capturing finished model photos...', 'photos');
    const { finishedModelShowcase, steps } = JSON.parse(rawJson) as GeneratedGuideJson;
    const stills = await captureStills(finishedModelShowcase, steps);
    if (stills.problem) {onWarning?.(stills.problem);}
    // Marked, so it can be found and made again when the main model is back.
    return withMaker(buildGuideFromModelJson(rawJson, source, stills.images), madeByStandIn ? 'backup' : 'main');
  } catch (error) {
    const described = describeGeminiError(error, usedModel, whereToFixKey);
    // Failed in a way that will pass: the upload stays on record for the next attempt.
    const keep = signal?.aborted ? keepOnCancel : isResumableFailure(described);
    if (resumeKey && keep) {uploadedName = undefined;}
    throw described;
  } finally {
    if (uploadedName) {
      heldUploads.take(resumeKey);
      discardUpload(uploadedName);
    }
  }
}
