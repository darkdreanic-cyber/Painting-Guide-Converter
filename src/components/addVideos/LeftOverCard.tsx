import { useState } from 'react';
import type { CarryOnResult, ExtractionQueue } from '../../hooks/useExtractionQueue';
import { primaryButton, quietButton } from './styles';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What to say after carrying on, when not everything came back. */
function describe(result: CarryOnResult): string | null {
  const parts: Array<string> = [];
  if (result.missing > 0) {
    parts.push(
      `${count(result.missing, 'file', 'files')} could not be found again; choose ${result.missing === 1 ? 'it' : 'them'} below.`
    );
  }
  if (result.needPermission > 0) {
    parts.push(
      `The browser wants your permission for ${count(result.needPermission, 'more file', 'more files')}: press Carry on again.`
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/** Offers to pick up the videos that were still waiting when the app was last closed. */
export function LeftOverCard({ queue }: { queue: ExtractionQueue }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const waiting = queue.leftOver.length;
  if (waiting === 0 && !note) {return null;}

  const carryOn = async () => {
    setBusy(true);
    try {
      setNote(describe(await queue.carryOn()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Left over from last time"
      className="rounded-xl border border-slate-200 bg-surface p-5"
    >
      {waiting > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-medium text-slate-900">Carry on where you left off?</h2>
            <p className="mt-1 text-sm text-slate-600">
              {count(waiting, 'video or PDF was', 'videos or PDFs were')} still waiting when the app
              was last closed. Work already done on {waiting === 1 ? 'it' : 'them'} is kept where
              possible.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setNote(null);
                queue.discardLeftOver();
              }}
              className={quietButton}
            >
              Discard
            </button>
            <button type="button" disabled={busy} onClick={() => void carryOn()} className={primaryButton}>
              Carry on
            </button>
          </div>
        </div>
      )}
      {note && (
        <p role="status" className={`text-sm text-slate-700 ${waiting > 0 ? 'mt-3' : ''}`}>
          {note}
        </p>
      )}
    </section>
  );
}
