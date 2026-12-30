import { matchWord } from '../paints/core';
import { rangeOf } from '../paints/data/index';
import type { GuidePaint } from '../paints/look';
import { swapFor } from '../paints/swap';
import type { SwapTarget } from '../paints/swap';
import { PaintSwatch } from './PaintSwatch';

/**
 * Under a guide's paint: what to use in its place from the range, or the shelf, the guide
 * is being shown in. Nothing for a paint the catalogue does not hold.
 */
export function PaintSwapLine({ paint, target, className = '' }: { paint: GuidePaint; target: SwapTarget; className?: string }) {
  const swap = swapFor(paint, target);
  if (!swap) {return null;}
  const where = target.kind === 'owned' ? 'on your shelf' : `in ${rangeOf(target.range).label}`;
  if (swap.same) {
    return <p className={`text-xs font-medium text-emerald-800 ${className}`}>{target.kind === 'owned' ? 'On your shelf' : 'In this range'}</p>;
  }
  if (!swap.to) {
    return <p className={`text-xs text-slate-600 ${className}`}>Nothing {where} does this job</p>;
  }
  return (
    <p className={`flex items-center gap-1.5 text-xs leading-snug text-slate-700 ${className}`}>
      <span aria-hidden="true">→</span>
      <PaintSwatch size="sm" paint={{ name: swap.to.name, brand: swap.to.brand, range: rangeOf(swap.to.range).label }} />
      <span>
        <span className="font-medium text-slate-900">{swap.to.name}</span>{' '}
        <span className="text-slate-600">
          {rangeOf(swap.to.range).short} · {matchWord(swap.distance ?? 99)}
        </span>
      </span>
    </p>
  );
}
