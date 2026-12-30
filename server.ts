import 'dotenv/config';
import express from 'express';
import type { Request, RequestHandler, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { GoogleGenAI } from '@google/genai';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  DEFAULT_GEMINI_MODEL,
  describeGeminiError,
  GEMINI_FALLBACK_MODEL,
  isAbortError,
  isModelNotFoundError,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './src/services/guideExtraction.ts';
import type { GeneratedGuideJson } from './src/services/guideExtraction.ts';
import type {
  GoogleApiErrorBody,
  PaintingGuide,
} from './src/types/paintingGuide.ts';

import { compressVideoForUpload } from './server/videoCompression.ts';
import { extractFinishedModelFrames } from './server/videoFrames.ts';

const PORT = Number(process.env.PORT) || 3000;
const INLINE_VIDEO_LIMIT_BYTES = 14 * 1024 * 1024; // 14 MB inline threshold; larger files use Gemini Files API

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets.'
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
    progress: (message: string) => {
      if (streaming && !res.writableEnded) {
        res.write(`${JSON.stringify({ progress: message })}\n`);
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
    fail: (status: number, body: { error: string; code?: string; reason?: string }) => {
      if (res.writableEnded || abort.signal.aborted) {return;}
      if (streaming) {res.end(`${JSON.stringify({ ...body, status })}\n`);}
      else {res.status(status).json(body);}
    },
  };
}

async function analyzeVideoFileWithGemini(params: {
  filePath: string;
  fileSize: number;
  mimeType: string;
  fileName: string;
  folderPath?: string;
  instructorHint?: string;
  driveFileId?: string;
  webViewLink?: string;
  durationLabel?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  /** Something non-fatal the user should know about (e.g. photos skipped). */
  onWarning?: (message: string) => void;
}): Promise<PaintingGuide> {
  const { signal, onProgress } = params;
  const throwIfAborted = () => {
    if (signal?.aborted) {
      const err = new Error('Cancelled.');
      err.name = 'AbortError';
      throw err;
    }
  };
  const ai = createGeminiClient();
  const safeMime =
    params.mimeType && params.mimeType.startsWith('video/')
      ? params.mimeType
      : 'video/mp4';

  const contextLines = buildContextPrompt(params);

  let uploadedGeminiFileName: string | null = null;
  // Gemini gets the compressed copy; finished-model frames still come from the original.
  onProgress?.('Compressing video...');
  const compressed = await compressVideoForUpload(params.filePath, params.fileSize, {
    signal,
  });
  const uploadPath = compressed?.path ?? params.filePath;
  const uploadSize = compressed?.size ?? params.fileSize;
  const uploadMime = compressed ? 'video/mp4' : safeMime;

  try {
    let videoBlock:
      | { type: 'video'; mime_type: string; data: string }
      | { type: 'video'; mime_type: string; uri: string };

    throwIfAborted();
    const sizeLabel = `${(uploadSize / 1024 / 1024).toFixed(1)} MB`;
    if (uploadSize <= INLINE_VIDEO_LIMIT_BYTES) {
      const fileBuffer = await fs.promises.readFile(uploadPath);
      videoBlock = {
        type: 'video',
        mime_type: uploadMime,
        data: fileBuffer.toString('base64'),
      };
    } else {
      onProgress?.(`Uploading ${sizeLabel} to Gemini...`);
      const uploaded = await ai.files.upload({
        file: uploadPath,
        config: {
          abortSignal: signal,
          mimeType: uploadMime,
          displayName: params.fileName.slice(0, 120),
        },
      });
      uploadedGeminiFileName = uploaded.name || null;

      // Poll until the uploaded video is processed and ACTIVE
      onProgress?.('Gemini is processing the video...');
      let currentFile = uploaded;
      const maxWaitMs = 180_000;
      const started = Date.now();
      while (currentFile.state === 'PROCESSING') {
        if (Date.now() - started > maxWaitMs) {
          throw new Error(
            'Timed out waiting for Gemini to process the uploaded video.'
          );
        }
        await new Promise((r) => {
          setTimeout(r, 2500);
        });
        throwIfAborted();
        if (!currentFile.name) {break;}
        currentFile = await ai.files.get({ name: currentFile.name });
      }
      if (currentFile.state === 'FAILED') {
        throw new Error(
          'Gemini could not process this video file format. Try an MP4 or WebM video.'
        );
      }
      if (!currentFile.uri) {
        throw new Error('Uploaded video did not return a playable URI.');
      }

      videoBlock = {
        type: 'video',
        mime_type: currentFile.mimeType || safeMime,
        uri: currentFile.uri,
      };
    }

    throwIfAborted();
    onProgress?.('Extracting steps, paints, model, and faction...');
    const runExtraction = (model: string) =>
      ai.interactions.create(
        {
          model,
          system_instruction: SYSTEM_INSTRUCTION,
          input: [videoBlock, { type: 'text', text: contextLines }],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: GUIDE_EXTRACTION_SCHEMA,
          },
          store: false,
        },
        { signal }
      );

    let model = activeModel;
    let interaction;
    try {
      interaction = await runExtraction(model);
    } catch (error) {
      if (!isModelNotFoundError(error) || model === GEMINI_FALLBACK_MODEL) {
        throw error;
      }
      console.warn(
        `Gemini model "${model}" is not available; using "${GEMINI_FALLBACK_MODEL}" from now on.`
      );
      model = GEMINI_FALLBACK_MODEL;
      interaction = await runExtraction(model);
      activeModel = model;
    }

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      throw new Error('Gemini returned an empty response for this video.');
    }

    throwIfAborted();
    onProgress?.('Capturing finished model photos...');
    const frames = await extractFinishedModelFrames(
      params.filePath,
      (JSON.parse(rawJson) as GeneratedGuideJson).finishedModelShowcase
    );
    if (frames.problem) {params.onWarning?.(frames.problem);}
    return buildGuideFromModelJson(
      rawJson,
      { ...params, mimeType: safeMime },
      frames.images
    );
  } catch (error) {
    throw describeGeminiError(
      error,
      activeModel,
      'Check GEMINI_API_KEY in your .env file and restart the app.'
    );
  } finally {
    if (compressed) {
      await fs.promises.unlink(compressed.path).catch(() => {});
    }
    if (uploadedGeminiFileName) {
      try {
        await ai.files.delete({ name: uploadedGeminiFileName });
      } catch {
        // Ignore cleanup failure on temporary Gemini file
      }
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
}

/** Express 4 ignores returned promises, so forward rejections to its error handler. */
function asyncHandler(
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res).catch(next);
  };
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, local: IS_LOCAL_APP });
  });

  app.post('/api/analyze-drive-video', express.json({ limit: '2mb' }), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Missing Google Drive authorization token. Please sign in again.',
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

    const tmpFilePath = path.join(
      os.tmpdir(),
      `brushwork_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.bin`
    );

    const report = createReporter(req, res);
    try {
      report.progress('Downloading video from Google Drive...');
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
        const rawErr = await driveRes.text().catch(() => '');
        let reason = '';
        let detailMsg = '';
        try {
          const parsed = JSON.parse(rawErr) as GoogleApiErrorBody | null;
          reason =
            parsed?.error?.errors?.[0]?.reason ||
            parsed?.error?.details?.[0]?.reason ||
            '';
          detailMsg = parsed?.error?.message || '';
        } catch {
          // ignore JSON parse failure
        }
        const friendlyMsg =
          reason === 'appNotAuthorizedToFile'
            ? 'This video has not been unlocked via Google Picker yet. Click "Pick Painting Videos from Drive", open your folder, and select this video to authorize it.'
            : reason === 'insufficientPermissions' ||
                reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
              ? 'Google Drive file access was not checked on the Google sign-in screen. Sign in again and check the box to allow access to specific files you use with this app.'
              : `Google Drive refused access to this video (${reason || '403'}). ${detailMsg || 'Click "Pick Painting Videos from Drive" to authorize this video.'}`;

        report.fail(403, {
          code: 'DRIVE_PERMISSION_REQUIRED',
          reason,
          error: friendlyMsg,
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

      const nodeStream = Readable.fromWeb(
        driveRes.body as NodeReadableStream
      );
      await pipeline(nodeStream, fs.createWriteStream(tmpFilePath));

      const stat = await fs.promises.stat(tmpFilePath);
      if (stat.size === 0) {
        report.fail(400, { error: 'The selected Google Drive video file is empty.' });
        return;
      }

      const guide = await analyzeVideoFileWithGemini({
        filePath: tmpFilePath,
        fileSize: stat.size,
        mimeType:
          typeof mimeType === 'string' && mimeType
            ? mimeType
            : driveRes.headers.get('content-type') || 'video/mp4',
        fileName: safeFileName,
        folderPath: typeof folderPath === 'string' ? folderPath : undefined,
        instructorHint:
          typeof instructorHint === 'string' ? instructorHint : undefined,
        driveFileId: fileId,
        webViewLink: typeof webViewLink === 'string' ? webViewLink : undefined,
        durationLabel:
          typeof durationLabel === 'string' ? durationLabel : undefined,
        signal: report.signal,
        onProgress: report.progress,
        onWarning: report.warn,
      });

      report.done(guide);
    } catch (error) {
      if (report.signal.aborted || isAbortError(error)) {return;}
      console.error('Drive video analysis failed:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to analyze painting video.';
      report.fail(500, { error: message });
    } finally {
      await fs.promises.unlink(tmpFilePath).catch(() => {});
    }
  }));

  app.post(
    '/api/analyze-uploaded-video',
    asyncHandler(async (req, res) => {
      const rawName = String(req.headers['x-file-name'] || 'uploaded-video.mp4');
      const fileName = decodeURIComponent(rawName).slice(0, 200);
      const instructorHint = req.headers['x-instructor-hint']
        ? decodeURIComponent(String(req.headers['x-instructor-hint'])).slice(0, 120)
        : undefined;
      const folderPath = req.headers['x-folder-path']
        ? decodeURIComponent(String(req.headers['x-folder-path'])).slice(0, 300)
        : undefined;
      const mimeType = req.headers['content-type'] || 'video/mp4';

      const tmpFilePath = path.join(
        os.tmpdir(),
        `brushwork_upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.bin`
      );

      const report = createReporter(req, res);
      try {
        // Stream straight to disk so large videos never sit in memory.
        await pipeline(req, fs.createWriteStream(tmpFilePath));
        const { size } = await fs.promises.stat(tmpFilePath);
        if (size === 0) {
          report.fail(400, { error: 'No video data received.' });
          return;
        }
        const guide = await analyzeVideoFileWithGemini({
          filePath: tmpFilePath,
          fileSize: size,
          mimeType,
          fileName,
          folderPath,
          instructorHint,
          signal: report.signal,
          onProgress: report.progress,
        onWarning: report.warn,
        });
        report.done(guide);
      } catch (error) {
        if (report.signal.aborted || isAbortError(error)) {return;}
        console.error('Uploaded video analysis failed:', error);
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to analyze uploaded video.';
        report.fail(500, { error: message });
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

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
