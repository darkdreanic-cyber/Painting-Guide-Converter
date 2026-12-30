import { useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { plateOf, plateOfColour } from '../paints/data/plate';
import { onSurfaces, surfacesVersion } from '../paints/data/surface';
import { lookOf, paintFill } from '../paints/look';
import type { GuidePaint } from '../paints/look';

const SIZES = { xs: 'swatch-xs', sm: 'swatch-sm', md: '', lg: 'swatch-lg', xl: 'swatch-xl' } as const;
const IS_COLOUR = /^#[0-9a-f]{6}$/i;

interface PaintSwatchProps {
  /** The paint as the guide holds it. With neither it nor a colour, the swatch is an empty box that keeps its place. */
  paint?: GuidePaint | undefined;
  /** A colour that is not a paint, such as two paints mixed. */
  hex?: string;
  /** xs 16px, sm 22px, md 38px, lg 64px, xl 82px. */
  size?: keyof typeof SIZES;
  /** On a dark surface, where a dark paint would otherwise be lost: a light line round the swatch. */
  onDark?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The colour of a paint, and the only way the app draws one: a plate of nine raised tiles.
 * A paint the catalogue knows is drawn in its measured colour, which shows how it shades in
 * the grooves, how a metallic shines and how a wash pools. Any other colour is drawn as the
 * same plate in a plain matt paint, so swatches side by side are all one kind of thing.
 */
export function PaintSwatch({ paint, hex, size = 'md', onDark = false, className = '', style }: PaintSwatchProps) {
  // Drawn again when the measured textures arrive, a moment after the app starts.
  useSyncExternalStore(onSurfaces, surfacesVersion, surfacesVersion);
  const dark = onDark ? 'swatch-on-dark' : '';
  if (!paint && !hex) {
    return <span aria-hidden="true" className={`swatch ${SIZES[size]} ${className}`} style={{ background: 'transparent', ...style }} />;
  }
  const look = paint ? lookOf(paint) : undefined;
  const colour = look?.hex ?? hex ?? '';
  const known = look?.known;
  const plate = known ? plateOf(known) : IS_COLOUR.test(colour) ? plateOfColour(colour) : undefined;
  if (!plate) {
    // A colour that is not written as #RRGGBB: shown as it is, in the same box.
    return <span aria-hidden="true" title={colour} className={`swatch ${SIZES[size]} ${dark} ${className}`} style={{ background: colour, ...style }} />;
  }
  return (
    <span
      aria-hidden="true"
      title={colour}
      className={`swatch plate ${SIZES[size]} ${plate.kind === 'paint' ? '' : `plate-${plate.kind}`} ${plate.grain ? 'plate-grain' : ''} ${dark} ${className}`}
      style={{ ...plate.style, '--flat': known ? paintFill(known) : colour, ...style } as CSSProperties}
    />
  );
}
