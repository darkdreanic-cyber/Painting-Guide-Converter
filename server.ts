import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { GoogleGenAI } from '@google/genai';
import {
  generateId,
  normalizeHexColor,
  parseTimestampToSeconds,
  sanitizeGuide,
} from './src/utils/guideDb.ts';
import type {
  FinishedModelImage,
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

const GUIDE_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Clear descriptive title for this miniature painting guide.',
    },
    instructor: {
      type: 'string',
      description:
        'Name of the painting instructor or studio channel mentioned or visible in the video.',
    },
    model: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Specific miniature model, kit, or character name.',
        },
        unitType: {
          type: 'string',
          description:
            'Category such as Infantry, Character / HQ, Vehicle, Monster, Terrain, or Bust.',
        },
        scale: {
          type: 'string',
          description: 'Estimated miniature scale (e.g. 28mm, 32mm, 54mm, 75mm).',
        },
        gameSystem: {
          type: 'string',
          description:
            'Tabletop game system or range (e.g. Warhammer 40,000, Age of Sigmar, Horus Heresy, Marvel: Crisis Protocol, Historical, Fantasy).',
        },
      },
      required: ['name', 'unitType', 'scale', 'gameSystem'],
    },
    faction: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Primary faction, army, chapter, or warband name.',
        },
        subfaction: {
          type: 'string',
          description:
            'Optional subfaction, company, sept, regiment, or chapter variant.',
        },
        colorSchemeSummary: {
          type: 'string',
          description: 'Brief 1-sentence summary of the overall colour scheme.',
        },
      },
      required: ['name', 'colorSchemeSummary'],
    },
    metadata: {
      type: 'object',
      properties: {
        difficulty: {
          type: 'string',
          enum: ['Beginner', 'Intermediate', 'Advanced', 'Display'],
        },
        estimatedTimeMinutes: {
          type: 'integer',
          description: 'Estimated hobby painting time in minutes.',
        },
        primer: {
          type: 'string',
          description:
            'Undercoat, primer spray, or zenithal priming recipe used.',
        },
        brushesAndTools: {
          type: 'array',
          items: { type: 'string' },
          description: 'Brushes, airbrushes, sponges, mediums, or tools used.',
        },
        techniques: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Techniques demonstrated (e.g. Edge Highlighting, Glazing, Drybrushing, Oil Wash, NMM, Slapchop).',
        },
        basingNotes: {
          type: 'string',
          description: 'Basing materials and paints if shown or mentioned.',
        },
        additionalNotes: {
          type: 'string',
          description:
            'Any other helpful guidance, varnishes, decals, or assembly/sub-assembly notes.',
        },
      },
      required: ['difficulty', 'primer', 'brushesAndTools', 'techniques'],
    },
    paints: {
      type: 'array',
      description: 'Exhaustive list of every paint colour used in the video.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Exact paint name (e.g. Macragge Blue, Nuln Oil).',
          },
          brand: {
            type: 'string',
            description:
              'Paint manufacturer (Citadel, Vallejo, AK Interactive, Army Painter, Pro Acryl, Two Thin Coats, Scale75, etc.).',
          },
          range: {
            type: 'string',
            description:
              'Product range if known (Base, Layer, Shade, Contrast, Model Color, Game Color, Technical, Air).',
          },
          finish: {
            type: 'string',
            enum: [
              'Matte',
              'Satin',
              'Gloss',
              'Metallic',
              'Wash / Shade',
              'Contrast / Speedpaint',
              'Technical',
              'Primer',
            ],
          },
          hexColor: {
            type: 'string',
            description:
              'Accurate 6-digit hex colour swatch matching this paint (e.g. #1E3F7F).',
          },
          areaApplied: {
            type: 'string',
            description:
              'Part of the miniature where this paint is applied (e.g. Armor panels, Gold trim, Recesses).',
          },
          alternatives: {
            type: 'array',
            items: { type: 'string' },
            description: 'Alternative paints mentioned by the instructor.',
          },
        },
        required: ['name', 'brand', 'finish', 'hexColor', 'areaApplied'],
      },
    },
    steps: {
      type: 'array',
      description:
        'Chronological step-by-step painting guide following the instructor.',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          section: {
            type: 'string',
            description:
              'Stage or area (e.g. Priming, Armor, Trim & Metallics, Skin, Lenses, Weathering, Basing).',
          },
          title: {
            type: 'string',
            description: 'Short clear title for this step.',
          },
          timestamp: {
            type: 'string',
            description: 'Approximate MM:SS timestamp in the video.',
          },
          instruction: {
            type: 'string',
            description:
              'Actionable step instruction detailing where and how the instructor applies the paint.',
          },
          paintsUsed: {
            type: 'array',
            items: { type: 'string' },
            description: 'Paint names used during this step.',
          },
          technique: {
            type: 'string',
            description: 'Technique used in this step.',
          },
          thinningRatio: {
            type: 'string',
            description:
              'Water or medium dilution ratio if stated (e.g. 1:1 with water, 1:3 Lahmian Medium).',
          },
          instructorTip: {
            type: 'string',
            description:
              'Specific tip, brushstroke advice, or warning shared by the instructor.',
          },
        },
        required: ['stepNumber', 'section', 'title', 'instruction', 'paintsUsed'],
      },
    },
    finishedModelShowcase: {
      type: 'array',
      description:
        'Up to 4 exact timestamps in the video where the finished, fully painted miniature is clearly showcased on camera (e.g. final turntable, hero intro, front/back/close-up reveal).',
      items: {
        type: 'object',
        properties: {
          timestamp: {
            type: 'string',
            description: 'Exact MM:SS timestamp showing the finished model clearly.',
          },
          angle: {
            type: 'string',
            description: 'Front, Back, Side, Close-up, or Showcase.',
          },
          caption: {
            type: 'string',
            description: 'Short description of the finished model view shown at this moment.',
          },
        },
        required: ['timestamp', 'angle', 'caption'],
      },
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: 'Concise searchable hobby tags.',
    },
  },
  required: [
    'title',
    'instructor',
    'model',
    'faction',
    'metadata',
    'paints',
    'steps',
    'finishedModelShowcase',
    'tags',
  ],
};

const SYSTEM_INSTRUCTION = `You are a master tabletop miniature painting archivist and technical writer.
Watch and listen carefully to the provided painting tutorial video from start to finish.
Extract a complete, accurate, structured painting guide that captures:
1. The instructor's name (spoken, shown on title cards, watermarks, or inferred from file context; use "Unknown Instructor" only if genuinely absent).
2. The exact miniature model, unit type, scale, game system, faction, and subfaction.
3. Every single paint colour shown, spoken, or listed on screen — including exact brand, range, finish, an accurate hex swatch (#RRGGBB) representing the real pigment, and which part of the miniature it is applied to.
4. Every chronological step demonstrated by the instructor, grouped cleanly by section (Priming, Armor, Metallics, Details, Weathering, Basing, etc.), with approximate MM:SS timestamps, dilution/thinning ratios, techniques, and instructor tips.
5. Up to 4 exact MM:SS timestamps in finishedModelShowcase where the completed, fully painted miniature is clearly visible in focus (such as the final showcase spin, closing glamour shots, or opening finished reveal).
6. Preparation details including primer, brushes/tools, sub-assembly advice, basing notes, and varnish notes.
Do not invent paints or steps that do not appear in the video. Return strictly valid JSON matching the schema.`;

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
    if (buf.length === 0) return null;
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
): Promise<FinishedModelImage[]> {
  const duration = await getVideoDurationSeconds(videoPath);
  const candidates: { seconds: number; timestamp: string; angle: string; caption: string }[] = [];

  if (Array.isArray(showcaseList)) {
    for (const item of showcaseList.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const tsStr = typeof rec.timestamp === 'string' ? rec.timestamp.trim() : '';
      const sec = parseTimestampToSeconds(tsStr);
      if (sec !== null) {
        const clampedSec =
          duration !== null ? Math.min(Math.max(0, sec), Math.max(0, duration - 0.5)) : sec;
        candidates.push({
          seconds: clampedSec,
          timestamp: tsStr,
          angle: typeof rec.angle === 'string' && rec.angle.trim() ? rec.angle.trim() : 'Showcase',
          caption:
            typeof rec.caption === 'string' && rec.caption.trim()
              ? rec.caption.trim()
              : 'Finished model showcase frame',
        });
      }
    }
  }

  // Fallback: if Gemini returned no showcase timestamps, grab a closing showcase frame at ~92% of the video
  if (candidates.length === 0 && duration !== null && duration >= 2) {
    const closingSec = Math.max(0, Math.floor(duration * 0.92));
    const mins = Math.floor(closingSec / 60);
    const secs = closingSec % 60;
    candidates.push({
      seconds: closingSec,
      timestamp: `${mins}:${String(secs).padStart(2, '0')}`,
      angle: 'Showcase',
      caption: 'Finished model frame captured near end of tutorial',
    });
  }

  const images: FinishedModelImage[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    const dataUrl = await captureFrameAtSecond(videoPath, c.seconds);
    if (dataUrl) {
      images.push({
        id: generateId(`frame_${i + 1}`),
        dataUrl,
        caption: c.caption,
        angle: c.angle,
        timestamp: c.timestamp,
        source: 'video-frame',
      });
    }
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

  const contextLines = [
    `Source video filename: ${params.fileName}`,
    params.folderPath ? `Google Drive folder context: ${params.folderPath}` : '',
    params.instructorHint
      ? `User-provided instructor hint: ${params.instructorHint}`
      : '',
    'Extract the full step-by-step miniature painting guide with all paints, colours, model, faction, and instructor tips.',
  ]
    .filter(Boolean)
    .join('\n');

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
        await new Promise((r) => setTimeout(r, 2500));
        if (!currentFile.name) break;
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
      model: 'gemini-helium',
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

    const parsed = JSON.parse(rawJson);
    const now = new Date().toISOString();
    const finishedImages = await extractFinishedModelFrames(
      params.filePath,
      parsed.finishedModelShowcase
    );

    const guide: PaintingGuide = sanitizeGuide({
      id: generateId('guide'),
      title: parsed.title || params.fileName.replace(/\.[^.]+$/, ''),
      instructor: parsed.instructor || params.instructorHint || 'Unknown Instructor',
      sourceVideo: {
        driveFileId: params.driveFileId,
        fileName: params.fileName,
        folderPath: params.folderPath,
        mimeType: safeMime,
        sizeBytes: params.fileSize,
        webViewLink: params.webViewLink,
        durationLabel: params.durationLabel,
        analyzedAt: now,
      },
      model: {
        name: parsed.model?.name || 'Miniature Model',
        unitType: parsed.model?.unitType || 'Infantry',
        scale: parsed.model?.scale || '28mm',
        gameSystem: parsed.model?.gameSystem || 'Tabletop Miniatures',
      },
      faction: {
        name: parsed.faction?.name || 'Unspecified Faction',
        subfaction: parsed.faction?.subfaction || undefined,
        colorSchemeSummary: parsed.faction?.colorSchemeSummary || '',
      },
      metadata: {
        difficulty: parsed.metadata?.difficulty || 'Intermediate',
        estimatedTimeMinutes: parsed.metadata?.estimatedTimeMinutes,
        primer: parsed.metadata?.primer || 'Not specified',
        brushesAndTools: Array.isArray(parsed.metadata?.brushesAndTools)
          ? parsed.metadata.brushesAndTools
          : [],
        techniques: Array.isArray(parsed.metadata?.techniques)
          ? parsed.metadata.techniques
          : [],
        basingNotes: parsed.metadata?.basingNotes || undefined,
        additionalNotes: parsed.metadata?.additionalNotes || undefined,
      },
      paints: Array.isArray(parsed.paints)
        ? parsed.paints.map((p: Record<string, unknown>, idx: number) => ({
            id: generateId(`paint_${idx + 1}`),
            name: String(p.name || 'Unnamed Paint'),
            brand: String(p.brand || 'Other'),
            range: p.range ? String(p.range) : undefined,
            finish: (p.finish as PaintingGuide['paints'][number]['finish']) || 'Matte',
            hexColor: normalizeHexColor(p.hexColor ? String(p.hexColor) : undefined),
            areaApplied: String(p.areaApplied || 'General'),
            alternatives: Array.isArray(p.alternatives)
              ? p.alternatives.map(String)
              : [],
          }))
        : [],
      steps: Array.isArray(parsed.steps)
        ? parsed.steps.map((s: Record<string, unknown>, idx: number) => ({
            stepNumber: idx + 1,
            section: String(s.section || 'Painting'),
            title: String(s.title || `Step ${idx + 1}`),
            timestamp: s.timestamp ? String(s.timestamp) : undefined,
            instruction: String(s.instruction || ''),
            paintsUsed: Array.isArray(s.paintsUsed)
              ? s.paintsUsed.map(String)
              : [],
            technique: s.technique ? String(s.technique) : undefined,
            thinningRatio: s.thinningRatio ? String(s.thinningRatio) : undefined,
            instructorTip: s.instructorTip ? String(s.instructorTip) : undefined,
          }))
        : [],
      finishedImages,
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
      createdAt: now,
      updatedAt: now,
    });

    return guide;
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

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-drive-video', express.json({ limit: '2mb' }), async (req, res) => {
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
    } = req.body ?? {};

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
          const parsed = JSON.parse(rawErr);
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
        driveRes.body as unknown as import('stream/web').ReadableStream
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
  });

  app.post(
    '/api/analyze-uploaded-video',
    express.raw({ type: 'video/*', limit: '200mb' }),
    async (req, res) => {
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
    }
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

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
