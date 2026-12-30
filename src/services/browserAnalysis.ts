// In-browser video analysis for static hosting (GitHub Pages etc.) where the
// Express server in server.ts is not available. Talks to Gemini directly with
// an API key the user stores in this browser only.
import { GoogleGenAI } from '@google/genai';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  buildShowcaseCandidates,
  candidateToImage,
  DEFAULT_GEMINI_MODEL,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './guideExtraction';
import type { GeneratedGuideJson, GuideSourceParams } from './guideExtraction';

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

let serverProbe: Promise<boolean> | null = null;

/** True when the Express backend (which holds its own Gemini key) is reachable. */
export function hasAnalysisServer(): Promise<boolean> {
  if (!serverProbe) {
    serverProbe = fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) {return false;}
        const data = (await res.json()) as { ok?: boolean } | null;
        return data?.ok === true;
      })
      .catch(() => false);
  }
  return serverProbe;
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

  const hinted = source.mimeType || video.type;
  const mimeType = hinted && hinted.startsWith('video/') ? hinted : 'video/mp4';
  const params: GuideSourceParams = { ...source, mimeType, fileSize: video.size };
  const ai = new GoogleGenAI({ apiKey });
  let uploadedName: string | null = null;

  try {
    onProgress?.('Uploading video to Gemini...');
    let file = await ai.files.upload({
      file: video,
      config: { mimeType, displayName: params.fileName.slice(0, 120) },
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
    const interaction = await ai.interactions.create({
      model: getStoredGeminiModel(),
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        { type: 'video', mime_type: file.mimeType || mimeType, uri: file.uri },
        { type: 'text', text: buildContextPrompt(params) },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: GUIDE_EXTRACTION_SCHEMA,
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {throw new Error('Gemini returned an empty response for this video.');}

    onProgress?.('Capturing finished model photos...');
    const finishedImages = await captureShowcaseFrames(
      video,
      (JSON.parse(rawJson) as GeneratedGuideJson).finishedModelShowcase
    );
    return buildGuideFromModelJson(rawJson, params, finishedImages);
  } catch (error) {
    throw friendlyGeminiError(error);
  } finally {
    if (uploadedName) {
      ai.files.delete({ name: uploadedName }).catch(() => {});
    }
  }
}
