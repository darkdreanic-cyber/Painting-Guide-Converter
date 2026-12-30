import { useEffect, useState } from 'react';
import { Brush, Loader2 } from 'lucide-react';
import { cleanGuide } from '../library/cleanGuide';
import type { PaintingGuide } from '../types/paintingGuide';
import { finishedPhotos } from '../utils/stepPhotos';
import { PaintSwatch } from './PaintSwatch';
import { WorkbenchView } from './WorkbenchView';
import { primaryButton } from './addVideos/styles';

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
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-xl font-bold text-slate-900">Brushwork Codex</h1>
        <p role="alert" className="mt-3 text-sm leading-relaxed text-slate-800">{problem}</p>
        <p className="mt-2 text-sm text-slate-600">On the computer, open the guide and choose More, then Open on a tablet, for a new code.</p>
      </main>
    );
  }
  if (!guide) {
    return (
      <main className="flex min-h-screen items-center justify-center gap-2 text-sm text-slate-700">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Opening the guide…
      </main>
    );
  }
  const finished = finishedPhotos(guide)[0];
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-5">
      <header>
        <p className="text-[13px] text-slate-600">{guide.faction.name} · {guide.instructor}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 text-balance">{guide.title}</h1>
        <p className="mt-1 text-sm text-slate-700">{guide.steps.length} steps · {guide.paints.length} paints</p>
      </header>
      {finished && <img src={finished.dataUrl} alt={`The finished ${guide.model.name}`} className="w-full rounded-lg object-cover" />}
      <button type="button" onClick={() => setIsPainting(true)} className={`${primaryButton} min-h-14 w-full text-base`}>
        <Brush className="size-5" aria-hidden="true" />
        Start painting
      </button>
      <ul aria-label="Paints" className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {guide.paints.map((paint) => (
          <li key={paint.id} className="flex items-center gap-3">
            <PaintSwatch paint={paint} />
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-slate-900">{paint.name}</span>
              <span className="block text-xs text-slate-600">{paint.brand} · {paint.areaApplied}</span>
            </span>
          </li>
        ))}
      </ul>
      {isPainting && <WorkbenchView guide={guide} onClose={() => setIsPainting(false)} />}
    </main>
  );
}
