// The Gemini side of video analysis, shared between the Express server (server.ts) and
// the in-browser analyzer (browserAnalysis.ts). Must stay free of Node-only and DOM-only APIs.
import { SECOND_LOOK_COME_BACKS, SECOND_PASS_PROGRESS, SECOND_PASS_SCHEMA, SECOND_PASS_SYSTEM, withSecondPass } from './secondPass.ts';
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
  PassingFailure,
  isModelNotFoundError,
} from './guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction.ts';
import { parseRateLimit, rateLimitGate, SDK_RETRY_CODES, waitMessage, withRateLimitRetry } from './geminiRetry.ts';
import { askFirstAvailable, extractionModels, nobodyTookOverNote, standInNote, unavailableNote } from './geminiModels.ts';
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
  /** The models that stand in when `model` cannot answer, in order. The two lighter models when left out. */
  standIns?: Array<string>;
  /** The model that makes the second look. Whichever wrote the guide when left out. */
  secondLookModel?: string;
  /** Which key is asking, for the count of what its models have used up: '' for the main key. */
  keyScope?: string;
  /** What the button where models are chosen is called here: "Gemini API key" on the site, "Gemini models" in the local app. */
  modelsChosenUnder?: string;
  /**
   * Also keep the upload and the answers when the attempt is cancelled. For the server, where a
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

/** What Gemini has already said of a video: the guide as first written, and after the second look. */
export interface HeldAnswer {
  first: string;
  /** With the second look worked in. Missing while only the first has been made. */
  final?: string;
  /** Whether a lighter model than the one asked for wrote it. */
  standIn: boolean;
  /** Which models were asked, and how closely: an answer is only carried on from by an attempt that asks the same. */
  asked?: string;
  /** How many times the second look has been set about: after a few that failed, the guide stands without it. */
  looks?: number;
  /** What was said of the guide while it was written, to be said again of the guide carried on from it. */
  notes?: Array<string>;
}

/**
 * Answers in hand, by resume key. An answer is what the allowance is spent on, so it is
 * recorded the moment it arrives and removed only when its guide is made. A video stopped
 * after Gemini has answered (the app closed, the photos failing, a cancel between the
 * two looks) is then carried on from the answer, not asked for again.
 */
const heldAnswers = new HeldWork<HeldAnswer>(UPLOAD_HOLD_MS, 8);

/** Keeps the record of answers in `storage`, so it outlives the page or the app being closed. */
export function persistHeldAnswers(storage: HeldStorage<HeldAnswer>): void {
  heldAnswers.attach(storage);
}

/** Whether a kept value is an answer: for storage that anything could have written to. */
export function isHeldAnswer(value: unknown): value is HeldAnswer {
  const answer = value as Partial<HeldAnswer> | null;
  return typeof answer?.first === 'string' && typeof answer.standIn === 'boolean' &&
    (answer.final === undefined || typeof answer.final === 'string') &&
    (answer.asked === undefined || typeof answer.asked === 'string') &&
    (answer.looks === undefined || typeof answer.looks === 'number') &&
    (answer.notes === undefined || (Array.isArray(answer.notes) && answer.notes.every((note) => typeof note === 'string')));
}

/** True when an earlier attempt got as far as the finished answer, so the video need not be sent at all. */
export function hasHeldAnswer(resumeKey: string | undefined): boolean {
  return heldAnswers.get(resumeKey)?.final !== undefined;
}

/** Said when a video is carried on from what Gemini already answered. */
const CARRYING_ON_FROM_ANSWER = 'Carrying on from the answer Gemini already gave...';

/** For tests: forget every kept upload and answer. */
export function resetHeldUploads(): void {
  heldUploads.clear();
  heldAnswers.clear();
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
  onWarning: say,
  signal,
  lowDetail: startLowDetail = false,
  pollIntervalMs = 1000,
  resumeKey,
  standIns,
  secondLookModel,
  modelsChosenUnder = 'Gemini API key',
  keyScope = '',
  keepOnCancel = false,
}: GeminiExtractionOptions): Promise<PaintingGuide> {
  let uploadedName: string | undefined;
  let usedModel = model;
  let madeByStandIn = false;
  // Who is asked and how closely they watch: what an answer kept from this attempt is good for.
  const asked = JSON.stringify([model, standIns ?? null, secondLookModel ?? null, startLowDetail]);
  // Everything said of the guide as it is written, kept with its answer.
  const notes: Array<string> = [];
  const onWarning = (message: string) => {
    notes.push(message);
    say?.(message);
  };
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
        throw new PassingFailure('Gemini took too long to process the video. Try again.');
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
    if (!current.uri) {throw new Error('Gemini did not keep the uploaded video. Try again.');}
    return { uri: current.uri, mime_type: current.mimeType || video.mimeType };
  };

  // The model asked first. Once one has turned out not to exist, the second look does not try it again.
  let preferred = model;
  // Once a video has had to be watched at low detail, the second look watches it that way too.
  let lowDetail = startLowDetail;
  const askGemini = async (videoInput: VideoInput, about: { system: string; text: string; schema: object; secondLook?: boolean }) => {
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
          onWarning(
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
        gate: rateLimitGate(keyScope),
        signal,
        onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
      });
    // Each model has its own daily allowance: when one is used up, the next carries on.
    // The second look may have a model of its own; whoever wrote the guide stands behind it.
    const own = about.secondLook ? secondLookModel : undefined;
    const chain = extractionModels(preferred, standIns);
    const choice = await askFirstAvailable(own ? [own, ...chain.filter((each) => each !== own)] : chain, (candidate) => {
      usedModel = candidate;
      return ask();
    }, Date.now, keyScope);
    if (own) {
      // Its own model not being there is worth a word; which model checked the steps is otherwise nobody's concern.
      if (choice.reason === 'unavailable' && choice.model !== own) {onWarning(unavailableNote(choice.model, own, modelsChosenUnder));}
      return choice.value;
    }
    if (choice.reason === 'unavailable') {
      if (!about.secondLook) {onWarning(unavailableNote(choice.model, preferred, modelsChosenUnder));}
      onModelReplaced(choice.model);
      preferred = choice.model;
    }
    // A guide is a backup model's when one wrote it. Who checked the steps does not mark it.
    if (!about.secondLook && (choice.reason === 'daily-limit' || choice.reason === 'busy')) {
      onWarning(standInNote(choice.model, model, choice.reason));
      madeByStandIn = true;
    }
    return choice.value;
  };

  try {
    throwIfCancelled(signal);
    // What an earlier attempt at this video was already told, if it got that far.
    // Only if it asked the same models the same way: another model's answer is not this one's.
    const kept = heldAnswers.get(resumeKey);
    const earlier = kept && (kept.asked ?? asked) === asked ? kept : undefined;
    if (earlier) {
      madeByStandIn = earlier.standIn;
      // Said again: the notes belong to the guide, not to the attempt that first heard them.
      for (const note of earlier.notes ?? []) {onWarning(note);}
      onProgress?.(CARRYING_ON_FROM_ANSWER, earlier.final ? 'check' : 'extract');
    }
    let rawJson = earlier?.final;
    if (rawJson === undefined) {
      const videoInput: VideoInput =
        'data' in video
          ? { type: 'video', mime_type: video.mimeType, data: video.data }
          : { type: 'video', ...(await uploadVideo(video.file, video.sizeBytes)) };

      let firstJson = earlier?.first;
      if (firstJson === undefined) {
        throwIfCancelled(signal);
        onProgress?.('Extracting steps, paints, model, and faction...', 'extract');
        const answer = await askGemini(videoInput, { system: SYSTEM_INSTRUCTION, text: buildContextPrompt(source), schema: GUIDE_EXTRACTION_SCHEMA });
        firstJson = answer.output_text?.trim();
        if (!firstJson) {throw new Error('Gemini gave no answer for this video. Try again.');}
        // On record from now: whatever stops this attempt, the next need not ask again.
        if (resumeKey) {heldAnswers.put(resumeKey, { first: firstJson, standIn: madeByStandIn, asked, notes: [...notes] });}
      }

      throwIfCancelled(signal);
      // Counted before it is made: the owner is never left with nothing, so after a few that failed the guide stands as first written.
      const looks = (earlier?.looks ?? 0) + 1;
      if (resumeKey) {heldAnswers.put(resumeKey, { first: firstJson, standIn: madeByStandIn, asked, notes: [...notes], looks });}
      onProgress?.(SECOND_PASS_PROGRESS, 'check');
      rawJson = await withSecondPass(
        firstJson,
        async (text) => (await askGemini(videoInput, { system: SECOND_PASS_SYSTEM, text, schema: SECOND_PASS_SCHEMA, secondLook: true })).output_text,
        // A rate limit or an overload will pass: with the first answer on record, the next attempt makes only this look.
        // Not a day's allowance used up on every model: that will not pass today, and the guide in hand is worth more than the wait.
        { signal, onWarning, comeBackFor: (error) => Boolean(resumeKey) && looks <= SECOND_LOOK_COME_BACKS && !parseRateLimit(error)?.daily && isResumableFailure(describeGeminiError(error, usedModel, whereToFixKey)) }
      );
      if (resumeKey) {heldAnswers.put(resumeKey, { first: firstJson, final: rawJson, standIn: madeByStandIn, asked, notes: [...notes] });}
    }

    throwIfCancelled(signal);
    onProgress?.('Capturing finished model photos...', 'photos');
    const { finishedModelShowcase, steps } = JSON.parse(rawJson) as GeneratedGuideJson;
    const stills = await captureStills(finishedModelShowcase, steps);
    if (stills.problem) {onWarning(stills.problem);}
    // Marked, so it can be found and made again when the main model is back.
    const guide = withMaker(buildGuideFromModelJson(rawJson, source, stills.images), madeByStandIn ? 'backup' : 'main');
    // The guide is made, so the answer has done its work: unless whoever asked has gone,
    // and may never be handed it. Then it stays, and the next attempt costs nothing.
    if (!(signal?.aborted && keepOnCancel)) {
      heldAnswers.take(resumeKey);
      // An upload left by an attempt that this one did not need to look at.
      const leftOver = uploadedName ? undefined : heldUploads.take(resumeKey);
      if (leftOver) {discardUpload(leftOver);}
    }
    return guide;
  } catch (error) {
    // The model chosen is not there and none was set to take over: said in so many words.
    const alone = isModelNotFoundError(error) && extractionModels(preferred, standIns).length === 1;
    const described = alone ? new Error(nobodyTookOverNote(preferred, modelsChosenUnder)) : describeGeminiError(error, usedModel, whereToFixKey);
    // Failed in a way that will pass: the upload and the answer stay on record for the next attempt.
    const keep = signal?.aborted ? keepOnCancel : isResumableFailure(described);
    if (resumeKey && keep) {uploadedName = undefined;}
    // Failed for good: an answer that could not be made into a guide must not be tried again.
    if (!keep) {
      heldAnswers.take(resumeKey);
      // And an upload left by an earlier attempt, which this one never came to use.
      const leftOver = uploadedName ? undefined : heldUploads.take(resumeKey);
      if (leftOver) {discardUpload(leftOver);}
    }
    throw described;
  } finally {
    if (uploadedName) {
      heldUploads.take(resumeKey);
      discardUpload(uploadedName);
    }
  }
}
