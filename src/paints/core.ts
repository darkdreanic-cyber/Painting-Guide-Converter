// What a paint is, and how alike two paints are. The catalogue itself is in ./data.
// Brought over from the Kill Team dashboard's painting pages, which keep the same lists.
import { difference, lab } from './colour.ts';

export type PaintRangeId =
  | 'citadel' | 'ak' | 'vallejo-model' | 'vallejo-game' | 'vallejo-air' | 'army-painter' | 'tone-pro' | 'pro-acryl' | 'scalecolor' | 'metal-alchemy'
  | 'instant-colours' | 'fantasy-games' | 'green-stuff-world' | 'inks-oils' | 'two-thin-coats' | 'p3' | 'ionic' | 'ttcombat';

export type PaintType =
  | 'Base' | 'Layer' | 'Tone' | 'Matte' | 'Metallic' | 'Shade' | 'Glaze' | 'Contrast' | 'Instant' | 'Transparent' | 'Dry' | 'Air' | 'Technical'
  | 'Fluorescent' | 'Primer' | 'Spray' | 'Classic';

export interface Paint {
  /** `<range>:<name>`. */
  id: string;
  name: string;
  brand: string;
  range: PaintRangeId;
  type: PaintType;
  hex: string;
  /** Of a shade or one-coat paint: how light it is on raised areas and how dark where it gathers. */
  tones?: [light: string, dark: string];
  metallic?: true;
  /** No longer in the maker's shop. */
  retired?: true;
}

/** A name as it is written in an id: lower case, no accents or apostrophes, dashes between words. */
export function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
}

/** Paints that do the same job: a wash is no stand-in for a base paint, nor a gold for a yellow. */
type Job = 'metallic' | 'wash' | 'effect' | 'paint';

const WASHES: ReadonlySet<PaintType> = new Set(['Shade', 'Glaze', 'Contrast', 'Instant', 'Transparent']);

export function jobOf(paint: Paint): Job {
  if (paint.metallic) {return 'metallic';}
  if (WASHES.has(paint.type)) {return 'wash';}
  return paint.type === 'Technical' ? 'effect' : 'paint';
}

export interface Match {
  paint: Paint;
  /** CIEDE2000: about 1 is the smallest difference a trained eye sees, 5 is close, 10 is clearly another colour. */
  distance: number;
  sameJob: boolean;
}

/** The paints most like one, best first; those that do the same job come before those that don't. */
export function similarPaints(to: Paint, among: Array<Paint>, count = 8): Array<Match> {
  const target = lab(to.hex);
  const job = jobOf(to);
  return among
    .flatMap((paint): Array<Match> =>
      paint.id !== to.id && !paint.retired && jobOf(paint) !== 'effect'
        ? [{ paint, distance: difference(target, lab(paint.hex)), sameJob: jobOf(paint) === job }]
        : []
    )
    .sort((a, b) => Number(b.sameJob) - Number(a.sameJob) || a.distance - b.distance)
    .slice(0, count);
}

/** In a word, how close a stand-in is. */
export function matchWord(distance: number): string {
  return distance < 2.5 ? 'Nearly the same' : distance < 6 ? 'Close' : distance < 12 ? 'Similar' : 'Different';
}
