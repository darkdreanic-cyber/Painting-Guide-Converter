// Making a guide from a video file on this computer: with Gemini, or with the local
// model when Gemini cannot be used today, carrying on from an earlier attempt's work.
import type { ModelPlan } from '../src/services/geminiModels.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GuideSourceParams } from '../src/services/guideExtraction.ts';
import { extractGuideWithGemini, hasHeldAnswer, hasHeldUpload, isHeldAnswer, persistHeldAnswers, persistHeldUploads, videoMimeType } from '../src/services/geminiExtraction.ts';
import { HeldWork, isResumableFailure } from '../src/services/heldWork.ts';
import type { HeldStorage } from '../src/services/heldWork.ts';
import type { AnalysisCallbacks } from '../src/services/geminiExtraction.ts';
import type { PaintingGuide } from '../src/types/paintingGuide.ts';
import { allSpent, extractionModels } from '../src/services/geminiModels.ts';
import { GeminiRateLimitError } from '../src/services/geminiRetry.ts';
import { BACKUP_KEY_NOTE, keyScope, restingRefusal, withKeyInTurn } from '../src/services/geminiKeys.ts';
import type { KeyName } from '../src/services/geminiKeys.ts';
import { heldKeys } from './geminiKeys.ts';
import { compressVideoForUpload } from './videoCompression.ts';
import { captureStepFrames, extractFinishedModelFrames } from './videoFrames.ts';
import { NoTranscriptError, extractGuideFromFramesWithGemini } from './geminiFrames.ts';
import { extractGuideWithLocalModel } from './localExtraction.ts';
import { isOwnTempFile } from './tempFiles.ts';
import type { LocalModel } from './localModel.ts';
import { modelsFor, DAILY_LIMIT_NOTE, GEMINI_REFUSING_NOTE, INLINE_VIDEO_LIMIT_BYTES, LOCAL_MODEL_MODE, activeGemini, createGeminiClient, getLocalModelStatus, inLocalTurn, isGeminiOut, localTurnBusy, outNote } from './appState.ts';

type VideoAnalysisParams = GuideSourceParams & AnalysisCallbacks & {
  filePath: string;
  /** Names this video across attempts, so a retry can carry on from work already done. */
  resumeKey?: string;
  /** Which models the browser asked for, for this video alone. */
  models?: ModelPlan;
  /**
   * The queue has given Gemini up for now, after holding and trying for about an hour:
   * the model on this computer is to make the guide, if there is one.
   */
  geminiGivenUp?: boolean;
  /** Which key does the work. Set here, a key at a time; the main one when left out. */
  viaKey?: KeyName;
};

const removeFile = (file: string) => {
  try {
    fs.unlinkSync(file);
  } catch {
    // Already gone.
  }
};
/** How long a video's files are kept for another attempt at it. */
const FILE_HOLD_MS = 6 * 60 * 60 * 1000;
/**
 * Compressed copies in hand, by resume key. Recorded as soon as one exists and removed
 * when its guide is made, so an attempt that fails for a passing reason, or is cut
 * short by the app closing, is carried on from rather than started over.
 */
const heldCompressed = new HeldWork<{ path: string; size: number }>(FILE_HOLD_MS, 6, (copy) => removeFile(copy.path));
/**
 * Videos downloaded from Drive: fetched ahead of a batch while Drive's pass is fresh, or
 * kept from an attempt that failed, so the next need not download again. A batch can be
 * many videos and wait all night for its turn, so these are kept longer and in greater
 * number than the compressed copies; each is cleared away as its guide is made.
 */
const DOWNLOAD_HOLD_MS = 36 * 60 * 60 * 1000;
export const heldDownloads = new HeldWork<string>(DOWNLOAD_HOLD_MS, 400, removeFile);

// The record of what is in hand is kept on disk, so it is still there after a restart.
const KEPT_WORK_FILE = process.env.BRUSHWORK_KEPT_FILE || path.join(os.tmpdir(), 'brushwork_kept_work.json');
/** One list of entries per kind of kept work. */
interface KeptWorkFile {
  compressed?: unknown;
  downloads?: unknown;
  uploads?: unknown;
  answers?: unknown;
}
function readKeptWork(): KeptWorkFile {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(KEPT_WORK_FILE, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}
/**
 * `ours` says whether a kept value is one the app could have written. The file sits in
 * the temporary folder, and what it names is later read or deleted: an entry naming
 * anything but the app's own working files is left out.
 */
function keptWorkStorage<T>(section: keyof KeptWorkFile, ours: (value: unknown) => boolean = () => true): HeldStorage<T> {
  return {
    load: () => {
      const entries = readKeptWork()[section];
      if (!Array.isArray(entries)) {return [];}
      return (entries as Array<unknown>).filter((entry): entry is [string, { value: T; until: number }] => {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') {return false;}
        const held = entry[1] as { value?: unknown; until?: unknown } | null;
        return typeof held?.until === 'number' && ours(held.value);
      });
    },
    save: (entries) => {
      fs.writeFileSync(KEPT_WORK_FILE, JSON.stringify({ ...readKeptWork(), [section]: entries }));
    },
  };
}
heldCompressed.attach(keptWorkStorage('compressed', (copy) => isOwnTempFile((copy as { path?: unknown } | null)?.path)));
heldDownloads.attach(keptWorkStorage('downloads', isOwnTempFile));
persistHeldUploads(keptWorkStorage('uploads'));
persistHeldAnswers(keptWorkStorage('answers', isHeldAnswer));

/** The finished-model frames, and a small frame for each step, captured side by side. */
async function captureGuidePhotos(filePath: string, showcaseList: unknown, steps: unknown) {
  const [stills, stepFrames] = await Promise.all([
    extractFinishedModelFrames(filePath, showcaseList),
    // Step photos are a bonus: a guide is never held up or failed for want of them.
    captureStepFrames(filePath, steps).catch(() => []),
  ]);
  return { ...stills, images: [...stills.images, ...stepFrames] };
}

/** Makes the guide with Gemini, or with the model on this computer when Gemini cannot be used today. */
export async function analyzeVideoFile(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const readLocally = (model: LocalModel, because: string) => {
    const { filePath, signal, onProgress: report, onWarning, lowDetail, resumeKey: _resumeKey, models: _models, ...source } = params;
    // From here on the progress bar should name the local model, not Gemini.
    const onProgress: typeof report = (message, stage) => report?.(message, stage, 'local');
    if (localTurnBusy()) {onProgress?.('Waiting for the local model to finish another video...', 'extract');}
    return inLocalTurn(async () =>
      extractGuideWithLocalModel({
        model,
        // Looked up again rather than passed in: it only matters once photos are checked.
        photoModel: (await getLocalModelStatus()).photoModel,
        filePath,
        source: { ...source, mimeType: videoMimeType(source.mimeType) },
        because,
        quick: lowDetail,
        captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
        onProgress,
        onWarning,
        signal,
      })
    );
  };

  const keys = heldKeys();
  const hasKey = keys.length > 0;
  // Known in advance that Gemini cannot help: skip the compression and upload entirely.
  const plan = modelsFor(params.models);
  const outOn = (key: KeyName) => {
    const refusal = restingRefusal(key);
    return (refusal !== null && isGeminiOut(refusal)) || allSpent(extractionModels(plan.writer, plan.standIns), Date.now(), keyScope(key));
  };
  const geminiOut = !hasKey || keys.every(outOn);
  // Unless Gemini's answer for this video is already in hand: then nothing more is asked of anyone.
  const givenUp = params.geminiGivenUp === true && LOCAL_MODEL_MODE !== 'off';
  if ((LOCAL_MODEL_MODE === 'always' || geminiOut || givenUp) && !hasHeldAnswer(params.resumeKey)) {
    const { model } = await getLocalModelStatus();
    if (model) {
      const refusal = keys.map((key) => restingRefusal(key)).find((each) => each !== null);
      return readLocally(model, LOCAL_MODEL_MODE === 'always' || !hasKey ? '' : !geminiOut ? GEMINI_REFUSING_NOTE : refusal ? outNote(refusal) : DAILY_LIMIT_NOTE);
    }
  }
  try {
    // The main key first; when it is refused for its limit, the backup key, if there is one.
    return await withKeyInTurn(hasKey ? keys : ['main'], (key) => analyzeVideoFileWithGemini({ ...params, viaKey: key }), {
      signal: params.signal,
      onTakeOver: (key, refusal) => {
        console.warn(`The main Gemini key was refused; the ${key} key takes this video. Gemini said:`, refusal.info.said ?? refusal.message);
        params.onWarning?.(BACKUP_KEY_NOTE);
      },
    });
  } catch (error) {
    if (!isGeminiOut(error) || params.signal?.aborted || LOCAL_MODEL_MODE === 'off') {throw error;}
    const { model } = await getLocalModelStatus();
    if (!model) {throw error;}
    // In the terminal in full, so the owner can read out which limit it was.
    console.warn('Gemini is out for now; the local model takes this video. Gemini said:', error instanceof GeminiRateLimitError ? (error.info.said ?? error.message) : error);
    return readLocally(model, outNote(error));
  }
}

/**
 * How Gemini is given a video: "video" (default) sends the video itself; "frames" sends
 * a transcript made here and a few dozen frames, which is far lighter on its limits.
 */
const GEMINI_READS_FRAMES = /^frames$/i.test(process.env.GEMINI_READS || '');

/** Gemini reading a transcript and frames in place of the video. */
function analyzeFramesWithGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const { filePath, signal, onProgress, onWarning, lowDetail, resumeKey, models, ...source } = params;
  const plan = modelsFor(models);
  return extractGuideFromFramesWithGemini({
    ai: createGeminiClient(params.viaKey),
    keyScope: keyScope(params.viaKey ?? 'main'),
    model: plan.writer,
    standIns: plan.standIns,
    secondLookModel: plan.secondLook,
    modelsChosenUnder: 'Gemini models',
    quick: lowDetail,
    resumeKey,
    onModelReplaced: (model) => {
      if (!plan.asked) {activeGemini.model = model;}
    },
    whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
    filePath,
    source: { ...source, mimeType: videoMimeType(source.mimeType) },
    captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
    onProgress,
    onWarning,
    signal,
  });
}

/** True when Gemini refused a video for being too much to take in within a minute. */
const isTooLargeForTheMinute = (error: unknown) =>
  error instanceof GeminiRateLimitError && error.info.tokens && !error.info.daily;

async function analyzeVideoFileWithGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  let nothingSaid = false;
  if (GEMINI_READS_FRAMES) {
    try {
      return await analyzeFramesWithGemini(params);
    } catch (error) {
      // Nothing said to send: the video itself is the only way.
      if (!(error instanceof NoTranscriptError)) {throw error;}
      nothingSaid = true;
    }
  }
  try {
    return await sendVideoToGemini(params);
  } catch (error) {
    // Already known to have nothing said: the lighter way round cannot be taken.
    if (!isTooLargeForTheMinute(error) || params.signal?.aborted || nothingSaid) {throw error;}
    // Too much video for this key's per-minute allowance, even at low detail: the
    // lighter way round fits where the video did not.
    params.onProgress?.('This video is too large for the key’s per-minute allowance. Sending Gemini a transcript and frames instead...', 'compress');
    try {
      return await analyzeFramesWithGemini(params);
    } catch (framesError) {
      throw framesError instanceof NoTranscriptError ? error : framesError;
    }
  }
}

async function sendVideoToGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const { filePath, signal, onProgress, onWarning, lowDetail, resumeKey, models, ...source } = params;
  const plan = modelsFor(models);
  const ai = createGeminiClient(params.viaKey);

  // Gemini gets the compressed copy; finished-model frames still come from the original.
  // A video already small enough to send in one request gains nothing from the wait.
  const alreadySmall = source.fileSize <= INLINE_VIDEO_LIMIT_BYTES;
  // An earlier attempt at this video may have left its compressed copy, or its upload.
  const earlier = heldCompressed.get(resumeKey);
  const earlierCopy = earlier && fs.existsSync(earlier.path) ? earlier : null;
  // With Gemini's answer already in hand the video is not sent at all.
  const skipCompression = alreadySmall || earlierCopy !== null || hasHeldUpload(resumeKey) || hasHeldAnswer(resumeKey);
  if (earlierCopy) {onProgress?.('Carrying on from the earlier attempt...', 'compress');}
  else if (!skipCompression) {onProgress?.('Compressing video...', 'compress');}
  const compressed =
    earlierCopy ??
    (skipCompression ? null : await compressVideoForUpload(filePath, source.fileSize, { signal }));
  // On record from now: whatever stops this attempt, the next can carry on from the copy.
  if (compressed && resumeKey) {heldCompressed.put(resumeKey, compressed);}
  let finishedWith = true;
  const mimeType = videoMimeType(source.mimeType);
  const upload = compressed
    ? { ...compressed, mimeType: 'video/mp4' }
    : { path: filePath, size: source.fileSize, mimeType };

  try {
    return await extractGuideWithGemini({
      ai,
      model: plan.writer,
      standIns: plan.standIns,
      secondLookModel: plan.secondLook,
      keyScope: keyScope(params.viaKey ?? 'main'),
      modelsChosenUnder: 'Gemini models',
      onModelReplaced: (model) => {
        console.warn(`Gemini model "${plan.writer}" is not available; using "${model}"${plan.asked ? ' for this video' : ' from now on'}.`);
        // Named for this video alone: not remembered for everyone else.
        if (!plan.asked) {activeGemini.model = model;}
      },
      whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
      source: { ...source, mimeType },
      video:
        upload.size <= INLINE_VIDEO_LIMIT_BYTES
          ? {
              mimeType: upload.mimeType,
              data: await fs.promises.readFile(upload.path, 'base64'),
            }
          : {
              mimeType: upload.mimeType,
              file: upload.path,
              sizeBytes: upload.size,
            },
      captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
      onProgress,
      onWarning,
      signal,
      lowDetail,
      resumeKey,
      // A cancelled request may only mean the browser was closed mid-video.
      keepOnCancel: true,
    });
  } catch (error) {
    // Overloaded, rate limited, a dropped connection, or stopped partway: the copy
    // stays for the next attempt. Only a failure that will not pass makes it useless.
    finishedWith = !(resumeKey && (signal?.aborted || isResumableFailure(error)));
    throw error;
  } finally {
    if (compressed && finishedWith) {
      heldCompressed.take(resumeKey);
      await fs.promises.unlink(compressed.path).catch(() => {});
    }
  }
}
