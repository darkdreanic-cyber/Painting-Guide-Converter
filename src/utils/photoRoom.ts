// How much room a library's photos take: on this device, and in the app's own cloud,
// where each photo is a document and the free plan allows 1 GiB in all.
import type { PaintingGuide } from '../types/paintingGuide.ts';

/** What the cloud takes of a guide's photos: as cloudForm.ts cuts them down. */
const MOST_CLOUD_PHOTOS = 30;
const MOST_CLOUD_PHOTO_CHARS = 450_000;
/** What a photo is stored as when it had to be made smaller for the cloud: about this, by how photos are shrunk to fit. */
const SHRUNK_CHARS = 400_000;
/** The free plan's room for everything stored in Firestore. */
export const CLOUD_ROOM_BYTES = 1024 ** 3;

export interface PhotoRoom {
  photos: number;
  /** As held on this device: the pictures themselves. */
  deviceBytes: number;
  /** About what they take in the app's cloud, where a picture is kept as text. */
  cloudBytes: number;
}

/** A picture's own size from its data: address, which writes three bytes as four characters. */
const pictureBytes = (dataUrl: string) => Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

/**
 * The room the photos of these guides take. The cloud's figure is an estimate: it counts
 * what this device would send, and cannot see documents left behind by guides deleted
 * while the cloud was refusing.
 */
export function photoRoom(guides: Array<Pick<PaintingGuide, 'finishedImages'>>): PhotoRoom {
  let [photos, deviceBytes, cloudBytes] = [0, 0, 0];
  for (const guide of guides) {
    for (const [i, image] of guide.finishedImages.entries()) {
      photos += 1;
      deviceBytes += pictureBytes(image.dataUrl);
      if (i < MOST_CLOUD_PHOTOS) {cloudBytes += image.dataUrl.length > MOST_CLOUD_PHOTO_CHARS ? SHRUNK_CHARS : image.dataUrl.length;}
    }
  }
  return { photos, deviceBytes, cloudBytes };
}
