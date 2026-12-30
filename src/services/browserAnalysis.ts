// In-browser video analysis for static hosting (GitHub Pages etc.) where the
// Express server in server.ts is not available. Talks to Gemini directly with
// an API key the user stores in this browser only.
import { GoogleGenAI } from '@google/genai';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import {
  buildShowcaseCandidates,
  candidateToImage,
  DEFAULT_GEMINI_MODEL,
} from './guideExtraction';
import type { GuideSourceParams } from './guideExtraction';
import { extractGuideWithGemini, videoMimeType } from './geminiExtraction';

const GEMINI_KEY_STORAGE = 'brushwork_codex_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'brushwork_codex_gemini_model';

export class GeminiKeyMissingError extends Error {
  constructor(
    message = 'Add your Gemini API key (sidebar → Gemini API key) before extracting a guide.'
  ) {
    super(message);
    this.name = 'GeminiKeyMissingError';
  }
}

export function getStoredGeminiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function getStoredGeminiModel(): string {
  try {
    return window.localStorage.getItem(GEMINI_MODEL_STORAGE) || DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveGeminiSettings(apiKey: string, model: string): void {
  const key = apiKey.trim();
  const mdl = model.trim();
  if (key) {window.localStorage.setItem(GEMINI_KEY_STORAGE, key);}
  else {window.localStorage.removeItem(GEMINI_KEY_STORAGE);}
  if (mdl && mdl !== DEFAULT_GEMINI_MODEL) {
    window.localStorage.setItem(GEMINI_MODEL_STORAGE, mdl);
  } else {
    window.localStorage.removeItem(GEMINI_MODEL_STORAGE);
  }
}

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

function friendlyGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API key not valid|API_KEY_INVALID|PERMISSION_DENIED|\b401\b|\b403\b/i.test(msg)) {
    return new Error(
      'Gemini rejected the API key. Check it under "Gemini API key" in the sidebar.'
    );
  }
  if (/not found|NOT_FOUND|\b404\b/i.test(msg)) {
    return new Error(
      `Gemini model "${getStoredGeminiModel()}" is not available for this API key. Change the model under "Gemini API key" in the sidebar.`
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

export async function analyzeVideoInBrowser(
  video: Blob,
  source: Omit<GuideSourceParams, 'fileSize' | 'mimeType'> & { mimeType?: string },
  onProgress?: (message: string) => void
): Promise<PaintingGuide> {
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}

  try {
    return await extractGuideWithGemini({
      ai: new GoogleGenAI({ apiKey }),
      model: getStoredGeminiModel(),
      source: {
        ...source,
        mimeType: videoMimeType(source.mimeType || video.type),
        fileSize: video.size,
      },
      video: { file: video },
      captureStills: (showcaseList) => captureShowcaseFrames(video, showcaseList),
      onProgress,
    });
  } catch (error) {
    throw friendlyGeminiError(error);
  }
}
