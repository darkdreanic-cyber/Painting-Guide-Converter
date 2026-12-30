import { useState } from 'react';
import { lookOf } from '../../paints/look';
import type { PaintColor } from '../../types/paintingGuide';

interface PotRowProps {
  paints: Array<Pick<PaintColor, 'id' | 'name' | 'brand' | 'finish' | 'hexColor'>>;
  /** What the row is, for someone who cannot see it. */
  label: string;
}

/**
 * A guide's paints as pot lids you can tap: the name of the one tapped is written
 * underneath, since a lid alone only says its colour and a tablet has no hover.
 */
export function PotRow({ paints, label }: PotRowProps) {
  const [shownId, setShownId] = useState<string | null>(null);
  const shown = paints.find((paint) => paint.id === shownId);
  if (paints.length === 0) {return null;}

  return (
    <div className="mt-2">
      <ul aria-label={label} className="flex flex-wrap justify-center">
        {paints.map((paint) => (
          <li key={paint.id}>
            <button
              type="button"
              aria-label={paint.name}
              aria-pressed={paint.id === shownId}
              onClick={() => setShownId((was) => (was === paint.id ? null : paint.id))}
              className="flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
            >
              <span
                className={`dab size-7 transition-[scale] duration-200 ease-out ${
                  paint.id === shownId ? 'scale-125' : ''
                }`}
                style={{ background: lookOf(paint).fill }}
              />
            </button>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-1 min-h-5 text-center text-[13px] leading-5 text-slate-700">
        {shown ? (
          <>
            <span className="font-semibold text-slate-900">{shown.name}</span>
            <span aria-hidden="true"> · </span>
            {shown.brand}
            <span aria-hidden="true"> · </span>
            {shown.finish}
          </>
        ) : (
          <span className="text-slate-500">Tap a paint for its name</span>
        )}
      </p>
    </div>
  );
}
