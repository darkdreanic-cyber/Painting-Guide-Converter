// Reads a PDF with the model on this computer, for when Gemini cannot be used. The
// browser, which can already draw a PDF, sends each page as a picture with the text
// printed on it; the pages are read a few at a time and the guides put together.
import {
  buildPdfGuideDrafts,
  MAX_GUIDES_PER_PDF,
  PDF_GUIDES_SCHEMA,
  PDF_SYSTEM_INSTRUCTION,
} from '../src/services/pdfExtraction.ts';
import type { PdfGuideDraft } from '../src/services/pdfExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import type { AnalysisCallbacks } from '../src/services/geminiExtraction.ts';
import { withMaker } from '../src/utils/guideMaker.ts';
import { askLocalModel, countPromptTokens, defaultContextFor } from './localModel.ts';
import type { LocalModel } from './localModel.ts';
import { isUnnamed, withoutRepeats } from './localParts.ts';

/** A page of a PDF as the browser sends it. */
export interface PdfPage {
  /** Counted from 1 at the start of the file. */
  page: number;
  /** The text printed on the page; empty for a scanned page. */
  text: string;
  /** The page as a JPEG, base64, without a data: prefix. */
  jpeg: string;
}

/** More pages than this are not read: the first ones are, and the user is told. */
export const MOST_PDF_PAGES = 80;
/** Room kept for the answer to each group of pages. */
const ANSWER_TOKENS = 7000;
/** What a page's picture is taken to cost when the model will not say. */
const ASSUMED_PAGE_TOKENS = 1500;
const MOST_PAGES_AT_ONCE = 8;

type FoundGuide = GeneratedGuideJson & { finishedModelPages?: unknown };

const LOCAL_PDF_INSTRUCTION = PDF_SYSTEM_INSTRUCTION.replace(
  'Read the provided PDF from the first page to the last, including photos, swatches, tables and captions.',
  'You are given pages of a PDF: a picture of each page, and with it the text printed on that page, which is exact where the picture is hard to read. Read every page given, including photos, swatches, tables and captions.'
);

const words = (text: unknown) => (typeof text === 'string' ? text.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim() : '');

/** Splits the pages into runs of at most `size`, in order. */
export function pageGroups<T>(pages: Array<T>, size: number): Array<Array<T>> {
  const groups: Array<Array<T>> = [];
  for (let i = 0; i < pages.length; i += Math.max(1, size)) {groups.push(pages.slice(i, i + Math.max(1, size)));}
  return groups;
}

/**
 * Puts together the guides found in each group of pages. A guide that runs on from
 * earlier pages comes back under the same title and is made one with what was found
 * before: its paints, steps and photo pages added in order.
 */
export function joinPdfGuides(groups: Array<Array<FoundGuide>>): Array<FoundGuide> {
  const guides: Array<FoundGuide> = [];
  for (const found of groups.flat()) {
    const earlier = guides.find((guide) => words(guide.title) !== '' && words(guide.title) === words(found.title));
    if (!earlier) {
      guides.push({ ...found });
      continue;
    }
    earlier.paints = [...(earlier.paints ?? []), ...(Array.isArray(found.paints) ? found.paints : [])];
    earlier.steps = withoutRepeats([...(earlier.steps ?? []), ...(Array.isArray(found.steps) ? found.steps : [])]);
    earlier.finishedModelPages = [
      ...(Array.isArray(earlier.finishedModelPages) ? (earlier.finishedModelPages as Array<unknown>) : []),
      ...(Array.isArray(found.finishedModelPages) ? (found.finishedModelPages as Array<unknown>) : []),
    ];
    // Whatever the first pages left unnamed, later pages may name.
    if (isUnnamed(earlier.instructor) || /^unknown/i.test(earlier.instructor ?? '')) {earlier.instructor = found.instructor;}
    if (isUnnamed(earlier.model?.name)) {earlier.model = found.model;}
    if (isUnnamed(earlier.faction?.name)) {earlier.faction = found.faction;}
    // What the first pages left blank, later pages may fill in.
    earlier.metadata = {
      ...found.metadata,
      ...Object.fromEntries(Object.entries(earlier.metadata ?? {}).filter(([, value]) => value !== '' && value !== undefined)),
    };
    earlier.tags = Array.from(new Set([...(earlier.tags ?? []), ...(Array.isArray(found.tags) ? found.tags : [])]));
  }
  return guides.slice(0, MAX_GUIDES_PER_PDF);
}

export interface LocalPdfOptions extends AnalysisCallbacks {
  model: LocalModel;
  pages: Array<PdfPage>;
  source: GuideSourceParams;
  /** How many pages the PDF has in all, when more than were sent. */
  pageCount?: number;
  baseUrl?: string;
}

/** Every painting guide in the pages, read by the local model. Without photos, as from Gemini. */
export async function scanPdfPagesLocally(options: LocalPdfOptions): Promise<Array<PdfGuideDraft>> {
  const { model, source, baseUrl, onProgress, onWarning, signal } = options;
  const pages = options.pages.slice(0, MOST_PDF_PAGES);
  if (pages.length === 0) {throw new Error('This PDF has no pages that could be read.');}
  const contextTokens = Number(process.env.LOCAL_MODEL_CONTEXT) || defaultContextFor(model);

  onProgress?.(`Reading with the local model (${model.name})...`, 'extract');
  // What a page's picture costs differs widely between models, so it is measured.
  const [bare, withPage] = await Promise.all([
    countPromptTokens({ baseUrl, model, messages: [{ role: 'user', content: 'Page.' }], signal }),
    countPromptTokens({ baseUrl, model, messages: [{ role: 'user', content: 'Page.', images: [pages[0].jpeg] }], signal }),
  ]);
  const pageTokens = bare !== null && withPage !== null && withPage > bare ? withPage - bare : ASSUMED_PAGE_TOKENS;
  const textTokens = Math.ceil(Math.max(...pages.map((page) => page.text.length)) / 3);
  const atOnce = Math.min(
    MOST_PAGES_AT_ONCE,
    Math.max(1, Math.floor((contextTokens - ANSWER_TOKENS - 2500) / (pageTokens + Math.min(textTokens, 2500))))
  );

  const groups = pageGroups(pages, atOnce);
  const found: Array<Array<FoundGuide>> = [];
  let unread = 0;
  for (const [index, group] of groups.entries()) {
    if (groups.length > 1) {
      onProgress?.(`Reading pages ${group[0].page} to ${group.at(-1)?.page} of ${pages.at(-1)?.page} with the local model...`, 'extract');
    }
    const begun = joinPdfGuides(found).map((guide) => `"${guide.title ?? ''}"${guide.model?.name ? ` (${guide.model.name})` : ''}`);
    const content = [
      `Source PDF filename: ${source.fileName}`,
      source.folderPath ? `Folder context: ${source.folderPath}` : '',
      source.instructorHint ? `User-provided instructor hint: ${source.instructorHint}` : '',
      source.libraryContext
        ? `Already in this painter's library. Where the PDF means one of these, use exactly this spelling; do not use any of them unless the PDF does:\n${source.libraryContext}`
        : '',
      groups.length > 1
        ? `These are pages ${group[0].page} to ${group.at(-1)?.page} of ${options.pageCount ?? pages.length}. Report only what is on these pages.`
        : `These are all ${pages.length} pages of the PDF.`,
      begun.length > 0
        ? `Guides begun on earlier pages: ${begun.join('; ')}. Where these pages carry one of them on, give it exactly the same title and add only the paints and steps on these pages. A guide that starts on these pages gets a title of its own.`
        : '',
      `The pictures are the pages in order: ${group.map((page) => `page ${page.page}`).join(', ')}. Give page numbers as counted here.`,
      ...group.map((page) => `Text printed on page ${page.page}:\n${page.text.trim().slice(0, 7500) || '(none could be read: go by the picture)'}`),
    ]
      .filter(Boolean)
      .join('\n\n');
    const ask = async () => {
      const answer = await askLocalModel({
        baseUrl,
        model,
        messages: [
          { role: 'system', content: LOCAL_PDF_INSTRUCTION },
          { role: 'user', content, images: group.map((page) => page.jpeg) },
        ],
        schema: PDF_GUIDES_SCHEMA,
        contextTokens,
        answerTokens: ANSWER_TOKENS,
        signal,
      });
      const guides = (JSON.parse(answer) as { guides?: unknown }).guides;
      return Array.isArray(guides) ? (guides as Array<FoundGuide | null>).filter((guide) => guide !== null && typeof guide === 'object') : [];
    };
    try {
      found.push(await ask().catch((error: unknown) => {
        if (signal?.aborted) {throw error;}
        // Once more: a local model's answer is sometimes cut short or malformed.
        return ask();
      }));
    } catch (error) {
      if (signal?.aborted || groups.length === 1 || index === 0) {throw error;}
      unread += group.length;
    }
  }

  if (unread > 0) {onWarning?.(`${unread} pages could not be read by the local model, so steps from them may be missing.`);}
  if ((options.pageCount ?? 0) > pages.length) {
    onWarning?.(`Only the first ${pages.length} of ${options.pageCount} pages were read by the local model.`);
  }
  const drafts = buildPdfGuideDrafts(JSON.stringify({ guides: joinPdfGuides(found) }), source);
  if (drafts.length > 0) {
    onWarning?.(`Read by the model on this computer (${model.name}), which is less accurate than Gemini. Check the paints and steps.`);
  }
  return drafts.map((draft) => ({ ...draft, guide: withMaker(draft.guide, 'local') }));
}
