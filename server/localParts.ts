// Reading a video in parts. One request for a whole video gives a local model a thin
// spread of frames and room for only a summary; a request for every few minutes gives
// it a closer look and room to write each step out in full. The parts are then put
// together, and one last request settles what was being painted.
import { GUIDE_EXTRACTION_SCHEMA } from '../src/services/guideExtraction.ts';
import type { GeneratedGuideJson } from '../src/services/guideExtraction.ts';
import { parseTimestampToSeconds } from '../src/utils/guideDb.ts';
import type { SpokenLine } from './transcript.ts';

export interface PartRange {
  start: number;
  end: number;
}

const { properties } = GUIDE_EXTRACTION_SCHEMA;

/** What one part is asked for: what was done in it, nothing about the video as a whole. */
export const PART_SCHEMA = {
  type: 'object',
  properties: {
    paints: properties.paints,
    steps: properties.steps,
    finishedModelShowcase: properties.finishedModelShowcase,
  },
  required: ['paints', 'steps', 'finishedModelShowcase'],
};

/** What the request that looks for the finished model is asked for. */
export const SHOWCASE_SCHEMA = {
  type: 'object',
  properties: { finishedModelShowcase: properties.finishedModelShowcase },
  required: ['finishedModelShowcase'],
};

export const SHOWCASE_BRIEF = `These frames are from the opening and the close of the video, where a tutorial shows off the finished model.
Give the times of the frames that show the whole model fully painted and clearly in view: nothing written or drawn across it, no title card, not in the middle of a brushstroke. Best first, up to six, and different views of it if there are any. If no frame shows the finished model, give an empty list.
Give only finishedModelShowcase.`;

/**
 * Where to look for the finished model: a few moments from the opening, where many
 * videos show the result before they begin, and more from the closing stretch.
 */
export function showcaseTimes(durationSeconds: number): Array<number> {
  const opening = [0.01, 0.03, 0.05].map((share) => Math.min(share * durationSeconds, 90 * (share / 0.05)));
  const closing = Array.from({ length: 9 }, (_, i) => durationSeconds * (0.85 + (i * 0.145) / 8));
  return [...opening, ...closing].map((t) => Math.round(t * 10) / 10);
}

/** What the last request is asked for: everything about the video as a whole. */
export const IDENTITY_SCHEMA = {
  type: 'object',
  properties: {
    title: properties.title,
    instructor: properties.instructor,
    model: properties.model,
    faction: properties.faction,
    metadata: properties.metadata,
    tags: properties.tags,
  },
  required: ['title', 'instructor', 'model', 'faction', 'metadata', 'tags'],
};

export type PartAnswer = Pick<GeneratedGuideJson, 'paints' | 'steps' | 'finishedModelShowcase'>;

/** The most parts a video is read in: beyond this each part simply covers longer. */
const MOST_PARTS = 10;

/** How many parts to read a video in, given how long each should be. A short video is read whole. */
export function partCount(durationSeconds: number, partSeconds: number): number {
  return Math.min(MOST_PARTS, Math.max(1, Math.round(durationSeconds / partSeconds)));
}

export function partRanges(durationSeconds: number, parts: number): Array<PartRange> {
  return Array.from({ length: parts }, (_, i) => ({
    start: (i * durationSeconds) / parts,
    end: ((i + 1) * durationSeconds) / parts,
  }));
}

/**
 * What is said during a part, with a little from either side: a sentence that starts
 * just before the part, or finishes just after, explains what is on screen in it.
 */
export function linesWithin(spoken: Array<SpokenLine>, range: PartRange): Array<SpokenLine> {
  return spoken.filter((line) => line.seconds >= range.start - 12 && line.seconds < range.end + 6);
}

/** How far apart two timestamps are; a long way when either is missing. */
function secondsBetween(a: string | undefined, b: string | undefined): number {
  const from = parseTimestampToSeconds(a);
  const to = parseTimestampToSeconds(b);
  return from === null || to === null ? Infinity : Math.abs(to - from);
}

const sameWords = (a: string | undefined, b: string | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
const samePaints = (a: Array<string> | undefined, b: Array<string> | undefined) =>
  (a ?? []).length > 0 &&
  (a ?? []).map((n) => n.toLowerCase()).sort().join('|') === (b ?? []).map((n) => n.toLowerCase()).sort().join('|');

/**
 * Puts the parts' answers together in order. A step still under way when one part ends
 * is usually written again at the start of the next: the two are made one, keeping the
 * earlier time and the fuller instruction.
 */
export function joinParts(
  parts: Array<PartAnswer>,
  /** Moments found by looking for the finished model on purpose: these come first. */
  found: PartAnswer['finishedModelShowcase'] = []
): PartAnswer {
  const steps: NonNullable<PartAnswer['steps']> = [];
  parts.forEach((part) => {
    (Array.isArray(part.steps) ? part.steps : []).forEach((step, i) => {
      const last = steps.at(-1);
      const straddles =
        i === 0 &&
        last !== undefined &&
        (sameWords(last.title, step.title) ||
          // Under another title, but the same paint on the same area within a minute: the same action.
          (sameWords(last.section, step.section) &&
            samePaints(last.paintsUsed, step.paintsUsed) &&
            secondsBetween(last.timestamp, step.timestamp) <= 60));
      if (!straddles) {
        steps.push(step);
        return;
      }
      steps[steps.length - 1] = {
        ...step,
        ...last,
        instruction:
          (step.instruction ?? '').length > (last.instruction ?? '').length ? step.instruction : last.instruction,
        instructorTip: last.instructorTip ?? step.instructorTip,
      };
    });
  });
  const moments = parts.map((part) => (Array.isArray(part.finishedModelShowcase) ? part.finishedModelShowcase : []));
  return {
    paints: parts.flatMap((part) => (Array.isArray(part.paints) ? part.paints : [])),
    steps,
    // The finished model is shown at the end, and often once at the very start:
    // those parts' moments first, so they are the ones kept if there are too many.
    finishedModelShowcase: [
      ...(Array.isArray(found) ? found : []),
      ...(moments.at(-1) ?? []),
      ...(moments.length > 1 ? moments[0] : []),
      ...moments.slice(1, -1).flat(),
    ].filter((moment, i, all) => all.findIndex((other) => other.timestamp === moment.timestamp) === i),
  };
}

/** The extra instruction a part is read under. */
export function partBrief(index: number, total: number, range: PartRange, clock: (seconds: number) => string): string {
  return `This is part ${index + 1} of ${total} of the video, from ${clock(range.start)} to ${clock(range.end)}. Report only what is done in this part.
Write every step in full. Say which paint or mix and the ratio if one is given, which brush or tool, exactly where on the model it goes, how it is put on, how many coats, and what it should look like when it is right. Keep what the instructor says to watch out for. One action per step: do not fold several into one, and do not shorten.
${index > 0 ? 'A step that was already under way when this part began is written down already: carry on from the first new action.' : ''}
finishedModelShowcase: only the times of frames in this part that show the whole model fully painted. In most parts there are none: then leave the list empty.
Give only paints, steps and finishedModelShowcase. The title, instructor, model and faction are settled separately.`;
}
