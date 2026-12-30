// The colour of a mix. When a step mixes paints ("2:1 Kantor Blue and Abaddon Black"),
// the swatch shows roughly what comes off the palette rather than leaving it to be
// imagined. Light is averaged, which is near enough to tell a mix at a glance; real
// pigments do not mix quite so simply.
import type { GuideStep } from '../types/paintingGuide.ts';
import { rgb } from './colour.ts';
import type { Paint } from './core.ts';
import { knownPaint } from './look.ts';
import type { GuidePaint } from './look.ts';

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** The colour of paints mixed in the given parts, as "#RRGGBB". */
export function mixColour(hexes: Array<string>, parts: Array<number>): string {
  const total = hexes.reduce((sum, _, i) => sum + (parts[i] ?? 1), 0) || 1;
  const light = [0, 0, 0];
  hexes.forEach((hex, i) => {
    rgb(hex).forEach((channel, c) => {
      light[c] += (toLinear(channel / 255) * (parts[i] ?? 1)) / total;
    });
  });
  return `#${light.map((value) => Math.round(Math.min(1, Math.max(0, fromLinear(value))) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export interface StepMix {
  paints: Array<Paint>;
  /** How many parts of each, in the same order: [2, 1]. Equal parts when the step gives none. */
  parts: Array<number>;
  /** "2:1", or "equal parts". */
  ratio: string;
  hex: string;
}

const SAYS_MIX = /\bmix(es|ed|ing|ture)?\b|\bblend of\b|\bcombin(e|ed|ing)\b|\b(equal|\d+) parts?\b/i;
const RATIO = /\b(\d{1,2})\s*:\s*(\d{1,2})(?:\s*:\s*(\d{1,2}))?\b/;
/** Thinning a paint is not mixing two: "2:1 with water", "1:1 with medium". */
const THINNING = /\b(water|medium|thinner|flow improver|lahmian)\b/i;

/**
 * The mix a step makes, when it says it mixes two or three paints the catalogue knows.
 * Null for a step that uses its paints one after another, or thins a single paint.
 */
export function mixOf(step: Pick<GuideStep, 'paintsUsed' | 'instruction' | 'thinningRatio' | 'title'>, paints: Array<GuidePaint>): StepMix | null {
  const byName = new Map(paints.map((paint) => [paint.name.toLowerCase(), paint]));
  const known = step.paintsUsed.flatMap((name) => knownPaint(byName.get(name.toLowerCase()) ?? { name }) ?? []);
  if (known.length < 2 || known.length > 3) {return null;}
  // A wash or a texture paint in the list is being used over the others, not stirred into them.
  if (known.some((paint) => paint.type === 'Technical' || paint.type === 'Spray' || paint.type === 'Primer')) {return null;}
  const text = `${step.title} ${step.instruction} ${step.thinningRatio ?? ''}`;
  if (!SAYS_MIX.test(text)) {return null;}
  const stated = RATIO.exec(text);
  // A ratio said of water is how thin the paint is, not how the paints are mixed.
  const after = stated ? text.slice(stated.index, stated.index + stated[0].length + 24) : '';
  const numbers = stated && !THINNING.test(after) ? stated.slice(1).flatMap((n) => (n ? [Number(n)] : [])) : [];
  const parts = numbers.length === known.length && numbers.every((n) => n > 0) ? numbers : known.map(() => 1);
  return {
    paints: known,
    parts,
    ratio: parts.every((part) => part === parts[0]) ? 'equal parts' : parts.join(':'),
    hex: mixColour(known.map((paint) => paint.hex), parts),
  };
}
