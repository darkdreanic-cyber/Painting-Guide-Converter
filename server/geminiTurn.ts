// One rule for every request the app on this computer makes of Gemini: the main key
// first, then the backup key when the main one is refused for its limit, and "Gemini is
// out for now" told the same way whatever was being asked.
import type { GoogleGenAI } from '@google/genai';
import { allSpent } from '../src/services/geminiModels.ts';
import { keyScope, restingRefusal, withKeyInTurn } from '../src/services/geminiKeys.ts';
import { createGeminiClient, isGeminiOut } from './appState.ts';
import { heldKeys } from './geminiKeys.ts';

/**
 * Known without asking that Gemini cannot do this now: there is no key, or every key is
 * resting after a refusal that a short wait will not clear, or has used up these models'
 * allowance for the day.
 */
export function geminiIsOut(models: Array<string>, now = Date.now()): boolean {
  const keys = heldKeys();
  return keys.every((key) => {
    const refusal = restingRefusal(key, now);
    return (refusal !== null && isGeminiOut(refusal)) || allSpent(models, now, keyScope(key));
  });
}

/** Does the work with a client for each key in turn, moving on when a key is refused for its limit. */
export function onEachKey<T>(work: (ai: GoogleGenAI) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const keys = heldKeys();
  return withKeyInTurn(keys.length > 0 ? keys : ['main'], (key) => work(createGeminiClient(key)), { signal });
}
