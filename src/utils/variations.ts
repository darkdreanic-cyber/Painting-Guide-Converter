// Alternatives within a guide. A tutorial often shows the same part painted more than one
// way: light skin, then dark skin; a red scheme and a blue one. Those are kept apart as
// options of that part, each with its own steps, rather than run together as one recipe.
//
// An option is written into the step's section, as "Skin (option: Light skin)": it needs
// no field of its own, reads sensibly wherever a section is shown, and can be typed by
// hand in the editor.
import type { GuideStep } from '../types/paintingGuide.ts';

const OPTION = /^(.*?)\s*\(option:\s*(.+?)\)\s*$/i;

export interface SectionParts {
  /** The part of the model: "Skin". */
  part: string;
  /** The alternative, when the step belongs to one: "Light skin". */
  option?: string;
}

/** A section as its part and, if it names one, its option. */
export function splitSection(section: string): SectionParts {
  const [, part, option] = OPTION.exec(section.trim()) ?? [];
  return option ? { part: part.trim() || option.trim(), option: option.trim() } : { part: section.trim() };
}

/** A section naming an option of a part. With no option, the part alone. */
export function joinSection(part: string, option: string | undefined): string {
  const named = option?.trim();
  return named ? `${part.trim()} (option: ${named})` : part.trim();
}

/** A section as it is shown: "Skin · Light skin". */
export function sectionLabel(section: string): string {
  const { part, option } = splitSection(section);
  return option ? `${part} · ${option}` : part;
}

const key = (text: string) => text.trim().toLowerCase();

export interface OptionGroup {
  /** The part these are alternatives for. */
  part: string;
  /** The alternatives, in the order the guide gives them. */
  options: Array<string>;
  /** The steps of the group, by their place in the guide (from 0), with the option each belongs to. */
  steps: Array<{ index: number; option: string }>;
}

/**
 * The places where a guide offers a choice: runs of steps on one part of the model that
 * name two or more options. A part with a single named option is no choice, and is left
 * as ordinary steps.
 */
export function optionGroups(steps: Array<Pick<GuideStep, 'section'>>): Array<OptionGroup> {
  const groups: Array<OptionGroup> = [];
  let open: OptionGroup | null = null;
  steps.forEach((step, index) => {
    const { part, option } = splitSection(step.section);
    if (!option || (open && key(open.part) !== key(part))) {
      open = null;
    }
    if (!option) {return;}
    if (!open) {
      open = { part, options: [], steps: [] };
      groups.push(open);
    }
    const known = open.options.find((name) => key(name) === key(option));
    if (!known) {open.options.push(option);}
    open.steps.push({ index, option: known ?? option });
  });
  return groups.filter((group) => group.options.length >= 2);
}

/** For each choice in a guide (by the place of its first step), the option taken. */
export type Choices = { [firstStep: number]: string | undefined };

/**
 * The steps to follow, by their place in the guide, once a choice is made at each fork:
 * the steps of the options not taken are left out. Where nothing has been chosen the
 * first option is taken.
 */
export function pathThrough(steps: Array<Pick<GuideStep, 'section'>>, choices: Choices = {}): Array<number> {
  const skipped = new Set<number>();
  for (const group of optionGroups(steps)) {
    const wanted = choices[group.steps[0].index];
    const taken = group.options.find((name) => key(name) === key(wanted ?? '')) ?? group.options[0];
    for (const step of group.steps) {
      if (step.option !== taken) {skipped.add(step.index);}
    }
  }
  return steps.flatMap((_, index) => (skipped.has(index) ? [] : [index]));
}
