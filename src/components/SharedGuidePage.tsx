import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Brush, Loader2 } from 'lucide-react';
import { cleanGuide } from '../library/cleanGuide';
import type { PaintingGuide } from '../types/paintingGuide';
import { finishedPhotos } from '../utils/stepPhotos';
import { PaintSwatch } from './PaintSwatch';
import { WorkbenchView } from './WorkbenchView';
import { primaryButton } from './addVideos/styles';

// The cover's head, as everywhere else in the app: without it the binding starts below a bare strip.
const page = (body: ReactNode) => (
  <div className="flex min-h-dvh flex-col text-slate-900">
    <header className="on-plinth head-rule sticky top-0 z-30 flex h-16 shrink-0 items-center bg-surface">
      <span className="font-display text-2xl font-semibold text-brass-pale">Brushwork Codex</span>
    </header>
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-5 sm:px-6">{body}</main>
  </div>
);

/**
 * One guide, opened on a tablet or phone from the app on a computer on the same Wi-Fi.
 * There is no library here and nothing to sign in to: the guide, its paints, and the
 * workbench to follow it step by step.
 */
export function SharedGuidePage({ token }: { token: string }) {
  const [guide, setGuide] = useState<PaintingGuide | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isPainting, setIsPainting] = useState(false);

  useEffect(() => {
    void fetch(`/api/shared/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { guide?: unknown; error?: string };
        const shared = res.ok ? cleanGuide(data.guide) : null;
        if (!shared) {throw new Error(data.error || 'This guide could not be opened.');}
        setGuide(shared);
      })
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : 'This guide could not be opened.'));
  }, [token]);

  if (problem) {
    return page(
      <div className="stand rise rounded-md bg-surface p-6">
        <h1 className="sr-only">Brushwork Codex</h1>
        <p role="alert" className="text-base leading-relaxed text-slate-800">{problem}</p>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">On the computer, open the guide and choose More, then Open on a tablet, for a new code.</p>
      </div>,
    );
  }
  if (!guide) {
    return page(
      <p role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-slate-700">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Opening the guide…
      </p>,
    );
  }
  const finished = finishedPhotos(guide)[0];
  return page(
    <div className="space-y-5">
      <div className="stand rise space-y-5 rounded-md bg-surface p-5 sm:p-7">
        <header>
          <p className="label-caps text-xs">{guide.faction.name}</p>
          <h1 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-slate-900 text-balance sm:text-3xl">{guide.title}</h1>
          <p className="mt-1.5 text-sm text-slate-700">
            {guide.instructor} · {guide.steps.length} {guide.steps.length === 1 ? 'step' : 'steps'} · {guide.paints.length} {guide.paints.length === 1 ? 'paint' : 'paints'}
          </p>
        </header>
        {finished && (
          <img src={finished.dataUrl} alt={`The finished ${guide.model.name}`} className="plate-frame max-h-[42dvh] w-full rounded-sm object-cover" />
        )}
        <button type="button" onClick={() => setIsPainting(true)} className={`${primaryButton} min-h-14 w-full text-base`}>
          <Brush className="size-5" aria-hidden="true" />
          Start painting
        </button>
      </div>
      <section aria-labelledby="shared-paints" className="stand rise rounded-md bg-surface p-5 sm:p-7">
        <h2 id="shared-paints" className="label-caps text-xs">Paints</h2>
        <ul aria-labelledby="shared-paints" className="paint-tray mt-3 grid grid-cols-1 gap-x-6 gap-y-3 rounded-sm p-3 sm:grid-cols-2">
          {guide.paints.map((paint) => (
            <li key={paint.id} className="flex items-center gap-3">
              <PaintSwatch paint={paint} />
              <span className="min-w-0">
                <span className="block text-[15px] font-medium text-slate-950">{paint.name}</span>
                <span className="block text-xs text-slate-900">{paint.brand} · {paint.areaApplied}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      {isPainting && <WorkbenchView guide={guide} onClose={() => setIsPainting(false)} />}
    </div>,
  );
}
