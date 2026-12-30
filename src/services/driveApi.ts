import type {
  DriveFileItem,
  PaintingGuide,
  PaintingGuideDatabase,
} from '../types/paintingGuide';
import {
  DRIVE_DATABASE_FILENAME,
  exportGuideToMarkdown,
} from '../utils/guideDb';
import { parseDatabaseJson } from '../utils/parseDatabase';
import { describeDriveVideoRefusal, parseGoogleApiError } from './googleApiError';

interface DriveFileListResponse {
  files?: Array<DriveFileItem>;
  nextPageToken?: string;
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

  const { db } = parseDatabaseJson(await res.text());
  return { db: { ...db, driveSyncFileId: file.id }, fileId: file.id };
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

export async function downloadDriveVideo(
  accessToken: string,
  fileId: string
): Promise<Blob> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    accessToken
  );
  if (res.status === 403) {
    const detail = await parseGoogleApiError(res);
    throw new DrivePermissionError(describeDriveVideoRefusal(detail), detail.reason);
  }
  if (!res.ok) {
    throw new Error(`Could not download video from Google Drive (${res.status}).`);
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error('The selected Google Drive video file is empty.');
  }
  return blob;
}
