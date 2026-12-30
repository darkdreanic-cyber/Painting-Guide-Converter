// The width and height of a picture, read from the first bytes of its file. Enough for
// the JPEGs and PNGs the app makes; anything else has no size here.

export interface PictureSize {
  width: number;
  height: number;
}

/** The size of a JPEG or PNG, or null if the bytes are neither or stop short. */
export function pictureSize(bytes: Uint8Array): PictureSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // PNG: the first chunk is always the header, with the size at fixed places.
  if (bytes.length >= 24 && view.getUint32(0) === 0x89_50_4e_47) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length < 4 || view.getUint16(0) !== 0xff_d8) {return null;}
  // JPEG: a run of segments; the one that starts a frame holds the size.
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) {return null;}
    const marker = bytes[at + 1];
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };}
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** The size of a picture given as base64. Only its start is decoded. */
export function pictureSizeOfBase64(data: string): PictureSize | null {
  // The size of a JPEG can sit after its embedded thumbnail and tables: a few hundred kilobytes covers any the app sends.
  return pictureSize(Buffer.from(data.slice(0, 400_000), 'base64'));
}
