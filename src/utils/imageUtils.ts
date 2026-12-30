export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Could not initialize image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not decode image "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

export async function compressBlobToDataUrl(
  blob: Blob,
  maxDimension = 960,
  quality = 0.82
): Promise<string> {
  const file = new File([blob], 'drive-image.jpg', {
    type: blob.type || 'image/jpeg',
  });
  return compressImageFileToDataUrl(file, maxDimension, quality);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

/**
 * Re-encodes a data-URL image smaller and smaller until it fits in `maxChars`
 * (Firestore caps a document at about 1 MB). Returns null only if the image
 * cannot be decoded or will not fit even as a small thumbnail.
 */
export async function shrinkDataUrlToFit(
  dataUrl: string,
  maxChars: number
): Promise<string | null> {
  if (dataUrl.length <= maxChars) {return dataUrl;}
  if (!dataUrl.startsWith('data:image/')) {return null;}
  let img: HTMLImageElement;
  try {
    img = await loadImage(dataUrl);
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {return null;}
  const longest = Math.max(img.naturalWidth, img.naturalHeight) || 1;
  for (const [maxDimension, quality] of [
    [960, 0.72],
    [800, 0.68],
    [640, 0.64],
    [480, 0.6],
    [320, 0.55],
  ] as const) {
    const scale = Math.min(1, maxDimension / longest);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const candidate = canvas.toDataURL('image/jpeg', quality);
    if (candidate.length <= maxChars) {return candidate;}
  }
  return null;
}
