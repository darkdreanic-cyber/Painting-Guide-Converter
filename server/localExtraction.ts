// Makes a guide with a model running on this computer (through Ollama) instead of Gemini.
// A local model cannot watch a video, so it is given what a viewer would get from one:
// still frames at regular intervals, and a transcript of what is said.
import { SECOND_PASS_PROGRESS, SECOND_PASS_SCHEMA, SECOND_PASS_SYSTEM, SECOND_PASS_TIMES_SHOWN, secondPassNote, withSecondPass } from '../src/services/secondPass.ts';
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
import type { FinishedModelImage, PaintingGuide } from '../src/types/paintingGuide.ts';
import { isStepFrame, STEP_FRAME_WIDTH, stepFrameImage, stepPhotoMoments } from '../src/utils/stepPhotos.ts';
import { withMaker } from '../src/utils/guideMaker.ts';
import { KNOWN_PAINT_NAMES } from '../src/utils/paintCatalog.ts';
import { askLocalModel, canPoint, countPromptTokens, defaultContextFor, runsOnGraphicsCard } from './localModel.ts';

export { canPoint } from './localModel.ts';
import { pictureSizeOfBase64 } from './imageSize.ts';
import type { PictureSize } from './imageSize.ts';
import type { LocalMessage, LocalModel } from './localModel.ts';
import { IDENTITY_SCHEMA, PART_SCHEMA, SHOWCASE_BRIEF, SHOWCASE_SCHEMA, joinParts, linesWithin, partAnswerTokens, partBrief, partCount, partRanges, screenText, settleIdentity, shortTip, showcaseTimes, withoutRepeats } from './localParts.ts';
import type { PartAnswer, PartRange } from './localParts.ts';
import { transcribeVideo, transcriptText, VOCABULARY_VERSION } from './transcript.ts';
import { getVideoDurationSeconds, sampleFrames } from './videoFrames.ts';
import { cutsOf } from './videoShots.ts';

export { sampleFrames } from './videoFrames.ts';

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
/** A part is a few minutes of video: fewer steps, each written out in full. */
const PART_ANSWER_TOKENS = 4500;
/** Room kept for the instructions and the request's own wrapping. */
const OVERHEAD_TOKENS = 2000;
/** The transcript is the main source, so it is given room before the frames: up to this much. */
const TRANSCRIPT_TOKENS = 8000;
const CHARS_PER_TOKEN = 3.5;
/** Kept for the brief whatever its length: a little more than it takes today, so small rewordings cost nothing. */
const BRIEF_TOKENS = 2100;
const FEWEST_FRAMES = 8;

/** As many of `times` as there is room for, taken evenly from across them. */
export function thinned(times: Array<number>, room: number): Array<number> {
  if (times.length <= room) {return times;}
  return Array.from({ length: room }, (_, i) => times[Math.floor((i * times.length) / room)]);
}

/** The moments to look at: the middle of each of `count` equal stretches of the video. */
export function frameTimes(durationSeconds: number, count: number): Array<number> {
  return Array.from({ length: count }, (_, i) => ((i + 0.5) * durationSeconds) / count);
}

/** One frame for about every 12 seconds: at least 16, and no more than the model can take in. */
export function frameCountFor(durationSeconds: number, limit: number): number {
  return Math.min(limit, Math.max(16, Math.round(durationSeconds / 12)));
}

/** A line of the library summary ("Factions: ..."), without its label. */
const libraryLine = (context: string | undefined, label: string) =>
  new RegExp(`^${label}: (.*)$`, 'm').exec(context ?? '')?.[1] ?? '';

/**
 * Names likely to be said in a video, for the transcriber to listen out for: what the
 * file and its folder are called, and the factions and models the library already has.
 */
export function videoVocabulary(source: GuideSourceParams): string {
  return [
    source.fileName.replace(/\.[^.]+$/, '').replaceAll(/[_]+/g, ' '),
    source.folderPath ?? '',
    source.instructorHint ?? '',
    libraryLine(source.libraryContext, 'Factions'),
    libraryLine(source.libraryContext, 'Models'),
  ]
    .filter(Boolean)
    .join('. ');
}

/**
 * The schema as a local model is held to it. Left to itself one will hand back an empty
 * list of photo moments; Gemini does not need telling, and its own schema is not
 * changed in case it refuses a rule it does not know.
 */
const LOCAL_GUIDE_SCHEMA = {
  ...GUIDE_EXTRACTION_SCHEMA,
  properties: {
    ...GUIDE_EXTRACTION_SCHEMA.properties,
    finishedModelShowcase: { ...GUIDE_EXTRACTION_SCHEMA.properties.finishedModelShowcase, minItems: 2, maxItems: 6 },
  },
};

const PAINT_NAMES_NOTE = `Citadel paint names, spelled correctly. When the transcript has a name that sounds like one of these, this is the paint that was meant:\n${KNOWN_PAINT_NAMES.join(', ')}`;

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

/** How a reader that cannot play the video is told what it has in its place. */
export function howGiven(hasTranscript: boolean): string {
  return hasTranscript
    ? 'You cannot play the video. Instead you are given still frames taken at regular intervals, each labelled with its time in the video, followed by a transcript of everything said, with times. The transcript is the main source for what was done and in what order; the frames show the model, the colours, and any paint names or labels on screen. A transcript mishears names: correct a paint or model name when a frame or your knowledge of the hobby shows what was meant.'
    : 'You cannot play the video and there is no transcript of what is said. You are given only still frames taken at regular intervals, each labelled with its time in the video. Work out the steps from what the frames show: on-screen text, paint pots, and how the model changes from frame to frame. Leave out anything the frames do not show.';
}

/** Gemini's brief, reworded for a model that is handed frames and a transcript. */
export function localSystemInstruction(hasTranscript: boolean): string {
  const watch = 'Watch and listen to the whole tutorial, start to finish, and write the painting guide a hobbyist could follow at the workbench without rewatching it.';
  const given = howGiven(hasTranscript);
  if (!SYSTEM_INSTRUCTION.includes(watch)) {
    throw new Error('The extraction brief has changed; update the local model brief to match.');
  }
  return SYSTEM_INSTRUCTION.replace(
    watch,
    `${given}\nWrite the painting guide a hobbyist could follow at the workbench without rewatching the video.\nName the model, unit, game system and faction the way the video does: from what the instructor says, text in a frame, the file name or the folder. Use what you know of the hobby to give the full, correctly spelled name for what was said or written (a transcript mishears names: "storm cast" is the Stormcast Eternals, of Warhammer Age of Sigmar). The one thing not to do is decide a faction from the colours alone. Give your best reading. Write "Unknown" for a field only when none of those sources points to anything at all. The title is never "Unknown": when the subject is unclear, make it from the file name.
instructorTip is one short sentence at most; detail belongs in the instruction.
Every step must have a timestamp: the time of the transcript line or frame where it starts. Every step's photoTimestamp must be the time of a frame you were shown in which you can see the miniature, not the palette, a paint pot or a hand loading a brush: look at the frames between this step's start and the next step's, and take the last one that shows the miniature. Every timestamp you give must be one of the times you were shown, written the same way (for example 4:35). For the finished model photos, give the times of frames in which you can see the finished model; if no frame shows it finished, give the last few frame times.`
  );
}

export interface LocalExtractionOptions extends AnalysisCallbacks {
  model: LocalModel;
  filePath: string;
  source: GuideSourceParams;
  /** Why the local model is being used, for the note on the job. */
  because: string;
  captureStills: (showcaseList: unknown, steps?: unknown) => Promise<CapturedStills>;
  /** Quick scan was asked for: the whole video in one request, and photos not checked. As LOCAL_MODEL_DETAIL=quick, for this video. */
  quick?: boolean;
  /** The model that looks at photos, when it is not the one reading the video. */
  photoModel?: LocalModel;
  baseUrl?: string;
  ffmpegPath?: string;
  /** Replaceable for tests. */
  transcribe?: typeof transcribeVideo;
}

/** Reads a video with the local model and returns the guide. */
export async function extractGuideWithLocalModel(options: LocalExtractionOptions): Promise<PaintingGuide> {
  const {
    model, filePath, source, because, captureStills, photoModel, baseUrl, ffmpegPath,
    onProgress, onWarning, signal, transcribe = transcribeVideo,
  } = options;
  const quick = options.quick === true || /^quick$/i.test(process.env.LOCAL_MODEL_DETAIL || '');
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

  // Where the shots are is wanted later, for finding the finished model: started now, ready by then.
  void cutsOf(filePath, { ffmpegPath });
  // Speech and the measuring are worked out side by side; neither needs the other.
  const [costs, spoken] = await Promise.all([
    (async () => {
      const list = [];
      for (const width of FRAME_WIDTHS) {list.push(await measureFrame(width));}
      return list;
    })(),
    transcribe(filePath, {
      aboutVideo: videoVocabulary(source),
      // What was heard depends on the words the transcriber was told to expect: a new list is a new listening.
      cacheKey: `${source.fileName}:${source.fileSize}:${process.env.WHISPER_LANGUAGE || 'auto'}:${VOCABULARY_VERSION}`,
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
  // Room is kept for the brief at a fixed size, so that rewording it does not quietly
  // take frames away from the model. A brief that outgrows the room is said to have.
  const briefTokens = Math.ceil(systemInstruction.length / CHARS_PER_TOKEN);
  if (briefTokens > BRIEF_TOKENS) {
    console.warn(`The local model's brief has grown to about ${briefTokens} tokens, past the ${BRIEF_TOKENS} kept for it: each video now gets fewer frames. Shorten it, or raise BRIEF_TOKENS in server/localExtraction.ts.`);
  }
  const systemTokens = Math.max(BRIEF_TOKENS, briefTokens);

  /** One request: some frames, some transcript, a question. Sized to what the model can hold. */
  const ask = async (request: {
    /** Seconds of video to take frames from. */
    range: PartRange;
    wantedFrames: number;
    /** The exact moments to show, in place of an even spread over the range. */
    times?: Array<number>;
    /** What is said, made to fit in this many characters. */
    transcript: (maxChars: number) => string;
    /** What goes after the frames and transcript. */
    notes: Array<string>;
    schema: object;
    answerTokens: number;
    /** What the job says while the model writes. */
    writing: string;
  }): Promise<string> => {
    const fixedTokens = request.answerTokens + OVERHEAD_TOKENS + systemTokens +
      Math.ceil(request.notes.join('\n\n').length / CHARS_PER_TOKEN);
    const transcript = hasTranscript
      ? request.transcript(Math.max(2000, Math.floor(Math.min(TRANSCRIPT_TOKENS, (contextLimit - fixedTokens) / 3) * CHARS_PER_TOKEN)))
      : '';
    const transcriptTokens = Math.ceil(transcript.length / CHARS_PER_TOKEN);
    const plan = planFrames(request.wantedFrames, contextLimit - fixedTokens - transcriptTokens, costs);
    const span = request.range.end - request.range.start;
    const times = request.times
      ? thinned(request.times, plan.count)
      : frameTimes(span, plan.count).map((t) => request.range.start + t);
    const frames = await sampleFrames(filePath, times, { ffmpegPath, signal, width: plan.width });
    if (frames.length === 0) {throw new Error('No pictures could be read from this video. The file may be damaged.');}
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
          transcript ? `Transcript:\n${transcript}` : hasTranscript ? '' : 'There is no transcript.',
          ...request.notes,
        ].filter(Boolean).join('\n\n'),
      },
    ];
    let lastReported = 0;
    return askLocalModel({
      baseUrl,
      model,
      messages,
      schema: request.schema,
      contextTokens: Math.min(
        contextLimit,
        Math.max(8192, Math.ceil((plan.tokens + transcriptTokens + fixedTokens) / 1024) * 1024)
      ),
      answerTokens: request.answerTokens,
      signal,
      onWriting: (characters) => {
        // Enough to show it is alive, without a message per word.
        if (characters - lastReported >= 600) {
          lastReported = characters;
          onProgress?.(`${request.writing} ${Math.round(characters / 6)} words so far`, 'extract');
        }
      },
    });
  };

  const whole: PartRange = { start: 0, end: duration };
  const partSeconds = numberFromEnv('LOCAL_MODEL_PART_MINUTES', 4, 1, 60) * 60;
  const parts = quick ? 1 : partCount(duration, partSeconds);
  let rawJson: string;
  if (parts === 1) {
    // Short, or asked to be quick: the whole video in one request.
    const writing = `Writing the guide on this computer with ${model.name}...`;
    onProgress?.(writing, 'extract');
    rawJson = await ask({
      range: whole,
      wantedFrames: frameCountFor(duration, frameLimit),
      transcript: (maxChars) => transcriptText(spoken ?? [], maxChars),
      // A transcript mishears made-up names; this is how they are really spelled.
      notes: [PAINT_NAMES_NOTE, buildContextPrompt(source)],
      schema: LOCAL_GUIDE_SCHEMA,
      answerTokens: ANSWER_TOKENS,
      writing,
    });
  } else {
    // A few minutes at a time, so each part is seen closely and written out in full.
    const answers: Array<PartAnswer> = [];
    const ranges = partRanges(duration, parts);
    for (const [index, range] of ranges.entries()) {
      const writing = `Reading part ${index + 1} of ${parts} on this computer with ${model.name}...`;
      onProgress?.(writing, 'extract');
      const earlier = answers.flatMap((answer) => (answer.steps ?? []).flatMap((step) => (step.title ? [step.title] : [])));
      const request = {
        range,
        wantedFrames: Math.min(frameLimit, Math.max(8, Math.round((range.end - range.start) / 8))),
        transcript: (maxChars: number) => transcriptText(linesWithin(spoken ?? [], range), maxChars),
        notes: [
          partBrief(index, parts, range, clock),
          earlier.length > 0 ? `Steps written down from the earlier parts, so they are not repeated: ${earlier.join('; ')}.` : '',
          screenText(answers).length > 0 ? `Read off the screen in the earlier parts: ${screenText(answers).slice(-30).join(' | ')}.` : '',
          PAINT_NAMES_NOTE,
          buildContextPrompt(source),
        ].filter(Boolean),
        schema: PART_SCHEMA,
        // A longer part holds more steps, and is given the room to write them.
        answerTokens: partAnswerTokens(range.end - range.start, partSeconds, PART_ANSWER_TOKENS),
        writing,
      };
      const readPart = async () => JSON.parse(await ask(request)) as PartAnswer;
      try {
        // An answer cut short or garbled is asked for once more before the part is given up on.
        answers.push(await readPart().catch((error: unknown) => {
          if (signal?.aborted) {throw error;}
          return readPart();
        }));
      } catch (error) {
        if (signal?.aborted) {throw error;}
        onWarning?.(`Part ${index + 1} of ${parts} (${clock(range.start)} to ${clock(range.end)}) could not be read, so its steps are missing.`);
      }
    }
    // A look for the finished model on its own: the parts are busy with the painting.
    const looking = `Looking for the finished model, on this computer with ${model.name}...`;
    onProgress?.(looking, 'extract');
    const moments = showcaseTimes(duration, await cutsOf(filePath, { ffmpegPath }));
    const found = await ask({
      range: whole,
      wantedFrames: moments.length,
      times: moments,
      transcript: () => '',
      notes: [SHOWCASE_BRIEF],
      schema: SHOWCASE_SCHEMA,
      answerTokens: 800,
      writing: looking,
    })
      .then((answer) => (JSON.parse(answer) as PartAnswer).finishedModelShowcase)
      .catch((error: unknown) => {
        if (signal?.aborted) {throw error;}
        // The guide does not depend on it: the parts' own moments and the safety net remain.
        return [];
      });
    const joined = joinParts(answers, found);
    if ((joined.steps ?? []).length === 0) {
      throw new Error('The local model could not read any part of this video. Try again, or use a larger model.');
    }

    // Last, with everything in hand: what was being painted, by whom, and how hard it is.
    const writing = `Working out what was painted, on this computer with ${model.name}...`;
    onProgress?.(writing, 'extract');
    const identity = await ask({
      // The opening and the close, where a video says what it is about and shows the result.
      range: whole,
      wantedFrames: 8,
      transcript: (maxChars) => {
        const said = transcriptText(spoken ?? [], 400_000);
        const room = Math.min(maxChars, 4500);
        return said.length > room
          ? `${said.slice(0, Math.floor(room * 0.7))}\n[...]\n${said.slice(-Math.floor(room * 0.3))}`
          : said;
      },
      notes: [
        `The steps have been written down already: ${(joined.steps ?? []).map((step) => step.title).join('; ')}.`,
        `Paints used: ${Array.from(new Set((joined.paints ?? []).map((paint) => paint.name))).join(', ')}.`,
        screenText(answers).length > 0
          ? `Writing read off the screen during the video, which often names the model and the army: ${screenText(answers).slice(0, 60).join(' | ')}.`
          : '',
        'Give only the title, instructor, model, faction, metadata and tags. The opening of the transcript and the file name usually say what is being painted and for which army: commit to your best reading of them.',
        // A technique video paints a head or a weapon and names no kit; the nameplate still needs a name.
        'model.name is never "Unknown". When no kit or character is named, say what is on the painting handle in the frames, as a painter would: "Space Marine head", "Chaos sorcerer\'s axe".',
        // The transcript is a machine's, and it writes the hobby's made-up names as the nearest sounds.
        'The transcript was typed by a machine that mishears made-up names: spell armies, characters and units the way the game does, not the way they were misheard. A name that is no word of the game is probably the army\'s own name misheard.',
        buildContextPrompt(source),
      ].filter(Boolean),
      schema: IDENTITY_SCHEMA,
      answerTokens: 1500,
      writing,
    });
    try {
      rawJson = JSON.stringify({ ...(JSON.parse(identity) as object), ...joined });
    } catch {
      throw new Error('The local model’s answer was cut short or garbled. Try again, or use a larger model.');
    }
  }

  // Tips kept to a sentence or two, however the model wrote them, and names it left blank filled in.
  try {
    const answer = JSON.parse(rawJson) as GeneratedGuideJson;
    rawJson = JSON.stringify({
      // Whatever it would not commit to is filled in from the file's own name where that says.
      ...settleIdentity(answer, source),
      // Each action once, however many times it was told.
      steps: Array.isArray(answer.steps)
        ? withoutRepeats(answer.steps).map((step) => ({ ...step, instructorTip: shortTip(step.instructorTip) }))
        : answer.steps,
    });
  } catch {
    throw new Error('The local model’s answer was cut short or garbled. Try again, or use a larger model.');
  }

  // The second look: the video gone through again, a part at a time as it was read, with
  // the steps found so far in hand, for any that were missed or made into one.
  const checking = SECOND_PASS_PROGRESS;
  onProgress?.(checking, 'check');
  let skipped = false;
  let added = 0;
  let split = 0;
  for (const range of parts === 1 ? [whole] : partRanges(duration, parts)) {
    rawJson = await withSecondPass(
      rawJson,
      (found) =>
        ask({
          range,
          wantedFrames: parts === 1
            ? frameCountFor(duration, frameLimit)
            : Math.min(frameLimit, Math.max(8, Math.round((range.end - range.start) / 8))),
          transcript: (maxChars) => transcriptText(parts === 1 ? (spoken ?? []) : linesWithin(spoken ?? [], range), maxChars),
          notes: [
            SECOND_PASS_SYSTEM,
            `${howGiven(hasTranscript)}\n${SECOND_PASS_TIMES_SHOWN}`,
            found,
            parts === 1
              ? ''
              : `You are shown the video from ${clock(range.start)} to ${clock(range.end)} only. Report only steps missing from that stretch, and steps of that stretch that should be more than one.`,
            PAINT_NAMES_NOTE,
          ].filter(Boolean),
          schema: SECOND_PASS_SCHEMA,
          answerTokens: PART_ANSWER_TOKENS,
          writing: checking,
        }),
      {
        signal,
        instructionChars: 140,
        // Said once, however many parts could not be checked.
        onWarning: (message) => {
          if (!skipped) {onWarning?.(message);}
          skipped = true;
        },
        // Counted up, and said once for the whole video below.
        onChanged: (more, divided) => {
          added += more;
          split += divided;
        },
      }
    );
  }
  const changed = secondPassNote(added, split);
  if (changed) {onWarning?.(changed);}

  let showcase: unknown;
  let steps: unknown;
  try {
    const parsed = JSON.parse(rawJson) as GeneratedGuideJson;
    showcase = parsed.finishedModelShowcase;
    steps = parsed.steps;
  } catch {
    throw new Error('The local model’s answer was cut short or garbled. Try again, or use a larger model.');
  }
  onProgress?.('Capturing finished model frames...', 'photos');
  const stills = await captureStills(showcase, steps);
  if (stills.problem) {onWarning?.(stills.problem);}
  // Unless asked to be quick, each step's photo is looked at: a palette or a paint pot is no use beside a step.
  if (!quick) {
    onProgress?.('Checking each step’s photo shows the miniature...', 'photos');
    stills.images = await checkStepFrames(stills.images, steps, {
      model: photoModel ?? model,
      filePath,
      duration,
      baseUrl,
      ffmpegPath,
      signal,
    });
  }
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

const STEP_PHOTO_SCHEMA = {
  type: 'object',
  properties: {
    shows: {
      type: 'string',
      enum: ['miniature', 'palette or paint', 'paint pot', 'hands or tools only', 'title or text', 'something else'],
      description: 'What fills the picture.',
    },
  },
  required: ['shows'],
};
/** What a frame shows when it is plainly no use beside a step. */
const NOT_THE_MODEL: ReadonlySet<string> = new Set(['palette or paint', 'paint pot', 'title or text']);
/** How far either side of the chosen moment to look for a better frame, nearest first. */
const STEP_RETRY_OFFSETS = [-4, 4, -9];

/** What fills a frame, in the local model's word; null when it could not be asked. */
export async function whatFrameShows(model: LocalModel, jpeg: string, options: { baseUrl?: string; signal?: AbortSignal } = {}): Promise<string | null> {
  try {
    const answer = await askLocalModel({
      baseUrl: options.baseUrl,
      model,
      messages: [
        { role: 'system', content: 'You sort frames from a miniature painting tutorial by what fills the picture.' },
        { role: 'user', content: 'What does this frame show? "miniature" if a model being painted, or painted, is in view, held in a hand or not.', images: [jpeg] },
      ],
      schema: STEP_PHOTO_SCHEMA,
      contextTokens: 4096,
      answerTokens: 40,
      signal: options.signal,
    });
    const { shows } = JSON.parse(answer) as { shows?: unknown };
    return typeof shows === 'string' ? shows : null;
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    return null;
  }
}

/** True for what a frame shows when it is plainly no use beside a step. */
export const isNotTheModel = (shows: string): boolean => NOT_THE_MODEL.has(shows);

/**
 * Looks at each step's photo. One that does not show the miniature is swapped for a
 * frame a few seconds either side that does. With nothing better nearby, a picture of
 * the palette, a paint pot or a title is dropped, and a merely doubtful one is kept.
 */
export async function checkStepFrames(
  images: Array<FinishedModelImage>,
  steps: unknown,
  options: { model: LocalModel; filePath: string; duration: number; baseUrl?: string; ffmpegPath?: string; signal?: AbortSignal }
): Promise<Array<FinishedModelImage>> {
  const { model, filePath, duration, baseUrl, ffmpegPath, signal } = options;
  const chosen = new Map(stepPhotoMoments(steps, duration).map((moment) => [moment.timestamp, moment.seconds]));
  const whatShows = (jpeg: string) => whatFrameShows(model, jpeg, { baseUrl, signal });

  const kept: Array<FinishedModelImage> = [];
  for (const image of images) {
    if (!isStepFrame(image)) {
      kept.push(image);
      continue;
    }
    const shows = await whatShows(image.dataUrl.slice(image.dataUrl.indexOf(',') + 1));
    // It shows the miniature, or it could not be asked: the frame is kept, as it would have been unchecked.
    if (shows === null || shows === 'miniature') {
      kept.push(image);
      continue;
    }
    const at = chosen.get(image.timestamp ?? '');
    const times = at === undefined ? [] : STEP_RETRY_OFFSETS.flatMap((offset) => (at + offset >= 0 && at + offset <= duration - 0.5 ? [at + offset] : []));
    const others = await sampleFrames(filePath, times, { ffmpegPath, signal, width: STEP_FRAME_WIDTH, quality: 2 });
    let better: FinishedModelImage | undefined;
    for (const other of others) {
      if ((await whatShows(other.data)) === 'miniature') {
        // The frame taken in its place, and where from: the moment recorded with the photo is the one it shows.
        better = { ...stepFrameImage(image.timestamp ?? '', `data:image/jpeg;base64,${other.data}`, { seconds: other.seconds, by: 'reckoned' }), id: image.id };
        break;
      }
    }
    // Nothing better nearby. A frame that is plainly not the model goes; one the model was
    // unsure of (a hand in the way, something it could not name) stays: a step with a
    // doubtful photo is better off than a step with none.
    if (better) {kept.push(better);}
    else if (!NOT_THE_MODEL.has(shows)) {kept.push(image);}
  }
  return kept;
}

/** Smallest share of the picture a miniature's box may cover before it is taken as a mistake. */
const MIN_BOX_SHARE = 0.015;
/**
 * The photo question as a local model is asked it. Gemini gives a box as top, left,
 * bottom, right. Qwen's vision models, the only local ones taught to point, were trained
 * to give it as bbox_2d: left, top, right, bottom. Asked for the other order they give
 * their own anyway, and a box read with its corners swapped crops to the wrong part of
 * the picture. So they are asked in their own words, and the answer is turned round here.
 */
export const LOCAL_VERDICT_SCHEMA = {
  ...PHOTO_VERDICT_SCHEMA,
  properties: {
    ...Object.fromEntries(Object.entries(PHOTO_VERDICT_SCHEMA.properties).filter(([key]) => key !== 'box_2d')),
    bbox_2d: {
      type: 'array',
      items: { type: 'integer' },
      description: 'Bounding box of the whole miniature including its base, as [x1, y1, x2, y2]: its left, top, right and bottom edges.',
    },
  },
  required: PHOTO_VERDICT_SCHEMA.required.map((key) => (key === 'box_2d' ? 'bbox_2d' : key)),
};

/**
 * A local model's box, [x1, y1, x2, y2], as the app keeps one: [top, left, bottom, right]
 * on a scale of 0 to 1000. Qwen3-VL answers on that scale. Qwen2.5-VL answers in pixels
 * of the picture, which is also what any number over 1000 must be; those are scaled by
 * the picture's size, and dropped if that is not known.
 */
export function boxFromLocal(given: unknown, model: Pick<LocalModel, 'name'>, size: PictureSize | null): Array<number> | null {
  if (!Array.isArray(given) || given.length !== 4) {return null;}
  const [x1, y1, x2, y2] = given.map(Number);
  if (![x1, y1, x2, y2].every(Number.isFinite)) {return null;}
  const inPixels = /qwen[-_ ]?2\.?5/i.test(model.name) || Math.max(x1, y1, x2, y2) > 1000;
  if (!inPixels) {return [y1, x1, y2, x2];}
  if (!size || size.width <= 0 || size.height <= 0) {return null;}
  return [(y1 / size.height) * 1000, (x1 / size.width) * 1000, (y2 / size.height) * 1000, (x2 / size.width) * 1000].map(Math.round);
}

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
          { role: 'system', content: `${LOCATE_INSTRUCTION}\nGive the box as bbox_2d: [x1, y1, x2, y2].` },
          { role: 'user', content: `This image should show: ${subject}.`, images: [photo.data] },
        ],
        schema: LOCAL_VERDICT_SCHEMA,
        contextTokens: 4096,
        answerTokens: 300,
        signal,
      });
      const said = JSON.parse(answer) as PhotoVerdict & { bbox_2d?: unknown };
      verdict = readPhotoVerdict({ ...said, box_2d: boxFromLocal(said.bbox_2d, model, pictureSizeOfBase64(photo.data)) });
    } catch (error) {
      if (signal?.aborted) {throw error;}
      // One unreadable answer leaves that photo as it is, not the whole set.
      verdict = readPhotoVerdict(null);
    }
    // Local models are freer with "usable" than with the score, so a score that says
    // "not usable" (0-2) is believed over the flag.
    const usable = verdict.usable && verdict.score > 2;
    // A box is only worth cropping to from a model taught to point at things.
    const box = canPoint(model) ? forgivingBox(verdict.box) : null;
    results.push({ ...verdict, usable, score: usable ? verdict.score : 0, box });
  }
  return results;
}
