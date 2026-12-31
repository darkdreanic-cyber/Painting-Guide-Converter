// Reading a video in parts. One request for a whole video gives a local model a thin
// spread of frames and room for only a summary; a request for every few minutes gives
// it a closer look and room to write each step out in full. The parts are then put
// together, and one last request settles what was being painted.
import { GUIDE_EXTRACTION_SCHEMA } from '../src/services/guideExtraction.ts';
import { isUnnamed, subjectFromTitle } from '../src/utils/naming.ts';
import type { GeneratedGuideJson, GuideSourceParams } from '../src/services/guideExtraction.ts';
import { parseTimestampToSeconds } from '../src/utils/guideDb.ts';
import { editDistance } from '../src/utils/paintCatalog.ts';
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
    // First, so that it is written first: what is read off the screen then informs the rest.
    onScreenText: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Every piece of writing that can be read in these frames, exactly as written and each once: captions, paint names, labels on pots, lists, titles. Empty when there is none.',
    },
    paints: properties.paints,
    steps: properties.steps,
    finishedModelShowcase: properties.finishedModelShowcase,
  },
  required: ['onScreenText', 'paints', 'steps', 'finishedModelShowcase'],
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

export type PartAnswer = Pick<GeneratedGuideJson, 'paints' | 'steps' | 'finishedModelShowcase'> & {
  /** Writing read off the frames, as the model gave it. */
  onScreenText?: unknown;
};

/** The most parts a video is read in: beyond this each part simply covers longer. */
const MOST_PARTS = 10;

/** How many parts to read a video in, given how long each should be. A short video is read whole. */
export function partCount(durationSeconds: number, partSeconds: number): number {
  return Math.min(MOST_PARTS, Math.max(1, Math.round(durationSeconds / partSeconds)));
}

/**
 * How much room a part's answer is given, in tokens. A part of the usual length gets the
 * usual room. A very long video is read in at most ten parts, so its parts cover longer
 * and hold more steps: those get room in proportion, up to twice the usual. With the
 * usual room a part of twelve minutes ran out mid-answer and its steps were lost.
 */
export function partAnswerTokens(partSeconds: number, usualSeconds: number, usualTokens: number): number {
  const longer = usualSeconds > 0 ? partSeconds / usualSeconds : 1;
  return Math.round(usualTokens * Math.min(2, Math.max(1, longer)));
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

/** The writing read off the screen in every part, each piece once, in the order it appeared. */
export function screenText(parts: Array<PartAnswer>): Array<string> {
  const seen = new Set<string>();
  const texts: Array<string> = [];
  for (const part of parts) {
    for (const piece of Array.isArray(part.onScreenText) ? part.onScreenText : []) {
      const text = typeof piece === 'string' ? piece.replaceAll(/\s+/g, ' ').trim().slice(0, 120) : '';
      if (text.length < 2 || seen.has(text.toLowerCase())) {continue;}
      seen.add(text.toLowerCase());
      texts.push(text);
    }
  }
  return texts.slice(0, 80);
}

const lettersOf = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '');

/** "MACRAGGE BLUE" as it would be written in a list of paints. */
const asName = (text: string) =>
  text === text.toUpperCase() ? text.toLowerCase().replaceAll(/\b[a-z]/g, (letter) => letter.toUpperCase()) : text;

/**
 * The names that could be paints among the writing read off the screen: each line, and
 * each piece of a line set off by punctuation ("Base: Macragge Blue, 2:1 with water").
 */
function namesOnScreen(texts: Array<string>): Array<string> {
  return texts
    .flatMap((text) => [text, ...text.split(/\s*[,;:|/+&•·()]\s*|\s+-\s+|\s+and\s+|\s+with\s+/i)])
    .flatMap((piece) => {
      const name = piece.trim();
      return name.length >= 5 && name.length <= 40 && /[a-z]/i.test(name) && !/^\d/.test(name) ? [name] : [];
    });
}

/**
 * A paint name respelled the way the screen spells it, when the screen shows exactly one
 * name that is nearly it. A transcript writes "Baelor Brown" and "Vallejo Bone Wight";
 * the caption has it right, for any maker's paint.
 */
export function spelledAsOnScreen(name: string, texts: Array<string>): string {
  const key = lettersOf(name);
  if (key.length < 6) {return name;}
  const limit = key.length <= 14 ? 2 : 3;
  let best: string | undefined;
  let bestDistance = limit + 1;
  let tied = false;
  for (const candidate of namesOnScreen(texts)) {
    const distance = editDistance(key, lettersOf(candidate), limit);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
      tied = false;
    } else if (distance === bestDistance && distance <= limit && lettersOf(candidate) !== lettersOf(best ?? '')) {
      tied = true;
    }
  }
  // Already as on screen but for case and spacing: leave the writer's own form.
  return best && !tied && bestDistance > 0 ? asName(best) : name;
}

type DraftStep = NonNullable<PartAnswer['steps']>[number];

/** The words of an instruction, for telling the same instruction told twice. */
const told = (step: DraftStep) => (step.instruction ?? '').toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

/** A step told again by a later part comes within this long of its first telling. */
const RETOLD_WITHIN_SECONDS = 10 * 60;

/**
 * Whether two instructions say much the same: most of their words shared, or one of
 * them saying next to nothing, which is a part's passing mention of the step before it.
 */
function alike(a: string, b: string): boolean {
  const [first, second] = [a, b].map((text) => new Set(text.split(' ').filter((word) => word.length > 3)));
  if (first.size < 3 || second.size < 3) {return true;}
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared / Math.min(first.size, second.size) >= 0.6;
}

/** True when two steps are one action written down twice. */
function isRepeat(earlier: DraftStep, later: DraftStep, adjacent: boolean): boolean {
  // Two ways of painting the same part (light skin, dark skin) are not one step told twice.
  if (!sameWords(earlier.variation as string | undefined, later.variation as string | undefined)) {return false;}
  const sameTitle = sameWords(earlier.title, later.title);
  const sameArea = sameWords(earlier.section, later.section);
  const paints = samePaints(earlier.paintsUsed, later.paintsUsed);
  const apart = secondsBetween(earlier.timestamp, later.timestamp);
  // Word for word the same instruction is a repeat whatever else differs.
  if (told(earlier).length > 20 && told(earlier) === told(later)) {return true;}
  // The same step by name: at about the same moment, or on the same area with the same
  // paints not long after. A later part tells a step again within minutes; the same name,
  // area and paint much further on is the painter coming back to it, and a step of its own.
  if (sameTitle && (apart <= 30 || (sameArea && paints && !(apart > RETOLD_WITHIN_SECONDS)))) {return true;}
  // Next to each other under another title, with the same paint on the same area within a
  // minute: one action only if it is told in much the same words, or at almost the same
  // moment. A basecoat and then a glaze of the same red on the same cloak are two steps.
  return adjacent && sameArea && paints && apart <= 60 && (apart <= 15 || alike(told(earlier), told(later)));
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
  const onScreen = screenText(parts);
  const asOnScreen = (name: unknown) => (typeof name === 'string' ? spelledAsOnScreen(name, onScreen) : '');
  return {
    onScreenText: onScreen,
    paints: parts
      .flatMap((part) => (Array.isArray(part.paints) ? part.paints : []))
      .map((paint) => {
        const name = asOnScreen(paint.name);
        // A name put right from the screen was, in the end, read off the screen.
        return name === paint.name ? paint : { ...paint, name, evidence: 'on-screen' };
      }),
    steps: steps.map((step) => ({
      ...step,
      paintsUsed: Array.isArray(step.paintsUsed) ? step.paintsUsed.map(asOnScreen) : step.paintsUsed,
    })),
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
Begin by reading the frames: onScreenText is every caption, paint name, pot label or list you can read in them, exactly as written. A name read there is spelled right, which a transcript's is not: use the on-screen spelling for that paint, and give its evidence as "on-screen" or "label".
Write every step in full. Say which paint or mix and the ratio if one is given, which brush or tool, exactly where on the model it goes, how it is put on, how many coats, and what it should look like when it is right. One paint on one area is one step; a different paint (or mix), or a different part of the model, starts a new step; further coats of the same paint on the same area belong to that step. Do not fold several into one, and do not shorten.
All of that belongs in the instruction. instructorTip is for one thing only: the single most useful warning or reason the instructor gives for this step, in one short sentence. Leave it out when there is none.
${index > 0 ? 'A step that was already under way when this part began is written down already: carry on from the first new action.' : ''}
finishedModelShowcase: only the times of frames in this part that show the whole model fully painted. In most parts there are none: then leave the list empty.
Give only onScreenText, paints, steps and finishedModelShowcase. The title, instructor, model and faction are settled separately.`;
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
export { isUnnamed };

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
    // Still unnamed: a technique video paints a face or an axe, not a kit, and its title says which.
    model: { ...answer.model, name: isUnnamed(answer.model?.name) ? (namedIn('Models') ?? subjectFromTitle(title)) : answer.model?.name },
    faction: { ...answer.faction, name: isUnnamed(answer.faction?.name) ? (namedIn('Factions') ?? answer.faction?.name) : answer.faction?.name },
  };
}
