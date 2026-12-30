// In-browser video analysis for static hosting (GitHub Pages etc.) where the
// Express server in server.ts is not available. Talks to Gemini directly with
// an API key the user stores in this browser only.
import { GoogleGenAI } from '@google/genai';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  buildShowcaseCandidates,
  candidateToImage,
  describeGeminiError,
  GEMINI_FALLBACK_MODEL,
  isModelNotFoundError,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './guideExtraction';
import {
  GeminiKeyMissingError,
  getStoredGeminiKey,
  getStoredGeminiModel,
  saveGeminiSettings,
} from './analysisMode';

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

/** Grabs finished-model stills with a hidden <video> + canvas. Returns [] if the browser cannot decode the file. */
async function captureShowcaseFrames(
  video: Blob,
  showcaseList: unknown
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
    const candidates = buildShowcaseCandidates(showcaseList, duration);
    const scale = Math.min(1, 960 / el.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {return [];}

    const images: Array<FinishedModelImage> = [];
    for (let i = 0; i < candidates.length; i += 1) {
      const seeked = waitForEvent(el, 'seeked', 10_000);
      el.currentTime = candidates[i].seconds;
      if (!(await seeked)) {continue;}
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      images.push(
        candidateToImage(candidates[i], i, canvas.toDataURL('image/jpeg', 0.72))
      );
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
  onProgress?: (message: string) => void,
  signal?: AbortSignal,
  onWarning?: (message: string) => void
): Promise<PaintingGuide> {
  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error('Cancelled.');
      err.name = 'AbortError';
      throw err;
    }
  };
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}

  const hinted = source.mimeType || video.type;
  const mimeType = hinted && hinted.startsWith('video/') ? hinted : 'video/mp4';
  const params: GuideSourceParams = { ...source, mimeType, fileSize: video.size };
  const ai = new GoogleGenAI({ apiKey });
  let uploadedName: string | null = null;
  let usedModel = getStoredGeminiModel();

  try {
    onProgress?.('Uploading video to Gemini...');
    let file = await ai.files.upload({
      file: video,
      config: {
        abortSignal: signal,
        mimeType,
        displayName: params.fileName.slice(0, 120),
      },
    });
    uploadedName = file.name || null;

    onProgress?.('Gemini is processing the video...');
    const started = Date.now();
    while (file.state === 'PROCESSING') {
      if (Date.now() - started > 300_000) {
        throw new Error('Timed out waiting for Gemini to process the uploaded video.');
      }
      await new Promise((r) => {
        setTimeout(r, 2500);
      });
      throwIfAborted();
      if (!file.name) {break;}
      file = await ai.files.get({ name: file.name });
    }
    if (file.state === 'FAILED') {
      throw new Error(
        'Gemini could not process this video file format. Try an MP4 or WebM video.'
      );
    }
    if (!file.uri) {throw new Error('Uploaded video did not return a playable URI.');}

    onProgress?.('Extracting steps, paints, model, and faction...');
    const videoUri = file.uri;
    const videoMime = file.mimeType || mimeType;
    const runExtraction = (model: string) =>
      ai.interactions.create(
        {
          model,
          system_instruction: SYSTEM_INSTRUCTION,
          input: [
            { type: 'video', mime_type: videoMime, uri: videoUri },
            { type: 'text', text: buildContextPrompt(params) },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: GUIDE_EXTRACTION_SCHEMA,
          },
          store: false,
        },
        { signal }
      );

    throwIfAborted();
    let interaction;
    try {
      interaction = await runExtraction(usedModel);
    } catch (error) {
      if (!isModelNotFoundError(error) || usedModel === GEMINI_FALLBACK_MODEL) {
        throw error;
      }
      // The configured model does not exist for this key: switch to one that does and remember it.
      usedModel = GEMINI_FALLBACK_MODEL;
      interaction = await runExtraction(usedModel);
      saveGeminiSettings(apiKey, usedModel);
    }

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {throw new Error('Gemini returned an empty response for this video.');}

    throwIfAborted();
    onProgress?.('Capturing finished model photos...');
    const finishedImages = await captureShowcaseFrames(
      video,
      (JSON.parse(rawJson) as GeneratedGuideJson).finishedModelShowcase
    );
    if (finishedImages.length === 0) {
      onWarning?.(
        'No finished-model photos: this browser could not play the video to capture frames. MP4 (H.264) and WebM work best.'
      );
    }
    return buildGuideFromModelJson(rawJson, params, finishedImages);
  } catch (error) {
    throw describeGeminiError(
      error,
      usedModel,
      'Check it under "Gemini API key" in the sidebar.'
    );
  } finally {
    if (uploadedName) {
      ai.files.delete({ name: uploadedName }).catch(() => {});
    }
  }
}
