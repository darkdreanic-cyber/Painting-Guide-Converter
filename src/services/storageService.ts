import type {
  DriveFileItem,
  SavedRootFolder,
} from '../types/paintingGuide';

const PICKED_VIDEOS_STORAGE_KEY = 'brushwork_codex_picked_videos_v1';
const ROOT_FOLDER_STORAGE_KEY = 'brushwork_codex_root_folder_v1';
const SCANNED_FOLDER_VIDEOS_KEY = 'brushwork_codex_scanned_folder_videos_v1';

function loadVideoList(key: string): Array<DriveFileItem> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {return [];}
    const parsed = JSON.parse(raw) as Array<DriveFileItem>;
    if (!Array.isArray(parsed)) {return [];}
    return parsed.filter(
      (item) =>
        item && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

function saveVideoList(
  key: string,
  videos: Array<DriveFileItem>,
  limit: number
): void {
  try {
    const sanitized: Array<DriveFileItem> = videos.slice(0, limit).map((v) => ({
      id: v.id,
      name: v.name,
      mimeType: v.mimeType,
      size: v.size,
      modifiedTime: v.modifiedTime,
      webViewLink: v.webViewLink,
      thumbnailLink: v.thumbnailLink,
      folderPath: v.folderPath,
      videoMediaMetadata: v.videoMediaMetadata,
      isAppAuthorized: v.isAppAuthorized,
    }));
    window.localStorage.setItem(key, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota issues for cached video lists
  }
}

export function loadPickedDriveVideos(): Array<DriveFileItem> {
  return loadVideoList(PICKED_VIDEOS_STORAGE_KEY);
}

export function savePickedDriveVideos(videos: Array<DriveFileItem>): void {
  saveVideoList(PICKED_VIDEOS_STORAGE_KEY, videos, 300);
}

export function loadRootPaintingFolder(): SavedRootFolder | null {
  try {
    const raw = window.localStorage.getItem(ROOT_FOLDER_STORAGE_KEY);
    if (!raw) {return null;}
    const parsed = JSON.parse(raw) as SavedRootFolder;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      parsed.id.trim().length > 0 &&
      typeof parsed.name === 'string'
    ) {
      return { id: parsed.id, name: parsed.name || 'Painting Folder' };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRootPaintingFolder(folder: SavedRootFolder | null): void {
  try {
    if (!folder) {
      window.localStorage.removeItem(ROOT_FOLDER_STORAGE_KEY);
      window.localStorage.removeItem(SCANNED_FOLDER_VIDEOS_KEY);
      return;
    }
    window.localStorage.setItem(
      ROOT_FOLDER_STORAGE_KEY,
      JSON.stringify({ id: folder.id, name: folder.name })
    );
  } catch {
    // Ignore storage issues
  }
}

export function loadScannedFolderVideos(): Array<DriveFileItem> {
  return loadVideoList(SCANNED_FOLDER_VIDEOS_KEY);
}

export function saveScannedFolderVideos(videos: Array<DriveFileItem>): void {
  saveVideoList(SCANNED_FOLDER_VIDEOS_KEY, videos, 500);
}
