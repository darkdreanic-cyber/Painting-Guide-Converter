// The site's own calls to Gemini, each made with the main key and then, when that key is
// refused for its limit, the backup key: the same rule the app on this computer keeps.
// Kept apart so the Gemini SDK is fetched only when a request is made.
import type { GoogleGenAI } from '@google/genai';
import { GeminiKeyMissingError, getStoredBackupKey, getStoredGeminiKey } from './analysisMode';
import { markClient, withKeyInTurn } from './geminiKeys';

/**
 * Does the work with a Gemini client for each key kept in this browser in turn. Throws
 * GeminiKeyMissingError when there is no main key.
 */
export async function onEachBrowserKey<T>(work: (ai: GoogleGenAI, apiKey: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const keys = { main: getStoredGeminiKey(), backup: getStoredBackupKey() };
  if (!keys.main) {throw new GeminiKeyMissingError();}
  const { GoogleGenAI: Client } = await import('@google/genai');
  const held = (['main', 'backup'] as const).filter((name) => keys[name] !== '');
  return withKeyInTurn(held, (key) => work(markClient(new Client({ apiKey: keys[key] }), key), keys[key]), { signal });
}
