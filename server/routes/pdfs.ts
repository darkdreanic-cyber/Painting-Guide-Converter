// PDFs made into guides: read whole by Gemini, or page by page by the model on this computer.
import express from 'express';
import fs from 'node:fs';
import { isAbortError } from '../../src/services/guideExtraction.ts';
import { PDF_MIME_TYPE, scanPdfForGuides } from '../../src/services/pdfExtraction.ts';
import { extractionModels } from '../../src/services/geminiModels.ts';
import { scanPdfPagesLocally } from '../localPdf.ts';
import type { PdfPage } from '../localPdf.ts';
import { maxPdfBytes, saveStream, tempFile } from '../tempFiles.ts';
import { INLINE_VIDEO_LIMIT_BYTES, LIBRARY_CONTEXT_LIMIT, LOCAL_MODEL_MODE, activeGemini, getLocalModelStatus, inLocalTurn, isGeminiOut, localTurnBusy, shortText } from '../appState.ts';
import { asyncHandler, createReporter, failureBody, failureStatus, headerText, refusedForSize } from '../replies.ts';

import { geminiIsOut, onEachKey } from '../geminiTurn.ts';
import type { Express } from 'express';

/** What the browser sends to have a PDF's pages read by the local model. Unchecked. */
interface PdfPagesBody {
  pages?: unknown;
  pageCount?: unknown;
  fileName?: unknown;
  folderPath?: unknown;
  instructorHint?: unknown;
  libraryContext?: unknown;
  fileSize?: unknown;
}

export function pdfRoutes(app: Express): void {
  app.post(
    '/api/analyze-uploaded-pdf',
    asyncHandler(async (req, res) => {
      if (refusedForSize(req, res, maxPdfBytes())) {return;}
      const header = (name: string, max: number) => headerText(req, name, max);
      const fileName = header('x-file-name', 200) ?? 'uploaded.pdf';
      const tmpFilePath = tempFile('pdf', '.pdf');

      const report = createReporter(req, res);
      try {
        const size = await saveStream(req, tmpFilePath, maxPdfBytes());
        if (size === 0) {
          report.fail(400, { error: 'No PDF reached the app. Try again.' });
          return;
        }
        // Known in advance that Gemini cannot read it: the model on this computer reads
        // the pages instead, and the browser, which can draw them, is asked for them.
        const geminiOut = geminiIsOut(extractionModels(activeGemini.model));
        if ((LOCAL_MODEL_MODE === 'always' || geminiOut) && LOCAL_MODEL_MODE !== 'off' && (await getLocalModelStatus()).model) {
          report.send({ pdfNeedsPages: true });
          return;
        }
        const pdfGuides = await onEachKey(async (ai) => scanPdfForGuides({
          ai,
          model: activeGemini.model,
          onModelReplaced: (model) => {
            console.warn(
              `Gemini model "${activeGemini.model}" is not available; using "${model}" from now on.`
            );
            activeGemini.model = model;
          },
          whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
          source: {
            fileName,
            folderPath: header('x-folder-path', 300),
            libraryContext: header('x-library-context', LIBRARY_CONTEXT_LIMIT),
            instructorHint: header('x-instructor-hint', 120),
            mimeType: PDF_MIME_TYPE,
            fileSize: size,
          },
          pdf:
            size <= INLINE_VIDEO_LIMIT_BYTES
              ? { data: (await fs.promises.readFile(tmpFilePath)).toString('base64') }
              : { file: tmpFilePath, sizeBytes: size },
          signal: report.signal,
          onProgress: report.progress,
        }), report.signal);
        // The browser still holds the PDF, so it adds the page photos itself.
        report.send({ pdfGuides });
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('PDF scan failed:', error);
        // With a local model standing in for videos, a PDF must not hold the whole queue.
        if (isGeminiOut(error) && LOCAL_MODEL_MODE !== 'off' && (await getLocalModelStatus()).model) {
          report.send({ pdfNeedsPages: true });
          return;
        }
        report.fail(failureStatus(error), failureBody(error, 'Could not scan this PDF.'));
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    })
  );

  // A PDF's pages, drawn by the browser, read by the model on this computer.
  app.post(
    '/api/analyze-pdf-pages',
    // Up to 80 pages, each a picture, and three pictures for a scanned page.
    express.json({ limit: '300mb' }),
    asyncHandler(async (req, res) => {
      const { pages, pageCount, fileName, folderPath, instructorHint, libraryContext, fileSize } = (req.body ?? {}) as PdfPagesBody;
      const text = shortText;
      const usable = (Array.isArray(pages) ? pages : []).flatMap((page: Partial<PdfPage> | null): Array<PdfPage> =>
        page && Number.isInteger(page.page) && typeof page.jpeg === 'string' && page.jpeg.length > 0
          ? [{
              page: Number(page.page),
              jpeg: page.jpeg,
              text: typeof page.text === 'string' ? page.text : '',
              halves: Array.isArray(page.halves) ? page.halves.filter((half) => typeof half === 'string' && half.length > 0).slice(0, 2) : undefined,
            }]
          : []
      );
      const report = createReporter(req, res);
      try {
        if (usable.length === 0) {
          report.fail(400, { error: 'No pages reached the app. Try again.' });
          return;
        }
        const { model, problem } = await getLocalModelStatus();
        if (!model) {
          report.fail(500, { error: `Gemini cannot be used today, and the local model is not ready: ${problem ?? 'none is installed.'}` });
          return;
        }
        if (localTurnBusy()) {report.progress('Waiting for the local model to finish another job...', 'extract');}
        const warnings: Array<string> = [];
        const pdfGuides = await inLocalTurn(() =>
          scanPdfPagesLocally({
            model,
            pages: usable,
            pageCount: Number(pageCount) || undefined,
            source: {
              fileName: text(fileName, 200) ?? 'uploaded.pdf',
              folderPath: text(folderPath, 300),
              instructorHint: text(instructorHint, 120),
              libraryContext: text(libraryContext, LIBRARY_CONTEXT_LIMIT),
              mimeType: PDF_MIME_TYPE,
              fileSize: Number(fileSize) || 0,
            },
            signal: report.signal,
            onProgress: (message, stage) => report.progress(message, stage, 'local'),
            onWarning: (message) => warnings.push(message),
          })
        );
        report.send(warnings.length > 0 ? { pdfGuides, warning: warnings.join(' ') } : { pdfGuides });
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('Local PDF scan failed:', error);
        report.fail(500, failureBody(error, 'The local model could not read this PDF.'));
      }
    })
  );
}
