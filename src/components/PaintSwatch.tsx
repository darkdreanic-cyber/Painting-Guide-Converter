import type { CSSProperties } from 'react';
import { plateOf } from '../paints/data/plate';
import { lookOf, paintFill } from '../paints/look';
import type { GuidePaint } from '../paints/look';

const SIZES = { sm: 'swatch-sm', md: '', lg: 'swatch-lg', xl: 'swatch-xl' } as const;

interface PaintSwatchProps {
  /** The paint as the guide holds it. Missing, the swatch is an empty box that keeps its place. */
  paint: GuidePaint | undefined;
  /** sm is always one flat colour: nine tiles do not fit in it. */
  size?: keyof typeof SIZES;
  className?: string;
  style?: CSSProperties;
}

/**
 * The colour of a paint. A paint the catalogue knows is drawn as a plate of nine raised
 * tiles in its measured colour, which shows how it shades in the grooves, how a metallic
 * shines and how a wash pools. Any other paint is a flat box of the colour the guide gave.
 */
export function PaintSwatch({ paint, size = 'md', className = '', style }: PaintSwatchProps) {
  const look = lookOf(paint);
  if (!look.known || size === 'sm') {
    return (
      <span
        aria-hidden="true"
        title={paint ? look.hex : undefined}
        className={`swatch ${SIZES[size]} ${className}`}
        style={{ background: paint ? look.fill : 'transparent', ...style }}
      />
    );
  }
  const plate = plateOf(look.known);
  return (
    <span
      aria-hidden="true"
      title={look.hex}
      className={`swatch plate ${SIZES[size]} ${plate.kind === 'paint' ? '' : `plate-${plate.kind}`} ${plate.grain ? 'plate-grain' : ''} ${className}`}
      style={{ ...plate.style, '--flat': paintFill(look.known), ...style } as CSSProperties}
    />
  );
}
