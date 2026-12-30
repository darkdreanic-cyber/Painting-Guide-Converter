// Reads a photo of the paint shelf from the browser: through the app's server when there
// is one (the local model reads it when one is installed), otherwise with Gemini directly.
import { compressImageFileToDataUrl } from '../utils/imageUtils';
import { GeminiKeyMissingError, getStoredGeminiKey, getStoredGeminiModel, hasAnalysisServer } from './analysisMode';
import { matchShelf, SHELF_MESSAGE, SHELF_SCHEMA, SHELF_SYSTEM } from './shelfPhoto';
import type { ShelfFind } from './shelfPhoto';

export interface ShelfReading {
  finds: Array<ShelfFind>;
  /** What read the photo. */
  by?: string;
}

export async function readShelfPhoto(file: File, signal?: AbortSignal): Promise<ShelfReading> {
  // Large enough for small print on a label, small enough to send.
  const dataUrl = await compressImageFileToDataUrl(file, 2000, 0.88);
  const photo = { mimeType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) };
  if (await hasAnalysisServer()) {
    const res = await fetch('/api/read-paint-shelf', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo }),
    });
    const data = (await res.json().catch(() => ({}))) as { read?: unknown; by?: string; error?: string };
    if (!res.ok || !data.read) {throw new Error(data.error || `The photo could not be read (${res.status}).`);}
    return { finds: matchShelf(data.read), by: data.by };
  }
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}
  const [{ GoogleGenAI }, { askGeminiJson }] = await Promise.all([import('@google/genai'), import('./smallAsk')]);
  const read = await askGeminiJson({
    ai: new GoogleGenAI({ apiKey }),
    model: getStoredGeminiModel(),
    whereToFixKey: 'Check it under "Gemini API key" in the sidebar.',
    system: SHELF_SYSTEM,
    parts: [{ type: 'image', mime_type: photo.mimeType, data: photo.data }, { type: 'text', text: SHELF_MESSAGE }],
    schema: SHELF_SCHEMA,
    signal,
  });
  return { finds: matchShelf(read), by: 'Gemini' };
}
