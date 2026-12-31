// A lighter way to use Gemini: instead of the whole video it is sent a transcript made
// on this computer and a few dozen frames. That is a small fraction of the data, so it
// is far less likely to hit a per-minute limit or an overloaded model, and Gemini still
// does the reading. It sees less than it would watching the video.
import { SECOND_PASS_SCHEMA, SECOND_PASS_SYSTEM, withSecondPass } from '../src/services/secondPass.ts';
import {
  buildContextPrompt,
  buildGuideFromModelJson,
  describeGeminiError,
  GUIDE_EXTRACTION_SCHEMA,
} from '../src/services/guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import type { AnalysisCallbacks, CapturedStills } from '../src/services/geminiExtraction.ts';
import { askFirstAvailable, extractionModels, standInNote } from '../src/services/geminiModels.ts';
import { SDK_RETRY_CODES, waitMessage, withRateLimitRetry } from '../src/services/geminiRetry.ts';
import { CAREFUL, withTuning } from '../src/services/geminiTuning.ts';
import type { GenerationTuning } from '../src/services/geminiTuning.ts';
import type { PaintingGuide } from '../src/types/paintingGuide.ts';
import { withMaker } from '../src/utils/guideMaker.ts';
import { frameTimes, localSystemInstruction } from './localExtraction.ts';
import { transcribeVideo, transcriptText } from './transcript.ts';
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

/** One frame for about every ten seconds, within what is worth sending. */
export function framesToSend(durationSeconds: number): number {
  return Math.min(60, Math.max(24, Math.round(durationSeconds / 10)));
}

export interface FramesExtractionOptions extends AnalysisCallbacks {
  ai: FramesGeminiClient;
  model: string;
  onModelReplaced: (model: string) => void;
  whereToFixKey: string;
  filePath: string;
  source: GuideSourceParams;
  captureStills: (showcaseList: unknown, steps?: unknown) => Promise<CapturedStills>;
  ffmpegPath?: string;
  /** Replaceable for tests. */
  transcribe?: typeof transcribeVideo;
}

/** Makes a guide by sending Gemini a transcript and frames in place of the video. */
export async function extractGuideFromFramesWithGemini(options: FramesExtractionOptions): Promise<PaintingGuide> {
  const {
    ai, model, onModelReplaced, whereToFixKey, filePath, source, captureStills, ffmpegPath,
    onProgress, onWarning, signal, transcribe = transcribeVideo,
  } = options;
  let usedModel = model;
  try {
    onProgress?.('Making a transcript and picking frames to send to Gemini...', 'compress');
    const duration = await getVideoDurationSeconds(filePath, ffmpegPath);
    if (!duration) {throw new Error('This video could not be read on this computer. Is ffmpeg installed?');}
    const [spoken, frames] = await Promise.all([
      transcribe(filePath, {
        cacheKey: `${source.fileName}:${source.fileSize}:${process.env.WHISPER_LANGUAGE || 'auto'}`,
        ffmpegPath,
        signal,
        onProgress: (message) => onProgress?.(message, 'compress'),
      }),
      sampleFrames(filePath, frameTimes(duration, framesToSend(duration)), { ffmpegPath, signal, width: 768 }),
    ]);
    if (!spoken || spoken.length === 0) {throw new NoTranscriptError();}
    if (frames.length === 0) {throw new Error('No frames could be read from this video.');}

    const input: Array<FramesInput> = [
      ...frames.flatMap((frame, i): Array<FramesInput> => [
        { type: 'text', text: `Frame ${i + 1} of ${frames.length}, at ${clock(frame.seconds)}.` },
        { type: 'image', mime_type: 'image/jpeg', data: frame.data },
      ]),
      {
        type: 'text',
        text: [
          `The video is ${clock(duration)} long.`,
          `Transcript:\n${transcriptText(spoken, 60_000)}`,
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
              ...(tuned ? { generation_config: { thinking_level: CAREFUL } } : null),
            },
            { signal, retry_codes: SDK_RETRY_CODES }
          ),
        usedModel
      );
    const send = sendAbout({ system: localSystemInstruction(true), input, schema: GUIDE_EXTRACTION_SCHEMA });

    onProgress?.('Extracting steps, paints, model, and faction...', 'extract');
    let standIn = false;
    const choice = await askFirstAvailable(extractionModels(model), (candidate) => {
      usedModel = candidate;
      return withRateLimitRetry(send, {
        signal,
        onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
      });
    });
    if (choice.reason === 'unavailable') {onModelReplaced(choice.model);}
    if (choice.reason === 'daily-limit' || choice.reason === 'busy') {
      standIn = true;
      onWarning?.(standInNote(choice.model, model, choice.reason));
    }
    const firstJson = choice.value.output_text?.trim();
    if (!firstJson) {throw new Error('Gemini returned an empty response for this video.');}

    onProgress?.('Going through the transcript and frames again for steps missed or merged...', 'check');
    // The same frames and transcript, with the steps found so far in place of the request for a guide.
    const rawJson = await withSecondPass(
      firstJson,
      async (text) => {
        const again = sendAbout({
          system: `${SECOND_PASS_SYSTEM}\n\nThe tutorial is given to you as its transcript, with times, and frames taken from it.`,
          input: [...input.slice(0, -1), { type: 'text', text: [`The video is ${clock(duration)} long.`, `Transcript:\n${transcriptText(spoken, 60_000)}`, text].join('\n\n') }],
          schema: SECOND_PASS_SCHEMA,
        });
        const reply = await withRateLimitRetry(again, {
          signal,
          onWait: (waitMs, attempt, busy) => onProgress?.(waitMessage(waitMs, attempt, busy)),
        });
        return reply.output_text;
      },
      { signal, onWarning }
    );

    onProgress?.('Capturing finished model photos...', 'photos');
    const { finishedModelShowcase, steps } = JSON.parse(rawJson) as GeneratedGuideJson;
    const stills = await captureStills(finishedModelShowcase, steps);
    if (stills.problem) {onWarning?.(stills.problem);}
    onWarning?.(
      `Gemini read this from a transcript and ${frames.length} frames, not the whole video, so anything shown between frames and never said is missing. Check the paints and steps.`
    );
    return withMaker(buildGuideFromModelJson(rawJson, source, stills.images), standIn ? 'backup' : 'main');
  } catch (error) {
    if (error instanceof NoTranscriptError) {throw error;}
    throw describeGeminiError(error, usedModel, whereToFixKey);
  }
}
