import { useEffect, useRef } from 'react';
import { PaintSwatch } from '../PaintSwatch';
import { X } from 'lucide-react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { usePresenceOpen } from '../Presence';
import { iconButton } from './styles';

interface PaintsSheetProps {
  guide: PaintingGuide;
  /**
   * At the bench: the steps on the way being taken, by their place in the guide. Steps are
   * then numbered along that way, as the bench numbers them, and the other ways' left out.
   */
  path?: Array<number>;
  onClose: () => void;
}

/** Every pot a guide needs, to lay out on the bench before the first step. */
export function PaintsSheet({ guide, path, onClose }: PaintsSheetProps) {
  const open = usePresenceOpen();
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {return;}
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {return;}
      // Only the sheet closes, not whatever it was opened over.
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paints-sheet-title"
    >
      <div className="fade-in-out absolute inset-0 bg-slate-950/40" onClick={onClose} aria-hidden="true" />
      <div className="sheet-right relative flex h-full w-full max-w-sm flex-col bg-surface shadow-xl">
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 py-2.5 pr-2.5 pl-5">
          <div className="min-w-0">
            <h2 id="paints-sheet-title" className="text-base font-semibold text-slate-900">
              Paints to lay out
            </h2>
            <p className="truncate text-[13px] text-slate-600">
              {guide.paints.length} for {guide.model.name}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close paints" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <ul className="flex-1 divide-y divide-slate-200 overflow-y-auto overscroll-contain">
          {guide.paints.map((paint) => {
            const steps = (path ?? guide.steps.map((_, i) => i)).flatMap((i, order) =>
              guide.steps[i]?.paintsUsed.includes(paint.name) ? [order + 1] : []
            );
            return (
              <li key={paint.id} className="flex items-center gap-4 px-5 py-3">
                <PaintSwatch paint={paint} size="lg" />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{paint.name}</p>
                  <p className="text-[13px] text-slate-600">
                    {paint.brand}
                    <span aria-hidden="true"> · </span>
                    {paint.finish}
                  </p>
                  {steps.length > 0 && (
                    <p className="text-[13px] text-slate-600 tabular-nums">
                      {steps.length === 1 ? 'Step' : 'Steps'} {steps.join(', ')}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
