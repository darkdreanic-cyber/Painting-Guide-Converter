// Scans a PDF chosen on this device for painting guides: through the app's server when
// there is one, otherwise straight from the browser with the user's own Gemini key.
import type { PaintingGuide } from '../types/paintingGuide';
import {
  GeminiKeyMissingError,
  getStoredGeminiKey,
  getStoredGeminiModel,
  hasAnalysisServer,
  saveGeminiSettings,
} from './analysisMode';
import { readAnalysisStream, throwIfRateLimited } from './driveApi';
import type { AnalysisCallbacks } from './geminiExtraction';
import { PDF_MIME_TYPE, scanPdfForGuides } from './pdfExtraction';
import type { PdfGuideDraft } from './pdfExtraction';

interface PdfSource {
  file: File;
  folderPath?: string;
  instructorHint?: string;
  libraryContext?: string;
}

async function scanOnServer(
  { file, folderPath, instructorHint, libraryContext }: PdfSource,
  { onProgress, signal }: AnalysisCallbacks
): Promise<Array<PdfGuideDraft>> {
  onProgress?.('Sending PDF to the app...', 'fetch');
  const res = await fetch('/api/analyze-uploaded-pdf', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': PDF_MIME_TYPE,
      'X-Progress': 'stream',
      'X-File-Name': encodeURIComponent(file.name),
      ...(folderPath ? { 'X-Folder-Path': encodeURIComponent(folderPath) } : null),
      ...(instructorHint ? { 'X-Instructor-Hint': encodeURIComponent(instructorHint) } : null),
      ...(libraryContext ? { 'X-Library-Context': encodeURIComponent(libraryContext) } : null),
    },
    body: file,
  });
  const { status, data } = await readAnalysisStream(res, onProgress);
  throwIfRateLimited(data);
  if (!data.pdfGuides) {
    throw new Error(data.error || `Could not scan this PDF (${status}).`);
  }
  return data.pdfGuides;
}

async function scanInBrowser(
  { file, folderPath, instructorHint, libraryContext }: PdfSource,
  callbacks: AnalysisCallbacks
): Promise<Array<PdfGuideDraft>> {
  const apiKey = getStoredGeminiKey();
  if (!apiKey) {throw new GeminiKeyMissingError();}
  // The Gemini SDK is large and only needed when there is no server to do this.
  const { GoogleGenAI } = await import('@google/genai');
  return scanPdfForGuides({
    ...callbacks,
    ai: new GoogleGenAI({ apiKey }),
    model: getStoredGeminiModel(),
    onModelReplaced: (model) => saveGeminiSettings(apiKey, model),
    whereToFixKey: 'Check it under "Gemini API key" in the sidebar.',
    source: {
      fileName: file.name,
      folderPath,
      instructorHint,
      libraryContext,
      mimeType: PDF_MIME_TYPE,
      fileSize: file.size,
    },
    pdf: { file, sizeBytes: file.size },
  });
}

/** Every painting guide found in the PDF, with photos of the pages showing the finished model. */
export async function analyzePdf(
  source: PdfSource,
  callbacks: AnalysisCallbacks = {}
): Promise<Array<PaintingGuide>> {
  const drafts = (await hasAnalysisServer())
    ? await scanOnServer(source, callbacks)
    : await scanInBrowser(source, callbacks);
  if (drafts.length === 0) {return [];}

  callbacks.onProgress?.('Copying pages that show the finished model...', 'photos');
  const { addPagePhotos } = await import('./pdfPages');
  const { guides, problem } = await addPagePhotos(source.file, drafts, callbacks.signal);
  if (problem) {callbacks.onWarning?.(problem);}
  return guides;
}
