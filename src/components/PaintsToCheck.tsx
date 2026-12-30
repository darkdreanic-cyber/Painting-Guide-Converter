import { AlertTriangle } from 'lucide-react';
import { useMemo } from 'react';
import type { Paint } from '../paints/core';
import { rangeOf } from '../paints/data/index';
import { sharedMismatches } from '../paints/mismatch';
import type { PaintingGuide } from '../types/paintingGuide';
import { PaintSwatch } from './PaintSwatch';

const WHY = {
  'not-found': 'not in the paint library under this name',
  spelling: 'spelt differently in the paint library',
  maker: 'from another maker in the paint library',
} as const;

interface PaintsToCheckProps {
  /** The whole library. */
  guides: Array<PaintingGuide>;
  /** Puts the paint right, or with null keeps it as written, in every guide that writes it this way. */
  onFix: (key: string, to: Paint | null, name: string) => void;
}

/**
 * Every paint that does not agree with the paint library, once each however many guides
 * write it that way: one tap on "did you mean" puts it right in all of them.
 */
export function PaintsToCheck({ guides, onFix }: PaintsToCheckProps) {
  const shared = useMemo(() => sharedMismatches(guides), [guides]);
  if (shared.length === 0) {return null;}
  return (
    <section aria-labelledby="paints-to-check" className="mb-5 rounded-md border border-amber-300 bg-amber-50 p-4">
      <h3 id="paints-to-check" className="flex items-center gap-2 text-sm font-semibold text-amber-950">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {shared.length} {shared.length === 1 ? 'paint does' : 'paints do'} not match the paint library
      </h3>
      <p className="mt-0.5 text-[13px] text-amber-950">A choice here is made in every guide that writes the paint this way, in its paint list and its steps.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {shared.map((each) => (
          <li key={each.key} aria-label={each.name} className="rounded-md border border-amber-200 bg-surface p-3">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <PaintSwatch paint={each.places[0].paint} size="sm" />
              <span className="font-semibold text-slate-900">{each.name}</span>
              <span className="text-[13px] text-slate-600">
                {each.brand && !/^(unknown|other)$/i.test(each.brand) ? `${each.brand} · ` : ''}
                {WHY[each.kind]} · in {each.places.length} {each.places.length === 1 ? 'guide' : 'guides'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-slate-700">
                {each.suggestions.length === 0 ? 'Nothing in the library is close.' : each.byColour ? 'Nearest in colour:' : 'Did you mean:'}
              </span>
              {each.suggestions.map((to) => (
                <button
                  key={to.id}
                  type="button"
                  onClick={() => onFix(each.key, to, each.name)}
                  aria-label={`Use ${to.name} (${rangeOf(to.range).label}) instead of ${each.name} in ${each.places.length} ${each.places.length === 1 ? 'guide' : 'guides'}`}
                  className="press inline-flex min-h-11 items-center gap-2 rounded-md border border-amber-300 bg-surface px-2.5 text-left text-[13px] text-slate-900 hover:bg-amber-100"
                >
                  <PaintSwatch size="sm" paint={{ name: to.name, brand: to.brand, range: rangeOf(to.range).label }} />
                  <span>
                    <span className="font-medium">{to.name}</span>
                    <span className="text-slate-600"> · {rangeOf(to.range).short}</span>
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onFix(each.key, null, each.name)}
                aria-label={`Keep ${each.name} as written`}
                className="press inline-flex min-h-11 items-center rounded-md px-2 text-[13px] font-medium text-slate-700 hover:bg-amber-100"
              >
                Keep as written
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
