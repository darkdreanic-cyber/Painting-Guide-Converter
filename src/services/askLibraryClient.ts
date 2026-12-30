// Asks the library a question from the browser: through the app's server when there is
// one (which answers with the model on this computer, at no cost to Gemini's allowance,
// when one is installed), otherwise straight to Gemini with the user's own key.
import type { PaintingGuide } from '../types/paintingGuide';
import { GeminiKeyMissingError, getStoredGeminiKey, getStoredGeminiModel, hasAnalysisServer } from './analysisMode';
import { ASK_SCHEMA, ASK_SYSTEM, askMessage, readAnswer, retrieveSteps } from './askLibrary';
import type { LibraryAnswer } from './askLibrary';

export interface AskedAnswer extends LibraryAnswer {
  /** What answered: a model's name, or nothing when no step bore on the question. */
  by?: string;
}

export async function askLibrary(guides: Array<PaintingGuide>, question: string, signal?: AbortSignal): Promise<AskedAnswer> {
  const hits = retrieveSteps(guides, question);
  if (hits.length === 0) {
    return { answer: 'None of your guides has a step that mentions any of that. Try other words, or the name of a paint or a part of the model.', sources: [] };
  }
  const message = askMessage(question, hits);
  if (await hasAnalysisServer()) {
    const res = await fetch('/api/ask-library', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const data = (await res.json().catch(() => ({}))) as { reply?: unknown; by?: string; error?: string };
    if (!res.ok || !data.reply) {throw new Error(data.error || `The question could not be answered (${res.status}).`);}
    return { ...readAnswer(data.reply, hits), by: data.by };
  }
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}
  const [{ GoogleGenAI }, { askGeminiJson }] = await Promise.all([import('@google/genai'), import('./smallAsk')]);
  const reply = await askGeminiJson({
    ai: new GoogleGenAI({ apiKey }),
    model: getStoredGeminiModel(),
    whereToFixKey: 'Check it under "Gemini API key" in the sidebar.',
    system: ASK_SYSTEM,
    parts: [{ type: 'text', text: message }],
    schema: ASK_SCHEMA,
    signal,
  });
  return { ...readAnswer(reply, hits), by: 'Gemini' };
}
