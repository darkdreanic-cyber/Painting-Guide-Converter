import { AlertTriangle } from 'lucide-react';
import type { Paint } from '../paints/core';
import { rangeOf } from '../paints/data/index';
import type { Mismatch } from '../paints/mismatch';
import { PaintSwatch } from './PaintSwatch';

const WHY = {
  'not-found': 'Not in the paint library under this name.',
  spelling: 'The paint library spells this differently.',
  maker: 'The paint library has this from another maker.',
} as const;

interface PaintMismatchBoxProps {
  mismatch: Mismatch | undefined;
  onAccept: (to: Paint) => void;
  onKeep: () => void;
}

/**
 * Under a paint that does not agree with the paint library: why, the library's nearest
 * paints to tap ("did you mean?"), and a way to say it is right as written.
 */
export function PaintMismatchBox({ mismatch, onAccept, onKeep }: PaintMismatchBoxProps) {
  if (!mismatch) {return null;}
  const { paint, kind, suggestions, byColour } = mismatch;
  return (
    <div role="group" aria-label={`${paint.name} does not match the paint library`} className="no-print mt-2 rounded-md border border-amber-300 bg-amber-50 p-2.5">
      <p className="flex items-start gap-1.5 text-xs font-medium text-amber-950">
        <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>
          {WHY[kind]}{' '}
          {suggestions.length > 0 ? (byColour ? 'Nearest in colour:' : 'Did you mean:') : 'Nothing in the library is close.'}
        </span>
      </p>
      <div className="mt-1.5 flex flex-col gap-1">
        {suggestions.map((to) => (
          <button
            key={to.id}
            type="button"
            onClick={() => onAccept(to)}
            aria-label={`Use ${to.name} (${rangeOf(to.range).label}) instead of ${paint.name}`}
            className="press flex min-h-11 items-center gap-2 rounded-md border border-amber-300 bg-surface px-2.5 text-left text-[13px] text-slate-900 hover:bg-amber-100"
          >
            <PaintSwatch size="sm" paint={{ name: to.name, brand: to.brand, range: rangeOf(to.range).label }} />
            <span className="min-w-0">
              <span className="font-medium">{to.name}</span>
              <span className="text-slate-600"> · {rangeOf(to.range).short}{to.type !== rangeOf(to.range).short ? ` ${to.type}` : ''}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={onKeep}
          className="press inline-flex min-h-11 items-center self-start rounded-md px-2 text-[13px] font-medium text-slate-700 hover:bg-amber-100"
        >
          Keep as written
        </button>
      </div>
    </div>
  );
}
