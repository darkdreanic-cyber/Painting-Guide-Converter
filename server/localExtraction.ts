// Makes a guide with a model running on this computer (through Ollama) instead of Gemini.
// A local model cannot watch a video, so it is given what a viewer would get from one:
// still frames at regular intervals, and a transcript of what is said.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  GUIDE_EXTRACTION_SCHEMA,
  SYSTEM_INSTRUCTION,
} from '../src/services/guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import type { AnalysisCallbacks, CapturedStills } from '../src/services/geminiExtraction.ts';
import {
  LOCATE_INSTRUCTION,
  PHOTO_VERDICT_SCHEMA,
  readPhotoVerdict,
} from '../src/services/photoGemini.ts';
import type { LocatedModel, PhotoInput, PhotoVerdict } from '../src/services/photoGemini.ts';
import type { PaintingGuide } from '../src/types/paintingGuide.ts';
import { withMaker } from '../src/utils/guideMaker.ts';
import { askLocalModel, countPromptTokens, defaultContextFor, runsOnGraphicsCard } from './localModel.ts';
import type { LocalMessage, LocalModel } from './localModel.ts';
import { transcribeVideo, transcriptText } from './transcript.ts';
import { getVideoDurationSeconds } from './videoFrames.ts';

const execFileAsync = promisify(execFile);

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const numberFromEnv = (name: string, fallback: number, min: number, max: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
};

/**
 * Frame widths, best first. The larger is used when the wanted number of frames fits
 * the model at that size; otherwise the smaller, which still reads on-screen text.
 */
const FRAME_WIDTHS = [640, 448];
const ANSWER_TOKENS = 6000;
/** Room kept for the instructions and the request's own wrapping. */
const OVERHEAD_TOKENS = 2000;
/** The transcript is the main source, so it is given room before the frames: up to this much. */
const TRANSCRIPT_TOKENS = 8000;
const CHARS_PER_TOKEN = 3.5;
const FRAMES_AT_ONCE = 6;
const FEWEST_FRAMES = 8;

export interface VideoFrame {
  seconds: number;
  /** Base64 JPEG. */
  data: string;
}

/** The moments to look at: the middle of each of `count` equal stretches of the video. */
export function frameTimes(durationSeconds: number, count: number): Array<number> {
  return Array.from({ length: count }, (_, i) => ((i + 0.5) * durationSeconds) / count);
}

/** One frame for about every 12 seconds: at least 16, and no more than the model can take in. */
export function frameCountFor(durationSeconds: number, limit: number): number {
  return Math.min(limit, Math.max(16, Math.round(durationSeconds / 12)));
}

/** Grabs small stills spread evenly through the video. Moments that cannot be read are left out. */
export async function sampleFrames(
  videoPath: string,
  times: Array<number>,
  options: { ffmpegPath?: string; signal?: AbortSignal; width?: number } = {}
): Promise<Array<VideoFrame>> {
  const { ffmpegPath = 'ffmpeg', signal, width = FRAME_WIDTHS[0] } = options;
  const frames: Array<VideoFrame | null> = Array.from({ length: times.length }, () => null);
  let next = 0;
  const worker = async () => {
    while (next < times.length) {
      const index = next;
      next += 1;
      try {
        const { stdout } = await execFileAsync(
          ffmpegPath,
          [
            '-loglevel', 'error',
            '-ss', times[index].toFixed(2),
            '-i', videoPath,
            '-frames:v', '1',
            '-vf', `scale='min(${width},iw)':-2`,
            '-q:v', '5',
            '-f', 'image2pipe', '-c:v', 'mjpeg', '-',
          ],
          { encoding: 'buffer', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, signal }
        );
        if (stdout.length > 0) {frames[index] = { seconds: times[index], data: stdout.toString('base64') };}
      } catch (error) {
        if (signal?.aborted) {throw error;}
        // A moment past the end, or a damaged stretch: the other frames still count.
      }
    }
  };
  await Promise.all(Array.from({ length: FRAMES_AT_ONCE }, worker));
  return frames.filter((frame): frame is VideoFrame => frame !== null);
}

/** What one frame costs each model at each width, measured once and remembered. */
const frameCosts = new Map<string, number>();

/** For tests: forget measured frame costs. */
export function resetFrameCosts(): void {
  frameCosts.clear();
}

export interface FramePlan {
  width: number;
  count: number;
  /** Tokens the frames will take in all. */
  tokens: number;
}

/**
 * How many frames to show, and how large: the wanted number at the larger size if the
 * model has room, else at the smaller size, else as many small ones as fit.
 */
export function planFrames(
  wanted: number,
  budgetTokens: number,
  costs: Array<{ width: number; tokensPerFrame: number }>
): FramePlan {
  const fits = costs.find((c) => wanted * c.tokensPerFrame <= budgetTokens);
  if (fits) {return { width: fits.width, count: wanted, tokens: wanted * fits.tokensPerFrame };}
  const smallest = costs.at(-1) ?? { width: FRAME_WIDTHS[0], tokensPerFrame: 1100 };
  const count = Math.max(FEWEST_FRAMES, Math.min(wanted, Math.floor(budgetTokens / smallest.tokensPerFrame)));
  return { width: smallest.width, count, tokens: count * smallest.tokensPerFrame };
}

/** Gemini's brief, reworded for a model that is handed frames and a transcript. */
export function localSystemInstruction(hasTranscript: boolean): string {
  const watch = 'Watch and listen to the whole tutorial, start to finish, and write the painting guide a hobbyist could follow at the workbench without rewatching it.';
  const given = hasTranscript
    ? 'You cannot play the video. Instead you are given still frames taken at regular intervals, each labelled with its time in the video, followed by a transcript of everything said, with times. The transcript is the main source for what was done and in what order; the frames show the model, the colours, and any paint names or labels on screen. A transcript mishears names: correct a paint or model name when a frame or your knowledge of the hobby shows what was meant.'
    : 'You cannot play the video and there is no transcript of what is said. You are given only still frames taken at regular intervals, each labelled with its time in the video. Work out the steps from what the frames show: on-screen text, paint pots, and how the model changes from frame to frame. Leave out anything the frames do not show.';
  if (!SYSTEM_INSTRUCTION.includes(watch)) {
    throw new Error('The extraction brief has changed; update the local model brief to match.');
  }
  return SYSTEM_INSTRUCTION.replace(
    watch,
    `${given}\nWrite the painting guide a hobbyist could follow at the workbench without rewatching the video.\nEvery timestamp you give must be one of the times you were shown. For the finished model photos, give the times of frames in which you can see the finished model.`
  );
}

export interface LocalExtractionOptions extends AnalysisCallbacks {
  model: LocalModel;
  filePath: string;
  source: GuideSourceParams;
  /** Why the local model is being used, for the note on the job. */
  because: string;
  captureStills: (showcaseList: unknown) => Promise<CapturedStills>;
  baseUrl?: string;
  ffmpegPath?: string;
  /** Replaceable for tests. */
  transcribe?: typeof transcribeVideo;
}

/** Reads a video with the local model and returns the guide. */
export async function extractGuideWithLocalModel(options: LocalExtractionOptions): Promise<PaintingGuide> {
  const {
    model, filePath, source, because, captureStills, baseUrl, ffmpegPath,
    onProgress, onWarning, signal, transcribe = transcribeVideo,
  } = options;
  const contextLimit = numberFromEnv('LOCAL_MODEL_CONTEXT', defaultContextFor(model), 8192, 262_144);
  const frameLimit = numberFromEnv('LOCAL_MODEL_FRAMES', 48, 8, 240);

  onProgress?.(`${because} Reading the video on this computer with ${model.name}...`.trim(), 'extract');
  const duration = await getVideoDurationSeconds(filePath, ffmpegPath);
  if (!duration) {throw new Error('This video could not be read on this computer. Is ffmpeg installed?');}

  // What one frame costs this model at each size, asked of the model itself the first time.
  const measureFrame = async (width: number) => {
    const key = `${model.name}@${width}`;
    const known = frameCosts.get(key);
    if (known) {return { width, tokensPerFrame: known };}
    const [probe] = await sampleFrames(filePath, [duration / 2], { ffmpegPath, signal, width });
    const measured = probe
      ? await countPromptTokens({ baseUrl, model, signal, messages: [{ role: 'user', content: 'Frame.', images: [probe.data] }] })
      : null;
    // Unmeasured: assume the dearest kind of model, so the request still fits.
    const tokensPerFrame = measured ?? Math.round((width * width * 9) / 16 / 200);
    if (measured) {frameCosts.set(key, measured);}
    return { width, tokensPerFrame };
  };

  // Speech and the measuring are worked out side by side; neither needs the other.
  const [costs, spoken] = await Promise.all([
    (async () => {
      const list = [];
      for (const width of FRAME_WIDTHS) {list.push(await measureFrame(width));}
      return list;
    })(),
    transcribe(filePath, {
      ffmpegPath,
      signal,
      onProgress: (message) => onProgress?.(message, 'extract'),
    }).catch((error: unknown) => {
      if (signal?.aborted) {throw error;}
      console.warn(`Transcribing failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }),
  ]);
  const hasTranscript = Boolean(spoken && spoken.length > 0);
  const systemInstruction = localSystemInstruction(hasTranscript);
  const fixedTokens = ANSWER_TOKENS + OVERHEAD_TOKENS + Math.ceil(systemInstruction.length / CHARS_PER_TOKEN);
  const transcript = hasTranscript
    ? transcriptText(spoken ?? [], Math.min(TRANSCRIPT_TOKENS, (contextLimit - fixedTokens) / 3) * CHARS_PER_TOKEN)
    : '';
  const transcriptTokens = Math.ceil(transcript.length / CHARS_PER_TOKEN);
  const plan = planFrames(
    frameCountFor(duration, frameLimit),
    contextLimit - fixedTokens - transcriptTokens,
    costs
  );
  const frames = await sampleFrames(filePath, frameTimes(duration, plan.count), { ffmpegPath, signal, width: plan.width });
  if (frames.length === 0) {throw new Error('No frames could be read from this video.');}
  const contextTokens = Math.min(
    contextLimit,
    Math.max(8192, Math.ceil((plan.tokens + transcriptTokens + fixedTokens) / 1024) * 1024)
  );

  const messages: Array<LocalMessage> = [
    { role: 'system', content: systemInstruction },
    // One message per frame, so each picture sits right beside its own time.
    ...frames.map((frame, i): LocalMessage => ({
      role: 'user',
      content: `Frame ${i + 1} of ${frames.length}, at ${clock(frame.seconds)}.`,
      images: [frame.data],
    })),
    {
      role: 'user',
      content: [
        `The video is ${clock(duration)} long.`,
        hasTranscript ? `Transcript:\n${transcript}` : 'There is no transcript.',
        buildContextPrompt(source),
      ].join('\n\n'),
    },
  ];

  onProgress?.(`Writing the guide on this computer with ${model.name}...`, 'extract');
  let lastReported = 0;
  const rawJson = await askLocalModel({
    baseUrl,
    model,
    messages,
    schema: GUIDE_EXTRACTION_SCHEMA,
    contextTokens,
    answerTokens: ANSWER_TOKENS,
    signal,
    onWriting: (characters) => {
      // Enough to show it is alive, without a message per word.
      if (characters - lastReported >= 600) {
        lastReported = characters;
        onProgress?.(`Writing the guide on this computer with ${model.name}... ${Math.round(characters / 6)} words so far`, 'extract');
      }
    },
  });

  let showcase: unknown;
  try {
    showcase = (JSON.parse(rawJson) as GeneratedGuideJson).finishedModelShowcase;
  } catch {
    throw new Error('The local model’s answer was cut short or malformed. Try again, or use a larger model.');
  }
  onProgress?.('Capturing finished model frames...', 'photos');
  const stills = await captureStills(showcase);
  if (stills.problem) {onWarning?.(stills.problem);}
  if ((await runsOnGraphicsCard(model, baseUrl)) === false) {
    onWarning?.(
      `${model.name} did not fit in the graphics card’s memory, so it ran slowly. Use a smaller model, or lower LOCAL_MODEL_CONTEXT in .env.`
    );
  }
  onWarning?.(
    `${because} Made on this computer with ${model.name}${hasTranscript ? '' : ', from pictures only (no speech-to-text tool is installed)'}. A local model sees only some frames, so check the paints and steps carefully.`.trim()
  );
  return withMaker(buildGuideFromModelJson(rawJson, source, stills.images), 'local');
}

/** Smallest share of the picture a miniature's box may cover before it is taken as a mistake. */
const MIN_BOX_SHARE = 0.015;
/** Local models box less precisely than Gemini, so each side is given this much room (of 1000). */
const BOX_MARGIN = 40;

/** Keeps a local model's box only if it makes sense, and gives it some room. */
export function forgivingBox(box: Array<number> | null): Array<number> | null {
  if (!box || box.some((n) => !Number.isFinite(n))) {return null;}
  const [top, left, bottom, right] = box.map((n) => Math.min(1000, Math.max(0, n)));
  if (bottom <= top || right <= left) {return null;}
  if (((bottom - top) * (right - left)) / 1_000_000 < MIN_BOX_SHARE) {return null;}
  return [
    Math.max(0, top - BOX_MARGIN),
    Math.max(0, left - BOX_MARGIN),
    Math.min(1000, bottom + BOX_MARGIN),
    Math.min(1000, right + BOX_MARGIN),
  ];
}

/**
 * The local model's version of photo clean-up's question: where is the miniature, and
 * how good a reference photo is this? One photo per request, which local models handle
 * far better than a stack of them.
 */
export async function locateModelsLocally(options: {
  model: LocalModel;
  photos: Array<PhotoInput>;
  subject: string;
  baseUrl?: string;
  signal?: AbortSignal;
}): Promise<Array<LocatedModel>> {
  const { model, photos, subject, baseUrl, signal } = options;
  const results: Array<LocatedModel> = [];
  for (const photo of photos) {
    let verdict: LocatedModel;
    try {
      const answer = await askLocalModel({
        baseUrl,
        model,
        messages: [
          { role: 'system', content: LOCATE_INSTRUCTION },
          { role: 'user', content: `This image should show: ${subject}.`, images: [photo.data] },
        ],
        schema: PHOTO_VERDICT_SCHEMA,
        contextTokens: 4096,
        answerTokens: 300,
        signal,
      });
      verdict = readPhotoVerdict(JSON.parse(answer) as PhotoVerdict);
    } catch (error) {
      if (signal?.aborted) {throw error;}
      // One unreadable answer leaves that photo as it is, not the whole set.
      verdict = readPhotoVerdict(null);
    }
    // Local models are freer with "usable" than with the score, so a score that says
    // "not usable" (0-2) is believed over the flag.
    const usable = verdict.usable && verdict.score > 2;
    results.push({ ...verdict, usable, score: usable ? verdict.score : 0, box: forgivingBox(verdict.box) });
  }
  return results;
}
