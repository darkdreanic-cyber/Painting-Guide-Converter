// Keeping a guide's photos at full size in the painter's Google Drive. It is a choice,
// off unless switched on. With it on, a photo that has been copied to Drive is kept in the
// app's own cloud only as a small preview, so the library takes little room there, and a
// device that has only the preview fetches the full photo from Drive when it is looked at.
// The device a guide was made on always keeps its photos whole.
import { useEffect, useState } from 'react';
import { DRIVE_PREVIEW_CHARS } from '../library/guideLibrary';
import type { FinishedModelImage, PaintingGuide } from '../types/paintingGuide';
import { generateId } from '../utils/guideDb';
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

/** The part of a photo's file name that says which guide it is of. */
const titlePart = (guide: Pick<PaintingGuide, 'title'>) => guide.title.replaceAll(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 60) || 'Guide';

const fileName = (guide: PaintingGuide, image: FinishedModelImage, index: number) =>
  `${titlePart(guide)} - ${String(index + 1).padStart(2, '0')} ${image.caption.split('|')[0].slice(0, 40)}.jpg`;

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

// --- Putting photos back into guides that have lost them ------------------------------

/** A photo file in the Drive folder. */
export interface DrivePhotoFile {
  id: string;
  name: string;
  /** When Drive was given it, ISO. */
  createdTime: string;
}

/** Every photo in the Drive folder. Empty when there is no folder. */
export async function listDrivePhotos(accessToken: string, signal?: AbortSignal): Promise<Array<DrivePhotoFile>> {
  const folderQuery = new URLSearchParams({
    q: `name = '${PHOTO_FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id)',
    pageSize: '10',
  });
  const found = await driveFetch(`https://www.googleapis.com/drive/v3/files?${folderQuery.toString()}`, accessToken, { signal });
  if (!found.ok) {throw new Error(`Could not look for the photo folder in Google Drive (${found.status}).`);}
  const folders = ((await found.json()) as { files?: Array<{ id?: string }> }).files ?? [];
  const files: Array<DrivePhotoFile> = [];
  for (const folder of folders) {
    let pageToken: string | undefined;
    do {
      const query = new URLSearchParams({
        q: `'${folder.id ?? ''}' in parents and trashed = false`,
        fields: 'nextPageToken, files(id, name, createdTime)',
        pageSize: '1000',
        ...(pageToken ? { pageToken } : null),
      });
      const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${query.toString()}`, accessToken, { signal });
      if (!res.ok) {throw new Error(`Could not list the photos in Google Drive (${res.status}).`);}
      const page = (await res.json()) as { nextPageToken?: string; files?: Array<Partial<DrivePhotoFile>> };
      for (const file of page.files ?? []) {
        if (file.id && file.name) {files.push({ id: file.id, name: file.name, createdTime: file.createdTime ?? '' });}
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
  }
  return files;
}

/** The titles, as written in file names, that more than one guide of the library has. */
function sharedTitles(library: Array<PaintingGuide>): Set<string> {
  const shared = new Set<string>();
  const seen = new Set<string>();
  for (const guide of library) {
    const title = titlePart(guide);
    if (seen.has(title)) {shared.add(title);}
    seen.add(title);
  }
  return shared;
}

/**
 * How many of these guides share a title with another guide in the library. Their photos
 * in Drive cannot be told apart by name, so they are passed over, and this says how many.
 */
export function guidesSharingTitle(guides: Array<PaintingGuide>, library: Array<PaintingGuide> = guides): number {
  const shared = sharedTitles(library);
  return guides.filter((guide) => shared.has(titlePart(guide))).length;
}

/** A sheet of step photos, by what its file is called. */
const isSheet = (file: { caption: string }) => file.caption === 'Step photos';

export interface DrivePhotosForGuide {
  guide: PaintingGuide;
  /** Photos of the finished model and photos the owner added, in the order they had. */
  photos: Array<DrivePhotoFile & { caption: string }>;
  /** Sheets of step photos in Drive. Not put back: which step is in which cell is not in the file. */
  sheets: number;
}

/**
 * Which files in the Drive folder are photos these guides no longer hold. A file is a
 * guide's when its name begins with the guide's title as it was written there, and Drive
 * was given it after the guide was made (the folder also holds the photos of guides since
 * deleted and made again under the same title). A title two guides of the `library` share
 * is left alone, whether or not both have lost photos: there is no telling whose a photo is.
 */
export function drivePhotosToPutBack(guides: Array<PaintingGuide>, files: Array<DrivePhotoFile>, library: Array<PaintingGuide> = guides): Array<DrivePhotosForGuide> {
  const shared = sharedTitles(library);
  return guides.flatMap((guide) => {
    const title = titlePart(guide);
    if (shared.has(title)) {return [];}
    const held = new Set(guide.finishedImages.flatMap((image) => (image.driveFileId ? [image.driveFileId] : [])));
    // A minute's grace: the guide's own time and Drive's are from different clocks.
    const madeAt = (Date.parse(guide.createdAt) || 0) - 60_000;
    // The same name twice is the same photo copied twice: the later is kept.
    const byName = new Map<string, DrivePhotoFile & { caption: string; order: number }>();
    for (const file of files) {
      if (!file.name.startsWith(`${title} - `) || held.has(file.id)) {continue;}
      const [, order, caption] = /^(\d{2,}) (.*)\.jpg$/i.exec(file.name.slice(title.length + 3)) ?? [];
      if (order === undefined || (Date.parse(file.createdTime) || 0) < madeAt) {continue;}
      const before = byName.get(file.name);
      if (!before || before.createdTime < file.createdTime) {byName.set(file.name, { ...file, caption: caption.trim(), order: Number(order) });}
    }
    const mine = [...byName.values()].sort((a, b) => a.order - b.order);
    const photos = mine.filter((file) => !isSheet(file)).map(({ order: _order, ...file }) => file);
    const sheets = mine.filter(isSheet).length;
    return photos.length > 0 || sheets > 0 ? [{ guide, photos, sheets }] : [];
  });
}

const asDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The photo could not be read.'));
    reader.readAsDataURL(blob);
  });

/**
 * The guide with these photos from Drive added to it, each marked with the file it came
 * from. Nothing the guide has is replaced. A photo that could not be fetched is left out.
 */
export async function putBackDrivePhotos(
  accessToken: string,
  found: DrivePhotosForGuide,
  options: { signal?: AbortSignal; onPhoto?: () => void } = {}
): Promise<PaintingGuide> {
  const added: Array<FinishedModelImage> = [];
  for (const file of found.photos) {
    if (options.signal?.aborted) {break;}
    const blob = await downloadDriveImageAsBlob(accessToken, file.id);
    const dataUrl = await asDataUrl(blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/jpeg' }));
    added.push({ id: generateId('frame'), dataUrl, caption: file.caption || 'Finished model', source: 'drive', driveFileId: file.id });
    options.onPhoto?.();
  }
  return { ...found.guide, finishedImages: [...found.guide.finishedImages, ...added] };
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
