import { useEffect, useMemo, useRef, useState } from 'react';
import { aboutWhen, clockTime } from '../utils/schedule';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  X,
} from 'lucide-react';
import type { ExtractionJob } from '../types/paintingGuide';
import type { ExtractionQueue } from '../hooks/useExtractionQueue';
import { formatEta, isActiveJob, jobsForDisplay, summarizeQueue } from '../utils/extractionQueue';
import { videoTitle } from '../utils/videoPicks';
import { useSlideOnReorder } from '../hooks/useSlideOnReorder';
import { ConfirmDialog } from './ConfirmDialog';
import { Presence } from './Presence';
import { StageBar } from './StageBar';
import { checkbox, iconButton, primaryButton, quietButton, secondaryButton } from './addVideos/styles';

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

function SettledIcon({ job }: { job: ExtractionJob }) {
  switch (job.status) {
    case 'completed':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-label="Completed" />;
    case 'error':
      return <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-label="Failed" />;
    case 'cancelled':
      return <Ban className="w-4 h-4 text-slate-400 shrink-0" aria-label="Cancelled" />;
    default:
      return <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-label="Queued" />;
  }
}

/** The spinner fades out as the result fades in on top of it. */
function JobIcon({ job }: { job: ExtractionJob }) {
  const working = job.status === 'analyzing';
  return (
    <span className="grid size-4 shrink-0">
      <Presence show={working}>
        <span className="fade-in-out col-start-1 row-start-1">
          <Loader2 className="w-4 h-4 text-link animate-spin" aria-label="Working" />
        </span>
      </Presence>
      {!working && (
        <span key={job.status} className="icon-in col-start-1 row-start-1">
          <SettledIcon job={job} />
        </span>
      )}
    </span>
  );
}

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
  // "Cancel all" with more than one video in hand asks first: it cannot be undone, and a
  // video part-way through would have to be started again.
  const waitingCount = jobs.filter(isActiveJob).length;
  const [askingToCancel, setAskingToCancel] = useState(false);
  const beingMade = jobs.filter((job) => job.status === 'analyzing').length;

  // Tick once a second while work is running so elapsed time and the estimate stay live.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!hasActive) {return;}
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActive]);

  const summary = useMemo(() => summarizeQueue(jobs, now), [jobs, now]);

  const listRef = useRef<HTMLUListElement | null>(null);
  const shownJobs = jobsForDisplay(jobs);
  useSlideOnReorder(listRef, shownJobs.map((job) => job.id).join(' '));

  if (jobs.length === 0) {return null;}

  const finishedCount = summary.completed + summary.failed + summary.cancelled;
  // A PDF can yield several guides, so once PDFs are involved the count is of guides, not files.
  const guidesMade = jobs.reduce(
    (sum, job) => sum + (job.status === 'completed' ? (job.guideCount ?? 1) : 0),
    0
  );
  const headline = hasActive
    ? `${finishedCount} of ${summary.total} done`
    : jobs.some((job) => job.kind === 'pdf')
      ? `${guidesMade} ${guidesMade === 1 ? 'guide' : 'guides'} made`
      : `${summary.completed} of ${summary.total} ${summary.total === 1 ? 'guide' : 'guides'} made`;
  const detail = [
    summary.failed > 0 ? `${summary.failed} failed` : '',
    summary.cancelled > 0 ? `${summary.cancelled} cancelled` : '',
    hasActive && !pauseReason && summary.etaMs !== null ? formatEta(summary.etaMs) : '',
    hasActive && !pauseReason && summary.etaMs === null && summary.remaining > 1
      ? 'time left shows after the first one'
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const holdMinutes =
    queue.resumeAt === null ? 0 : Math.max(1, Math.ceil((queue.resumeAt - now) / 60_000));
  // Drive videos fetched ahead of a start time: once every one is in, say so.
  const ahead = queue.fetchedAhead;
  const allFetched = ahead && ahead.of > 1 && ahead.done >= ahead.of ? ahead.of : 0;
  const pauseMessage =
    pauseReason === 'drive-auth'
      ? 'Google Drive has disconnected. Connect it again and the rest will carry on.'
      : pauseReason === 'gemini-key'
        ? 'A Gemini API key is needed. Add one and the rest will carry on.'
        : pauseReason === 'scheduled'
          ? `${allFetched ? `All ${allFetched} are on this computer. Guides start at ${queue.resumeAt === null ? 'the time set' : clockTime(queue.resumeAt)}.` : `Waiting until ${queue.resumeAt === null ? 'the time set' : clockTime(queue.resumeAt)} to start.`} Leave this page open.`
          : pauseReason === 'daily-limit'
          ? `Gemini’s daily limit for this API key is used up. Finished guides are saved, and the rest will carry on by itself when the limit resets, ${queue.resumeAt === null ? 'a minute after midnight Pacific time' : aboutWhen(queue.resumeAt, now)}. A paid key has much higher limits.`
          : queue.resumeAt === null
          ? 'Gemini has gone on refusing this API key for about an hour, so the app has stopped trying. Nothing is lost: finished guides are saved and the rest wait here. Press Try now when the key can be used again.'
          : `Gemini is still rate limiting this key after waiting. Nothing is lost: the rest will carry on by itself in about ${holdMinutes} ${holdMinutes === 1 ? 'minute' : 'minutes'}.`;

  return (
    <section
      aria-labelledby="queue-heading"
      className="rise overflow-hidden rounded-md bg-surface stand"
    >
      {/* What is being made stands on black, as the bench does: the one thing on this page that is alive. */}
      <div className="on-plinth plinth-face bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 id="queue-heading" className="text-2xl font-bold leading-none text-brass-pale">
              {hasActive ? (pauseReason ? 'Paused' : 'Making guides') : 'Finished'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 tabular-nums" aria-live="polite">
              {headline}
              {detail ? ` · ${detail}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 max-sm:-ml-3">
            {summary.failed > 0 && (
              <button type="button" onClick={queue.retryFailed} className={secondaryButton}>
                Retry {summary.failed} failed
              </button>
            )}
            {finishedCount > 0 && (
              <button type="button" onClick={queue.clearFinished} className={quietButton}>
                Clear finished
              </button>
            )}
            {hasActive && (
              <button type="button" onClick={() => (waitingCount > 1 ? setAskingToCancel(true) : queue.cancelAll())} className={quietButton}>
                Cancel all
              </button>
            )}
          </div>
        </div>
        <div
          className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-label="Videos and PDFs finished"
          aria-valuemin={0}
          aria-valuemax={summary.total}
          aria-valuenow={finishedCount}
        >
          <div
            className={`h-full rounded-full transition-transform duration-500 ease-(--ease-out) ${
              summary.failed > 0 && !hasActive ? 'bg-amber-500' : 'bg-brass'
            }`}
            style={{ transform: `translateX(${Math.round(summary.fraction * 100) - 100}%)` }}
          />
        </div>
        {hasActive && (
          <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={keepScreenAwake}
              onChange={(e) => onToggleKeepScreenAwake(e.target.checked)}
              className={checkbox}
            />
            Keep the screen on until this finishes
            {keepScreenAwake && wakeLockActive && <span className="sr-only"> (on now)</span>}
          </label>
        )}
        {keepScreenAwake && wakeLockBlocked && hasActive && (
          <p className="text-sm text-amber-900">
            Your browser did not allow this, perhaps because of Low Power Mode. Keep the screen on
            yourself, or work may stop.
          </p>
        )}
      </div>

      {pauseReason && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <span className="min-w-0 flex-1">{pauseMessage}</span>
          <button
            type="button"
            onClick={
              pauseReason === 'drive-auth'
                ? onReconnectDrive
                : pauseReason === 'gemini-key'
                  ? onOpenGeminiKey
                  : queue.resume
            }
            className={primaryButton}
          >
            {pauseReason === 'drive-auth'
              ? 'Connect Google Drive'
              : pauseReason === 'gemini-key'
                ? 'Add Gemini API key'
                : pauseReason === 'scheduled'
                  ? 'Start now'
                  : 'Try now'}
          </button>
        </div>
      )}

      <ul ref={listRef} className="rise-each relative max-h-80 overscroll-contain divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
        {shownJobs.map((job) => {
          const { guideId } = job;
          const title = videoTitle(job.fileName);
          return (
            <li key={job.id} data-row={job.id} className="bg-surface flex items-center gap-3 py-2 pl-5 pr-2">
              <JobIcon job={job} />
              <div className="min-w-0 flex-1 py-1">
                <p className="truncate text-[15px] text-slate-900">{title}</p>
                <p
                  className={`text-[13px] leading-snug break-words ${
                    job.status === 'error' ? 'text-red-700' : 'text-slate-600'
                  }`}
                >
                  {job.error || job.message}
                  {job.status === 'analyzing' && job.startedAt !== undefined && (
                    <span className="ml-1.5 tabular-nums">{formatElapsed(now - job.startedAt)}</span>
                  )}
                </p>
                {job.status === 'analyzing' && <StageBar job={job} title={title} />}
                {job.warning && <p className="text-[13px] text-amber-800">{job.warning}</p>}
              </div>
              {job.status === 'completed' && guideId && (
                <button
                  type="button"
                  onClick={() => onOpenGuideById(guideId)}
                  aria-label={`Check guide for ${title}`}
                  // The one thing to do next once a guide is made, so it is a button and not a line of red text.
                  className={`${secondaryButton} shrink-0`}
                >
                  Check guide
                </button>
              )}
              {(job.status === 'error' || job.status === 'cancelled') && (
                <button
                  type="button"
                  onClick={() => queue.retryJob(job.id)}
                  aria-label={`Retry ${title}`}
                  className={quietButton}
                >
                  Retry
                </button>
              )}
              {isActiveJob(job) && (
                <button
                  type="button"
                  onClick={() => queue.cancelJob(job.id)}
                  aria-label={`Cancel ${title}`}
                  className={iconButton}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <Presence show={askingToCancel}>
        <ConfirmDialog
          title={`Cancel all ${waitingCount}?`}
          description={`${beingMade > 1 ? 'The ones being made stop now' : 'The one being made stops now'} and the rest leave the queue. Guides already made are kept.`}
          confirmLabel="Cancel all"
          cancelLabel="Keep going"
          destructive
          onConfirm={() => {
            setAskingToCancel(false);
            queue.cancelAll();
          }}
          onCancel={() => setAskingToCancel(false)}
        />
      </Presence>
    </section>
  );
}
