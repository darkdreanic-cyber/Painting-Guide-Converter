import { byName, byPath as inPathOrder } from '../utils/naturalOrder';
import { PassingFailure } from './guideExtraction';
import type {
  DriveFileItem,
  ExtractionReader,
  ExtractionStage,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  DRIVE_DATABASE_FILENAME,
  exportGuideToMarkdown,
} from '../utils/guideDb';
import type { JsonValue } from '../library/cleanGuide';
import type { AnalysisCallbacks } from './geminiExtraction';
import { describeDriveVideoRefusal, parseGoogleApiError } from './googleApiError';
import { hasAnalysisServer, modelPlanHeaders } from './analysisMode';
import type { PdfGuideDraft } from './pdfExtraction';
import { GeminiRateLimitError } from './geminiRetry';
import { HeldWork, isResumableFailure } from './heldWork';
import type { RateLimitInfo } from './geminiRetry';

interface DriveFileListResponse {
  files?: Array<DriveFileItem>;
  nextPageToken?: string;
}

/** Body returned by this app's /api/analyze-* endpoints. */
interface AnalysisResponse {
  guide?: PaintingGuide;
  code?: string;
  error?: string;
  /** Sent when the failure is likely to pass. */
  retryable?: boolean;
  /** Sent with code RATE_LIMIT. */
  rateLimit?: RateLimitInfo;
  /** Non-fatal note sent with a guide, e.g. why no photos were captured. */
  warning?: string;
  /** Streaming replies carry the HTTP-style status in the body. */
  status?: number;
  /** Streaming replies send progress lines before the final one. */
  progress?: string;
  /** The stage a progress line belongs to. */
  stage?: ExtractionStage;
  /** Sent with a progress line once the model on this computer is doing the reading. */
  reader?: ExtractionReader;
  /** Reply of /api/analyze-uploaded-pdf: the guides found, before photos are added. */
  pdfGuides?: Array<PdfGuideDraft>;
  /**
   * Reply of /api/analyze-uploaded-pdf when Gemini cannot be used and the model on
   * this computer will read the PDF instead: it needs the pages drawn, which the browser does.
   */
  pdfNeedsPages?: boolean;
}

async function readAnalysisResponse(res: Response): Promise<AnalysisResponse> {
  try {
    return (await res.json()) as AnalysisResponse;
  } catch {
    return {};
  }
}

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive has signed you out. Sign in to Google again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DrivePermissionError extends Error {
  reason?: string;
  constructor(
    message = 'Google Drive has not granted access to this video yet. Use "Add single files" under Google Drive in Add Videos to choose it.',
    reason?: string
  ) {
    super(message);
    this.name = 'DrivePermissionError';
    this.reason = reason;
  }
}

export interface GrantedDriveScopes {
  hasDriveFile: boolean;
  hasDriveMetadata: boolean;
  hasDriveReadonly: boolean;
  rawScopes: Array<string>;
  verified: boolean;
}

const UNVERIFIED_SCOPES: GrantedDriveScopes = {
  hasDriveFile: true,
  hasDriveMetadata: false,
  hasDriveReadonly: false,
  rawScopes: [],
  verified: false,
};

export async function fetchGrantedDriveScopes(
  accessToken: string
): Promise<GrantedDriveScopes> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v1/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (res.status === 400 || res.status === 401) {
      throw new DriveAuthError();
    }
    if (!res.ok) {
      return UNVERIFIED_SCOPES;
    }
    const data = (await res.json()) as { scope?: string };
    const scopeStr = typeof data.scope === 'string' ? data.scope : '';
    const rawScopes = scopeStr.split(/\s+/).filter(Boolean);
    return {
      hasDriveFile: rawScopes.includes(
        'https://www.googleapis.com/auth/drive.file'
      ),
      hasDriveMetadata: rawScopes.includes(
        'https://www.googleapis.com/auth/drive.metadata.readonly'
      ),
      hasDriveReadonly:
        rawScopes.includes('https://www.googleapis.com/auth/drive.readonly') ||
        rawScopes.includes('https://www.googleapis.com/auth/drive'),
      rawScopes,
      verified: true,
    };
  } catch (error) {
    if (error instanceof DriveAuthError) {throw error;}
    return UNVERIFIED_SCOPES;
  }
}

export async function driveFetch(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  return res;
}

export interface RecursiveFolderScanProgress {
  foldersScanned: number;
  videosFound: number;
  currentFolder: string;
}

export interface RecursiveFolderScanResult {
  videos: Array<DriveFileItem>;
  foldersScanned: number;
  truncated: boolean;
}

export async function listVideosRecursivelyInFolder(
  accessToken: string,
  rootFolderId: string,
  rootFolderName: string,
  options?: {
    maxFolders?: number;
    onProgress?: (progress: RecursiveFolderScanProgress) => void;
    signal?: AbortSignal;
  }
): Promise<RecursiveFolderScanResult> {
  const maxFolders = options?.maxFolders ?? 200;
  const fields =
    'nextPageToken,files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink,parents,isAppAuthorized,videoMediaMetadata)';

  const queue: Array<{ id: string; path: string }> = [
    { id: rootFolderId, path: rootFolderName || 'Painting Folder' },
  ];
  const visitedFolders = new Set<string>([rootFolderId]);
  const seenVideoIds = new Set<string>();
  const allVideos: Array<DriveFileItem> = [];
  let foldersScanned = 0;
  let truncated = false;

  while (queue.length > 0) {
    if (options?.signal?.aborted) {
      break;
    }
    if (foldersScanned >= maxFolders) {
      truncated = true;
      break;
    }

    const current = queue.shift();
    if (!current) {break;}
    foldersScanned += 1;
    options?.onProgress?.({
      foldersScanned,
      videosFound: allVideos.length,
      currentFolder: current.path,
    });

    let pageToken: string | undefined;
    do {
      if (options?.signal?.aborted) {break;}

      const parentExpr = `'${current.id.replaceAll('\'', String.raw`\'`)}' in parents`;
      const typeExpr =
        "(mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'video/' or mimeType = 'application/pdf')";
      const q = `${parentExpr} and ${typeExpr} and trashed = false`;

      const params = new URLSearchParams({
        q,
        fields,
        pageSize: '200',
        orderBy: 'folder,name',
        includeItemsFromAllDrives: 'true',
        supportsAllDrives: 'true',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await driveFetch(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
        accessToken,
        { signal: options?.signal }
      );

      if (res.status === 403) {
        const detail = await parseGoogleApiError(res);
        throw new DrivePermissionError(
          detail.message
            ? `Google Drive declined the folder scan (${detail.reason || '403'}): ${detail.message}`
            : 'Google Drive has not given permission to look through your folders. Sign in to Google again and tick the Drive box.',
          detail.reason
        );
      }

      if (!res.ok) {
        const detail = await parseGoogleApiError(res);
        throw new Error(
          detail.message || `Google Drive request failed (${res.status}).`
        );
      }

      const data = (await res.json()) as DriveFileListResponse;
      const files: Array<DriveFileItem> = Array.isArray(data.files)
        ? data.files
        : [];

      for (const file of files) {
        if (file.mimeType === 'application/vnd.google-apps.folder') {
          if (!visitedFolders.has(file.id)) {
            visitedFolders.add(file.id);
            queue.push({
              id: file.id,
              path: `${current.path} / ${file.name}`,
            });
          }
        } else if (
          (file.mimeType.startsWith('video/') || file.mimeType === 'application/pdf') &&
          !seenVideoIds.has(file.id)
        ) {
          seenVideoIds.add(file.id);
          allVideos.push({
            ...file,
            folderPath: current.path,
          });
        }
      }

      pageToken =
        typeof data.nextPageToken === 'string' && data.nextPageToken
          ? data.nextPageToken
          : undefined;
    } while (pageToken);

    options?.onProgress?.({
      foldersScanned,
      videosFound: allVideos.length,
      currentFolder: current.path,
    });
  }

  allVideos.sort((a, b) => {
    // By the numbers in their names: "part 2" before "part 10".
    const pathCmp = inPathOrder((a.folderPath || '').split(' / '), (b.folderPath || '').split(' / '));
    if (pathCmp !== 0) {return pathCmp;}
    return byName(a.name, b.name);
  });

  return { videos: allVideos, foldersScanned, truncated };
}

export async function downloadDriveImageAsBlob(
  accessToken: string,
  fileId: string
): Promise<Blob> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Google Drive did not send the photo (${res.status}). Try again, or sign in to Google again.`);
  }
  return res.blob();
}

async function findLibraryBackup(
  accessToken: string
): Promise<DriveFileItem | null> {
  const params = new URLSearchParams({
    q: `name = '${DRIVE_DATABASE_FILENAME}' and trashed = false`,
    fields: 'files(id,name,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '1',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not look for a library backup in Google Drive (${res.status}).`);
  }
  const data = (await res.json()) as DriveFileListResponse;
  return data.files?.[0] ?? null;
}

/** The contents of the library backup in Drive, or null if there isn't one. */
export async function loadLibraryBackupFromDrive(
  accessToken: string
): Promise<JsonValue> {
  const file = await findLibraryBackup(accessToken);
  if (!file) {return null;}

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not load the library backup from Google Drive (${res.status}).`);
  }
  return (await res.json()) as JsonValue;
}

/** Writes a library backup, replacing the one already in Drive. */
export async function saveLibraryBackupToDrive(
  accessToken: string,
  backup: string
): Promise<void> {
  const targetId = (await findLibraryBackup(accessToken))?.id;

  const boundary = `brushwork_boundary_${Date.now()}`;
  const metadata = targetId
    ? { name: DRIVE_DATABASE_FILENAME }
    : { name: DRIVE_DATABASE_FILENAME, mimeType: 'application/json' };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    backup,
    `--${boundary}--`,
  ].join('\r\n');

  const url = targetId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(targetId)}?uploadType=multipart&fields=id,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime';

  const res = await driveFetch(url, accessToken, {
    method: targetId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Could not save the library backup to Google Drive (${res.status}): ${errText.slice(0, 140)}`);
  }
}

export async function exportGuideMarkdownToDrive(
  accessToken: string,
  guide: PaintingGuide
): Promise<{ fileId: string; webViewLink?: string }> {
  const safeSlug = guide.title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/(^-|-$)/g, '')
    .slice(0, 64);
  const fileName = `${safeSlug || 'painting-guide'}.md`;
  const markdown = exportGuideToMarkdown(guide);
  const boundary = `brushwork_md_${Date.now()}`;

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name: fileName, mimeType: 'text/markdown' }),
    `--${boundary}`,
    'Content-Type: text/markdown; charset=UTF-8',
    '',
    markdown,
    `--${boundary}--`,
  ].join('\r\n');

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Could not save guide to Google Drive (${res.status}): ${errText.slice(0, 140)}`);
  }

  const saved = (await res.json()) as { id: string; webViewLink?: string };
  return { fileId: saved.id, webViewLink: saved.webViewLink };
}

export interface AnalyzeOptions extends AnalysisCallbacks {
  instructorHint?: string;
  /** What is already in the library, so names come out consistent with it. */
  libraryContext?: string;
}

/**
 * Reads the server's newline-delimited JSON reply: zero or more
 * {progress} lines followed by one {guide} or {error, status} line.
 */
export async function readAnalysisStream(
  res: Response,
  onProgress?: AnalysisCallbacks['onProgress']
): Promise<{ status: number; data: AnalysisResponse }> {
  const isStream = (res.headers.get('content-type') || '').includes('ndjson');
  if (!isStream || !res.body) {
    return { status: res.status, data: await readAnalysisResponse(res) };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let final: AnalysisResponse | null = null;
  const handleLine = (line: string) => {
    if (!line.trim()) {return;}
    const msg = JSON.parse(line) as AnalysisResponse;
    if (typeof msg.progress === 'string') {onProgress?.(msg.progress, msg.stage, msg.reader);}
    else {final = msg;}
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {break;}
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      handleLine(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  handleLine(buffer);
  const data: AnalysisResponse = final ?? {
    error: 'The connection to the app closed before the guide was finished.',
    status: 502,
    retryable: true,
  };
  return {
    status: typeof data.status === 'number' ? data.status : res.status,
    data,
  };
}

/** Turns the server's report of a rate limit back into the error the queue pauses on. */
export function throwIfRateLimited(data: { code?: string; rateLimit?: RateLimitInfo }): void {
  if (data.code === 'RATE_LIMIT') {
    throw new GeminiRateLimitError(data.rateLimit ?? { daily: false, tokens: false });
  }
}

function guideFromAnalysisReply(
  reply: { status: number; data: AnalysisResponse },
  onWarning?: (message: string) => void
): PaintingGuide {
  const { status, data } = reply;
  const message = typeof data.error === 'string' ? data.error : '';
  if (status === 401) {
    throw new DriveAuthError();
  }
  if (status === 403 || data.code === 'DRIVE_PERMISSION_REQUIRED') {
    throw new DrivePermissionError(
      message ||
        'Google Drive has not granted access to this video file yet. Use "Add single files" under Google Drive in Add Videos to choose it.'
    );
  }
  throwIfRateLimited(data);
  if (!data.guide) {
    const said = message || `The guide could not be made (${status}). Try again.`;
    // The app says when a failure will pass; the queue then tries again whatever its words.
    throw data.retryable === true ? new PassingFailure(said) : new Error(said);
  }
  if (typeof data.warning === 'string' && data.warning) {onWarning?.(data.warning);}
  return data.guide;
}

export async function analyzeDriveVideoOnServer(
  params: AnalyzeOptions & {
    accessToken: string;
    video: DriveFileItem;
    folderPath?: string;
  }
): Promise<PaintingGuide> {
  if (!(await hasAnalysisServer())) {
    return analyzeDriveVideoInBrowser(params);
  }
  const res = await fetch('/api/analyze-drive-video', {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Progress': 'stream',
      Authorization: `Bearer ${params.accessToken}`,
      ...modelPlanHeaders(),
    },
    body: JSON.stringify({
      fileId: params.video.id,
      fileName: params.video.name,
      mimeType: params.video.mimeType,
      folderPath: params.folderPath,
      webViewLink: params.video.webViewLink,
      durationLabel: params.video.videoMediaMetadata?.durationMillis
        ? formatDurationMillisSimple(params.video.videoMediaMetadata.durationMillis)
        : undefined,
      instructorHint: params.instructorHint,
      libraryContext: params.libraryContext,
      lowDetail: params.lowDetail,
    }),
  });
  return guideFromAnalysisReply(
    await readAnalysisStream(res, params.onProgress),
    params.onWarning
  );
}

export async function analyzeLocalVideoOnServer(
  params: AnalyzeOptions & { file: File; folderPath?: string }
): Promise<PaintingGuide> {
  if (!(await hasAnalysisServer())) {
    const { analyzeVideoInBrowser } = await import('./browserAnalysis');
    return analyzeVideoInBrowser(
      params.file,
      {
        fileName: params.file.name,
        folderPath: params.folderPath,
        instructorHint: params.instructorHint,
        libraryContext: params.libraryContext,
      },
      params
    );
  }
  params.onProgress?.('Sending video to the app...', 'fetch');
  const res = await fetch('/api/analyze-uploaded-video', {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': params.file.type.startsWith('video/')
        ? params.file.type
        : 'video/mp4',
      'X-Progress': 'stream',
      ...modelPlanHeaders(),
      'X-File-Name': encodeURIComponent(params.file.name),
      ...(params.folderPath
        ? { 'X-Folder-Path': encodeURIComponent(params.folderPath) }
        : null),
      ...(params.instructorHint
        ? { 'X-Instructor-Hint': encodeURIComponent(params.instructorHint) }
        : null),
      ...(params.libraryContext
        ? { 'X-Library-Context': encodeURIComponent(params.libraryContext) }
        : null),
      ...(params.lowDetail ? { 'X-Detail': 'low' } : null),
    },
    body: params.file,
  });
  return guideFromAnalysisReply(
    await readAnalysisStream(res, params.onProgress),
    params.onWarning
  );
}

/** Downloads a Drive file into the browser. `what` names it in error messages, e.g. "video". */
export async function downloadDriveFile(
  accessToken: string,
  fileId: string,
  what: string,
  signal?: AbortSignal
): Promise<Blob> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` }, signal }
  );
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (res.status === 403) {
    const detail = await parseGoogleApiError(res);
    throw new DrivePermissionError(describeDriveVideoRefusal(detail), detail.reason);
  }
  if (!res.ok) {
    throw new Error(`Could not download ${what} from Google Drive (${res.status}).`);
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error(`That ${what} in Google Drive is empty. Check that it opens in Drive.`);
  }
  return blob;
}

/** Drive videos downloaded in the browser, kept briefly when an attempt failed for a passing reason. */
const heldDriveDownloads = new HeldWork<Blob>(45 * 60 * 1000, 2);

/** Static-hosting path: download the Drive video in the browser, then analyze it client-side. */
async function analyzeDriveVideoInBrowser(
  params: AnalyzeOptions & {
    accessToken: string;
    video: DriveFileItem;
    folderPath?: string;
  }
): Promise<PaintingGuide> {
  // A download kept from an attempt that failed for a passing reason is not fetched again.
  let blob = heldDriveDownloads.take(params.video.id);
  if (blob) {
    params.onProgress?.('Carrying on from the earlier download...', 'fetch');
  } else {
    params.onProgress?.('Downloading video from Google Drive...', 'fetch');
    blob = await downloadDriveFile(params.accessToken, params.video.id, 'video', params.signal);
  }
  const { analyzeVideoInBrowser } = await import('./browserAnalysis');
  const downloaded = blob;
  return analyzeVideoInBrowser(
    blob,
    {
      fileName: params.video.name,
      mimeType: params.video.mimeType,
      folderPath: params.folderPath,
      instructorHint: params.instructorHint,
      libraryContext: params.libraryContext,
      driveFileId: params.video.id,
      webViewLink: params.video.webViewLink,
      durationLabel: params.video.videoMediaMetadata?.durationMillis
        ? formatDurationMillisSimple(params.video.videoMediaMetadata.durationMillis)
        : undefined,
    },
    params
  ).catch((error: unknown) => {
    if (!params.signal?.aborted && isResumableFailure(error)) {
      heldDriveDownloads.put(params.video.id, downloaded);
    }
    throw error;
  });
}

function formatDurationMillisSimple(ms: string): string {
  const totalSec = Math.floor(Number(ms) / 1000);
  if (!Number.isFinite(totalSec) || totalSec <= 0) {return '';}
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Why a batch of Drive videos of this size cannot be fetched to this computer ahead of
 * the work, in words, or null when it fits or the app cannot say.
 */
export async function noRoomToFetchAhead(bytes: number, count: number, unsized: boolean): Promise<string | null> {
  try {
    const res = await fetch(`/api/disk-room?bytes=${Math.max(0, Math.round(bytes))}&count=${count}${unsized ? '&unsized=1' : ''}`);
    const data = (await res.json()) as { refusal?: unknown };
    return typeof data.refusal === 'string' && data.refusal ? data.refusal : null;
  } catch {
    return null;
  }
}

/**
 * Has the app on this computer fetch a Drive video now, to be made into a guide later.
 * Drive's pass lasts about an hour and a batch can take all night; with the videos
 * already on this computer the work no longer needs Drive.
 */
export async function fetchDriveVideoAhead(params: {
  accessToken: string;
  video: Pick<DriveFileItem, 'id' | 'size'>;
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch('/api/fetch-drive-video', {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${params.accessToken}` },
    body: JSON.stringify({ fileId: params.video.id, sizeBytes: params.video.size ? Number(params.video.size) : undefined }),
  });
  if (res.ok) {return;}
  if (res.status === 401) {throw new DriveAuthError();}
  const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
  throw new Error(typeof data?.error === 'string' && data.error ? data.error : `Could not fetch this video from Google Drive (${res.status}).`);
}

/** Tells the app on this computer that a Drive video fetched ahead is not wanted after all, so its copy can go. */
export function discardDriveVideoAhead(fileId: string): void {
  void fetch('/api/discard-drive-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId }),
    // Nothing waits on it: a copy not cleared now is cleared when it grows old.
  }).catch(() => {});
}
