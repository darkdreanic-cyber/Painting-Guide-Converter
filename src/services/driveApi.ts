import type {
  DriveFileItem,
  GoogleApiErrorBody,
  PaintingGuide,
  PaintingGuideDatabase,
} from '../types/paintingGuide';
import {
  DRIVE_DATABASE_FILENAME,
  exportGuideToMarkdown,
} from '../utils/guideDb';
import { hasAnalysisServer } from './analysisMode';

interface DriveFileListResponse {
  files?: Array<DriveFileItem>;
  nextPageToken?: string;
}

/** Body returned by this app's /api/analyze-* endpoints. */
interface AnalysisResponse {
  guide?: PaintingGuide;
  code?: string;
  error?: string;
  /** Non-fatal note sent with a guide, e.g. why no photos were captured. */
  warning?: string;
  /** Streaming replies carry the HTTP-style status in the body. */
  status?: number;
  /** Streaming replies send progress lines before the final one. */
  progress?: string;
}

async function readAnalysisResponse(res: Response): Promise<AnalysisResponse> {
  try {
    return (await res.json()) as AnalysisResponse;
  } catch {
    return {};
  }
}

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DrivePermissionError extends Error {
  reason?: string;
  constructor(
    message = 'Google Drive has not granted access to this video yet. Click "Pick Painting Videos from Drive" to authorize just the videos you want to extract.',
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
      return {
        hasDriveFile: true,
        hasDriveMetadata: false,
        hasDriveReadonly: false,
        rawScopes: [],
        verified: false,
      };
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
    return {
      hasDriveFile: true,
      hasDriveMetadata: false,
      hasDriveReadonly: false,
      rawScopes: [],
      verified: false,
    };
  }
}

async function parseGoogleApiError(
  res: Response
): Promise<{ reason?: string; message?: string }> {
  try {
    const text = await res.text();
    const parsed = JSON.parse(text) as GoogleApiErrorBody | null;
    const reason =
      parsed?.error?.errors?.[0]?.reason ||
      parsed?.error?.details?.[0]?.reason ||
      parsed?.error?.status;
    const message = parsed?.error?.message;
    return { reason, message };
  } catch {
    return {};
  }
}

async function driveFetch(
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

export async function listAuthorizedDriveVideos(
  accessToken: string,
  searchQuery: string = ''
): Promise<Array<DriveFileItem>> {
  const fields =
    'files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink,parents,isAppAuthorized,videoMediaMetadata)';
  const escapedQuery = searchQuery.trim().replaceAll('\'', String.raw`\'`);
  const parts = ["mimeType contains 'video/'", 'trashed = false'];
  if (escapedQuery) {
    parts.push(`name contains '${escapedQuery}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields,
    pageSize: '100',
    orderBy: 'modifiedTime desc',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (res.status === 403) {
    const detail = await parseGoogleApiError(res);
    throw new DrivePermissionError(
      detail.message
        ? `Google Drive declined access (${detail.reason || '403'}): ${detail.message}`
        : 'Google Drive file access was not checked during sign-in. Sign in again and check the Drive file access box so Google Picker can share your selected videos.',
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
  const files: Array<DriveFileItem> = Array.isArray(data.files) ? data.files : [];
  return files.filter((f) => f.mimeType.startsWith('video/'));
}

export async function listDriveFolderContents(
  accessToken: string,
  folderId: string = 'root',
  searchQuery: string = '',
  searchAllVideos: boolean = false
): Promise<{ folders: Array<DriveFileItem>; videos: Array<DriveFileItem> }> {
  const fields =
    'files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink,parents,isAppAuthorized,videoMediaMetadata)';

  const escapedQuery = searchQuery.trim().replaceAll('\'', String.raw`\'`);

  let q: string;
  if (searchAllVideos) {
    const parts = ["mimeType contains 'video/'", 'trashed = false'];
    if (escapedQuery) {
      parts.push(`name contains '${escapedQuery}'`);
    }
    q = parts.join(' and ');
  } else {
    const parentExpr = `'${folderId.replaceAll('\'', String.raw`\'`)}' in parents`;
    const typeExpr =
      "(mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'video/')";
    const parts = [parentExpr, typeExpr, 'trashed = false'];
    if (escapedQuery) {
      parts.push(`name contains '${escapedQuery}'`);
    }
    q = parts.join(' and ');
  }

  const params = new URLSearchParams({
    q,
    fields,
    pageSize: '100',
    orderBy: 'folder,modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (res.status === 403) {
    const detail = await parseGoogleApiError(res);
    throw new DrivePermissionError(
      detail.message
        ? `Google Drive declined folder listing (${detail.reason || '403'}): ${detail.message}`
        : 'Folder browsing was not granted during sign-in. Click "Pick Painting Videos from Drive" to select videos from your folder directly.',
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
  const files: Array<DriveFileItem> = Array.isArray(data.files) ? data.files : [];

  const folders = files.filter(
    (f) => f.mimeType === 'application/vnd.google-apps.folder'
  );
  const videos = files.filter((f) => f.mimeType.startsWith('video/'));

  return { folders, videos };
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
        "(mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'video/')";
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
            ? `Google Drive declined folder scan (${detail.reason || '403'}): ${detail.message}`
            : 'Read-only Drive permission is required to scan subfolders automatically. Click "Sign in & Enable Folder Scan" to grant it.',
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
          file.mimeType.startsWith('video/') &&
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
    const pathCmp = (a.folderPath || '').localeCompare(b.folderPath || '');
    if (pathCmp !== 0) {return pathCmp;}
    return a.name.localeCompare(b.name);
  });

  return { videos: allVideos, foldersScanned, truncated };
}

export async function listDriveImageFiles(
  accessToken: string,
  searchQuery: string = ''
): Promise<Array<DriveFileItem>> {
  const escapedQuery = searchQuery.trim().replaceAll('\'', String.raw`\'`);
  const parts = ["mimeType contains 'image/'", 'trashed = false'];
  if (escapedQuery) {
    parts.push(`name contains '${escapedQuery}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink)',
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Could not list Google Drive images (${res.status}): ${text.slice(0, 120)}`);
  }

  const data = (await res.json()) as DriveFileListResponse;
  return Array.isArray(data.files) ? data.files : [];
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
    throw new Error(`Could not download image from Google Drive (${res.status}).`);
  }
  return res.blob();
}

export async function findDriveDatabaseFile(
  accessToken: string
): Promise<DriveFileItem | null> {
  const params = new URLSearchParams({
    q: `name = '${DRIVE_DATABASE_FILENAME}' and trashed = false`,
    fields: 'files(id,name,modifiedTime,size,webViewLink)',
    pageSize: '5',
  });

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  if (!res.ok) {return null;}
  const data = (await res.json()) as DriveFileListResponse;
  const files: Array<DriveFileItem> = Array.isArray(data.files) ? data.files : [];
  return files[0] || null;
}

export async function loadDatabaseFromDrive(
  accessToken: string
): Promise<{ db: PaintingGuideDatabase; fileId: string } | null> {
  const file = await findDriveDatabaseFile(accessToken);
  if (!file) {return null;}

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not load saved guide library from Google Drive (${res.status}).`);
  }

  const parsed = (await res.json()) as PaintingGuideDatabase;
  if (!parsed || !Array.isArray(parsed.guides)) {
    return null;
  }

  return {
    db: {
      ...parsed,
      driveSyncFileId: file.id,
    },
    fileId: file.id,
  };
}

export async function saveDatabaseToDrive(
  accessToken: string,
  db: PaintingGuideDatabase,
  existingFileId?: string
): Promise<{ fileId: string; modifiedTime: string }> {
  const targetId = existingFileId || (await findDriveDatabaseFile(accessToken))?.id;
  const payload = JSON.stringify(
    {
      schemaVersion: db.schemaVersion,
      updatedAt: new Date().toISOString(),
      guides: db.guides,
    },
    null,
    2
  );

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
    payload,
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
    throw new Error(`Failed to save library to Google Drive (${res.status}): ${errText.slice(0, 140)}`);
  }

  const saved = (await res.json()) as { id: string; modifiedTime?: string };
  return {
    fileId: saved.id,
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
  };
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

export interface AnalyzeOptions {
  instructorHint?: string;
  onProgress?: (message: string) => void;
  /** Non-fatal problems, e.g. finished-model photos could not be captured. */
  onWarning?: (message: string) => void;
  signal?: AbortSignal;
}

/**
 * Reads the server's newline-delimited JSON reply: zero or more
 * {progress} lines followed by one {guide} or {error, status} line.
 */
async function readAnalysisStream(
  res: Response,
  onProgress?: (message: string) => void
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
    if (typeof msg.progress === 'string') {onProgress?.(msg.progress);}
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
  };
  return {
    status: typeof data.status === 'number' ? data.status : res.status,
    data,
  };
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
        'Google Drive has not granted access to this video file yet. Click "Pick Videos from Drive" to authorize just the videos you want to extract.'
    );
  }
  if (!data.guide) {
    throw new Error(message || `Video analysis failed (${status}).`);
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
      },
      params.onProgress,
      params.signal,
      params.onWarning
    );
  }
  params.onProgress?.('Sending video to the app...');
  const res = await fetch('/api/analyze-uploaded-video', {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': params.file.type.startsWith('video/')
        ? params.file.type
        : 'video/mp4',
      'X-Progress': 'stream',
      'X-File-Name': encodeURIComponent(params.file.name),
      ...(params.folderPath
        ? { 'X-Folder-Path': encodeURIComponent(params.folderPath) }
        : null),
      ...(params.instructorHint
        ? { 'X-Instructor-Hint': encodeURIComponent(params.instructorHint) }
        : null),
    },
    body: params.file,
  });
  return guideFromAnalysisReply(
    await readAnalysisStream(res, params.onProgress),
    params.onWarning
  );
}

/** Static-hosting path: download the Drive video in the browser, then analyze it client-side. */
async function analyzeDriveVideoInBrowser(
  params: AnalyzeOptions & {
    accessToken: string;
    video: DriveFileItem;
    folderPath?: string;
  }
): Promise<PaintingGuide> {
  params.onProgress?.('Downloading video from Google Drive...');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.video.id)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${params.accessToken}` },
      signal: params.signal,
    }
  );
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (res.status === 403) {
    const { reason = '', message } = await parseGoogleApiError(res);
    throw new DrivePermissionError(
      reason === 'appNotAuthorizedToFile'
        ? 'This video has not been unlocked via Google Picker yet. Click "Pick Painting Videos from Drive", open your folder, and select this video to authorize it.'
        : reason === 'insufficientPermissions' ||
            reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
          ? 'Google Drive file access was not checked on the Google sign-in screen. Sign in again and check the box to allow access to specific files you use with this app.'
          : `Google Drive refused access to this video (${reason || '403'}). ${message || 'Click "Pick Painting Videos from Drive" to authorize this video.'}`,
      reason
    );
  }
  if (!res.ok) {
    throw new Error(`Could not download video from Google Drive (${res.status}).`);
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error('The selected Google Drive video file is empty.');
  }
  const { analyzeVideoInBrowser } = await import('./browserAnalysis');
  return analyzeVideoInBrowser(
    blob,
    {
      fileName: params.video.name,
      mimeType: params.video.mimeType,
      folderPath: params.folderPath,
      instructorHint: params.instructorHint,
      driveFileId: params.video.id,
      webViewLink: params.video.webViewLink,
      durationLabel: params.video.videoMediaMetadata?.durationMillis
        ? formatDurationMillisSimple(params.video.videoMediaMetadata.durationMillis)
        : undefined,
    },
    params.onProgress,
    params.signal,
    params.onWarning
  );
}

function formatDurationMillisSimple(ms: string): string {
  const totalSec = Math.floor(Number(ms) / 1000);
  if (!Number.isFinite(totalSec) || totalSec <= 0) {return '';}
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
