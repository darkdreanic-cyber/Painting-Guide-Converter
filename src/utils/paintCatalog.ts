// The catalogue of paints: some three thousand from eighteen ranges (Citadel, Vallejo, AK,
// Army Painter, Pro Acryl, Scale75 and more), so a paint a guide names is filed under the
// right maker, range and finish and always gets the same swatch, whichever video it came
// from. The lists and their colours are in ../paints/data; where they come from is in
// NOTICE.md. A colour on a screen only comes near a paint.
import type { PaintFinish } from '../types/paintingGuide.ts';
import type { Paint, PaintRangeId, PaintType } from '../paints/core.ts';
import { PAINTS, rangeOf } from '../paints/data/index.ts';

export interface KnownPaint {
  name: string;
  brand: string;
  range: string;
  finish: PaintFinish;
  hexColor: string;
}

/**
 * A paint name as it is compared: lower case, American spellings made British, and
 * punctuation, brand names and range words dropped. "Citadel Retributor Armor (Base)"
 * and "retributor armour" are the same paint.
 */
export function paintKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/\([^)]*\)/g, ' ')
    .replaceAll(/[’'`!.]/g, '')
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .replaceAll(/\b(citadel|colour|color|games workshop|gw|base|layer|shade|contrast|technical|dry|paint)\b/g, ' ')
    .replaceAll(/\barmor\b/g, 'armour')
    .replaceAll(/\bgray\b/g, 'grey')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

/**
 * A name squeezed to its letters and digits, for telling near-misses apart: a
 * transcript writes "Agrax Earth Shade" and "Baelor Brown" for Agrax Earthshade and
 * Balor Brown.
 */
function compactKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/\([^)]*\)/g, ' ')
    .replaceAll(/\b(citadel|colour|color|games workshop|gw|paint)\b/g, ' ')
    .replaceAll(/\barmor\b/g, 'armour')
    .replaceAll(/\bgray\b/g, 'grey')
    .replaceAll(/[^a-z0-9]+/g, '');
}

/** How many letters must be added, dropped or swapped to turn one word into the other, or `limit + 1` if more than `limit`. */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) {return limit + 1;}
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    // Every way through this row is already too far.
    if (best > limit) {return limit + 1;}
    previous = row;
  }
  return previous[b.length];
}

/** How a guide files a catalogue paint: Citadel by the kind of pot, as painters do; the others by the name of their line. */
const brandOf = (paint: Paint) => (paint.range === 'citadel' ? 'Citadel' : paint.brand);
const lineOf = (paint: Paint) => (paint.range === 'citadel' ? paint.type : rangeOf(paint.range).label);

const WASH: ReadonlySet<PaintType> = new Set(['Shade', 'Glaze', 'Transparent']);
const ONE_COAT: ReadonlySet<PaintType> = new Set(['Contrast', 'Instant']);
const PRIMER: ReadonlySet<PaintType> = new Set(['Primer', 'Spray']);

function finishOf(paint: Paint): PaintFinish {
  if (paint.metallic) {return 'Metallic';}
  if (WASH.has(paint.type)) {return 'Wash / Shade';}
  if (ONE_COAT.has(paint.type)) {return 'Contrast / Speedpaint';}
  if (PRIMER.has(paint.type)) {return 'Primer';}
  return paint.type === 'Technical' ? 'Technical' : 'Matte';
}

/** A catalogue paint in the words a guide files a paint under. */
export const asKnown = (paint: Paint): KnownPaint => ({
  name: paint.name,
  brand: brandOf(paint),
  range: lineOf(paint),
  finish: finishOf(paint),
  hexColor: paint.hex.toUpperCase(),
});

/**
 * Which pot a name means when a range has it several times over (a pot, an airbrush
 * version, a spray, the paint of that name sold before 2012): the ordinary pot.
 */
const ORDINARY: Array<PaintType> = [
  'Base', 'Layer', 'Tone', 'Matte', 'Metallic', 'Shade', 'Contrast', 'Instant', 'Glaze', 'Transparent', 'Technical', 'Dry', 'Fluorescent', 'Primer', 'Air', 'Spray', 'Classic',
];
const rank = (paint: Paint) => (paint.retired ? 100 : 0) + ORDINARY.indexOf(paint.type);

/** Other words a guide uses for a kind of pot. */
const ALSO_SAID: Array<[RegExp, PaintType]> = [[/airbrush/, 'Air'], [/\bwash\b/, 'Shade'], [/speedpaint|xpress|one.coat/, 'Contrast']];

/** The kinds of pot a guide's words speak of: "Macragge Blue (Air)", or a line called "Spray". */
function kindsSaid(said: string): Set<PaintType> {
  return new Set([
    ...ORDINARY.filter((type) => new RegExp(String.raw`\b${type.toLowerCase()}\b`).test(said)),
    ...ALSO_SAID.flatMap(([words, type]) => (words.test(said) ? [type] : [])),
  ]);
}

const exactly = (text: string) => text.trim().toLowerCase().replaceAll(/\s+/g, ' ');

/**
 * The best of several paints of one name: the one written exactly so ("German Grey
 * (Quick Gen)"), else the kind the guide spoke of, else the ordinary pot.
 */
function pick(paints: Array<Paint>, said: string, name: string): Paint | undefined {
  const kinds = kindsSaid(said);
  const wanted = exactly(name);
  const score = (paint: Paint) => (exactly(paint.name) === wanted ? -1000 : 0) + (kinds.has(paint.type) ? -500 : 0) + rank(paint);
  return [...paints].sort((a, b) => score(a) - score(b))[0];
}

/** The ranges a maker's name stands for. A line named with it ("Vallejo Game Color") narrows it down. */
const MAKERS: Array<[RegExp, Array<PaintRangeId>]> = [
  [/citadel|games workshop|\bgw\b/, ['citadel', 'tone-pro']],
  [/vallejo.*\bgame\b|\bgame colou?r|\bvgc\b|xpress/, ['vallejo-game']],
  [/vallejo.*\bair\b|\bmodel air|\bgame air|\bmecha\b/, ['vallejo-air']],
  [/vallejo.*\bmodel\b|\bmodel colou?r|\bvmc\b/, ['vallejo-model']],
  [/vallejo/, ['vallejo-model', 'vallejo-game', 'vallejo-air']],
  [/\bak\b|ak interactive|3rd gen|third gen/, ['ak']],
  [/army painter|warpaints|speedpaint|\btap\b/, ['army-painter']],
  [/pro ?acryl|monument/, ['pro-acryl']],
  [/scale ?75|scalecolou?r|scale colou?r/, ['scalecolor', 'fantasy-games', 'metal-alchemy', 'instant-colours']],
  [/green stuff|\bgsw\b/, ['green-stuff-world']],
  [/two thin coats|trans atlantis|\bttc\b/, ['two-thin-coats']],
  [/\bp3\b|privateer|steamforged/, ['p3']],
  [/\bionic\b|ammo|\bmig\b|big child/, ['ionic']],
  [/tt ?combat/, ['ttcombat']],
];

const lower = (text: string | undefined) => (text ?? '').trim().toLowerCase();

/**
 * The paints a stated maker could mean, or null when no maker was stated. Empty for a
 * maker the catalogue does not hold: its paints are left as the guide has them.
 */
function poolFor(maker: string): Array<Paint> | null {
  if (maker === '' || maker === 'other' || maker === 'unknown') {return null;}
  const ranges = new Set(MAKERS.find(([words]) => words.test(maker))?.[1]);
  // Inks, oils and pigments are listed together under their own makers' names.
  return PAINTS.filter((paint) => ranges.has(paint.range) || (paint.range === 'inks-oils' && maker.includes(paint.brand.toLowerCase())));
}

const BY_KEY = new Map<string, Array<Paint>>();
for (const paint of PAINTS) {
  const key = paintKey(paint.name);
  BY_KEY.set(key, [...(BY_KEY.get(key) ?? []), paint]);
}
const CITADEL = PAINTS.filter((paint) => paint.range === 'citadel');

/** How many paints the catalogue holds. */
export const KNOWN_PAINT_COUNT = PAINTS.length;

const found = new Map<string, Paint | null>();

/**
 * The catalogue's paint for a name as a guide gives it, with the maker and line it gave
 * if any. A paint of a maker the catalogue does not hold is left alone, since ranges
 * reuse each other's names. With no maker stated: the Citadel paint of that name, or the
 * one maker's that has it; a name several makers use ("Black") is anyone's, so no one's.
 */
export function catalogPaint(name: string, brand?: string, line?: string): Paint | undefined {
  const memo = `${name}|${brand ?? ''}|${line ?? ''}`;
  const before = found.get(memo);
  if (before !== undefined) {return before ?? undefined;}
  const said = `${lower(line)} ${lower(name)}`;
  const pool = poolFor(`${lower(brand)} ${lower(line)}`.trim());
  // Washes are often named without the word ("Devlan Mud" for Devlan Mud Wash), and a
  // spray or airbrush paint with it ("Macragge Blue spray").
  const sameName =
    BY_KEY.get(paintKey(name)) ??
    BY_KEY.get(paintKey(`${name} wash`)) ??
    BY_KEY.get(paintKey(name.replaceAll(/\b(spray|primer|air|airbrush)\b/gi, ' '))) ??
    [];
  let paint: Paint | undefined;
  if (pool) {
    paint = pick(sameName.filter((candidate) => pool.includes(candidate)), said, name) ?? nearestPaint(name, pool);
  } else {
    const citadel = sameName.filter((candidate) => candidate.range === 'citadel');
    const makers = new Set(sameName.map((candidate) => candidate.brand));
    paint = pick(citadel, said, name) ?? (makers.size === 1 ? pick(sameName, said, name) : undefined) ?? (sameName.length === 0 ? nearestPaint(name, CITADEL) : undefined);
  }
  found.set(memo, paint ?? null);
  return paint;
}

/** As catalogPaint, in the words a guide files a paint under. */
export function findKnownPaint(name: string, brand?: string, line?: string): KnownPaint | undefined {
  const paint = catalogPaint(name, brand, line);
  return paint && asKnown(paint);
}

/**
 * The paint a misheard or misspelt name most likely means, among `pool`: the same letters
 * with different spacing, or two letters out (one in a short name, three in a long one). Only when
 * exactly one name is that close; a name near two paints is left as it is.
 */
function nearestPaint(name: string, pool: Array<Paint>): Paint | undefined {
  if (pool.length === 0) {return undefined;}
  const byCompact = new Map<string, Array<Paint>>();
  for (const paint of pool) {
    const key = compactKey(paint.name);
    byCompact.set(key, [...(byCompact.get(key) ?? []), paint]);
  }
  // Range words are part of some names ("Agrax Earthshade") and a label on others
  // ("Macragge Blue Base"), so both readings are tried.
  for (const key of new Set([compactKey(name), paintKey(name).replaceAll(' ', '')])) {
    if (key.length < 6) {continue;}
    const exact = byCompact.get(key);
    if (exact) {return pick(exact, name.toLowerCase(), name);}
    const limit = key.length <= 6 ? 1 : key.length <= 14 ? 2 : 3;
    let best: string | undefined;
    let bestDistance = limit + 1;
    let tied = false;
    for (const candidate of byCompact.keys()) {
      const distance = editDistance(key, candidate, limit);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
        tied = false;
      } else if (distance === bestDistance && distance <= limit) {
        tied = true;
      }
    }
    if (best !== undefined && !tied) {return pick(byCompact.get(best) ?? [], name.toLowerCase(), name);}
  }
  return undefined;
}

/** Whether the catalogue holds the paints of a maker a guide names. False for no maker at all. */
export function holdsMaker(brand: string | undefined, line?: string): boolean {
  return (poolFor(`${lower(brand)} ${lower(line)}`.trim())?.length ?? 0) > 0;
}

/**
 * The catalogue paints whose names are nearest a name, of any maker, nearest first: for
 * asking "did you mean?". A third of the letters may differ; more than that is another paint.
 */
export function nearNames(name: string, count = 3): Array<Paint> {
  const key = compactKey(name);
  if (key.length < 4) {return [];}
  const limit = Math.max(2, Math.floor(key.length / 3));
  const scored: Array<{ paint: Paint; distance: number }> = [];
  const taken = new Set<string>();
  for (const paint of PAINTS) {
    // One of each name from each maker: the pot, not also its spray and its airbrush twin.
    const once = `${paint.brand}|${paint.name}`;
    if (taken.has(once)) {continue;}
    const distance = editDistance(key, compactKey(paint.name), limit);
    if (distance <= limit) {
      taken.add(once);
      scored.push({ paint: pick(PAINTS.filter((p) => p.brand === paint.brand && p.name === paint.name), '', paint.name) ?? paint, distance });
    }
  }
  // Nearest first; among equals Citadel, which most tutorials use.
  return scored
    .sort((a, b) => a.distance - b.distance || Number(b.paint.range === 'citadel') - Number(a.paint.range === 'citadel'))
    .slice(0, count)
    .map(({ paint }) => paint);
}

/** The paints of the maker a guide names, for matching by colour. Empty for a maker the catalogue lacks. */
export function makerPaints(brand: string | undefined, line?: string): Array<Paint> {
  return poolFor(`${lower(brand)} ${lower(line)}`.trim()) ?? [];
}

/** True when `name` is how the catalogue spells one of its paints, give or take case, brand and range words. */
export function isKnownSpelling(name: string): boolean {
  return BY_KEY.has(paintKey(name));
}

/**
 * The names of Citadel's pots, for telling a model how they are spelled: the ones most
 * tutorials use. Not every range: three thousand names would crowd out the video.
 */
export const KNOWN_PAINT_NAMES: ReadonlyArray<string> = Array.from(
  new Set(CITADEL.flatMap((paint) => (!paint.retired && paint.type !== 'Air' && paint.type !== 'Spray' ? [paint.name] : [])))
);
