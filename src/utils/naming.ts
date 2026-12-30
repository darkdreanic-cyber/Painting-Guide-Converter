// Names a model would not commit to. "Unknown" is an answer of a kind, but nothing to
// print on a nameplate.

/** True for a blank, or a word that only says the name is not known. */
export function isUnnamed(value: unknown): boolean {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' || /^(unknown|unspecified|unnamed|none|n\/a|not (stated|specified|known|given|shown))\b/i.test(text);
}

/** The given facts that say something, joined for one line: "Character · 28mm", or just "28mm". */
export function namedOnly(values: Array<string | undefined>, between = ' · '): string {
  return values.filter((value) => !isUnnamed(value)).join(between);
}

/**
 * What a tutorial is about, from its title, for when nobody could name the model: a
 * technique video paints a face or an axe, not a kit. "Painting Faces - Light Skin"
 * gives "Faces - Light Skin"; a series name in front or behind is left off.
 */
export function subjectFromTitle(title: string): string {
  const inside = /\(([^()]{3,})\)\s*$/.exec(title)?.[1];
  const series = /\b(citadel )?(masterclass|tutorial|painting guide|paint ?along)\b|\b(part|ep|episode)\.?\s*\d+\b/gi;
  const cut = (inside ?? title)
    .split(/\s+[-–—|]\s+|:\s+/)
    .map((piece) => piece.replaceAll(series, ' ').replaceAll(/\s+/g, ' ').trim())
    .filter((piece) => piece.length > 1)
    .join(' - ');
  return cut.replace(/^(how to paint|painting|paint)\s+(an? |the |your )?/i, '').trim() || title.trim();
}
