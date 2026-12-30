import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import type { ExtractionJob } from '../types/paintingGuide';
import type { ExtractionQueue } from '../hooks/useExtractionQueue';
import { formatEta, isActiveJob, summarizeQueue } from '../utils/extractionQueue';

interface ExtractionQueuePanelProps {
  queue: ExtractionQueue;
  onOpenGuideById: (guideId: string) => void;
  onReconnectDrive: () => void;
  onOpenGeminiKey: () => void;
  keepScreenAwake: boolean;
  onToggleKeepScreenAwake: (enabled: boolean) => void;
  wakeLockActive: boolean;
  wakeLockBlocked: boolean;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function JobIcon({ job }: { job: ExtractionJob }) {
  switch (job.status) {
    case 'completed':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Completed" />;
    case 'error':
      return <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-label="Failed" />;
    case 'cancelled':
      return <Ban className="w-4 h-4 text-slate-400 shrink-0" aria-label="Cancelled" />;
    case 'queued':
      return <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-label="Queued" />;
    default:
      return <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" aria-label="Working" />;
  }
}

const smallBtn =
  'inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors';

export function ExtractionQueuePanel({
  queue,
  onOpenGuideById,
  onReconnectDrive,
  onOpenGeminiKey,
  keepScreenAwake,
  onToggleKeepScreenAwake,
  wakeLockActive,
  wakeLockBlocked,
}: ExtractionQueuePanelProps) {
  const { jobs, pauseReason } = queue;
  const hasActive = jobs.some(isActiveJob);

  // Tick once a second while work is running so elapsed time and the estimate stay live.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!hasActive) {return;}
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActive]);

  const summary = useMemo(() => summarizeQueue(jobs, now), [jobs, now]);

  if (jobs.length === 0) {return null;}

  const finishedCount = summary.completed + summary.failed + summary.cancelled;
  const headline = hasActive
    ? `${finishedCount} of ${summary.total} done`
    : `${summary.completed} of ${summary.total} extracted`;
  const detail = [
    summary.failed > 0 ? `${summary.failed} failed` : '',
    summary.cancelled > 0 ? `${summary.cancelled} cancelled` : '',
    hasActive && !pauseReason && summary.etaMs !== null ? formatEta(summary.etaMs) : '',
    hasActive && !pauseReason && summary.etaMs === null && summary.remaining > 1
      ? 'time estimate after the first video'
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      aria-label="Video extraction queue"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">Extraction Queue</h2>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums" aria-live="polite">
              {headline}
              {detail ? ` · ${detail}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none mr-1">
              <input
                type="checkbox"
                checked={keepScreenAwake}
                onChange={(e) => onToggleKeepScreenAwake(e.target.checked)}
                className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              <Sun
                className={`w-3.5 h-3.5 ${wakeLockActive ? 'text-amber-500' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span>Keep screen awake</span>
            </label>
            {summary.failed > 0 && (
              <button
                type="button"
                onClick={queue.retryFailed}
                className={`${smallBtn} text-[#1D4ED8] bg-blue-50 hover:bg-blue-100`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry failed ({summary.failed})
              </button>
            )}
            {hasActive && (
              <button
                type="button"
                onClick={queue.cancelAll}
                className={`${smallBtn} text-red-700 bg-white border border-red-200 hover:bg-red-50`}
              >
                <X className="w-3.5 h-3.5" />
                Cancel all
              </button>
            )}
            {finishedCount > 0 && (
              <button
                type="button"
                onClick={queue.clearFinished}
                className={`${smallBtn} text-slate-700 bg-white border border-slate-300 hover:bg-slate-50`}
              >
                Clear finished
              </button>
            )}
          </div>
        </div>
        <div
          className="h-1.5 rounded-full bg-slate-100 overflow-hidden"
          role="progressbar"
          aria-label="Extraction queue progress"
          aria-valuemin={0}
          aria-valuemax={summary.total}
          aria-valuenow={finishedCount}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              summary.failed > 0 && !hasActive ? 'bg-amber-500' : 'bg-[#1D4ED8]'
            }`}
            style={{ width: `${Math.round(summary.fraction * 100)}%` }}
          />
        </div>
      </div>

      {pauseReason && (
        <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {pauseReason === 'drive-auth'
              ? 'Paused: your Google Drive session expired. Reconnect and the queue carries on where it stopped.'
              : 'Paused: a Gemini API key is needed. Add one and the queue carries on.'}
          </span>
          <button
            type="button"
            onClick={pauseReason === 'drive-auth' ? onReconnectDrive : onOpenGeminiKey}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap"
          >
            {pauseReason === 'drive-auth' ? 'Reconnect Google Drive' : 'Add Gemini API key'}
          </button>
        </div>
      )}

      {keepScreenAwake && wakeLockBlocked && hasActive && (
        <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
          Your browser blocked automatic screen wake lock (this can happen
          inside embedded previews or Low Power Mode). Open the app directly in
          Chrome or Safari to keep your phone awake while extracting.
        </div>
      )}

      <ul className="divide-y divide-slate-100 max-h-[28rem] overflow-y-auto">
        {jobs.map((job) => {
          const { guideId } = job;
          const running = isActiveJob(job) && job.status !== 'queued';
          return (
            <li
              key={job.id}
              className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span className="mt-0.5">
                  <JobIcon job={job} />
                </span>
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">
                    {job.fileName}
                    {job.folderPath && (
                      <span className="ml-2 font-normal text-xs text-slate-400">
                        {job.folderPath}
                      </span>
                    )}
                  </p>
                  <p
                    className={`text-xs ${
                      job.status === 'error' ? 'text-red-700' : 'text-slate-500'
                    }`}
                  >
                    {job.error || job.message}
                    {running && job.startedAt !== undefined && (
                      <span className="ml-1.5 font-mono tabular-nums text-slate-400">
                        {formatElapsed(now - job.startedAt)}
                      </span>
                    )}
                  </p>
                  {job.warning && (
                    <p className="mt-0.5 text-xs text-amber-800">{job.warning}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {job.status === 'completed' && guideId && (
                  <button
                    type="button"
                    onClick={() => onOpenGuideById(guideId)}
                    className={`${smallBtn} font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100`}
                  >
                    Review guide
                  </button>
                )}
                {(job.status === 'error' || job.status === 'cancelled') && (
                  <button
                    type="button"
                    onClick={() => queue.retryJob(job.id)}
                    className={`${smallBtn} text-[#1D4ED8] bg-blue-50 hover:bg-blue-100`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                )}
                {isActiveJob(job) && (
                  <button
                    type="button"
                    onClick={() => queue.cancelJob(job.id)}
                    aria-label={`Cancel ${job.fileName}`}
                    className={`${smallBtn} text-slate-600 bg-white border border-slate-300 hover:bg-slate-50`}
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
