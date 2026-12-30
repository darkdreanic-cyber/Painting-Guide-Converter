// Turns a video's speech into timed text with Whisper, running on this computer. Only
// the local model needs this: Gemini listens to the video itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface SpokenLine {
  seconds: number;
  text: string;
}

/** Where downloaded speech models are kept, beside the app. */
export const LOCAL_MODELS_DIR = path.resolve('.local-models');
const SPEECH_MODEL_FILE = 'ggml-large-v3-turbo-q5_0.bin';
const SPEECH_MODEL_URL = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${SPEECH_MODEL_FILE}`;
/** Anything much smaller than the real thing is a failed download. */
const SPEECH_MODEL_MIN_BYTES = 100 * 1024 * 1024;

/** Reads SubRip subtitles, the format both Whisper tools can write. */
export function parseSrt(srt: string): Array<SpokenLine> {
  const lines: Array<SpokenLine> = [];
  for (const block of srt.replaceAll('\r', '').split(/\n{2,}/)) {
    const rows = block.split('\n').filter((row) => row.trim());
    const timing = rows.findIndex((row) => row.includes('-->'));
    if (timing === -1) {continue;}
    const start = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(rows[timing]);
    const text = rows.slice(timing + 1).join(' ').replaceAll(/\s+/g, ' ').trim();
    // Whisper marks silence and music with tags such as [BLANK_AUDIO] or (music).
    if (!start || !text || /^[[(][^\])]*[\])]$/.test(text)) {continue;}
    lines.push({
      seconds: Number(start[1]) * 3600 + Number(start[2]) * 60 + Number(start[3]) + Number(`0.${start[4]}`),
      text,
    });
  }
  return lines;
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * The transcript as the model reads it: "[m:ss] what was said", one line for roughly
 * every 20 seconds of speech, trimmed evenly if it would not fit.
 */
export function transcriptText(lines: Array<SpokenLine>, maxChars: number): string {
  const blocks: Array<SpokenLine> = [];
  for (const line of lines) {
    const last = blocks.at(-1);
    if (last && line.seconds - last.seconds < 20 && last.text.length < 400) {
      last.text += ` ${line.text}`;
    } else {
      blocks.push({ ...line });
    }
  }
  const render = (keep: number) =>
    blocks
      .map((b) => `[${clock(b.seconds)}] ${keep >= 1 ? b.text : b.text.slice(0, Math.max(40, Math.floor(b.text.length * keep)))}`)
      .join('\n');
  const full = render(1);
  return full.length <= maxChars ? full : render(maxChars / full.length);
}

/**
 * Words Whisper is told to expect. Paint names are made-up words it has never heard,
 * and without a nudge it writes them as the nearest real ones. Whisper takes only a
 * short note, so these are the names most often said and most often misheard.
 */
const HOBBY_VOCABULARY =
  'A miniature painting tutorial using Citadel paints: Abaddon Black, Corax White, Wraithbone, Macragge Blue, Kantor Blue, ' +
  'Mephiston Red, Khorne Red, Averland Sunset, Caliban Green, Warpstone Glow, Rhinox Hide, Mournfang Brown, Balor Brown, Zandri Dust, ' +
  'Ushabti Bone, Bugman\'s Glow, Cadian Fleshtone, Leadbelcher, Retributor Armour, Runefang Steel, Eshin Grey, Dawnstone, ' +
  'Naggaroth Night, Xereus Purple, Nuln Oil, Agrax Earthshade, Reikland Fleshshade, Lahmian Medium.';
/** Whisper reads only the end of a long note, so what is particular to this video goes last and is kept short. */
const VIDEO_VOCABULARY_CHARS = 320;

/**
 * The note Whisper is given before it listens: the hobby's words, then this video's
 * own (its title, and names the library already uses), which are the likeliest to be said.
 */
export function whisperPrompt(aboutVideo = ''): string {
  const own = aboutVideo.replaceAll(/\s+/g, ' ').trim().slice(0, VIDEO_VOCABULARY_CHARS);
  return own ? `${HOBBY_VOCABULARY} This video: ${own}` : HOBBY_VOCABULARY;
}

type Transcriber =
  | { kind: 'whisper-cli'; command: string }
  | { kind: 'ffmpeg' };

let transcriber: Promise<Transcriber | null> | null = null;

async function runs(command: string, args: Array<string>): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, { timeout: 15_000 });
    return `${stdout}\n${stderr}`;
  } catch (error) {
    // Many tools print their help and exit non-zero; only a missing program counts as absent.
    if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') {return null;}
    const out = error as { stdout?: unknown; stderr?: unknown } | null;
    return `${String(out?.stdout ?? '')}\n${String(out?.stderr ?? '')}`;
  }
}

/** Which speech-to-text tool is installed: whisper.cpp's program, or an ffmpeg built with Whisper. */
export function findTranscriber(ffmpegPath = 'ffmpeg'): Promise<Transcriber | null> {
  transcriber ??= (async (): Promise<Transcriber | null> => {
    const program = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
    // The download unpacks into a folder of its own, so look one level down as well.
    const folders = await fs.promises
      .readdir(LOCAL_MODELS_DIR, { withFileTypes: true })
      .then((entries) => entries.flatMap((e) => (e.isDirectory() ? [path.join(LOCAL_MODELS_DIR, e.name)] : [])))
      .catch(() => []);
    const unpacked = [LOCAL_MODELS_DIR, ...folders].flatMap((folder) => {
      const file = path.join(folder, program);
      return fs.existsSync(file) ? [file] : [];
    });
    const candidates = [process.env.WHISPER_CLI, ...unpacked, 'whisper-cli'].filter(
      (c): c is string => Boolean(c)
    );
    for (const command of candidates) {
      if ((await runs(command, ['--help'])) !== null) {return { kind: 'whisper-cli', command };}
    }
    const filters = await runs(ffmpegPath, ['-hide_banner', '-filters']);
    return filters && /^\s*\S+\s+whisper\s/m.test(filters) ? { kind: 'ffmpeg' } : null;
  })();
  return transcriber;
}

/** For tests: look for the tools again. */
export function resetTranscriber(): void {
  transcriber = null;
}

/** The speech model's file, downloaded on first use (about 550 MB, once). */
async function speechModelPath(
  onProgress: ((message: string) => void) | undefined,
  signal: AbortSignal | undefined
): Promise<string> {
  const configured = process.env.WHISPER_MODEL;
  if (configured) {return path.resolve(configured);}
  const target = path.join(LOCAL_MODELS_DIR, SPEECH_MODEL_FILE);
  const existing = await fs.promises.stat(target).catch(() => null);
  if (existing && existing.size > SPEECH_MODEL_MIN_BYTES) {return target;}

  onProgress?.('Downloading the speech model (about 550 MB, first time only)...');
  await downloadFile(process.env.WHISPER_MODEL_URL || SPEECH_MODEL_URL, target, SPEECH_MODEL_MIN_BYTES, signal);
  return target;
}

/**
 * Downloads a file into place. It is written under another name first, so a download
 * that is cut short is never mistaken for the finished file.
 */
export async function downloadFile(
  url: string,
  target: string,
  minBytes: number,
  signal?: AbortSignal
): Promise<void> {
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) {throw new Error(`The speech model could not be downloaded (${res.status}).`);}
  const partial = `${target}.part`;
  try {
    await pipeline(Readable.from(res.body), fs.createWriteStream(partial), { signal });
    const size = (await fs.promises.stat(partial)).size;
    if (size < minBytes) {throw new Error('The speech model download was incomplete.');}
    await fs.promises.rename(partial, target);
  } catch (error) {
    await fs.promises.unlink(partial).catch(() => {});
    throw error;
  }
}

export interface TranscribeOptions {
  /** Names likely to be said in this video: its title, its folder, factions and models already in the library. */
  aboutVideo?: string;
  ffmpegPath?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

/**
 * What is said in the video, with times. Returns null when no speech-to-text tool is
 * installed, and throws when one is installed but fails.
 */
export async function transcribeVideo(
  videoPath: string,
  options: TranscribeOptions = {}
): Promise<Array<SpokenLine> | null> {
  const { ffmpegPath = 'ffmpeg', signal, onProgress } = options;
  const tool = await findTranscriber(ffmpegPath);
  if (!tool) {return null;}
  const model = await speechModelPath(onProgress, signal);
  const language = process.env.WHISPER_LANGUAGE || 'auto';
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'brushwork_speech_'));
  const timeout = 30 * 60_000;
  try {
    if (tool.kind === 'whisper-cli') {
      // whisper.cpp reads 16 kHz mono audio.
      const wav = path.join(workDir, 'speech.wav');
      await execFileAsync(
        ffmpegPath,
        ['-y', '-loglevel', 'error', '-i', videoPath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav],
        { timeout, signal }
      );
      await execFileAsync(
        tool.command,
        ['-m', model, '-f', wav, '-l', language, '--prompt', whisperPrompt(options.aboutVideo), '-osrt', '-of', path.join(workDir, 'speech'), '-np'],
        { timeout, signal, maxBuffer: 64 * 1024 * 1024 }
      );
    } else {
      // File names only, run from their own folders: a Windows path's colon would
      // otherwise need escaping inside ffmpeg's filter syntax.
      const linked = path.join(workDir, 'model.bin');
      await fs.promises.link(model, linked).catch(() => fs.promises.copyFile(model, linked));
      await execFileAsync(
        ffmpegPath,
        [
          '-y', '-loglevel', 'error', '-i', path.resolve(videoPath), '-vn',
          '-af', `whisper=model=model.bin:language=${language}:queue=20:destination=speech.srt:format=srt`,
          '-f', 'null', '-',
        ],
        { timeout, signal, cwd: workDir }
      );
    }
    return parseSrt(await fs.promises.readFile(path.join(workDir, 'speech.srt'), 'utf8'));
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
