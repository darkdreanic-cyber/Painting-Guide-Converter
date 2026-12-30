// Turns pages of a PDF into photos, in the browser. pdf.js is large, so this module is
// only loaded once a PDF has actually been scanned.
import { getDocument, GlobalWorkerOptions, OPS } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { generateId } from '../utils/guideDb';
import { imagePlacements, pageHalves, photoRegions } from '../utils/pdfImages';
import type { Matrix, Region } from '../utils/pdfImages';
import type { PdfGuideDraft } from './pdfExtraction';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages are drawn larger than photos are stored, so cropping to the model keeps detail. */
const MAX_PAGE_PIXELS = 1600;
/** A page is drawn larger still when a picture is to be cut out of it, which may be a small part of the page. */
const PICTURE_PAGE_PIXELS = 3000;
/** The most photos a guide takes from its pages, before they are judged. */
const MOST_PAGE_PHOTOS = 8;

/** Draws a page so that its longer side is `pixels` (or as near as the browser allows). */
async function drawPage(page: PDFPageProxy, pixels: number, mostScale: number): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(mostScale, pixels / Math.max(base.width, base.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

/** A part of a drawn page as a JPEG, no longer than `pixels` on its longer side. */
function cut(canvas: HTMLCanvasElement, region: Region, pixels: number, quality: number): string {
  const scale = Math.min(1, pixels / Math.max(region.width, region.height));
  const part = document.createElement('canvas');
  part.width = Math.max(1, Math.round(region.width * scale));
  part.height = Math.max(1, Math.round(region.height * scale));
  part.getContext('2d')?.drawImage(canvas, region.x, region.y, region.width, region.height, 0, 0, part.width, part.height);
  return part.toDataURL('image/jpeg', quality);
}

const whole = (canvas: HTMLCanvasElement): Region => ({ x: 0, y: 0, width: canvas.width, height: canvas.height });

/**
 * A page's own pictures: the photographs placed on it, cut out without the text and
 * margins around them. Empty when it has none worth keeping (or is itself one picture,
 * as a scanned page is), and the whole page is used instead.
 */
async function picturesOnPage(page: PDFPageProxy): Promise<Array<string>> {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(4, PICTURE_PAGE_PIXELS / Math.max(base.width, base.height)) });
  const list = await page.getOperatorList();
  const regions = photoRegions(
    imagePlacements(list.fnArray, list.argsArray, OPS, viewport.transform as Matrix),
    viewport.width,
    viewport.height
  );
  if (regions.length === 0) {return [];}
  const canvas = await drawPage(page, PICTURE_PAGE_PIXELS, 4);
  return regions.map((region) => cut(canvas, region, MAX_PAGE_PIXELS, 0.88));
}

/** A page as the model on this computer is sent it. */
export interface DrawnPage {
  page: number;
  text: string;
  /** JPEG, base64, without a data: prefix. */
  jpeg: string;
  /** For a scanned page: its two halves, enlarged, for reading small print off. */
  halves?: Array<string>;
}

const base64Of = (dataUrl: string) => dataUrl.split(',')[1] ?? '';

/** Pages are drawn this large for reading, and sent no larger than the next: enough for small print, light enough to send many. */
const DRAWN_PAGE_PIXELS = 2200;
const READING_PAGE_PIXELS = 1600;
/** A page with fewer characters of text than this is a picture of a page: a scan. The server reads no more into it either. */
const SCANNED_PAGE_CHARS = 40;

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
      const canvas = await drawPage(page, DRAWN_PAGE_PIXELS, 4);
      const content = await page.getTextContent().catch(() => null);
      const text = (content?.items ?? [])
        .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
        .join('')
        .replaceAll(/[ \t]+/g, ' ')
        .trim();
      pages.push({
        page: number,
        text,
        jpeg: base64Of(cut(canvas, whole(canvas), READING_PAGE_PIXELS, 0.82)),
        // With no text of its own the page is a scan, and its print has to be read off the picture.
        ...(text.length < SCANNED_PAGE_CHARS
          ? { halves: pageHalves(canvas.width, canvas.height).map((half) => base64Of(cut(canvas, half, READING_PAGE_PIXELS, 0.85))) }
          : null),
      });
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
    // Several guides can point at the same page, so each page is worked out once.
    const rendered = new Map<number, Array<string>>();

    /** The photos a page gives: its own pictures where it has them, otherwise the page itself. */
    const photosOf = async (pageNumber: number): Promise<Array<string>> => {
      if (pageNumber > doc.numPages) {return [];}
      const page = await doc.getPage(pageNumber);
      const own = await picturesOnPage(page).catch(() => []);
      if (own.length > 0) {return own;}
      const canvas = await drawPage(page, MAX_PAGE_PIXELS, 3);
      return [canvas.toDataURL('image/jpeg', 0.85)];
    };

    const guides: Array<PaintingGuide> = [];
    let made = 0;
    for (const draft of drafts) {
      const images: Array<FinishedModelImage> = [];
      for (const pick of draft.pages) {
        if (signal?.aborted) {break;}
        if (!rendered.has(pick.page)) {
          rendered.set(pick.page, await photosOf(pick.page).catch(() => []));
        }
        const photos = rendered.get(pick.page) ?? [];
        if (photos.length > 0) {made += 1;}
        for (const dataUrl of photos.slice(0, Math.max(0, MOST_PAGE_PHOTOS - images.length))) {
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
      }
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
