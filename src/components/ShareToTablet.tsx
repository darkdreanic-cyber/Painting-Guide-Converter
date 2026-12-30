import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { qrPath } from '../utils/qr';
import { iconButton, secondaryButton } from './library/styles';

interface ShareToTabletProps {
  guide: PaintingGuide;
  onClose: () => void;
}

/**
 * A guide opened on a tablet or phone on the same Wi-Fi: the app on this computer serves
 * it to the network, and this shows where, as a code to point a camera at.
 */
export function ShareToTablet({ guide, onClose }: ShareToTabletProps) {
  const [urls, setUrls] = useState<Array<string> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api/share-guide', {
      method: 'POST',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guide }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { urls?: Array<string>; error?: string };
        if (!res.ok || !data.urls?.length) {throw new Error(data.error || 'The guide could not be shared.');}
        setUrls(data.urls);
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {setProblem(error instanceof Error ? error.message : 'The guide could not be shared.');}
      });
    return () => abort.abort();
  }, [guide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const url = urls?.[Math.min(chosen, urls.length - 1)];
  const code = useMemo(() => (url ? qrPath(url) : null), [url]);

  return (
    <div className="fade-in-out scrim-blur no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <div className="dialog-panel flex max-h-full w-full max-w-md flex-col rounded-lg border border-slate-200 bg-surface shadow-lg">
        <div className="flex items-start justify-between gap-4 pl-6 pr-3 pt-4">
          <div className="min-w-0 pt-2">
            <h2 id="share-title" className="text-base font-semibold text-slate-900">Open on a tablet or phone</h2>
            <p className="mt-1 truncate text-sm text-slate-600">{guide.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 pb-6 pt-4">
          {problem ? (
            <p role="alert" className="text-sm text-red-700">{problem}</p>
          ) : !url || !code ? (
            <p className="flex items-center gap-2 text-sm text-slate-700">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Getting it ready…
            </p>
          ) : (
            <>
              <svg viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={`QR code for ${url}`} className="mx-auto w-60 rounded-md bg-white" shapeRendering="crispEdges">
                <path d={code.path} fill="#000" />
              </svg>
              <p className="mt-3 text-sm leading-relaxed text-slate-700">
                Point the camera of a tablet or phone on the same Wi-Fi at the code, or type the address:
              </p>
              <p className="mt-1 break-all rounded-md bg-slate-100 px-3 py-2 font-mono text-[13px] text-slate-900">{url}</p>
              {urls && urls.length > 1 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  This computer is on {urls.length} networks. If that does not open, try:
                  {urls.map((each, i) => (
                    <button key={each} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)} className={`${secondaryButton} min-h-9 px-2 text-xs`}>
                      {new URL(each).hostname}
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-3 text-xs leading-relaxed text-slate-600">
                It opens this one guide to follow step by step, for the next twelve hours while the app is running. The first
                time, Windows may ask whether to let the app be reached on your network: allow it for private networks.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
