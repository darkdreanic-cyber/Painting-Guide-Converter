// What a step still needs before its guide can be saved, in the editor's words.
import type { GuideStep } from '../../types/paintingGuide';

/** What step number `number` lacks: "Step 3 needs a title." Null when it has both a title and an instruction. */
export function stepNeeds(step: Pick<GuideStep, 'title' | 'instruction'>, number: number): string | null {
  const [title, instruction] = [step.title.trim() !== '', step.instruction.trim() !== ''];
  if (title && instruction) {return null;}
  const needs = !title && !instruction ? 'a title and an instruction' : title ? 'an instruction' : 'a title';
  return `Step ${number} needs ${needs}.`;
}

const list = (numbers: Array<number>) =>
  numbers.length <= 1 ? numbers.join('') : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1) ?? ''}`;

/** "2 steps need attention: 3 and 7." Null when every step has what it needs. */
export function stepsNeedingAttention(steps: Array<Pick<GuideStep, 'title' | 'instruction'>>): string | null {
  const numbers = steps.flatMap((step, i) => (stepNeeds(step, i + 1) ? [i + 1] : []));
  if (numbers.length === 0) {return null;}
  return `${numbers.length} ${numbers.length === 1 ? 'step needs' : 'steps need'} attention: ${list(numbers)}.`;
}

/** The steps with two of them changed places and all renumbered. Unchanged when either place is not there. */
export function withStepMoved<T extends { stepNumber: number }>(steps: Array<T>, from: number, to: number): Array<T> {
  if (from === to || from < 0 || to < 0 || from >= steps.length || to >= steps.length) {return steps;}
  const moved = [...steps];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return moved.map((step, i) => ({ ...step, stepNumber: i + 1 }));
}

/**
 * Whether moving a step between two neighbouring places crosses the place painting has
 * reached. Progress is "the last step finished", so such a move changes which steps count as done.
 */
export function crossesProgress(reached: number | undefined, total: number, from: number, to: number): boolean {
  const done = reached ?? 0;
  return done > 0 && done < total && Math.min(from, to) === done - 1 && Math.abs(from - to) === 1;
}

/**
 * Whether adding or removing a step at a place (counting from 0) changes which steps
 * count as done: it does when the place is before the one painting has reached.
 */
export function changesProgress(reached: number | undefined, place: number): boolean {
  return (reached ?? 0) > 0 && place < (reached ?? 0);
}
