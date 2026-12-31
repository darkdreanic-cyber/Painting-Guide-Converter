// What the app's routes share: the Gemini key and the model in use, and the model on
// this computer with its one-at-a-time turn.
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_GEMINI_MODEL } from '../src/services/guideExtraction.ts';
import { GeminiRateLimitError } from '../src/services/geminiRetry.ts';
import { findLocalModel } from './localModel.ts';
import type { LocalModel, LocalModelStatus } from './localModel.ts';

export const PORT = Number(process.env.PORT) || 3000;
/** Longest library summary accepted from the browser. */
export const LIBRARY_CONTEXT_LIMIT = 2500;
export const INLINE_VIDEO_LIMIT_BYTES = 14 * 1024 * 1024; // 14 MB inline threshold; larger files use Gemini Files API

export function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'No Gemini key is set up on this computer. Add GEMINI_API_KEY to the .env file in the app’s folder and start the app again.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}


export const IS_LOCAL_APP = process.argv.includes('--local');
// Switches to the fallback once if the configured model turns out not to exist.
export const activeGemini = { model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL };

/**
 * When the model on this computer (through Ollama) is used instead of Gemini:
 * "fallback" (default) once Gemini cannot be used today, "always", or "off".
 */
export const LOCAL_MODEL_MODE = /^(always|off)$/i.test(process.env.LOCAL_MODEL || '')
  ? (process.env.LOCAL_MODEL || '').toLowerCase()
  : 'fallback';

let localStatus: { at: number; status: LocalModelStatus } | null = null;

/** The local model, if one is ready. Looked up again every so often, so installing one needs no restart. */
export async function getLocalModelStatus(): Promise<LocalModelStatus> {
  if (LOCAL_MODEL_MODE === 'off') {return { model: null };}
  const age = localStatus ? Date.now() - localStatus.at : Infinity;
  if (!localStatus || age > (localStatus.status.model ? 60_000 : 10_000)) {
    localStatus = { at: Date.now(), status: await findLocalModel() };
  }
  return localStatus.status;
}

/** One graphics card, so one piece of local-model work at a time; the rest wait their turn. */
let localTurn: Promise<unknown> = Promise.resolve();
export function inLocalTurn<T>(work: () => Promise<T>): Promise<T> {
  localJobs += 1;
  const result = localTurn.then(work, work).finally(() => {
    localJobs -= 1;
  });
  localTurn = result.catch(() => {});
  return result;
}

let localJobs = 0;
export const localTurnBusy = () => localJobs > 0;

export const shortText = (value: unknown, max: number) => (typeof value === 'string' && value ? value.slice(0, max) : undefined);

/** The local model that looks at photos: a second one that can point at things, where there is one. */
export const photoJudge = (status: LocalModelStatus): LocalModel | null => status.photoModel ?? status.model;

export const isDailyLimit = (error: unknown) =>
  error instanceof GeminiRateLimitError && error.info.daily;

export const DAILY_LIMIT_NOTE = 'Gemini’s daily limit is used up.';
