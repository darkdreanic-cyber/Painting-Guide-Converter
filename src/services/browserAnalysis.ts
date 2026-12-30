// In-browser video analysis for static hosting (GitHub Pages etc.) where the
// Express server in server.ts is not available. Talks to Gemini directly with
// an API key the user stores in this browser only.
import { GoogleGenAI } from '@google/genai';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import type { GuideSourceParams } from './guideExtraction';
import {
  ALTERNATE_OFFSETS,
  alternateImage,
  buildShowcaseCandidates,
  candidateToImage,
} from './guideExtraction';
import { extractGuideWithGemini, videoMimeType } from './geminiExtraction';
import { bestFrameIndex, frameScore, toGray } from '../utils/photoQuality';
import type { AnalysisCallbacks } from './geminiExtraction';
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
    // Captured larger than stored, so cropping to the model keeps detail.
    const scale = Math.min(1, 1600 / el.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {return [];}

    const sample = document.createElement('canvas');
    sample.width = 160;
    sample.height = 90;
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true });

    const seekTo = async (seconds: number) => {
      const seeked = waitForEvent(el, 'seeked', 10_000);
      el.currentTime = seconds;
      return seeked;
    };
    /** Scores the frame now showing, or null if it cannot be read. */
    const scoreNow = () => {
      if (!sampleCtx) {return null;}
      sampleCtx.drawImage(el, 0, 0, sample.width, sample.height);
      return frameScore(
        toGray(sampleCtx.getImageData(0, 0, sample.width, sample.height).data),
        sample.width,
        sample.height
      );
    };

    const images: Array<FinishedModelImage> = [];
    for (let i = 0; i < candidates.length; i += 1) {
      // Glare moves as the model turns, so a frame just before or after is often cleaner.
      const named = candidates[i].seconds;
      const moments = [named - 0.6, named, named + 0.6].map((t) =>
        Math.min(Math.max(0, t), duration === null ? t : Math.max(0, duration - 0.3))
      );
      const scores: Array<number> = [];
      for (const moment of moments) {
        scores.push((await seekTo(moment)) ? (scoreNow() ?? 0) : 0);
      }
      if (!(await seekTo(moments[bestFrameIndex(scores, 1)]))) {continue;}
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      images.push(
        candidateToImage(candidates[i], i, canvas.toDataURL('image/jpeg', 0.85))
      );
      // Stand-ins from a few seconds either side, in case this moment is under a title
      // card or mid-transition. Photo clean-up picks the first clear one and drops the rest.
      for (const offset of ALTERNATE_OFFSETS) {
        const at = named + offset;
        if (at < 0 || (duration !== null && at > duration - 0.3)) {continue;}
        if (!(await seekTo(at))) {continue;}
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        images.push(alternateImage(candidates[i], canvas.toDataURL('image/jpeg', 0.85)));
      }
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
  return extractGuideWithGemini({
    onProgress,
    onWarning,
    signal,
    lowDetail,
    ai: new GoogleGenAI({ apiKey }),
    model: getStoredGeminiModel(),
    onModelReplaced: (model) => saveGeminiSettings(apiKey, model),
    whereToFixKey: 'Check it under "Gemini API key" in the sidebar.',
    source: { ...source, mimeType, fileSize: video.size },
    video: { mimeType, file: video, sizeBytes: video.size },
    captureStills: async (showcaseList) => {
      const images = await captureShowcaseFrames(video, showcaseList);
      return images.length > 0
        ? { images }
        : {
            images,
            problem:
              'No finished-model photos: this browser could not play the video to capture frames. MP4 (H.264) and WebM work best.',
          };
    },
  });
}
