// What the app's routes share: the Gemini key and the model in use, and the model on
// this computer with its one-at-a-time turn.
import { isModelId, modelList } from '../src/services/geminiModels.ts';
import type { ModelPlan } from '../src/services/geminiModels.ts';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_GEMINI_MODEL } from '../src/services/guideExtraction.ts';
import { GeminiRateLimitError } from '../src/services/geminiRetry.ts';
import { markClient } from '../src/services/geminiKeys.ts';
import type { KeyName } from '../src/services/geminiKeys.ts';
import { geminiKey } from './geminiKeys.ts';
import { findLocalModel } from './localModel.ts';
import type { LocalModel, LocalModelStatus } from './localModel.ts';

export const PORT = Number(process.env.PORT) || 3000;
/** Longest library summary accepted from the browser. */
export const LIBRARY_CONTEXT_LIMIT = 2500;
/**
 * A video up to this size goes to Gemini inside the request; a larger one is uploaded
 * first. 14 MB. BRUSHWORK_INLINE_LIMIT_BYTES sets another, for tests that must upload a
 * small video.
 */
export const INLINE_VIDEO_LIMIT_BYTES = Number(process.env.BRUSHWORK_INLINE_LIMIT_BYTES) > 0 ? Number(process.env.BRUSHWORK_INLINE_LIMIT_BYTES) : 14 * 1024 * 1024;

export function createGeminiClient(key: KeyName = 'main'): GoogleGenAI {
  const apiKey = geminiKey(key);
  if (!apiKey) {
    throw new Error(
      'No Gemini key is set up on this computer. Add GEMINI_API_KEY to the .env file in the app’s folder and start the app again.'
    );
  }
  return markClient(new GoogleGenAI({ apiKey }), key);
}


/** True when there is a main Gemini key to use. */
export const hasGeminiKey = (): boolean => geminiKey('main') !== '';

export const IS_LOCAL_APP = process.argv.includes('--local');
// Switches to the fallback once if the configured model turns out not to exist.
export const activeGemini = { model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL };

/**
 * Which models do what for one request: what the browser asked for, where it did, and
 * otherwise what .env says (GEMINI_MODEL, GEMINI_STAND_INS, GEMINI_SECOND_LOOK_MODEL).
 * `asked` is true when the writer was named for this request alone: a model that turns
 * out not to exist is then not remembered as replaced for everyone else.
 */
export function modelsFor(asked: ModelPlan = {}): { writer: string; standIns?: Array<string>; secondLook?: string; asked: boolean } {
  const standIns = asked.standIns ?? (process.env.GEMINI_STAND_INS === undefined ? undefined : modelList(process.env.GEMINI_STAND_INS));
  const secondLook = asked.secondLook ?? (isModelId(process.env.GEMINI_SECOND_LOOK_MODEL) ? process.env.GEMINI_SECOND_LOOK_MODEL : undefined);
  return { writer: asked.writer ?? activeGemini.model, standIns, secondLook, asked: asked.writer !== undefined };
}

/** The model plan a request carries in its headers or body, with anything that is not a model's id left out. */
export function askedModels(from: { writer?: unknown; standIns?: unknown; secondLook?: unknown }): ModelPlan {
  return {
    writer: isModelId(from.writer) ? from.writer : undefined,
    standIns: typeof from.standIns === 'string' ? modelList(from.standIns) : undefined,
    secondLook: isModelId(from.secondLook) ? from.secondLook : undefined,
  };
}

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

/**
 * Gemini cannot be used for now, and a few minutes' wait will not change it: its daily
 * limit, or a refusal about money, or refused time after time without saying when.
 */
export const isGeminiOut = (error: unknown) =>
  error instanceof GeminiRateLimitError && (error.info.daily || error.info.out === true);

/** Why the local model wrote a guide, for the note on it. */
export function outNote(error: unknown): string {
  if (isDailyLimit(error)) {return DAILY_LIMIT_NOTE;}
  const said = error instanceof GeminiRateLimitError ? error.info.said : undefined;
  // Gemini's own words, so it can be told which limit this was.
  return said ? `${GEMINI_REFUSING_NOTE.slice(0, -1)} (it said: “${said}”).` : GEMINI_REFUSING_NOTE;
}

export const GEMINI_REFUSING_NOTE = 'Gemini kept refusing this API key.';
