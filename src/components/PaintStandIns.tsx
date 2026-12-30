import { matchWord } from '../paints/core';
import { alternatives } from '../paints/data/alternatives';
import { rangeOf } from '../paints/data/index';
import { knownPaint } from '../paints/look';
import type { GuidePaint } from '../paints/look';
import { PaintSwatch } from './PaintSwatch';

/**
 * What could be used in place of a paint: the closest paints of other makers that do the
 * same job, and for another maker's paint the closest Citadel one first. Nothing for a
 * paint the catalogue does not hold.
 */
export function PaintStandIns({ paint, className = '' }: { paint: GuidePaint; className?: string }) {
  const known = knownPaint(paint);
  const stands = known ? alternatives(known) : [];
  if (stands.length === 0) {return null;}
  return (
    <details className={`group/stand ${className}`}>
      <summary className="no-print inline-flex min-h-9 cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium text-link hover:text-link-strong [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="transition-transform duration-200 ease-out group-open/stand:rotate-90">›</span>
        Similar paints
      </summary>
      <ul aria-label={`In place of ${paint.name}`} className="mt-1 space-y-1.5 pb-1">
        {stands.map((stand) => {
          const names = stand.paints.map((p) => p.name).join(' + ');
          const how = stand.why ?? (stand.distance === undefined ? 'Named by a painter as its stand-in' : matchWord(stand.distance));
          return (
            <li key={stand.paints.map((p) => p.id).join('+')} className="flex items-start gap-2 text-xs leading-snug text-slate-700">
              <span className="mt-px flex shrink-0">
                {stand.paints.map((p) => (
                  <PaintSwatch key={p.id} size="sm" paint={{ name: p.name, brand: p.brand, range: rangeOf(p.range).label }} />
                ))}
              </span>
              <span>
                <span className="font-medium text-slate-900">
                  {names}
                  {stand.ratio ? ` ${stand.ratio}` : ''}
                  {stand.thin && stand.paints[0].type !== 'Air' ? ', thinned' : ''}
                </span>{' '}
                <span className="text-slate-600">
                  {rangeOf(stand.paints[0].range).short} · {how}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
