// Bench tips: one standing reminder for each technique, shown beside a step that uses
// it. They are the app's words, never the instructor's, and nothing of them is stored in
// a guide: a tip is looked up from the step's technique each time it is shown. The
// lines are the editor's.
import type { GuideStep } from '../types/paintingGuide';
import { TECHNIQUES } from './techniques.ts';
import type { Technique } from './techniques.ts';

/** The reminder for each technique, by the technique's id. */
export const BENCH_TIPS: Readonly<Record<string, string>> = {
  priming: 'Spray in short passes from about 20 cm, and let the primer dry fully before the first coat.',
  zenithal: 'Spray the lighter colour from directly above only, and keep later coats thin so the shading shows through.',
  basecoat: 'Two thin coats, not one thick one; let each dry before the next.',
  shade: 'Guide the shade into the recesses and lift away any pools before they dry.',
  layer: 'Leave the last colour showing in the recesses; each layer covers a little less.',
  edge: 'Use the side of the brush, not the tip, and keep the line thin.',
  highlight: 'Place it where light would fall, and cover less than the layer beneath.',
  drybrush: 'Wipe almost all the paint off first, then brush lightly across the raised detail.',
  glaze: 'Thin until see-through, take the excess off the brush, and let each pass dry.',
  blend: 'Work while the paint is wet, and soften the join with a clean, damp brush.',
  stipple: 'Take most of the paint off an old brush, and dab; do not stroke.',
  contrast: 'Put it on generously over a light undercoat and leave it alone while it dries.',
  metal: 'Keep a separate water pot for metallics.',
  nmm: 'Decide where the light comes from first, and keep the brightest point small.',
  osl: 'Keep the glow brightest at its source and thinner as it spreads; nothing it lights should be brighter than the source.',
  weathering: 'Start with less than you think it needs; it is easier to add than to take away.',
  airbrush: 'Test the spray on paper first, and build the colour in light passes.',
  texture: 'Let the paste dry fully before drybrushing, and add tufts last.',
  varnish: 'Let everything dry fully before varnishing.',
};

export interface BenchTip {
  technique: Technique;
  line: string;
}

/** Every technique with its tip, in the order techniques are listed everywhere else. */
export const ALL_BENCH_TIPS: Array<BenchTip> = TECHNIQUES.flatMap((technique) => {
  const line = BENCH_TIPS[technique.id];
  return line ? [{ technique, line }] : [];
});

/**
 * Which technique a step's own technique names. Read loosely, as a guide writes it:
 * "Edge Highlighting", "edge highlight" and "Edge highlights" are all the edge highlight.
 * The first technique in the list that fits is taken, and the list puts the particular
 * before the general (an edge highlight before a highlight). Null when the step names
 * no technique, or one that is not in the list.
 */
export function techniqueNamed(name: string | undefined): Technique | null {
  const said = (name ?? '').trim().toLowerCase();
  if (!said) {return null;}
  return (
    TECHNIQUES.find((technique) => technique.name.toLowerCase() === said) ??
    TECHNIQUES.find((technique) => technique.words.test(said)) ??
    null
  );
}

/** The bench tip for a step: the one for its technique. Null when it names none that has one. */
export function benchTipFor(step: Pick<GuideStep, 'technique'>): BenchTip | null {
  const technique = techniqueNamed(step.technique);
  const line = technique ? BENCH_TIPS[technique.id] : undefined;
  return technique && line ? { technique, line } : null;
}

/**
 * `text` with a bench tip put in at `at` (the cursor), or at the end. It becomes the
 * guide's own words from then on, so it is set off from what is either side of it by a
 * space and nothing more.
 */
export function withTipInserted(text: string, line: string, at?: number | null): string {
  const cursor = at === undefined || at === null || at < 0 || at > text.length ? text.length : at;
  const before = text.slice(0, cursor);
  const after = text.slice(cursor);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^\s/.test(after) ? ' ' : '';
  return `${before}${lead}${line}${trail}${after}`;
}
