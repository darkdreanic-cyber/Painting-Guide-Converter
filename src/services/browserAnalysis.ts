// In-browser video analysis for static hosting (GitHub Pages etc.) where the
// Express server in server.ts is not available. Talks to Gemini directly with
// an API key the user stores in this browser only.
import { GoogleGenAI } from '@google/genai';
import { BACKUP_KEY_NOTE, keyScope, withKeyInTurn } from './geminiKeys';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import type { GuideSourceParams } from './guideExtraction';
import {
  ALTERNATE_OFFSETS,
  alternateImage,
  buildShowcaseCandidates,
  buildSpareCandidates,
  candidateToImage,
  spareImage,
} from './guideExtraction';
import { STEP_FRAME_WIDTH, stepFrameImage, stepPhotoMoments } from '../utils/stepPhotos';
import { extractGuideWithGemini, isHeldAnswer, persistHeldAnswers, persistHeldUploads, videoMimeType } from './geminiExtraction';
import type { AnalysisCallbacks } from './geminiExtraction';
import {
  GeminiKeyMissingError,
  getStoredBackupKey,
  getStoredGeminiKey,
  getStoredGeminiModel,
  getStoredModelPlan,
  saveGeminiSettings,
} from './analysisMode';

// The record of uploads in hand is kept in this browser, so a video cut short by a
// reload or a closed tab is carried on from its upload instead of sent again.
const HELD_UPLOADS_KEY = 'brushwork_codex_uploads_in_hand';
persistHeldUploads({
  load: () => JSON.parse(window.localStorage.getItem(HELD_UPLOADS_KEY) || '[]') as Array<[string, { value: string; until: number }]>,
  save: (entries) => window.localStorage.setItem(HELD_UPLOADS_KEY, JSON.stringify(entries)),
});
// And what Gemini has already answered, so a reload after the answer does not pay for it again.
const HELD_ANSWERS_KEY = 'brushwork_codex_answers_in_hand';
type HeldAnswers = ReturnType<Parameters<typeof persistHeldAnswers>[0]['load']>;
persistHeldAnswers({
  load: () =>
    (JSON.parse(window.localStorage.getItem(HELD_ANSWERS_KEY) || '[]') as HeldAnswers).filter(
      (entry) => Array.isArray(entry) && isHeldAnswer(entry[1]?.value)
    ),
  save: (entries) => window.localStorage.setItem(HELD_ANSWERS_KEY, JSON.stringify(entries)),
});

function waitForEvent(
  target: HTMLVideoElement,
  okEvent: string,
  timeoutMs: number
): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      window.clearTimeout(timer);
      target.removeEventListener(okEvent, onOk);
      target.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onErr = () => done(false);
    const timer = window.setTimeout(() => done(false), timeoutMs);
    target.addEventListener(okEvent, onOk);
    target.addEventListener('error', onErr);
  });
}

/** Asks for the closing shots of a video in place of moments someone named. */
const CLOSING_SHOTS = 'closing shots';

/**
 * Where a tutorial usually shows the finished model: across its last quarter, thickest
 * near the end. For a guide that has lost its photos, and with them the moments its
 * author picked out.
 */
function closingMoments(duration: number | null): Array<{ timestamp: string; angle: string; caption: string }> {
  if (duration === null) {return [];}
  return [0.97, 0.94, 0.9, 0.85, 0.8, 0.74].map((share) => {
    const seconds = Math.max(0, Math.round(duration * share));
    return { timestamp: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, angle: 'Showcase', caption: 'Finished model' };
  });
}

/**
 * Frames from the close of a video, where the finished model is shown, with the stand-in
 * frames photo clean-up chooses between. Empty when the browser cannot play the video.
 */
export function captureClosingFrames(video: Blob): Promise<Array<FinishedModelImage>> {
  return captureShowcaseFrames(video, CLOSING_SHOTS, []);
}

/** Grabs finished-model stills with a hidden <video> + canvas. Returns [] if the browser cannot decode the file. */
async function captureShowcaseFrames(
  video: Blob,
  showcaseList: unknown,
  steps: unknown
): Promise<Array<FinishedModelImage>> {
  const url = URL.createObjectURL(video);
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  try {
    const loaded = waitForEvent(el, 'loadeddata', 20_000);
    el.src = url;
    if (!(await loaded) || !el.videoWidth) {return [];}

    const duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
    const candidates = buildShowcaseCandidates(showcaseList === CLOSING_SHOTS ? closingMoments(duration) : showcaseList, duration);
    // Captured larger than stored, so cropping to the model keeps detail.
    const scale = Math.min(1, 1600 / el.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {return [];}

    const seekTo = async (seconds: number) => {
      const seeked = waitForEvent(el, 'seeked', 10_000);
      el.currentTime = seconds;
      return seeked;
    };
    const grab = () => {
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.85);
    };

    // Seeking is the slow part in a browser, so each moment costs three seeks: the named
    // frame and one a few seconds either side. Photo clean-up has Gemini score all three
    // and keeps the best, which also covers glare and title cards at the named moment.
    const images: Array<FinishedModelImage> = [];
    for (const candidate of candidates) {
      if (!(await seekTo(candidate.seconds))) {continue;}
      images.push(candidateToImage(candidate, images.length, grab()));
      for (const offset of ALTERNATE_OFFSETS) {
        const at = candidate.seconds + offset;
        if (at < 0 || (duration !== null && at > duration - 0.3)) {continue;}
        if (await seekTo(at)) {images.push(alternateImage(candidate, grab()));}
      }
    }
    // A safety net, for when none of the chosen moments shows the finished model.
    if (images.length > 0) {
      for (const spare of buildSpareCandidates(duration, candidates)) {
        if (await seekTo(spare.seconds)) {images.push(spareImage(spare, grab()));}
      }
    }
    // A small frame for each step, taken when its result is on the model.
    const small = document.createElement('canvas');
    small.width = Math.min(STEP_FRAME_WIDTH, el.videoWidth);
    small.height = Math.round((small.width * el.videoHeight) / el.videoWidth);
    const smallCtx = small.getContext('2d');
    for (const moment of smallCtx ? stepPhotoMoments(steps, duration) : []) {
      if (!(await seekTo(moment.seconds))) {continue;}
      smallCtx?.drawImage(el, 0, 0, small.width, small.height);
      images.push(stepFrameImage(moment.timestamp, small.toDataURL('image/jpeg', 0.92), { seconds: moment.seconds, by: moment.chosen ? 'author' : 'reckoned' }));
    }
    return images;
  } catch {
    return [];
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

export async function analyzeVideoInBrowser(
  video: Blob,
  source: Omit<GuideSourceParams, 'fileSize' | 'mimeType'> & { mimeType?: string },
  { onProgress, onWarning, signal, lowDetail }: AnalysisCallbacks = {}
): Promise<PaintingGuide> {
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}

  const mimeType = videoMimeType(source.mimeType || video.type);
  // The main key first; when it is refused for its limit, the backup key, if one is kept here.
  const keys = { main: apiKey, backup: getStoredBackupKey() };
  const held = (['main', 'backup'] as const).filter((name) => keys[name] !== '');
  return withKeyInTurn(held, (key) => extractGuideWithGemini({
    onProgress,
    onWarning,
    signal,
    lowDetail,
    ai: new GoogleGenAI({ apiKey: keys[key] }),
    keyScope: keyScope(key),
    model: getStoredGeminiModel(),
    standIns: getStoredModelPlan().standIns,
    secondLookModel: getStoredModelPlan().secondLook,
    onModelReplaced: (model) => saveGeminiSettings(apiKey, model),
    whereToFixKey: 'Check it under "Gemini API key" in the sidebar.',
    source: { ...source, mimeType, fileSize: video.size },
    video: { mimeType, file: video, sizeBytes: video.size },
    // So a retry after an overloaded Gemini or a rate limit does not upload the video again.
    resumeKey: source.driveFileId ? `drive:${source.driveFileId}` : `local:${source.fileName}:${video.size}`,
    captureStills: async (showcaseList, steps) => {
      const images = await captureShowcaseFrames(video, showcaseList, steps);
      return images.length > 0
        ? { images }
        : {
            images,
            problem:
              'No finished-model photos: this browser could not play the video to capture frames. MP4 (H.264) and WebM work best.',
          };
    },
  }), { signal, onTakeOver: () => onWarning?.(BACKUP_KEY_NOTE) });
}

/** The models a key may call that could write a guide, asked of Gemini from this browser. */
export async function listModelsInBrowser(apiKey: string): Promise<Array<{ id: string; name: string }>> {
  const { listUsableModels } = await import('./geminiModelList');
  return listUsableModels(new GoogleGenAI({ apiKey }));
}
