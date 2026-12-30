// Keeping a guide's photos at full size in the painter's Google Drive. It is a choice,
// off unless switched on. With it on, a photo that has been copied to Drive is kept in the
// app's own cloud only as a small preview, so the library takes little room there, and a
// device that has only the preview fetches the full photo from Drive when it is looked at.
// The device a guide was made on always keeps its photos whole.
import { useEffect, useState } from 'react';
import { DRIVE_PREVIEW_CHARS } from '../library/guideLibrary';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { downloadDriveImageAsBlob, driveFetch } from './driveApi';

const SETTING = 'brushwork_codex_photos_in_drive';
export const PHOTO_FOLDER = 'Brushwork Codex photos';

/** Whether photos copied to Drive are kept in the cloud as previews only. */
export function photosInDrive(): boolean {
  try {
    return window.localStorage.getItem(SETTING) === '1';
  } catch {
    return false;
  }
}

export function setPhotosInDrive(on: boolean): void {
  try {
    window.localStorage.setItem(SETTING, on ? '1' : '0');
  } catch {
    // Private browsing: it lasts for this visit only, which is to say not at all.
  }
}

/** Working frames that are replaced before a guide is finished are never copied. */
const isKept = (image: FinishedModelImage) => !image.id.startsWith('alt_') && image.dataUrl.startsWith('data:image/');

/** How many photos across these guides are not in Drive yet. */
export function photosToCopy(guides: Array<PaintingGuide>): number {
  return guides.reduce((sum, guide) => sum + guide.finishedImages.filter((image) => isKept(image) && !image.driveFileId).length, 0);
}

/** The folder in Drive the photos go in, made if it is not there. Only files this app made are visible to it. */
export async function ensurePhotoFolder(accessToken: string): Promise<string> {
  const query = new URLSearchParams({
    q: `name = '${PHOTO_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id)',
    pageSize: '1',
  });
  const found = await driveFetch(`https://www.googleapis.com/drive/v3/files?${query.toString()}`, accessToken);
  if (!found.ok) {throw new Error(`Could not look for the photo folder in Google Drive (${found.status}).`);}
  const existing = ((await found.json()) as { files?: Array<{ id?: string }> }).files?.[0]?.id;
  if (existing) {return existing;}
  const made = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: PHOTO_FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
  });
  const id = made.ok ? ((await made.json()) as { id?: string }).id : undefined;
  if (!id) {throw new Error(`Could not make the photo folder in Google Drive (${made.status}).`);}
  return id;
}

/** Copies one photo to Drive and returns the id of the file made. */
async function uploadPhoto(accessToken: string, folderId: string, name: string, dataUrl: string, signal?: AbortSignal): Promise<string> {
  const photo = await (await fetch(dataUrl)).blob();
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify({ name, parents: [folderId] })], { type: 'application/json' }));
  body.append('file', photo);
  const res = await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', accessToken, { method: 'POST', body, signal });
  const id = res.ok ? ((await res.json()) as { id?: string }).id : undefined;
  if (!id) {throw new Error(`Google Drive did not take the photo (${res.status}).`);}
  return id;
}

const fileName = (guide: PaintingGuide, image: FinishedModelImage, index: number) =>
  `${guide.title.replaceAll(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 60) || 'Guide'} - ${String(index + 1).padStart(2, '0')} ${image.caption.split('|')[0].slice(0, 40)}.jpg`;

/**
 * The guide with each of its photos that was not in Drive copied there, and marked with
 * the file it now has. A photo that could not be copied is left as it was, to try again.
 */
export async function copyGuidePhotosToDrive(
  accessToken: string,
  folderId: string,
  guide: PaintingGuide,
  options: { signal?: AbortSignal; onPhoto?: () => void } = {}
): Promise<PaintingGuide> {
  const images: Array<FinishedModelImage> = [];
  for (const [index, image] of guide.finishedImages.entries()) {
    if (!isKept(image) || image.driveFileId || options.signal?.aborted) {
      images.push(image);
      continue;
    }
    images.push({ ...image, driveFileId: await uploadPhoto(accessToken, folderId, fileName(guide, image, index), image.dataUrl, options.signal) });
    options.onPhoto?.();
  }
  return { ...guide, finishedImages: images };
}

// --- Full-size photos on a device that has only the preview --------------------------

let token: string | null = null;
const listeners = new Set<() => void>();
const fetched = new Map<string, Promise<string | null>>();

/** Told who is connected to Drive, so photos kept there can be fetched. Null when no one is. */
export function setDrivePhotoToken(accessToken: string | null): void {
  if (token === accessToken) {return;}
  token = accessToken;
  for (const listener of listeners) {listener();}
}

/** True when all this device has of a photo is its preview, the full size being in Drive. */
const isPreview = (image: FinishedModelImage) => Boolean(image.driveFileId) && image.dataUrl.length <= DRIVE_PREVIEW_CHARS + 2000;

/**
 * The picture to show for a photo: the photo itself, or, where this device has only a
 * preview, the full photo from Drive once it has been fetched. Until then, and when Drive
 * is not connected, the preview.
 */
export function useFullPhoto(image: FinishedModelImage | undefined): string | undefined {
  const [full, setFull] = useState<{ id: string; url: string } | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const fileId = image && isPreview(image) ? image.driveFileId : undefined;
  const accessToken = token;
  useEffect(() => {
    if (!fileId || !accessToken) {return undefined;}
    let cancelled = false;
    let fetching = fetched.get(fileId);
    if (!fetching) {
      fetching = downloadDriveImageAsBlob(accessToken, fileId).then((blob) => URL.createObjectURL(blob), () => null);
      fetched.set(fileId, fetching);
    }
    void fetching.then((url) => {
      if (url && !cancelled) {setFull({ id: fileId, url });}
      // Not fetched: forgotten, so it is tried again another time.
      if (!url) {fetched.delete(fileId);}
    });
    return () => {
      cancelled = true;
    };
  }, [fileId, accessToken]);
  return full && full.id === fileId ? full.url : image?.dataUrl;
}
