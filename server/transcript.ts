// Turns a video's speech into timed text with Whisper, running on this computer. Only
// the local model needs this: Gemini listens to the video itself.
import fs from 'node:fs';
import { findWhisperServer, hearWithServer, stopWhisperServer } from './whisperServer.ts';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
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
// Names made of ordinary words (Abaddon Black, Dawnstone) are left out: Whisper spells those without help,
// and the note has room for few. The armies listed are the ones furthest from any real word.
const HOBBY_VOCABULARY =
  'A miniature painting tutorial using Citadel paints: Wraithbone, Kantor Blue, Averland Sunset, Warpstone Glow, Zandri Dust, ' +
  'Leadbelcher, Runefang Steel, Retributor Armour, Macragge Blue, Mephiston Red, Rhinox Hide, Mournfang Brown, Balor Brown, ' +
  'Ushabti Bone, Bugman\'s Glow, Cadian Fleshtone, Naggaroth Night, Xereus Purple, Nuln Oil, Agrax Earthshade, Reikland Fleshshade, ' +
  'Lahmian Medium. Armies: Tzeentch, Nurgle, Khorne, Slaanesh, Aeldari, Drukhari, T\'au, Tyranids, Necrons, Skaven, Seraphon.';
/** Changed with the list above, so that transcripts kept from an older list are made again. */
export const VOCABULARY_VERSION = 'v2';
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
  serverFailed = false;
  stopWhisperServer();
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
  if (!res.ok || !res.body) {throw new Error(`The speech model could not be downloaded (${res.status}). Check your connection and try again.`);}
  const partial = `${target}.part`;
  try {
    await pipeline(Readable.from(res.body), fs.createWriteStream(partial), { signal });
    const size = (await fs.promises.stat(partial)).size;
    if (size < minBytes) {throw new Error('The speech model did not finish downloading. Try again.');}
    await fs.promises.rename(partial, target);
  } catch (error) {
    await fs.promises.unlink(partial).catch(() => {});
    throw error;
  }
}

/** Where finished transcripts are kept, so making a video's guide again need not listen to it again. */
const transcriptCacheDir = () => process.env.BRUSHWORK_TRANSCRIPTS_DIR || path.join(LOCAL_MODELS_DIR, 'transcripts');
/** Kept transcripts are small; this many is years of use. */
const MOST_TRANSCRIPTS = 1000;

const cacheFile = (key: string) =>
  path.join(transcriptCacheDir(), `${createHash('sha1').update(key).digest('hex')}.json`);

async function readCachedTranscript(key: string | undefined): Promise<Array<SpokenLine> | null> {
  if (!key) {return null;}
  try {
    const lines: unknown = JSON.parse(await fs.promises.readFile(cacheFile(key), 'utf8'));
    return Array.isArray(lines) && lines.length > 0 ? (lines as Array<SpokenLine>) : null;
  } catch {
    return null;
  }
}

async function cacheTranscript(key: string | undefined, lines: Array<SpokenLine>): Promise<void> {
  if (!key || lines.length === 0) {return;}
  try {
    await fs.promises.mkdir(transcriptCacheDir(), { recursive: true });
    await fs.promises.writeFile(cacheFile(key), JSON.stringify(lines));
    // The oldest go once there are too many.
    const kept = await fs.promises.readdir(transcriptCacheDir());
    if (kept.length > MOST_TRANSCRIPTS) {
      const aged = await Promise.all(
        kept.map(async (name) => ({ name, at: (await fs.promises.stat(path.join(transcriptCacheDir(), name))).mtimeMs }))
      );
      aged.sort((a, b) => a.at - b.at);
      await Promise.all(
        aged.slice(0, kept.length - MOST_TRANSCRIPTS).map((old) => fs.promises.unlink(path.join(transcriptCacheDir(), old.name)))
      );
    }
  } catch {
    // Not kept: the next run listens again.
  }
}

/** Fewer lines than this is a stray caption or a chapter list, not what was said. */
const FEWEST_SUBTITLE_LINES = 5;

/**
 * The video's own subtitles, when it carries a text track of them. More accurate than
 * listening, and read in a moment. Null when there is none, or it cannot be read as text.
 */
export async function readEmbeddedSubtitles(
  videoPath: string,
  options: { ffmpegPath?: string; signal?: AbortSignal } = {}
): Promise<Array<SpokenLine> | null> {
  try {
    const { stdout } = await execFileAsync(
      options.ffmpegPath ?? 'ffmpeg',
      ['-loglevel', 'error', '-i', videoPath, '-map', '0:s:0', '-f', 'srt', '-'],
      { timeout: 120_000, maxBuffer: 32 * 1024 * 1024, signal: options.signal }
    );
    const lines = parseSrt(stdout.replaceAll(/<[^>]+>/g, ''));
    return lines.length >= FEWEST_SUBTITLE_LINES ? lines : null;
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    // No subtitle track, or one made of pictures: listen instead.
    return null;
  }
}

export interface TranscribeOptions {
  /** Names this video among kept transcripts: the same key gets the same transcript back without listening again. */
  cacheKey?: string;
  /** Names likely to be said in this video: its title, its folder, factions and models already in the library. */
  aboutVideo?: string;
  ffmpegPath?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

/**
 * What is said in the video, with times: a transcript kept from an earlier run, the
 * video's own subtitles, or failing those Whisper. Returns null when there are no
 * subtitles and no speech-to-text tool is installed, and throws when one is installed
 * but fails.
 */
export async function transcribeVideo(
  videoPath: string,
  options: TranscribeOptions = {}
): Promise<Array<SpokenLine> | null> {
  const { ffmpegPath = 'ffmpeg', signal, onProgress, cacheKey } = options;
  const kept = await readCachedTranscript(cacheKey);
  if (kept) {return kept;}
  const subtitles = await readEmbeddedSubtitles(videoPath, { ffmpegPath, signal });
  if (subtitles) {
    await cacheTranscript(cacheKey, subtitles);
    return subtitles;
  }
  const tool = await findTranscriber(ffmpegPath);
  if (!tool) {return null;}
  onProgress?.('Listening to what is said...');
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
    const heard = parseSrt(await fs.promises.readFile(path.join(workDir, 'speech.srt'), 'utf8'));
    await cacheTranscript(cacheKey, heard);
    return heard;
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Whisper writes what it takes for noise in brackets: "[BLANK_AUDIO]", "(music)". */
const tidy = (text: string) => text.replaceAll(/[[(][^\])]*[\])]/g, ' ').replaceAll(/\s+/g, ' ').trim();

/** Set when whisper-server would not start or answer: whisper-cli is used for the rest of this run. */
let serverFailed = false;

/** What the workbench listens for, to steer the reader towards those words. */
const COMMAND_PROMPT = 'Next step. Go back. Repeat. What paints? Watch this step. Set a timer for two minutes. Stop.';

/**
 * The words in a short clip of speech (a WAV file, 16 kHz mono): a command spoken at the
 * workbench. Null when no whisper.cpp program is installed; this does not use ffmpeg's
 * own Whisper, which cannot be asked for a clip at a time.
 */
export async function hearClip(wav: Buffer, options: { signal?: AbortSignal } = {}): Promise<string | null> {
  const tool = await findTranscriber();
  if (tool?.kind !== 'whisper-cli') {return null;}
  const model = await speechModelPath(undefined, options.signal);
  const language = process.env.WHISPER_LANGUAGE || 'en';

  // With whisper-server the model stays loaded between commands; without it, or if it fails, each clip loads it afresh.
  const server = serverFailed ? null : findWhisperServer(tool.command);
  if (server) {
    try {
      return tidy(await hearWithServer(server, model, wav, { language, prompt: COMMAND_PROMPT, signal: options.signal }));
    } catch (error) {
      if (options.signal?.aborted) {throw error;}
      console.warn('whisper-server could not be used; hearing commands with whisper-cli instead.', error instanceof Error ? error.message : error);
      serverFailed = true;
    }
  }

  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'brushwork_hear_'));
  try {
    const clip = path.join(workDir, 'clip.wav');
    await fs.promises.writeFile(clip, wav);
    await execFileAsync(
      tool.command,
      ['-m', model, '-f', clip, '-l', language, '--prompt', COMMAND_PROMPT, '-otxt', '-of', path.join(workDir, 'heard'), '-np', '-nt'],
      { timeout: 60_000, signal: options.signal, maxBuffer: 8 * 1024 * 1024 }
    );
    return tidy(await fs.promises.readFile(path.join(workDir, 'heard.txt'), 'utf8').catch(() => ''));
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Whether spoken commands can be heard on this computer. */
export async function canHearCommands(): Promise<boolean> {
  return (await findTranscriber())?.kind === 'whisper-cli';
}
