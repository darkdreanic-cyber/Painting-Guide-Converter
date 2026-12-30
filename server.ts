import 'dotenv/config';
import express from 'express';
import type { Request, RequestHandler, Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { GoogleGenAI } from '@google/genai';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  buildShowcaseCandidates,
  candidateToImage,
  DEFAULT_GEMINI_MODEL,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './src/services/guideExtraction.ts';
import type { GeneratedGuideJson } from './src/services/guideExtraction.ts';
import type {
  FinishedModelImage,
  GoogleApiErrorBody,
  PaintingGuide,
} from './src/types/paintingGuide.ts';

const execFileAsync = promisify(execFile);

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


async function getVideoDurationSeconds(videoPath: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        videoPath,
      ],
      { timeout: 10_000 }
    );
    const val = Number(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

async function captureFrameAtSecond(
  videoPath: string,
  seconds: number
): Promise<string | null> {
  const outPath = path.join(
    os.tmpdir(),
    `brushwork_frame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`
  );
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(Math.max(0, Math.floor(seconds))),
        '-i',
        videoPath,
        '-frames:v',
        '1',
        '-vf',
        "scale='min(960,iw)':-2",
        '-q:v',
        '5',
        outPath,
      ],
      { timeout: 15_000 }
    );
    const buf = await fs.promises.readFile(outPath);
    if (buf.length === 0) {return null;}
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  } finally {
    await fs.promises.unlink(outPath).catch(() => {});
  }
}

async function extractFinishedModelFrames(
  videoPath: string,
  showcaseList: unknown
): Promise<Array<FinishedModelImage>> {
  const duration = await getVideoDurationSeconds(videoPath);
  const candidates = buildShowcaseCandidates(showcaseList, duration);
  const images: Array<FinishedModelImage> = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const dataUrl = await captureFrameAtSecond(videoPath, candidates[i].seconds);
    if (dataUrl) {images.push(candidateToImage(candidates[i], i, dataUrl));}
  }
  return images;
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
}): Promise<PaintingGuide> {
  const ai = createGeminiClient();
  const safeMime =
    params.mimeType && params.mimeType.startsWith('video/')
      ? params.mimeType
      : 'video/mp4';

  const contextLines = buildContextPrompt(params);

  let uploadedGeminiFileName: string | null = null;

  try {
    let videoBlock:
      | { type: 'video'; mime_type: string; data: string }
      | { type: 'video'; mime_type: string; uri: string };

    if (params.fileSize <= INLINE_VIDEO_LIMIT_BYTES) {
      const fileBuffer = await fs.promises.readFile(params.filePath);
      videoBlock = {
        type: 'video',
        mime_type: safeMime,
        data: fileBuffer.toString('base64'),
      };
    } else {
      const uploaded = await ai.files.upload({
        file: params.filePath,
        config: {
          mimeType: safeMime,
          displayName: params.fileName.slice(0, 120),
        },
      });
      uploadedGeminiFileName = uploaded.name || null;

      // Poll until the uploaded video is processed and ACTIVE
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

    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
      system_instruction: SYSTEM_INSTRUCTION,
      input: [
        videoBlock,
        {
          type: 'text',
          text: contextLines,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: GUIDE_EXTRACTION_SCHEMA,
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      throw new Error('Gemini returned an empty response for this video.');
    }

    const finishedImages = await extractFinishedModelFrames(
      params.filePath,
      (JSON.parse(rawJson) as GeneratedGuideJson).finishedModelShowcase
    );
    return buildGuideFromModelJson(
      rawJson,
      { ...params, mimeType: safeMime },
      finishedImages
    );
  } finally {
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
    res.json({ ok: true });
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

    try {
      const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
      const driveRes = await fetch(driveUrl, {
        headers: { Authorization: authHeader },
      });

      if (driveRes.status === 401) {
        res.status(401).json({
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

        res.status(403).json({
          code: 'DRIVE_PERMISSION_REQUIRED',
          reason,
          error: friendlyMsg,
        });
        return;
      }

      if (!driveRes.ok || !driveRes.body) {
        const errText = await driveRes.text().catch(() => '');
        res.status(driveRes.status >= 400 ? driveRes.status : 502).json({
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
        res.status(400).json({ error: 'The selected Google Drive video file is empty.' });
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
      });

      res.json({ guide });
    } catch (error) {
      console.error('Drive video analysis failed:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to analyze painting video.';
      res.status(500).json({ error: message });
    } finally {
      await fs.promises.unlink(tmpFilePath).catch(() => {});
    }
  }));

  app.post(
    '/api/analyze-uploaded-video',
    express.raw({ type: 'video/*', limit: '200mb' }),
    asyncHandler(async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'No video data received.' });
        return;
      }

      const rawName = String(req.headers['x-file-name'] || 'uploaded-video.mp4');
      const fileName = decodeURIComponent(rawName).slice(0, 200);
      const instructorHint = req.headers['x-instructor-hint']
        ? decodeURIComponent(String(req.headers['x-instructor-hint'])).slice(0, 120)
        : undefined;
      const mimeType = req.headers['content-type'] || 'video/mp4';

      const tmpFilePath = path.join(
        os.tmpdir(),
        `brushwork_upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.bin`
      );

      try {
        await fs.promises.writeFile(tmpFilePath, req.body);
        const guide = await analyzeVideoFileWithGemini({
          filePath: tmpFilePath,
          fileSize: req.body.length,
          mimeType,
          fileName,
          instructorHint,
        });
        res.json({ guide });
      } catch (error) {
        console.error('Uploaded video analysis failed:', error);
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to analyze uploaded video.';
        res.status(500).json({ error: message });
      } finally {
        await fs.promises.unlink(tmpFilePath).catch(() => {});
      }
    })
  );

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Brushwork Codex server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
