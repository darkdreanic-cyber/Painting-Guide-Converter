// Turns pages of a PDF into photos, in the browser. pdf.js is large, so this module is
// only loaded once a PDF has actually been scanned.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { generateId } from '../utils/guideDb';
import type { PdfGuideDraft } from './pdfExtraction';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages are drawn larger than photos are stored, so cropping to the model keeps detail. */
const MAX_PAGE_PIXELS = 1600;

/** A page as the model on this computer is sent it. */
export interface DrawnPage {
  page: number;
  text: string;
  /** JPEG, base64, without a data: prefix. */
  jpeg: string;
}

/** Pages are drawn this large for reading: enough for small print, light enough to send many. */
const READING_PAGE_PIXELS = 1280;

/**
 * Every page of the PDF as a picture with the text printed on it, for a model that
 * cannot open a PDF itself. At most `mostPages` are drawn; `pageCount` is how many there are.
 */
export async function drawPdfPages(
  pdf: Blob,
  options: { mostPages: number; signal?: AbortSignal; onPage?: (done: number, of: number) => void }
): Promise<{ pages: Array<DrawnPage>; pageCount: number }> {
  const task = getDocument({ data: await pdf.arrayBuffer() });
  try {
    const doc = await task.promise;
    const count = Math.min(doc.numPages, options.mostPages);
    const pages: Array<DrawnPage> = [];
    for (let number = 1; number <= count; number += 1) {
      if (options.signal?.aborted) {
        const error = new Error('Cancelled.');
        error.name = 'AbortError';
        throw error;
      }
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, READING_PAGE_PIXELS / Math.max(base.width, base.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const content = await page.getTextContent().catch(() => null);
      const text = (content?.items ?? [])
        .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
        .join('')
        .replaceAll(/[ \t]+/g, ' ')
        .trim();
      pages.push({ page: number, text, jpeg: canvas.toDataURL('image/jpeg', 0.8).split(',')[1] ?? '' });
      options.onPage?.(number, count);
    }
    return { pages, pageCount: doc.numPages };
  } finally {
    void task.destroy();
  }
}

export interface PagePhotoResult {
  guides: Array<PaintingGuide>;
  /** Why some guides have fewer photos than expected, in words for the user. */
  problem?: string;
}

/**
 * Adds a photo of each picked page to its guide. Pages Gemini got wrong (past the end
 * of the file) are skipped. A PDF the browser cannot open still yields its guides,
 * just without photos.
 */
export async function addPagePhotos(
  pdf: Blob,
  drafts: Array<PdfGuideDraft>,
  signal?: AbortSignal
): Promise<PagePhotoResult> {
  const wanted = drafts.reduce((sum, d) => sum + d.pages.length, 0);
  if (wanted === 0) {return { guides: drafts.map((d) => d.guide) };}

  let task: ReturnType<typeof getDocument> | undefined;
  try {
    task = getDocument({ data: await pdf.arrayBuffer() });
    const doc = await task.promise;
    // Several guides can point at the same page, so each page is drawn once.
    const rendered = new Map<number, string | null>();

    const renderPage = async (pageNumber: number): Promise<string | null> => {
      if (pageNumber > doc.numPages) {return null;}
      const page = await doc.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(3, MAX_PAGE_PIXELS / Math.max(base.width, base.height)),
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return canvas.toDataURL('image/jpeg', 0.85);
    };

    const guides: Array<PaintingGuide> = [];
    let made = 0;
    for (const draft of drafts) {
      const images: Array<FinishedModelImage> = [];
      for (const pick of draft.pages) {
        if (signal?.aborted) {break;}
        if (!rendered.has(pick.page)) {
          rendered.set(pick.page, await renderPage(pick.page).catch(() => null));
        }
        const dataUrl = rendered.get(pick.page);
        if (!dataUrl) {continue;}
        images.push({
          id: generateId(`page_${pick.page}`),
          dataUrl,
          caption: pick.caption,
          angle: pick.angle,
          timestamp: `p. ${pick.page}`,
          // The cloud library only accepts the photo sources it already knows.
          source: 'uploaded',
        });
      }
      made += images.length;
      guides.push({ ...draft.guide, finishedImages: images });
    }
    return made < wanted
      ? { guides, problem: `${wanted - made} of ${wanted} finished-model pages could not be turned into photos.` }
      : { guides };
  } catch {
    return {
      guides: drafts.map((d) => d.guide),
      problem: 'No finished-model photos: this browser could not open the PDF to copy its pages.',
    };
  } finally {
    void task?.destroy();
  }
}
