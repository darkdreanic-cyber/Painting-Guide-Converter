// A lighter way to use Gemini: instead of the whole video it is sent a transcript made
// on this computer and a few dozen frames. That is a small fraction of the data, so it
// is far less likely to hit a per-minute limit or an overloaded model, and Gemini still
// does the reading. It sees less than it would watching the video.
import { SECOND_LOOK_COME_BACKS, SECOND_PASS_PROGRESS, SECOND_PASS_SCHEMA, SECOND_PASS_SYSTEM, SECOND_PASS_TIMES_SHOWN, withSecondPass } from '../src/services/secondPass.ts';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  describeGeminiError,
  GUIDE_EXTRACTION_SCHEMA,
} from '../src/services/guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import type { AnalysisCallbacks, CapturedStills } from '../src/services/geminiExtraction.ts';
import { askFirstAvailable, extractionModels, standInNote, unavailableNote } from '../src/services/geminiModels.ts';
import { HeldWork, isResumableFailure } from '../src/services/heldWork.ts';
import { parseRateLimit, SDK_RETRY_CODES, waitMessage, withRateLimitRetry, rateLimitGate } from '../src/services/geminiRetry.ts';
import { CAREFUL, QUICK, withTuning } from '../src/services/geminiTuning.ts';
import type { GenerationTuning } from '../src/services/geminiTuning.ts';
import type { PaintingGuide } from '../src/types/paintingGuide.ts';
import { withMaker } from '../src/utils/guideMaker.ts';
import { frameTimes, howGiven, localSystemInstruction, videoVocabulary } from './localExtraction.ts';
import { transcribeVideo, transcriptText, VOCABULARY_VERSION } from './transcript.ts';
import { getVideoDurationSeconds, sampleFrames } from './videoFrames.ts';

type FramesInput = { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string };

interface FramesRequest extends GenerationTuning {
  model: string;
  system_instruction: string;
  input: Array<FramesInput>;
  response_format: { type: 'text'; mime_type: 'application/json'; schema: object };
  store: false;
}

/** The part of the Gemini client this needs. */
export interface FramesGeminiClient {
  interactions: {
    create: (
      request: FramesRequest,
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{ output_text?: string }>;
  };
}

/** Thrown when there is nothing said to send: frames alone are not worth a request. */
export class NoTranscriptError extends Error {
  constructor() {
    super('This video has no subtitles and no speech-to-text tool is installed, so Gemini cannot be sent a transcript.');
    this.name = 'NoTranscriptError';
  }
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/**
 * How many frames Gemini is sent. One for about every ten seconds of a short video; a
 * long one keeps at least one for every half minute, where it used to stop at sixty
 * however long it ran, and an hour and a half was seen once every minute and a half.
 */
export function framesToSend(durationSeconds: number): number {
  const close = Math.min(60, Math.round(durationSeconds / 10));
  return Math.min(MOST_FRAMES, Math.max(24, close, Math.round(durationSeconds / 30)));
}
/** Two hours at one every half minute. Each frame costs Gemini a few hundred tokens. */
const MOST_FRAMES = 240;

/**
 * The most transcript sent, in characters: about three hours of steady talk, and a small
 * part of what Gemini can read. It was 60,000, which a tutorial of an hour and a quarter
 * passes; past it every stretch of the transcript lost its end, without a word.
 */
export const TRANSCRIPT_CHARS = 300_000;

/** Said when even that is not enough, and each stretch of what was said has been cut short. */
export const TRANSCRIPT_TRIMMED =
  'This video’s transcript was too long to send whole, so the end of each stretch of speech was left out. Check the steps against the video.';

export interface FramesExtractionOptions extends AnalysisCallbacks {
  ai: FramesGeminiClient;
  model: string;
  onModelReplaced: (model: string) => void;
  whereToFixKey: string;
  /** Who stands in when `model` cannot answer, and who makes the second look, when the owner has said. */
  standIns?: Array<string>;
  secondLookModel?: string;
  /** What the button where models are chosen is called. */
  modelsChosenUnder?: string;
  /** Names this video across attempts, so a retry carries on from what Gemini has already answered. */
  resumeKey?: string;
  /** Which key is asking: '' for the main key. */
  keyScope?: string;
  /** Quick scan was asked for: half the frames, and less thought before answering. */
  quick?: boolean;
  filePath: string;
  source: GuideSourceParams;
  captureStills: (showcaseList: unknown, steps?: unknown) => Promise<CapturedStills>;
  ffmpegPath?: string;
  /** Replaceable for tests. */
  transcribe?: typeof transcribeVideo;
}

/** What Gemini has said of a video's frames: as on the video path, kept until its guide is made. */
interface HeldFramesAnswer {
  first: string;
  final?: string;
  /** Who wrote it, to stand behind the second look. */
  writer: string;
  standIn: boolean;
  asked: string;
  notes: Array<string>;
  /** How many times the second look has been set about. */
  looks?: number;
}
const heldFramesAnswers = new HeldWork<HeldFramesAnswer>(24 * 60 * 60 * 1000, 8);

/** For tests: forget every kept answer. */
export function resetHeldFramesAnswers(): void {
  heldFramesAnswers.clear();
}

/** Makes a guide by sending Gemini a transcript and frames in place of the video. */
export async function extractGuideFromFramesWithGemini(options: FramesExtractionOptions): Promise<PaintingGuide> {
  const {
    ai, model, onModelReplaced, whereToFixKey, filePath, source, captureStills, ffmpegPath,
    onProgress, onWarning: say, signal, transcribe = transcribeVideo, resumeKey,
  } = options;
  let usedModel = model;
  // Who is asked and how: an answer is only carried on from by an attempt that asks the same.
  const asked = JSON.stringify([model, options.standIns ?? null, options.secondLookModel ?? null, options.quick === true]);
  // What is said of the guide as it is written is kept with its answer, and said again with it.
  const notes: Array<string> = [];
  const onWarning = (message: string) => {
    notes.push(message);
    say?.(message);
  };
  try {
    onProgress?.('Making a transcript and picking frames to send to Gemini...', 'compress');
    const duration = await getVideoDurationSeconds(filePath, ffmpegPath);
    if (!duration) {throw new Error('This video could not be read on this computer. Is ffmpeg installed?');}
    const [spoken, frames] = await Promise.all([
      transcribe(filePath, {
        aboutVideo: videoVocabulary(source),
        // The same listening the local model would use, so a video that goes on to it is not transcribed twice.
        cacheKey: `${source.fileName}:${source.fileSize}:${process.env.WHISPER_LANGUAGE || 'auto'}:${VOCABULARY_VERSION}`,
        ffmpegPath,
        signal,
        onProgress: (message) => onProgress?.(message, 'compress'),
      }),
      sampleFrames(filePath, frameTimes(duration, options.quick ? Math.max(24, Math.round(framesToSend(duration) / 2)) : framesToSend(duration)), { ffmpegPath, signal, width: 768 }),
    ]);
    if (!spoken || spoken.length === 0) {throw new NoTranscriptError();}
    if (frames.length === 0) {throw new Error('No pictures could be read from this video. The file may be damaged.');}

    const whole = transcriptText(spoken, Infinity);
    const said = whole.length > TRANSCRIPT_CHARS ? transcriptText(spoken, TRANSCRIPT_CHARS) : whole;
    if (said !== whole) {onWarning(TRANSCRIPT_TRIMMED);}
    const input: Array<FramesInput> = [
      ...frames.flatMap((frame, i): Array<FramesInput> => [
        { type: 'text', text: `Frame ${i + 1} of ${frames.length}, at ${clock(frame.seconds)}.` },
        { type: 'image', mime_type: 'image/jpeg', data: frame.data },
      ]),
      {
        type: 'text',
        text: [
          `The video is ${clock(duration)} long.`,
          `Transcript:\n${said}`,
          buildContextPrompt(source),
        ].join('\n\n'),
      },
    ];
    const sendAbout = (about: { system: string; input: Array<FramesInput>; schema: object }) => () =>
      withTuning(
        (tuned) =>
          ai.interactions.create(
            {
              model: usedModel,
              system_instruction: about.system,
              input: about.input,
              response_format: { type: 'text', mime_type: 'application/json', schema: about.schema },
              store: false,
              ...(tuned ? { generation_config: { thinking_level: options.quick ? QUICK : CAREFUL } } : null),
            },
            { signal, retry_codes: SDK_RETRY_CODES }
          ),
        usedModel
      );
    const send = sendAbout({ system: localSystemInstruction(true), input, schema: GUIDE_EXTRACTION_SCHEMA });

    const kept = heldFramesAnswers.get(resumeKey);
    const earlier = kept?.asked === asked ? kept : undefined;
    // Said again with the guide, but for what this attempt has already said itself.
    for (const note of earlier?.notes ?? []) {
      if (!notes.includes(note)) {onWarning(note);}
    }
    let standIn = earlier?.standIn ?? false;
    let writer = earlier?.writer ?? model;
    let firstJson = earlier?.first;
    if (earlier) {onProgress?.('Carrying on from the answer Gemini already gave...', earlier.final ? 'check' : 'extract');}
    if (firstJson === undefined) {
      onProgress?.('Extracting steps, paints, model, and faction...', 'extract');
      const choice = await askFirstAvailable(extractionModels(model, options.standIns), (candidate) => {
        usedModel = candidate;
        return withRateLimitRetry(send, {
          gate: rateLimitGate(options.keyScope ?? ''),
          signal,
          onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
        });
      }, Date.now, options.keyScope ?? '');
      if (choice.reason === 'unavailable') {
        onWarning(unavailableNote(choice.model, model, options.modelsChosenUnder));
        onModelReplaced(choice.model);
      }
      writer = choice.model;
      if (choice.reason === 'daily-limit' || choice.reason === 'busy') {
        standIn = true;
        onWarning(standInNote(choice.model, model, choice.reason));
      }
      firstJson = choice.value.output_text?.trim();
      if (!firstJson) {throw new Error('Gemini gave no answer for this video. Try again.');}
      if (resumeKey) {heldFramesAnswers.put(resumeKey, { first: firstJson, writer, standIn, asked, notes: [...notes] });}
    }
    const first = firstJson;
    // After a few second looks that failed, the guide stands as first written: the owner is never left with nothing.
    const looks = (earlier?.looks ?? 0) + 1;
    if (resumeKey && earlier?.final === undefined) {heldFramesAnswers.put(resumeKey, { first, writer, standIn, asked, notes: [...notes], looks });}

    if (earlier?.final === undefined) {onProgress?.(SECOND_PASS_PROGRESS, 'check');}
    // The same frames and transcript, with the steps found so far in place of the request for a guide.
    const rawJson = earlier?.final ?? await withSecondPass(
      first,
      async (text) => {
        // With a model of its own if one was chosen; whichever wrote the guide stands behind it.
        const own = options.secondLookModel;
        const again = sendAbout({
          system: `${SECOND_PASS_SYSTEM}\n${howGiven(true)}\n${SECOND_PASS_TIMES_SHOWN}`,
          input: [...input.slice(0, -1), { type: 'text', text: [`The video is ${clock(duration)} long.`, `Transcript:\n${said}`, text].join('\n\n') }],
          schema: SECOND_PASS_SCHEMA,
        });
        const checked = await askFirstAvailable(own && own !== writer ? [own, writer] : [writer], (candidate) => {
          usedModel = candidate;
          return withRateLimitRetry(again, {
            gate: rateLimitGate(options.keyScope ?? ''),
            signal,
            onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
          });
        }, Date.now, options.keyScope ?? '');
        if (own && checked.reason === 'unavailable' && checked.model !== own) {onWarning(unavailableNote(checked.model, own, options.modelsChosenUnder));}
        return checked.value.output_text;
      },
      // An overload or a rate limit will pass: the next attempt makes only this look. A day's allowance gone will not.
      { signal, onWarning, comeBackFor: (error) => Boolean(resumeKey) && looks <= SECOND_LOOK_COME_BACKS && !parseRateLimit(error)?.daily && isResumableFailure(describeGeminiError(error, usedModel, whereToFixKey)) }
    );
    if (resumeKey) {heldFramesAnswers.put(resumeKey, { first, final: rawJson, writer, standIn, asked, notes: [...notes] });}

    onProgress?.('Capturing finished model photos...', 'photos');
    const { finishedModelShowcase, steps } = JSON.parse(rawJson) as GeneratedGuideJson;
    const stills = await captureStills(finishedModelShowcase, steps);
    if (stills.problem) {onWarning(stills.problem);}
    onWarning(
      `Gemini read this from a transcript and ${frames.length} frames, not the whole video, so anything shown between frames and never said is missing. Check the paints and steps.`
    );
    const guide = withMaker(buildGuideFromModelJson(rawJson, source, stills.images), standIn ? 'backup' : 'main');
    heldFramesAnswers.take(resumeKey);
    return guide;
  } catch (error) {
    if (error instanceof NoTranscriptError) {throw error;}
    const described = describeGeminiError(error, usedModel, whereToFixKey);
    // Kept only for a failure that will pass, or the app being closed: an answer no guide can be made from is not tried again.
    if (!signal?.aborted && !isResumableFailure(described)) {heldFramesAnswers.take(resumeKey);}
    throw described;
  }
}
