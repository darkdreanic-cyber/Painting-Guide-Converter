// Turns a video into a painting guide, on the Express server when there is one and in
// this browser otherwise (static hosting).
import type { DriveFileItem, PaintingGuide } from '../types/paintingGuide';
import { formatDurationMs } from '../utils/guideDb';
import { analyzeVideoInBrowser } from './browserAnalysis';
import {
  DriveAuthError,
  DrivePermissionError,
  downloadDriveVideo,
} from './driveApi';

interface AnalysisOptions {
  instructorHint?: string;
  onProgress?: (message: string) => void;
}

export interface DriveVideoAnalysis extends AnalysisOptions {
  accessToken: string;
  video: DriveFileItem;
  folderPath?: string;
}

export interface LocalVideoAnalysis extends AnalysisOptions {
  file: File;
}

interface VideoAnalyzer {
  analyzeDriveVideo: (params: DriveVideoAnalysis) => Promise<PaintingGuide>;
  analyzeLocalVideo: (params: LocalVideoAnalysis) => Promise<PaintingGuide>;
}

/** Body returned by this app's /api/analyze-* endpoints. */
interface AnalysisResponse {
  guide?: PaintingGuide;
  code?: string;
  error?: string;
}

function driveVideoDetails({ video, folderPath, instructorHint }: DriveVideoAnalysis) {
  const durationMillis = video.videoMediaMetadata?.durationMillis;
  return {
    fileName: video.name,
    mimeType: video.mimeType,
    folderPath,
    webViewLink: video.webViewLink,
    durationLabel: durationMillis ? formatDurationMs(durationMillis) : undefined,
    instructorHint,
  };
}

async function readGuide(res: Response): Promise<PaintingGuide> {
  let data: AnalysisResponse = {};
  try {
    data = (await res.json()) as AnalysisResponse;
  } catch {
    // Not JSON, e.g. a proxy error page; the status code below still explains it.
  }
  if (data.code === 'DRIVE_PERMISSION_REQUIRED') {
    throw new DrivePermissionError(data.error);
  }
  if (!res.ok) {
    throw new Error(data.error || `Video analysis failed (${res.status}).`);
  }
  if (!data.guide) {
    throw new Error('Video analysis returned no painting guide.');
  }
  return data.guide;
}

const serverAnalyzer: VideoAnalyzer = {
  async analyzeDriveVideo(params) {
    const res = await fetch('/api/analyze-drive-video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        fileId: params.video.id,
        ...driveVideoDetails(params),
      }),
    });
    if (res.status === 401) {throw new DriveAuthError();}
    return readGuide(res);
  },

  async analyzeLocalVideo({ file, instructorHint }) {
    const headers = new Headers({
      'Content-Type': file.type || 'video/mp4',
      'X-File-Name': encodeURIComponent(file.name),
    });
    if (instructorHint) {
      headers.set('X-Instructor-Hint', encodeURIComponent(instructorHint));
    }
    return readGuide(
      await fetch('/api/analyze-uploaded-video', { method: 'POST', headers, body: file })
    );
  },
};

const browserAnalyzer: VideoAnalyzer = {
  async analyzeDriveVideo(params) {
    params.onProgress?.('Downloading video from Google Drive...');
    const blob = await downloadDriveVideo(params.accessToken, params.video.id);
    return analyzeVideoInBrowser(
      blob,
      { ...driveVideoDetails(params), driveFileId: params.video.id },
      params.onProgress
    );
  },

  async analyzeLocalVideo({ file, instructorHint, onProgress }) {
    return analyzeVideoInBrowser(
      file,
      { fileName: file.name, instructorHint },
      onProgress
    );
  },
};

let serverProbe: Promise<boolean> | null = null;

/** True when the Express backend (which holds its own Gemini key) is reachable. */
export function hasAnalysisServer(): Promise<boolean> {
  serverProbe ??= fetch('/api/health')
    .then(async (res) => {
      if (!res.ok) {return false;}
      const data = (await res.json()) as { ok?: boolean } | null;
      return data?.ok === true;
    })
    .catch(() => false);
  return serverProbe;
}

export async function getVideoAnalyzer(): Promise<VideoAnalyzer> {
  return (await hasAnalysisServer()) ? serverAnalyzer : browserAnalyzer;
}
