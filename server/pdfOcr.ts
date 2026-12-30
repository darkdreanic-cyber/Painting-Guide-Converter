// Reads the text off a picture of a page (OCR), for scanned PDFs that carry no text of
// their own. Done on this computer with Tesseract, which comes with the app: nothing is
// installed separately and nothing is sent anywhere.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export interface PageReading {
  text: string;
  /** How sure the reader is of what it read, 0 to 100. */
  confidence: number;
}

export interface PageReader {
  /** The text on a picture given as base64 JPEG or PNG. */
  read(imageBase64: string): Promise<PageReading>;
  close(): Promise<void>;
}

/** Pictures read at once. Each reader takes a few hundred megabytes while it works. */
const READERS = 2;

/** Lines of stray marks, which a reader makes of rules, borders and photos. */
const isNoise = (line: string) => {
  const letters = line.replaceAll(/[^a-z0-9]/gi, '').length;
  // No word of three letters, or more marks than letters.
  return !/[a-z0-9]{3}/i.test(line) || letters / line.replaceAll(/\s/g, '').length < 0.5;
};

/** What was read, without the lines that are only marks. */
export function tidyReading(text: string): string {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !isNoise(line))
    .join('\n');
}

/**
 * Starts the page reader. Null when it cannot be started (its files are missing, say):
 * the caller carries on from the pictures alone.
 */
export async function startPageReader(): Promise<PageReader | null> {
  let cache: string | undefined;
  try {
    const { createScheduler, createWorker } = await import('tesseract.js');
    // The language's data comes with the app, so nothing is downloaded.
    const data = path.dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json'));
    cache = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'brushwork_ocr_'));
    const scheduler = createScheduler();
    for (let i = 0; i < READERS; i += 1) {
      scheduler.addWorker(
        await createWorker('eng', 1, { langPath: path.join(data, '4.0.0_best_int'), gzip: true, cachePath: cache })
      );
    }
    const kept = cache;
    return {
      read: async (imageBase64) => {
        const { data: found } = await scheduler.addJob('recognize', Buffer.from(imageBase64, 'base64'));
        return { text: tidyReading(found.text), confidence: found.confidence };
      },
      close: async () => {
        await scheduler.terminate().catch(() => {});
        await fs.promises.rm(kept, { recursive: true, force: true }).catch(() => {});
      },
    };
  } catch (error) {
    console.warn('The page reader (OCR) could not be started:', error instanceof Error ? error.message : error);
    if (cache) {await fs.promises.rm(cache, { recursive: true, force: true }).catch(() => {});}
    return null;
  }
}
