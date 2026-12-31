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
    missingSteps: {
      type: 'array',
      description: 'Steps shown or described in the source that are not in the list given. Empty when none is missing.',
      items: STEP_SCHEMA,
    },
    splitSteps: {
      type: 'array',
      description: 'Steps in the list given that hold more than one step. Empty when every step is one paint on one area.',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer', description: 'The number of the step in the list given.' },
          into: {
            type: 'array',
            description: 'The steps it should be, in order: two or more, each one paint on one area, each written in full with its own timestamp.',
            items: STEP_SCHEMA,
          },
        },
        required: ['stepNumber', 'into'],
      },
    },
    newPaints: {
      type: 'array',
      description: 'Paints used in the steps above that are not in the paint list given.',
      items: GUIDE_EXTRACTION_SCHEMA.properties.paints.items,
    },
  },
  required: ['missingSteps', 'splitSteps', 'newPaints'],
} as const;

export const SECOND_PASS_SYSTEM = `You are checking a miniature painting guide against the tutorial it was written from. The guide's steps are listed for you. Go through the whole tutorial again, from start to finish, and report only what the list gets wrong in these two ways.

A STEP IS ONE PAINT ON ONE AREA. A different paint, or a different part of the model, is a new step. A mix of paints applied together counts as one paint.

1. MISSING STEPS. Anything the painter does to the model that no step in the list covers: a coat, a wash, a glaze, a highlight, a correction, a varnish, a basing step. Easy to miss: a quick second highlight, tidying up with the base colour, a small detail (eyes, lenses, gems, pouches, purity seals), and anything done near the start or the end. Write each one out in full, as a step of the guide, with the time it starts.

2. MERGED STEPS. A step in the list that uses two or more paints one after another, or covers two or more areas. Give its number and the steps it should be, each written in full with its own time. Do not split a step only to reword it.

Do not repeat a step that is already in the list. Do not report differences of wording. If the list is complete and every step is one paint on one area, return empty lists: most of the time only a few things, or nothing, will need changing.

Any paint used in what you add that is not in the paint list given goes in newPaints.`;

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
    'Go through the tutorial again and report the steps that are missing and the steps that should be more than one.',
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
    missingSteps?: unknown;
    splitSteps?: unknown;
    newPaints?: unknown;
  };

  // Splits first, by the numbers the list was given with.
  const replacements = new Map<number, Array<DraftStep>>();
  for (const entry of Array.isArray(answer.splitSteps) ? answer.splitSteps : []) {
    const { stepNumber, into } = (entry ?? {}) as { stepNumber?: unknown; into?: unknown };
    const index = Number(stepNumber) - 1;
    const whole = original[index];
    const parts = (Array.isArray(into) ? into : []).flatMap((part) => usable(part) ?? []);
    if (!Number.isInteger(index) || !whole || parts.length < 2 || replacements.has(index)) {continue;}
    replacements.set(
      index,
      parts
        // A part keeps what the whole step said of where it is and when, unless it says otherwise.
        .map((part) => ({
          ...part,
          section: oneLine(part.section, 80) ? part.section : whole.section,
          part: part.part ?? whole.part,
          variation: part.variation ?? whole.variation,
          timestamp: startOf(part) === null ? whole.timestamp : part.timestamp,
        }))
        .map((part, order) => ({ part, order }))
        .sort((a, b) => (startOf(a.part) ?? 0) - (startOf(b.part) ?? 0) || a.order - b.order)
        .map(({ part }) => part)
    );
  }
  const steps = original.flatMap((step, i) => replacements.get(i) ?? [step]);

  // Then what was missing, each where it falls. A second look that sends the whole guide
  // back as "missing" adds nothing: those steps are already there.
  let added = 0;
  const missing = (Array.isArray(answer.missingSteps) ? answer.missingSteps : []).flatMap((step) => usable(step) ?? []);
  for (const step of missing) {
    if (alreadyThere(step, steps)) {continue;}
    placeByTime(steps, step);
    added += 1;
  }

  const paints: Array<DraftPaint> = Array.isArray(first.paints) ? [...first.paints] : [];
  if (added > 0 || replacements.size > 0) {
    for (const paint of Array.isArray(answer.newPaints) ? answer.newPaints : []) {
      const name = oneLine((paint as DraftPaint | null)?.name, 80);
      if (name && !paints.some((have) => sameText(have.name, name))) {paints.push(paint as DraftPaint);}
    }
  }

  return {
    guide: { ...first, paints, steps: steps.map((step, i) => ({ ...step, stepNumber: i + 1 })) },
    added,
    split: replacements.size,
  };
}

/** Said when the second look could not be made, and the guide stands as first written. */
export const SECOND_PASS_SKIPPED =
  'The second look for missed or merged steps could not be made, so this guide has been through once. Check its steps against the video.';

/**
 * Makes the second look and works it into the guide. `ask` sends the brief and the
 * steps found so far with the source, and returns the answer's text. If the second
 * look fails for any reason but being cancelled, the guide stands as first written,
 * with a note: a guide in hand is not thrown away for want of a check.
 */
export async function withSecondPass(
  firstJson: string,
  ask: (prompt: string) => Promise<string | undefined>,
  options: {
    signal?: AbortSignal;
    onWarning?: (message: string) => void;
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
    return result.added > 0 || result.split > 0 ? JSON.stringify(result.guide) : firstJson;
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    console.warn('Second look failed:', error instanceof Error ? error.message : error);
    options.onWarning?.(SECOND_PASS_SKIPPED);
    return firstJson;
  }
}
