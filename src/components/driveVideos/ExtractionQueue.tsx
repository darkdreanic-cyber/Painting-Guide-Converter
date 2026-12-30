import { AlertCircle, CheckCircle2, Loader2, Sun } from 'lucide-react';
import type { ExtractionJob } from '../../types/paintingGuide';
import { isActiveJob } from '../../utils/guideDb';

interface ExtractionQueueProps {
  jobs: Array<ExtractionJob>;
  onOpenGuideById: (guideId: string) => void;
  keepScreenAwake: boolean;
  onToggleKeepScreenAwake: (enabled: boolean) => void;
  wakeLockActive: boolean;
  wakeLockBlocked: boolean;
}

export function ExtractionQueue({
  jobs,
  onOpenGuideById,
  keepScreenAwake,
  onToggleKeepScreenAwake,
  wakeLockActive,
  wakeLockBlocked,
}: ExtractionQueueProps) {
  return (
    <section
      aria-label="Video extraction queue"
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900">
          Extraction Queue
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepScreenAwake}
              onChange={(e) => onToggleKeepScreenAwake(e.target.checked)}
              className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
            <Sun
              className={`w-3.5 h-3.5 ${
                wakeLockActive ? 'text-amber-500' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <span>Keep screen awake</span>
          </label>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {jobs.filter((j) => j.status === 'completed').length}/
            {jobs.length} complete
          </span>
        </div>
      </div>
      {keepScreenAwake &&
        wakeLockBlocked &&
        jobs.some(isActiveJob) && (
          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
            Your browser blocked automatic screen wake lock (this can happen
            inside embedded previews or Low Power Mode). Open the app
            directly in Chrome or Safari to keep your phone awake while
            extracting.
          </div>
        )}
      <ul className="divide-y divide-slate-100">
        {jobs.map((job) => (
          <li
            key={job.id}
            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="flex items-center gap-3 min-w-0">
              {job.status === 'completed' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : job.status === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-medium text-slate-900 truncate">
                  {job.fileName}
                </p>
                <p
                  className={`text-xs ${
                    job.status === 'error'
                      ? 'text-red-700'
                      : 'text-slate-500'
                  }`}
                >
                  {job.error || job.message}
                </p>
              </div>
            </div>
            {job.status === 'completed' && job.guideId && (
              <button
                type="button"
                onClick={() => {
                  if (job.guideId) {onOpenGuideById(job.guideId);}
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
              >
                Open Extracted Guide
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
