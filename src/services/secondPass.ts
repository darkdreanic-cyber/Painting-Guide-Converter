// The second look at a video. The commonest fault in a new guide is a step left out, or
// two made into one. So once the guide is written, the same video is gone through
// again with the steps already found in hand, asking only what is missing and what
// should be two steps, and the answer is worked into the guide in the order filmed.
// Shared by the server and the browser, by Gemini and the model on this computer.
import { parseTimestampToSeconds } from '../utils/guideDb.ts';
import { GUIDE_EXTRACTION_SCHEMA } from './guideExtraction.ts';
import type { GeneratedGuideJson } from './guideExtraction.ts';

type DraftStep = NonNullable<GeneratedGuideJson['steps']>[number];
type DraftPaint = NonNullable<GeneratedGuideJson['paints']>[number];

const STEP_SCHEMA = GUIDE_EXTRACTION_SCHEMA.properties.steps.items;

export const SECOND_PASS_SCHEMA = {
  type: 'object',
  properties: {
    missed: {
      type: 'array',
      description: 'Steps the tutorial shows or says that no step of the guide covers. Empty when nothing was missed.',
      items: {
        type: 'object',
        properties: {
          after: { type: 'integer', description: 'The number of the existing step this one comes after; 0 for before the first.' },
          step: STEP_SCHEMA,
        },
        required: ['after', 'step'],
      },
    },
    merged: {
      type: 'array',
      description: 'Steps of the guide that cover more than one paint, or more than one part of the model. Empty when none does.',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer', description: 'The number of the merged step.' },
          steps: {
            type: 'array',
            description: 'The steps that replace it, in order: two or more, each one paint on one area, each written in full.',
            items: STEP_SCHEMA,
          },
        },
        required: ['stepNumber', 'steps'],
      },
    },
    newPaints: {
      type: 'array',
      description: 'Any paint used in the steps above that is not in the paint list given. Usually empty.',
      items: GUIDE_EXTRACTION_SCHEMA.properties.paints.items,
    },
  },
  required: ['missed', 'merged', 'newPaints'],
} as const;

/** The second look's brief. The editor's words: change them there, not here. */
export const SECOND_PASS_SYSTEM = `You are checking a painting guide against the tutorial it was made from. You are given the tutorial again and the guide's steps as first written, numbered, each with its time.
Go through the tutorial from start to finish and find only these two faults:
MISSED: something goes on the model or its base and no step covers it. That includes a touch-up, the tidying of a mistake, and anything that is not a paint (masking, texture paste, tufts, varnish), when the tutorial shows or says them. A further coat of the same paint on the same area, or a wait for it to dry, is not a missed step: it belongs in the instruction of the step it follows.
MERGED: one step covers more than one paint, or more than one part of the model. One paint on one area is one step; a different paint (or mix), or a different part of the model, is a new step, and so is coming back to an area later, after other work.
For each fault, give the steps that should be there, written in full: title and instruction as directions starting with the verb, the paint names spelled exactly as in the paint list, the section, the part, the time it starts and the time to photograph it. For a missed step, say which existing step it comes after (0 for before the first). For a merged step, give its number and the steps that replace it, in order.
Do not rewrite a step that is right. Do not reorder steps that are in the order done. Do not add a step for anything the tutorial does not show or say. Do not split a step that uses one paint on one area, however long it is.
If nothing was missed or merged, return empty lists. Return strictly valid JSON matching the schema.`;

/** Added to the brief for a reader that is shown frames, not the video, so its times are ones it saw. */
export const SECOND_PASS_TIMES_SHOWN = 'Every time you give must be one of the times you were shown.';

const oneLine = (text: unknown, max: number) => String(text ?? '').replaceAll(/\s+/g, ' ').trim().slice(0, max);

/** The steps and paints already found, as the second look is given them. */
export function secondPassPrompt(first: GeneratedGuideJson, instructionChars = 400): string {
  const steps = (Array.isArray(first.steps) ? first.steps : []).map((step, i) => {
    const paints = Array.isArray(step.paintsUsed) && step.paintsUsed.length > 0 ? step.paintsUsed.join(', ') : 'none named';
    return `${i + 1}. [${oneLine(step.timestamp, 12) || 'no time'}] ${oneLine(step.section, 60)} | ${oneLine(step.title, 120)} | paints: ${oneLine(paints, 200)} | ${oneLine(step.instruction, instructionChars)}`;
  });
  const paints = (Array.isArray(first.paints) ? first.paints : []).map((paint) => oneLine(paint.name, 80)).filter(Boolean);
  return [
    `The guide written from this tutorial has ${steps.length} ${steps.length === 1 ? 'step' : 'steps'}:`,
    steps.join('\n') || '(none)',
    `Its paints: ${paints.join(', ') || '(none)'}.`,
    'Go through the tutorial again and report what was missed and what was merged.',
  ].join('\n\n');
}

const sameText = (a: unknown, b: unknown) => oneLine(a, 500).toLowerCase() === oneLine(b, 500).toLowerCase();
const startOf = (step: DraftStep) => parseTimestampToSeconds(typeof step.timestamp === 'string' ? step.timestamp : undefined);

/** A step from the second look that can be used: it says what to do, under some name. */
function usable(value: unknown): DraftStep | null {
  if (!value || typeof value !== 'object') {return null;}
  const step = value as DraftStep;
  return oneLine(step.title, 10) && oneLine(step.instruction, 10) ? step : null;
}

/** Whether a step said to be missing is one the guide already has. */
function alreadyThere(step: DraftStep, steps: Array<DraftStep>): boolean {
  const at = startOf(step);
  return steps.some((have) => {
    if (oneLine(step.instruction, 500).length > 20 && sameText(have.instruction, step.instruction)) {return true;}
    const haveAt = startOf(have);
    return sameText(have.title, step.title) && at !== null && haveAt !== null && Math.abs(at - haveAt) <= 20;
  });
}

/** Puts a step where it falls in the order filmed, leaving the others as they were. */
function placeByTime(steps: Array<DraftStep>, step: DraftStep): void {
  const at = startOf(step);
  if (at === null) {
    steps.push(step);
    return;
  }
  // After the last step that begins no later than it does.
  let after = -1;
  steps.forEach((have, i) => {
    const haveAt = startOf(have);
    if (haveAt !== null && haveAt <= at) {after = i;}
  });
  steps.splice(after + 1, 0, step);
}

export interface SecondPassResult {
  guide: GeneratedGuideJson;
  /** Steps the second look found missing, now in the guide. */
  added: number;
  /** Steps the second look made into more than one. */
  split: number;
}

/**
 * The guide with the second look's findings worked in. Anything in the answer that
 * cannot be used is passed over, so an answer that is nonsense changes nothing.
 */
export function applySecondPass(first: GeneratedGuideJson, review: unknown): SecondPassResult {
  const original = Array.isArray(first.steps) ? first.steps : [];
  const answer = (review && typeof review === 'object' ? review : {}) as {
    missed?: unknown;
    merged?: unknown;
    newPaints?: unknown;
  };

  // Each of the guide's steps, with what takes its place and what follows it. Worked out
  // against the numbers the list was given with, then laid out in one go.
  const slots = original.map((step) => ({ steps: [step], split: false }));
  const before: Array<DraftStep> = [];
  const following = new Map<number, Array<DraftStep>>();

  for (const entry of Array.isArray(answer.merged) ? answer.merged : []) {
    const { stepNumber, steps: into } = (entry ?? {}) as { stepNumber?: unknown; steps?: unknown };
    const index = Number(stepNumber) - 1;
    const slot = slots[index];
    const parts = (Array.isArray(into) ? into : []).flatMap((part) => usable(part) ?? []);
    if (!Number.isInteger(index) || !slot || slot.split || parts.length < 2) {continue;}
    const [whole] = slot.steps;
    slot.split = true;
    // A part keeps what the whole step said of where it is and when, unless it says otherwise.
    slot.steps = parts.map((part) => ({
      ...part,
      section: oneLine(part.section, 80) ? part.section : whole.section,
      part: part.part ?? whole.part,
      variation: part.variation ?? whole.variation,
      timestamp: startOf(part) === null ? whole.timestamp : part.timestamp,
    }));
  }

  // Then what was missed. A second look that sends the whole guide back as "missed" adds
  // nothing: those steps are already there.
  const laidOut = () => [...before, ...slots.flatMap((slot, i) => [...slot.steps, ...(following.get(i) ?? [])])];
  const unplaced: Array<DraftStep> = [];
  let added = 0;
  for (const entry of Array.isArray(answer.missed) ? answer.missed : []) {
    const { after, step: given } = (entry ?? {}) as { after?: unknown; step?: unknown };
    const step = usable(given);
    if (!step || alreadyThere(step, [...laidOut(), ...unplaced])) {continue;}
    added += 1;
    const index = Number(after) - 1;
    if (after !== undefined && after !== null && Number.isInteger(index) && index === -1) {before.push(step);}
    else if (Number.isInteger(index) && slots[index]) {following.set(index, [...(following.get(index) ?? []), step]);}
    // No place given, or no such step: where it falls by its time.
    else {unplaced.push(step);}
  }
  const steps = laidOut();
  for (const step of unplaced) {placeByTime(steps, step);}

  const split = slots.filter((slot) => slot.split).length;
  const paints: Array<DraftPaint> = Array.isArray(first.paints) ? [...first.paints] : [];
  if (added > 0 || split > 0) {
    for (const paint of Array.isArray(answer.newPaints) ? answer.newPaints : []) {
      const name = oneLine((paint as DraftPaint | null)?.name, 80);
      if (name && !paints.some((have) => sameText(have.name, name))) {paints.push(paint as DraftPaint);}
    }
  }

  return {
    guide: { ...first, paints, steps: steps.map((step, i) => ({ ...step, stepNumber: i + 1 })) },
    added,
    split,
  };
}

/** While the second look runs. */
export const SECOND_PASS_PROGRESS = 'Checking for missed or merged steps...';

/** Said when the second look did not finish, and the guide stands as first written. */
export const SECOND_PASS_SKIPPED = 'The second look for missed steps did not finish; the guide is as first written.';

/** What the second look changed, for whoever reads the guide over. Null when it changed nothing. */
export function secondPassNote(added: number, split: number): string | null {
  const did = [
    added > 0 ? `added ${added} ${added === 1 ? 'step' : 'steps'}` : '',
    split > 0 ? `split ${split}` : '',
  ].filter(Boolean);
  return did.length > 0 ? `A second look ${did.join(' and ')}: read them against the video.` : null;
}

/**
 * Makes the second look and works it into the guide. `ask` sends the brief and the
 * steps found so far with the source, and returns the answer's text. If the second
 * look fails for any reason but being cancelled (or one the caller will come back for),
 * the guide stands as first written, with a note: a guide in hand is not thrown away for want of a check. When it changes
 * the guide, a note says what, so the new steps can be read against the video.
 */
/** How many times a second look that failed for a passing reason is come back for, before the guide stands without it. */
export const SECOND_LOOK_COME_BACKS = 2;

export async function withSecondPass(
  firstJson: string,
  ask: (prompt: string) => Promise<string | undefined>,
  options: {
    signal?: AbortSignal;
    onWarning?: (message: string) => void;
    /**
     * Told what this look changed, in place of the note: for a video looked at in parts,
     * where one note at the end says what all the looks did between them.
     */
    onChanged?: (added: number, split: number) => void;
    /**
     * Whether a failure should stop the guide being made, for whoever keeps the first answer
     * and can come back for the second look: every video is to have one, not most.
     */
    comeBackFor?: (error: unknown) => boolean;
    /** How much of each step's instruction the second look is shown: less for a model that can hold less. */
    instructionChars?: number;
  } = {}
): Promise<string> {
  let first: GeneratedGuideJson;
  try {
    first = JSON.parse(firstJson) as GeneratedGuideJson;
  } catch {
    // Not a guide at all: whoever reads it next says so.
    return firstJson;
  }
  if (!first || typeof first !== 'object') {return firstJson;}
  try {
    const answer = (await ask(secondPassPrompt(first, options.instructionChars)))?.trim();
    if (!answer) {throw new Error('The second look came back empty.');}
    const result = applySecondPass(first, JSON.parse(answer));
    const note = secondPassNote(result.added, result.split);
    if (!note) {return firstJson;}
    if (options.onChanged) {options.onChanged(result.added, result.split);}
    else {options.onWarning?.(note);}
    return JSON.stringify(result.guide);
  } catch (error) {
    if (options.signal?.aborted || options.comeBackFor?.(error)) {throw error;}
    console.warn('Second look failed:', error instanceof Error ? error.message : error);
    options.onWarning?.(SECOND_PASS_SKIPPED);
    return firstJson;
  }
}
