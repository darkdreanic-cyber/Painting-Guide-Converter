// How a guide's paint is shown: by the catalogue's measured colour where the catalogue
// knows the paint, otherwise by the colour the guide itself holds.
import { catalogPaint } from '../utils/paintCatalog.ts';
import type { Paint } from './core.ts';

/** A paint as a guide holds it; only the name is needed to look it up. */
export interface GuidePaint {
  name: string;
  brand?: string;
  range?: string;
  hexColor?: string;
}

/** The catalogue's paint for a guide's paint, if it has one. */
export function knownPaint(paint: GuidePaint): Paint | undefined {
  return catalogPaint(paint.name, paint.brand, paint.range);
}

/** A paint's colour as a CSS background: shades and one-coat paints run from their light tone to the dark one. */
export function paintFill(paint: Paint, direction = '135deg'): string {
  return paint.tones ? `linear-gradient(${direction}, ${paint.tones[0]} 10%, ${paint.hex}, ${paint.tones[1]} 90%)` : paint.hex;
}

export interface PaintLook {
  /** The catalogue's paint, when it has this one. */
  known?: Paint;
  /** One colour for the paint, as "#RRGGBB". */
  hex: string;
  /** A CSS background: a wash shows its light and dark tone. */
  fill: string;
}

const FALLBACK = '#94A3B8';

/** The colours to show a guide's paint in. */
export function lookOf(paint: GuidePaint | undefined): PaintLook {
  const known = paint && knownPaint(paint);
  if (known) {return { known, hex: known.hex.toUpperCase(), fill: paintFill(known) };}
  const hex = paint?.hexColor || FALLBACK;
  return { hex, fill: hex };
}
