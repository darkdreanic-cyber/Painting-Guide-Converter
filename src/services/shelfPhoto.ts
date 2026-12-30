// Reading a photo of a shelf of paints: a model reads the labels on the pots, and each
// name it reads is matched to the paint library. Shared by the browser and the local app.
import type { Paint } from '../paints/core.ts';
import { catalogPaint, nearNames, paintKey } from '../utils/paintCatalog.ts';

export const SHELF_SYSTEM = `You read the labels of hobby paint pots and bottles in a photo of someone's paint collection.
List every paint whose name you can read on its label: the name exactly as printed, and its maker or range if the label, the shape of the pot or the logo shows it (Citadel, Vallejo, Army Painter, AK, Pro Acryl, Scale75, Two Thin Coats and so on).
Only what you can actually read. A pot whose label is hidden, blurred or turned away is left out: do not guess a paint from its colour. List each paint once, even if there are two pots of it.`;

export const SHELF_SCHEMA = {
  type: 'object',
  properties: {
    paints: {
      type: 'array',
      description: 'Every paint whose label can be read, each once.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'The paint\'s name, as printed on the label.' },
          brand: { type: 'string', description: 'The maker or range, if it can be told. Empty otherwise.' },
        },
        required: ['name', 'brand'],
      },
    },
  },
  required: ['paints'],
};

export const SHELF_MESSAGE = 'Read the labels of the paints in this photo.';

export interface ShelfFind {
  /** What was read off the label. */
  read: { name: string; brand: string };
  /** The library's paint for it, when it has one. */
  paint?: Paint;
  /** True when the name was not exactly a paint's, and the library's nearest was taken. */
  guessed: boolean;
}

/**
 * What a model read off the shelf, matched to the paint library: each paint once, those
 * the library knows first. A label near a paint's name but not exactly it is matched to
 * the nearest and marked as a guess, for the painter to confirm.
 */
export function matchShelf(raw: unknown): Array<ShelfFind> {
  const list = (raw as { paints?: unknown } | null)?.paints;
  const seen = new Set<string>();
  const finds: Array<ShelfFind> = [];
  for (const item of Array.isArray(list) ? (list as Array<{ name?: unknown; brand?: unknown } | null>) : []) {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    if (name.length < 3) {continue;}
    const brand = typeof item?.brand === 'string' ? item.brand.trim() : '';
    const exact = catalogPaint(name, brand) ?? catalogPaint(name);
    const paint = exact ?? nearNames(name, 1)[0];
    const key = paint?.id ?? `?${name.toLowerCase()}`;
    if (seen.has(key)) {continue;}
    seen.add(key);
    // Any name that is not the paint's own, letter for letter, was put right by a guess.
    finds.push({ read: { name, brand }, paint, guessed: paint !== undefined && paintKey(paint.name) !== paintKey(name) });
  }
  return [...finds.filter((find) => find.paint), ...finds.filter((find) => !find.paint)];
}
