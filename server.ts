import 'dotenv/config';
import express from 'express';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_GEMINI_MODEL,
  isAbortError,
} from './src/services/guideExtraction.ts';
import type { GuideSourceParams } from './src/services/guideExtraction.ts';
import {
  extractGuideWithGemini,
  hasHeldUpload,
  persistHeldUploads,
  videoMimeType,
} from './src/services/geminiExtraction.ts';
import { HeldWork, isResumableFailure } from './src/services/heldWork.ts';
import type { HeldStorage } from './src/services/heldWork.ts';
import type { AnalysisCallbacks } from './src/services/geminiExtraction.ts';
import {
  describeDriveVideoRefusal,
  parseGoogleApiError,
} from './src/services/googleApiError.ts';
import type {
  ExtractionReader,
  ExtractionStage,
  PaintingGuide,
} from './src/types/paintingGuide.ts';

import { PDF_MIME_TYPE, scanPdfForGuides } from './src/services/pdfExtraction.ts';
import { locateModels, repairGlare } from './src/services/photoGemini.ts';
import type { PhotoInput } from './src/services/photoGemini.ts';
import { allSpent, extractionModels, photoModels } from './src/services/geminiModels.ts';
import { GeminiRateLimitError } from './src/services/geminiRetry.ts';
import type { RateLimitInfo } from './src/services/geminiRetry.ts';
import { compressVideoForUpload } from './server/videoCompression.ts';
import { captureStepFrames, extractFinishedModelFrames } from './server/videoFrames.ts';
import { extractGuideFromFramesWithGemini, NoTranscriptError } from './server/geminiFrames.ts';
import { extractGuideWithLocalModel, locateModelsLocally } from './server/localExtraction.ts';
import { scanPdfPagesLocally } from './server/localPdf.ts';
import { shareGuide } from './server/share.ts';
import { ASK_SCHEMA, ASK_SYSTEM } from './src/services/askLibrary.ts';
import { askGeminiJson } from './src/services/smallAsk.ts';
import { SHELF_MESSAGE, SHELF_SCHEMA, SHELF_SYSTEM } from './src/services/shelfPhoto.ts';
import type { PdfPage } from './server/localPdf.ts';
import { askLocalModel, findLocalModel } from './server/localModel.ts';
import { localAppGuard } from './server/requestGuard.ts';
import { safeHeaders, serveApp, serveAppPages } from './server/staticApp.ts';
import { isOwnTempFile, maxPdfBytes, maxVideoBytes, saveStream, tempFile, TooLargeError } from './server/tempFiles.ts';
import type { LocalModel, LocalModelStatus } from './server/localModel.ts';
import { canHearCommands, findTranscriber, hearClip } from './server/transcript.ts';

const PORT = Number(process.env.PORT) || 3000;
/** Longest library summary accepted from the browser. */
const LIBRARY_CONTEXT_LIMIT = 2500;
const INLINE_VIDEO_LIMIT_BYTES = 14 * 1024 * 1024; // 14 MB inline threshold; larger files use Gemini Files API

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'No Gemini key is set up on this computer. Add GEMINI_API_KEY to the .env file in the app’s folder and start the app again.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}


const IS_LOCAL_APP = process.argv.includes('--local');
// Switches to the fallback once if the configured model turns out not to exist.
let activeModel = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

/**
 * Sends the result as plain JSON, or - when the client asks with
 * "X-Progress: stream" - as newline-delimited JSON so progress messages can
 * arrive before the final guide. Also aborts the work if the client disconnects.
 */
function createReporter(req: express.Request, res: express.Response) {
  const streaming = req.headers['x-progress'] === 'stream';
  const abort = new AbortController();
  const warnings: Array<string> = [];
  res.on('close', () => {
    if (!res.writableEnded) {abort.abort();}
  });
  if (streaming) {
    res.status(200).setHeader('Content-Type', 'application/x-ndjson');
    res.setHeader('Cache-Control', 'no-cache');
    res.flushHeaders();
  }
  return {
    signal: abort.signal,
    progress: (message: string, stage?: ExtractionStage, reader?: ExtractionReader) => {
      if (streaming && !res.writableEnded) {
        res.write(`${JSON.stringify({ progress: message, stage, reader })}\n`);
      }
    },
    warn: (message: string) => {
      warnings.push(message);
    },
    done: (guide: PaintingGuide) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      const body = warnings.length > 0 ? { guide, warning: warnings.join(' ') } : { guide };
      if (streaming) {res.end(`${JSON.stringify(body)}\n`);}
      else {res.json(body);}
    },
    /** Ends the reply with a body other than a single guide. */
    send: (body: object) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      if (streaming) {res.end(`${JSON.stringify(body)}\n`);}
      else {res.json(body);}
    },
    fail: (status: number, body: FailureBody) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      if (streaming) {res.end(`${JSON.stringify({ ...body, status })}\n`);}
      else {res.status(status).json(body);}
    },
  };
}

/**
 * When the model on this computer (through Ollama) is used instead of Gemini:
 * "fallback" (default) once Gemini cannot be used today, "always", or "off".
 */
const LOCAL_MODEL_MODE = /^(always|off)$/i.test(process.env.LOCAL_MODEL || '')
  ? (process.env.LOCAL_MODEL || '').toLowerCase()
  : 'fallback';

let localStatus: { at: number; status: LocalModelStatus } | null = null;

/** The local model, if one is ready. Looked up again every so often, so installing one needs no restart. */
async function getLocalModelStatus(): Promise<LocalModelStatus> {
  if (LOCAL_MODEL_MODE === 'off') {return { model: null };}
  const age = localStatus ? Date.now() - localStatus.at : Infinity;
  if (!localStatus || age > (localStatus.status.model ? 60_000 : 10_000)) {
    localStatus = { at: Date.now(), status: await findLocalModel() };
  }
  return localStatus.status;
}

/** One graphics card, so one piece of local-model work at a time; the rest wait their turn. */
let localTurn: Promise<unknown> = Promise.resolve();
function inLocalTurn<T>(work: () => Promise<T>): Promise<T> {
  localJobs += 1;
  const result = localTurn.then(work, work).finally(() => {
    localJobs -= 1;
  });
  localTurn = result.catch(() => {});
  return result;
}

let localJobs = 0;
const localTurnBusy = () => localJobs > 0;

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

const shortText = (value: unknown, max: number) => (typeof value === 'string' && value ? value.slice(0, max) : undefined);

/** The local model that looks at photos: a second one that can point at things, where there is one. */
const photoJudge = (status: LocalModelStatus): LocalModel | null => status.photoModel ?? status.model;

const isDailyLimit = (error: unknown) =>
  error instanceof GeminiRateLimitError && error.info.daily;

const DAILY_LIMIT_NOTE = 'Gemini’s daily limit is used up.';

type VideoAnalysisParams = GuideSourceParams & AnalysisCallbacks & {
  filePath: string;
  /** Names this video across attempts, so a retry can carry on from work already done. */
  resumeKey?: string;
};

const removeFile = (file: string) => {
  try {
    fs.unlinkSync(file);
  } catch {
    // Already gone.
  }
};
/** How long a video's files are kept for another attempt at it. */
const FILE_HOLD_MS = 6 * 60 * 60 * 1000;
/**
 * Compressed copies in hand, by resume key. Recorded as soon as one exists and removed
 * when its guide is made, so an attempt that fails for a passing reason, or is cut
 * short by the app closing, is carried on from rather than started over.
 */
const heldCompressed = new HeldWork<{ path: string; size: number }>(FILE_HOLD_MS, 6, (copy) => removeFile(copy.path));
/** Videos downloaded from Drive, kept the same way so the next attempt need not download again. */
const heldDownloads = new HeldWork<string>(FILE_HOLD_MS, 4, removeFile);

// The record of what is in hand is kept on disk, so it is still there after a restart.
const KEPT_WORK_FILE = process.env.BRUSHWORK_KEPT_FILE || path.join(os.tmpdir(), 'brushwork_kept_work.json');
/** One list of entries per kind of kept work. */
interface KeptWorkFile {
  compressed?: unknown;
  downloads?: unknown;
  uploads?: unknown;
}
function readKeptWork(): KeptWorkFile {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(KEPT_WORK_FILE, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}
/**
 * `ours` says whether a kept value is one the app could have written. The file sits in
 * the temporary folder, and what it names is later read or deleted: an entry naming
 * anything but the app's own working files is left out.
 */
function keptWorkStorage<T>(section: keyof KeptWorkFile, ours: (value: unknown) => boolean = () => true): HeldStorage<T> {
  return {
    load: () => {
      const entries = readKeptWork()[section];
      if (!Array.isArray(entries)) {return [];}
      return (entries as Array<unknown>).filter((entry): entry is [string, { value: T; until: number }] => {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') {return false;}
        const held = entry[1] as { value?: unknown; until?: unknown } | null;
        return typeof held?.until === 'number' && ours(held.value);
      });
    },
    save: (entries) => {
      fs.writeFileSync(KEPT_WORK_FILE, JSON.stringify({ ...readKeptWork(), [section]: entries }));
    },
  };
}
heldCompressed.attach(keptWorkStorage('compressed', (copy) => isOwnTempFile((copy as { path?: unknown } | null)?.path)));
heldDownloads.attach(keptWorkStorage('downloads', isOwnTempFile));
persistHeldUploads(keptWorkStorage('uploads'));

/** The finished-model frames, and a small frame for each step, captured side by side. */
async function captureGuidePhotos(filePath: string, showcaseList: unknown, steps: unknown) {
  const [stills, stepFrames] = await Promise.all([
    extractFinishedModelFrames(filePath, showcaseList),
    // Step photos are a bonus: a guide is never held up or failed for want of them.
    captureStepFrames(filePath, steps).catch(() => []),
  ]);
  return { ...stills, images: [...stills.images, ...stepFrames] };
}

/** Makes the guide with Gemini, or with the model on this computer when Gemini cannot be used today. */
async function analyzeVideoFile(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const readLocally = (model: LocalModel, because: string) => {
    const { filePath, signal, onProgress: report, onWarning, lowDetail: _lowDetail, resumeKey: _resumeKey, ...source } = params;
    // From here on the progress bar should name the local model, not Gemini.
    const onProgress: typeof report = (message, stage) => report?.(message, stage, 'local');
    if (localTurnBusy()) {onProgress?.('Waiting for the local model to finish another video...', 'extract');}
    return inLocalTurn(async () =>
      extractGuideWithLocalModel({
        model,
        // Looked up again rather than passed in: it only matters once photos are checked.
        photoModel: (await getLocalModelStatus()).photoModel,
        filePath,
        source: { ...source, mimeType: videoMimeType(source.mimeType) },
        because,
        captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
        onProgress,
        onWarning,
        signal,
      })
    );
  };

  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY);
  // Known in advance that Gemini cannot help: skip the compression and upload entirely.
  const geminiOut = !hasGeminiKey || allSpent(extractionModels(activeModel));
  if (LOCAL_MODEL_MODE === 'always' || geminiOut) {
    const { model } = await getLocalModelStatus();
    if (model) {
      return readLocally(model, LOCAL_MODEL_MODE === 'always' || !hasGeminiKey ? '' : DAILY_LIMIT_NOTE);
    }
  }
  try {
    return await analyzeVideoFileWithGemini(params);
  } catch (error) {
    if (!isDailyLimit(error) || params.signal?.aborted) {throw error;}
    const { model } = await getLocalModelStatus();
    if (!model) {throw error;}
    return readLocally(model, DAILY_LIMIT_NOTE);
  }
}

/**
 * How Gemini is given a video: "video" (default) sends the video itself; "frames" sends
 * a transcript made here and a few dozen frames, which is far lighter on its limits.
 */
const GEMINI_READS_FRAMES = /^frames$/i.test(process.env.GEMINI_READS || '');

/** Gemini reading a transcript and frames in place of the video. */
function analyzeFramesWithGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const { filePath, signal, onProgress, onWarning, lowDetail: _lowDetail, resumeKey: _resumeKey, ...source } = params;
  return extractGuideFromFramesWithGemini({
    ai: createGeminiClient(),
    model: activeModel,
    onModelReplaced: (model) => {
      activeModel = model;
    },
    whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
    filePath,
    source: { ...source, mimeType: videoMimeType(source.mimeType) },
    captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
    onProgress,
    onWarning,
    signal,
  });
}

/** True when Gemini refused a video for being too much to take in within a minute. */
const isTooLargeForTheMinute = (error: unknown) =>
  error instanceof GeminiRateLimitError && error.info.tokens && !error.info.daily;

async function analyzeVideoFileWithGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  if (GEMINI_READS_FRAMES) {
    try {
      return await analyzeFramesWithGemini(params);
    } catch (error) {
      // Nothing said to send: the video itself is the only way.
      if (!(error instanceof NoTranscriptError)) {throw error;}
    }
  }
  try {
    return await sendVideoToGemini(params);
  } catch (error) {
    if (!isTooLargeForTheMinute(error) || params.signal?.aborted) {throw error;}
    // Too much video for this key's per-minute allowance, even at low detail: the
    // lighter way round fits where the video did not.
    params.onProgress?.('This video is too large for the key’s per-minute allowance. Sending Gemini a transcript and frames instead...', 'compress');
    try {
      return await analyzeFramesWithGemini(params);
    } catch (framesError) {
      throw framesError instanceof NoTranscriptError ? error : framesError;
    }
  }
}

async function sendVideoToGemini(params: VideoAnalysisParams): Promise<PaintingGuide> {
  const { filePath, signal, onProgress, onWarning, lowDetail, resumeKey, ...source } = params;
  const ai = createGeminiClient();

  // Gemini gets the compressed copy; finished-model frames still come from the original.
  // A video already small enough to send in one request gains nothing from the wait.
  const alreadySmall = source.fileSize <= INLINE_VIDEO_LIMIT_BYTES;
  // An earlier attempt at this video may have left its compressed copy, or its upload.
  const earlier = heldCompressed.get(resumeKey);
  const earlierCopy = earlier && fs.existsSync(earlier.path) ? earlier : null;
  const skipCompression = alreadySmall || earlierCopy !== null || hasHeldUpload(resumeKey);
  if (earlierCopy) {onProgress?.('Carrying on from the earlier attempt...', 'compress');}
  else if (!skipCompression) {onProgress?.('Compressing video...', 'compress');}
  const compressed =
    earlierCopy ??
    (skipCompression ? null : await compressVideoForUpload(filePath, source.fileSize, { signal }));
  // On record from now: whatever stops this attempt, the next can carry on from the copy.
  if (compressed && resumeKey) {heldCompressed.put(resumeKey, compressed);}
  let finishedWith = true;
  const mimeType = videoMimeType(source.mimeType);
  const upload = compressed
    ? { ...compressed, mimeType: 'video/mp4' }
    : { path: filePath, size: source.fileSize, mimeType };

  try {
    return await extractGuideWithGemini({
      ai,
      model: activeModel,
      onModelReplaced: (model) => {
        console.warn(
          `Gemini model "${activeModel}" is not available; using "${model}" from now on.`
        );
        activeModel = model;
      },
      whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
      source: { ...source, mimeType },
      video:
        upload.size <= INLINE_VIDEO_LIMIT_BYTES
          ? {
              mimeType: upload.mimeType,
              data: await fs.promises.readFile(upload.path, 'base64'),
            }
          : {
              mimeType: upload.mimeType,
              file: upload.path,
              sizeBytes: upload.size,
            },
      captureStills: (showcaseList, steps) => captureGuidePhotos(filePath, showcaseList, steps),
      onProgress,
      onWarning,
      signal,
      lowDetail,
      resumeKey,
      // A cancelled request may only mean the browser was closed mid-video.
      keepOnCancel: true,
    });
  } catch (error) {
    // Overloaded, rate limited, a dropped connection, or stopped partway: the copy
    // stays for the next attempt. Only a failure that will not pass makes it useless.
    finishedWith = !(resumeKey && (signal?.aborted || isResumableFailure(error)));
    throw error;
  } finally {
    if (compressed && finishedWith) {
      heldCompressed.take(resumeKey);
      await fs.promises.unlink(compressed.path).catch(() => {});
    }
  }
}

/** Untrusted request body; each field is checked before use. */
interface DriveVideoRequest {
  fileId?: unknown;
  fileName?: unknown;
  mimeType?: unknown;
  folderPath?: unknown;
  webViewLink?: unknown;
  durationLabel?: unknown;
  instructorHint?: unknown;
  libraryContext?: unknown;
  lowDetail?: unknown;
}

interface FailureBody {
  error: string;
  code?: string;
  reason?: string;
  /** Sent with code RATE_LIMIT, so the browser can pause its queue instead of retrying blind. */
  rateLimit?: RateLimitInfo;
}

/** What to tell the browser about a failure, keeping a rate limit recognisable as one. */
function failureBody(error: unknown, fallback: string): FailureBody {
  const message = error instanceof Error ? error.message : fallback;
  return error instanceof GeminiRateLimitError
    ? { error: message, code: 'RATE_LIMIT', rateLimit: error.info }
    : { error: message };
}

/** The status and body for a failure: too large a file is the sender's to put right, the rest are ours. */
const failureStatus = (error: unknown) => (error instanceof TooLargeError ? 413 : 500);

/** A header the browser percent-encoded, cut to length. Left as sent if it was not encoded properly. */
function headerText(req: Request, name: string, max: number): string | undefined {
  const value = req.headers[name];
  if (!value) {return undefined;}
  const sent = String(value);
  try {
    return decodeURIComponent(sent).slice(0, max);
  } catch {
    return sent.slice(0, max);
  }
}

/** Refuses a body the browser already says is too large, before any of it is read. True when refused. */
function refusedForSize(req: Request, res: Response, limitBytes: number): boolean {
  if (!(Number(req.headers['content-length']) > limitBytes)) {return false;}
  res.status(413).json({ error: new TooLargeError(limitBytes).message });
  return true;
}

/** An image sent by the browser for photo clean-up, or null if it is not one. */
function asPhotoInput(value: unknown): PhotoInput | null {
  const photo = value as Partial<PhotoInput> | null;
  return typeof photo?.data === 'string' && typeof photo.mimeType === 'string' && /^image\//.test(photo.mimeType)
    ? { mimeType: photo.mimeType, data: photo.data }
    : null;
}

/** Express 4 ignores returned promises, so forward rejections to its error handler. */
function asyncHandler(
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

// Anything that went wrong outside a route's own handling. Express would otherwise
// answer with a page of HTML, and outside production with the server's own file paths.
const lastResort: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const claimed = Number((error as { status?: unknown } | null)?.status);
  const status = claimed >= 400 && claimed < 600 ? claimed : 500;
  if (status >= 500) {console.error('Request failed:', error);}
  res.status(status).json({
    error:
      status === 413
        ? 'That is too large to send to the app.'
        : status < 500
          ? 'The app could not read that request.'
          : 'Something went wrong in the app. Details are in the app terminal.',
  });
};

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  if (IS_LOCAL_APP) {
    // Before anything else: nothing below answers another site, or a name that is not this computer's.
    app.use(localAppGuard(), safeHeaders);
  }

  app.get('/api/health', asyncHandler(async (_req, res) => {
    // The model on this computer that stands in when Gemini cannot be used today, if any.
    const { model } = await getLocalModelStatus();
    res.json({
      ok: true,
      local: IS_LOCAL_APP,
      localModel: model
        ? { name: model.name, hearsSpeech: (await findTranscriber()) !== null }
        : null,
      // Spoken commands at the workbench, heard by Whisper on this computer.
      hearsCommands: await canHearCommands(),
    });
  }));

  app.post('/api/analyze-drive-video', express.json({ limit: '2mb' }), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Missing Google Drive authorisation token. Please sign in again.',
      });
      return;
    }

    const {
      fileId,
      fileName,
      mimeType,
      folderPath,
      webViewLink,
      durationLabel,
      instructorHint,
      libraryContext,
      lowDetail,
    } = (req.body ?? {}) as DriveVideoRequest;

    if (
      typeof fileId !== 'string' ||
      !/^[a-zA-Z0-9_-]{5,128}$/.test(fileId)
    ) {
      res.status(400).json({ error: 'Invalid Google Drive file identifier.' });
      return;
    }

    const safeFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 200)
        : `drive-video-${fileId}.mp4`;

    const resumeKey = `drive:${fileId}`;
    // A download kept from an attempt that failed for a passing reason.
    const earlierDownload = heldDownloads.get(resumeKey);
    const reuseDownload = earlierDownload !== undefined && fs.existsSync(earlierDownload);
    const tmpFilePath = reuseDownload
      ? earlierDownload
      : tempFile('drive', '.bin');
    let finishedWithDownload = true;

    const report = createReporter(req, res);
    try {
      let downloadedType: string | null = null;
      if (reuseDownload) {
        report.progress('Carrying on from the earlier download...', 'fetch');
      } else {
        report.progress('Downloading video from Google Drive...', 'fetch');
        const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
        const driveRes = await fetch(driveUrl, {
          headers: { Authorization: authHeader },
          signal: report.signal,
        });

        if (driveRes.status === 401) {
          report.fail(401, {
            error: 'Your Google Drive session expired. Please sign in again.',
          });
          return;
        }

        if (driveRes.status === 403) {
          const detail = await parseGoogleApiError(driveRes);
          report.fail(403, {
            code: 'DRIVE_PERMISSION_REQUIRED',
            reason: detail.reason,
            error: describeDriveVideoRefusal(detail),
          });
          return;
        }

        if (!driveRes.ok || !driveRes.body) {
          const errText = await driveRes.text().catch(() => '');
          report.fail(driveRes.status >= 400 ? driveRes.status : 502, {
            error: `Could not download video from Google Drive (${driveRes.status}). ${errText.slice(0, 180)}`,
          });
          return;
        }

        await saveStream(Readable.from(driveRes.body), tmpFilePath, maxVideoBytes(), report.signal);
        downloadedType = driveRes.headers.get('content-type');
        // On record from now, so an attempt cut short need not download it again.
        heldDownloads.put(resumeKey, tmpFilePath);
      }

      const stat = await fs.promises.stat(tmpFilePath);
      if (stat.size === 0) {
        report.fail(400, { error: 'The selected Google Drive video file is empty.' });
        return;
      }

      const guide = await analyzeVideoFile({
        filePath: tmpFilePath,
        fileSize: stat.size,
        mimeType:
          typeof mimeType === 'string' && mimeType
            ? mimeType
            : downloadedType || 'video/mp4',
        fileName: safeFileName,
        folderPath: typeof folderPath === 'string' ? folderPath : undefined,
        libraryContext:
          typeof libraryContext === 'string' ? libraryContext.slice(0, LIBRARY_CONTEXT_LIMIT) : undefined,
        instructorHint:
          typeof instructorHint === 'string' ? instructorHint : undefined,
        driveFileId: fileId,
        webViewLink: typeof webViewLink === 'string' ? webViewLink : undefined,
        durationLabel:
          typeof durationLabel === 'string' ? durationLabel : undefined,
        signal: report.signal,
        onProgress: report.progress,
        onWarning: report.warn,
        lowDetail: lowDetail === true,
        resumeKey,
      });

      report.done(guide);
    } catch (error) {
      // Stopped partway (the browser may only have been closed): the download stays.
      finishedWithDownload = false;
      if (report.signal.aborted || isAbortError(error)) {return;}
      console.error('Drive video analysis failed:', error);
      finishedWithDownload = !isResumableFailure(error);
      report.fail(failureStatus(error), failureBody(error, 'Failed to analyse painting video.'));
    } finally {
      // Kept only while it is on record; an early refusal from Drive leaves nothing to keep.
      if (finishedWithDownload || heldDownloads.get(resumeKey) !== tmpFilePath) {
        if (heldDownloads.get(resumeKey) === tmpFilePath) {heldDownloads.take(resumeKey);}
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    }
  }));

  app.post(
    '/api/analyze-uploaded-video',
    asyncHandler(async (req, res) => {
      if (refusedForSize(req, res, maxVideoBytes())) {return;}
      const fileName = headerText(req, 'x-file-name', 200) ?? 'uploaded-video.mp4';
      const instructorHint = headerText(req, 'x-instructor-hint', 120);
      const folderPath = headerText(req, 'x-folder-path', 300);
      const libraryContext = headerText(req, 'x-library-context', LIBRARY_CONTEXT_LIMIT);
      const mimeType = req.headers['content-type'] || 'video/mp4';

      const tmpFilePath = tempFile('upload', '.bin');

      const report = createReporter(req, res);
      try {
        // Stream straight to disk so large videos never sit in memory.
        const size = await saveStream(req, tmpFilePath, maxVideoBytes());
        if (size === 0) {
          report.fail(400, { error: 'No video data received.' });
          return;
        }
        const guide = await analyzeVideoFile({
          filePath: tmpFilePath,
          fileSize: size,
          mimeType,
          fileName,
          folderPath,
          instructorHint,
          libraryContext,
          signal: report.signal,
          onProgress: report.progress,
          onWarning: report.warn,
          lowDetail: req.headers['x-detail'] === 'low',
          resumeKey: `local:${fileName}:${size}`,
        });
        report.done(guide);
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('Uploaded video analysis failed:', error);
        report.fail(failureStatus(error), failureBody(error, 'Failed to analyse uploaded video.'));
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    })
  );

  // Photo clean-up for the local app: the browser does the image work and asks here
  // for the two things that need the Gemini key.
  const photoJson = express.json({ limit: '40mb' });
  const whereToFixKey = 'Check GEMINI_API_KEY in your .env file and restart the app.';

  app.post('/api/locate-models', photoJson, asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as { photos?: unknown; subject?: unknown };
    const photos = Array.isArray(body.photos) ? body.photos.map(asPhotoInput) : [];
    if (photos.length === 0 || photos.length > 24 || photos.includes(null)) {
      res.status(400).json({ error: 'Send between one and 24 photos.' });
      return;
    }
    const subject = typeof body.subject === 'string' ? body.subject.slice(0, 300) : 'a painted miniature';
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {abort.abort();}
    });
    const locally = (model: LocalModel) =>
      inLocalTurn(() =>
        locateModelsLocally({ model, photos: photos as Array<PhotoInput>, subject, signal: abort.signal })
      );
    try {
      const geminiOut = !process.env.GEMINI_API_KEY || allSpent(photoModels(activeModel));
      const local = LOCAL_MODEL_MODE === 'always' || geminiOut ? photoJudge(await getLocalModelStatus()) : null;
      if (local) {
        res.json({ located: await locally(local) });
        return;
      }
      let located;
      try {
        located = await locateModels({
          ai: createGeminiClient(),
          model: activeModel,
          whereToFixKey,
          photos: photos as Array<PhotoInput>,
          subject,
          signal: abort.signal,
        });
      } catch (error) {
        const fallback = isDailyLimit(error) ? photoJudge(await getLocalModelStatus()) : null;
        if (!fallback) {throw error;}
        located = await locally(fallback);
      }
      res.json({ located });
    } catch (error) {
      if (abort.signal.aborted) {return;}
      console.error('Locating models failed:', error);
      res.status(500).json(failureBody(error, 'Could not locate the model.'));
    }
  }));

  app.post('/api/repair-glare', photoJson, asyncHandler(async (req, res) => {
    const photo = asPhotoInput((req.body as { photo?: unknown } | null)?.photo);
    if (!photo) {
      res.status(400).json({ error: 'Send one photo.' });
      return;
    }
    try {
      res.json({ photo: await repairGlare({ ai: createGeminiClient(), whereToFixKey, photo }) });
    } catch (error) {
      console.error('Glare repair failed:', error);
      res.status(500).json(failureBody(error, 'Could not repair glare.'));
    }
  }));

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
          report.fail(400, { error: 'No PDF data received.' });
          return;
        }
        // Known in advance that Gemini cannot read it: the model on this computer reads
        // the pages instead, and the browser, which can draw them, is asked for them.
        const geminiOut = !process.env.GEMINI_API_KEY || allSpent(extractionModels(activeModel));
        if ((LOCAL_MODEL_MODE === 'always' || geminiOut) && LOCAL_MODEL_MODE !== 'off' && (await getLocalModelStatus()).model) {
          report.send({ pdfNeedsPages: true });
          return;
        }
        const pdfGuides = await scanPdfForGuides({
          ai: createGeminiClient(),
          model: activeModel,
          onModelReplaced: (model) => {
            console.warn(
              `Gemini model "${activeModel}" is not available; using "${model}" from now on.`
            );
            activeModel = model;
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
        });
        // The browser still holds the PDF, so it adds the page photos itself.
        report.send({ pdfGuides });
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('PDF scan failed:', error);
        // With a local model standing in for videos, a PDF must not hold the whole queue.
        if (isDailyLimit(error) && LOCAL_MODEL_MODE !== 'off' && (await getLocalModelStatus()).model) {
          report.send({ pdfNeedsPages: true });
          return;
        }
        report.fail(failureStatus(error), failureBody(error, 'Could not scan this PDF.'));
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    })
  );

  // A question about the library, answered from the steps the browser found for it. The
  // model on this computer answers when there is one: it costs none of Gemini's allowance.
  app.post(
    '/api/ask-library',
    express.json({ limit: '2mb' }),
    asyncHandler(async (req, res) => {
      const message = shortText((req.body as { message?: unknown } | null)?.message, 80_000);
      if (!message) {
        res.status(400).json({ error: 'No question was sent.' });
        return;
      }
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) {abort.abort();}
      });
      const local = LOCAL_MODEL_MODE === 'off' ? null : (await getLocalModelStatus()).model;
      try {
        if (local) {
          try {
            const answer = await inLocalTurn(() =>
              askLocalModel({
                model: local,
                messages: [{ role: 'system', content: ASK_SYSTEM }, { role: 'user', content: message }],
                schema: ASK_SCHEMA,
                contextTokens: 16_384,
                answerTokens: 1500,
                signal: abort.signal,
              })
            );
            res.json({ reply: JSON.parse(answer) as unknown, by: local.name });
            return;
          } catch (error) {
            if (abort.signal.aborted || !process.env.GEMINI_API_KEY) {throw error;}
            // The local model could not answer: Gemini is asked instead.
          }
        }
        if (!process.env.GEMINI_API_KEY) {
          res.status(500).json({ error: 'There is no model to answer with: add a Gemini key, or install a local model.' });
          return;
        }
        const reply = await askGeminiJson({
          ai: createGeminiClient(),
          model: activeModel,
          whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
          system: ASK_SYSTEM,
          parts: [{ type: 'text', text: message }],
          schema: ASK_SCHEMA,
          signal: abort.signal,
        });
        res.json({ reply, by: 'Gemini' });
      } catch (error) {
        if (abort.signal.aborted || isAbortError(error)) {return;}
        res.status(500).json(failureBody(error, 'The question could not be answered.'));
      }
    })
  );

  // Opens a guide on a tablet on the same Wi-Fi: the guide is handed to a second, small
  // server the network can reach. Only this computer can ask for that.
  app.post(
    '/api/share-guide',
    express.json({ limit: '80mb' }),
    asyncHandler(async (req, res) => {
      const guide = (req.body as { guide?: unknown } | null)?.guide;
      if (!IS_LOCAL_APP || !guide || typeof guide !== 'object') {
        res.status(400).json({ error: 'A guide can only be shared from the app running on this computer.' });
        return;
      }
      const shared = await shareGuide(guide, path.resolve(process.cwd(), 'dist'), PORT + 1);
      if (shared.urls.length === 0) {
        res.status(500).json({ error: 'This computer is not on a network a tablet could reach it over.' });
        return;
      }
      res.json(shared);
    })
  );

  // A few words spoken at the workbench, as a short WAV: what was said.
  app.post(
    '/api/hear-command',
    express.raw({ type: ['audio/wav', 'audio/x-wav'], limit: '4mb' }),
    asyncHandler(async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length < 100) {
        res.status(400).json({ error: 'No sound was sent.' });
        return;
      }
      const heard = await hearClip(req.body);
      if (heard === null) {
        res.status(501).json({ error: 'No speech-to-text program is installed on this computer.' });
        return;
      }
      res.json({ heard });
    })
  );

  // A photo of the paint shelf: the labels are read, by the local model that looks at photos when there is one.
  app.post('/api/read-paint-shelf', photoJson, asyncHandler(async (req, res) => {
    const photo = asPhotoInput((req.body as { photo?: unknown } | null)?.photo);
    if (!photo) {
      res.status(400).json({ error: 'No photo was sent.' });
      return;
    }
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {abort.abort();}
    });
    const status = LOCAL_MODEL_MODE === 'off' ? null : await getLocalModelStatus();
    const local = status ? photoJudge(status) : null;
    try {
      if (local) {
        try {
          const answer = await inLocalTurn(() =>
            askLocalModel({
              model: local,
              messages: [{ role: 'system', content: SHELF_SYSTEM }, { role: 'user', content: SHELF_MESSAGE, images: [photo.data] }],
              schema: SHELF_SCHEMA,
              contextTokens: 12_288,
              answerTokens: 3000,
              signal: abort.signal,
            })
          );
          res.json({ read: JSON.parse(answer) as unknown, by: local.name });
          return;
        } catch (error) {
          if (abort.signal.aborted || !process.env.GEMINI_API_KEY) {throw error;}
          // The local model could not read it: Gemini is asked instead.
        }
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'There is no model to read the photo with: add a Gemini key, or install a local model.' });
        return;
      }
      const read = await askGeminiJson({
        ai: createGeminiClient(),
        model: activeModel,
        whereToFixKey: 'Check GEMINI_API_KEY in your .env file and restart the app.',
        system: SHELF_SYSTEM,
        parts: [{ type: 'image', mime_type: photo.mimeType, data: photo.data }, { type: 'text', text: SHELF_MESSAGE }],
        schema: SHELF_SCHEMA,
        signal: abort.signal,
      });
      res.json({ read, by: 'Gemini' });
    } catch (error) {
      if (abort.signal.aborted || isAbortError(error)) {return;}
      res.status(500).json(failureBody(error, 'The photo could not be read.'));
    }
  }));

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
          report.fail(400, { error: 'No pages were received.' });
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

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production' && !IS_LOCAL_APP) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    serveApp(app, distDir);
    serveAppPages(app, distDir);
  }

  app.use(lastResort);

  // The local app holds your Gemini key, so it only listens on this machine.
  httpServer.listen(PORT, IS_LOCAL_APP ? '127.0.0.1' : '0.0.0.0', () => {
    const url = `http://localhost:${PORT}`;
    console.log(`Brushwork Codex server listening on ${url}`);
    if (IS_LOCAL_APP) {
      execFile('ffmpeg', ['-version'], (err) => {
        if (err) {
          console.warn(
            'ffmpeg was not found on your PATH. Videos will upload uncompressed and finished-model photos will be skipped. Install ffmpeg to fix this.'
          );
        }
      });
      if (!process.env.GEMINI_API_KEY) {
        console.warn('GEMINI_API_KEY is not set. Add it to a .env file in this folder.');
      }
      if (!process.argv.includes('--no-open')) {
        const opener =
          process.platform === 'win32'
            ? { cmd: 'cmd', args: ['/c', 'start', '', url] }
            : process.platform === 'darwin'
              ? { cmd: 'open', args: [url] }
              : { cmd: 'xdg-open', args: [url] };
        execFile(opener.cmd, opener.args, () => {});
      }
    }
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
