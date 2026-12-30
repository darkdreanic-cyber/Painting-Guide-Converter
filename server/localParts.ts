// Reading a video in parts. One request for a whole video gives a local model a thin
// spread of frames and room for only a summary; a request for every few minutes gives
// it a closer look and room to write each step out in full. The parts are then put
// together, and one last request settles what was being painted.
import { GUIDE_EXTRACTION_SCHEMA } from '../src/services/guideExtraction.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import { parseTimestampToSeconds } from '../src/utils/guideDb.ts';
import type { SpokenLine } from './transcript.ts';
import { settledMoments } from './videoShots.ts';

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
export function showcaseTimes(durationSeconds: number, cuts: Array<number> = []): Array<number> {
  // Where the video's shots are known, look into the longest of them: a long, settled
  // shot is how a tutorial shows the model off.
  const openingShots = settledMoments(cuts, 0, Math.min(durationSeconds * 0.08, 120), 3);
  const closingShots = settledMoments(cuts, durationSeconds * 0.72, durationSeconds, 11);
  if (openingShots && closingShots) {return [...openingShots, ...closingShots];}
  const opening = [0.01, 0.03, 0.05].map((share) => Math.min(share * durationSeconds, 90 * (share / 0.05)));
  // A long sign-off can push the last good look at the model well before the end.
  const closing = Array.from({ length: 11 }, (_, i) => durationSeconds * (0.78 + (i * 0.215) / 10));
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

type DraftStep = NonNullable<PartAnswer['steps']>[number];

/** The words of an instruction, for telling the same instruction told twice. */
const told = (step: DraftStep) => (step.instruction ?? '').toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

/** True when two steps are one action written down twice. */
function isRepeat(earlier: DraftStep, later: DraftStep, adjacent: boolean): boolean {
  const sameTitle = sameWords(earlier.title, later.title);
  const sameArea = sameWords(earlier.section, later.section);
  const paints = samePaints(earlier.paintsUsed, later.paintsUsed);
  const apart = secondsBetween(earlier.timestamp, later.timestamp);
  // Word for word the same instruction is a repeat whatever else differs.
  if (told(earlier).length > 20 && told(earlier) === told(later)) {return true;}
  // The same step by name: on the same area with the same paints, or at about the same moment.
  if (sameTitle && ((sameArea && paints) || apart <= 30)) {return true;}
  // Next to each other under another title, but the same paint on the same area within a minute.
  return adjacent && sameArea && paints && apart <= 60;
}

/**
 * Steps with each action written once. A model reading a video in parts tells some
 * steps again in a later part, and one left to run sometimes repeats itself outright.
 * The first telling keeps its place and its time, and takes the fuller instruction.
 */
export function withoutRepeats(steps: Array<DraftStep>): Array<DraftStep> {
  const kept: Array<DraftStep> = [];
  for (const step of steps) {
    const index = kept.findIndex((earlier, i) => isRepeat(earlier, step, i === kept.length - 1));
    if (index === -1) {
      kept.push(step);
      continue;
    }
    const earlier = kept[index];
    kept[index] = {
      ...step,
      ...earlier,
      instruction: (step.instruction ?? '').length > (earlier.instruction ?? '').length ? step.instruction : earlier.instruction,
      instructorTip: earlier.instructorTip ?? step.instructorTip,
    };
  }
  return kept;
}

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
  const steps = withoutRepeats(parts.flatMap((part) => (Array.isArray(part.steps) ? part.steps : [])));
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
Write every step in full. Say which paint or mix and the ratio if one is given, which brush or tool, exactly where on the model it goes, how it is put on, how many coats, and what it should look like when it is right. One action per step: do not fold several into one, and do not shorten.
All of that belongs in the instruction. instructorTip is for one thing only: the single most useful warning or reason the instructor gives for this step, in one short sentence. Leave it out when there is none.
${index > 0 ? 'A step that was already under way when this part began is written down already: carry on from the first new action.' : ''}
finishedModelShowcase: only the times of frames in this part that show the whole model fully painted. In most parts there are none: then leave the list empty.
Give only paints, steps and finishedModelShowcase. The title, instructor, model and faction are settled separately.`;
}

/** The longest an instructor's tip is let run. */
const TIP_CHARS = 220;

/**
 * An instructor's tip, kept to a sentence or two. A local model asked for detail will
 * write a paragraph here; the detail belongs in the instruction, where it also is.
 */
export function shortTip(tip: string | undefined): string | undefined {
  const text = (tip ?? '').replaceAll(/\s+/g, ' ').trim();
  if (!text) {return undefined;}
  if (text.length <= TIP_CHARS) {return text;}
  let kept = '';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (`${kept} ${sentence}`.trim().length > TIP_CHARS) {break;}
    kept = `${kept} ${sentence}`.trim();
  }
  // One sentence too long by itself: cut at a word.
  return kept || `${text.slice(0, TIP_CHARS).replace(/\s+\S*$/, '')}…`;
}

/** True for a name a model gave when it would not commit to one. */
export function isUnnamed(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' || /^(unknown|unspecified|unnamed|none|n\/a|not (stated|specified|known|given))\b/i.test(text);
}

/** A file's name as a title: no extension, underscores as spaces. */
const fileTitle = (fileName: string) => fileName.replace(/\.[^.]+$/, '').replaceAll(/[_]+/g, ' ').replaceAll(/\s+/g, ' ').trim();

/** The names on one line of the library summary ("Factions: A; B"). */
const libraryNames = (context: string | undefined, label: string) =>
  (new RegExp(`^${label}: (.*)$`, 'm').exec(context ?? '')?.[1] ?? '').split(';').map((name) => name.trim()).filter(Boolean);

/**
 * Fills in what a local model left as "Unknown" from what the file itself says: a title
 * from its name, the instructor the person gave, and a faction or model the library
 * already has when the file's name or folder mentions exactly one of them.
 */
export function settleIdentity(
  answer: GeneratedGuideJson,
  source: Pick<GuideSourceParams, 'fileName' | 'folderPath' | 'instructorHint' | 'libraryContext'>
): GeneratedGuideJson {
  const where = `${source.fileName} ${source.folderPath ?? ''}`.toLowerCase();
  const namedIn = (label: string) => {
    const found = libraryNames(source.libraryContext, label).filter((name) => where.includes(name.toLowerCase()));
    return found.length === 1 ? found[0] : undefined;
  };
  const title = typeof answer.title === 'string' && !/\bunknown\b/i.test(answer.title) && answer.title.trim() ? answer.title : fileTitle(source.fileName);
  return {
    ...answer,
    title,
    instructor: isUnnamed(answer.instructor) ? (source.instructorHint ?? answer.instructor) : answer.instructor,
    model: { ...answer.model, name: isUnnamed(answer.model?.name) ? (namedIn('Models') ?? answer.model?.name) : answer.model?.name },
    faction: { ...answer.faction, name: isUnnamed(answer.faction?.name) ? (namedIn('Factions') ?? answer.faction?.name) : answer.faction?.name },
  };
}
