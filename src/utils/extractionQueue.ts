// Pure helpers behind the extraction queue (see hooks/useExtractionQueue.ts).
import type { ExtractionJob, ExtractionStage, PaintingGuide } from '../types/paintingGuide';

export interface VideoIdentity {
  driveFileId?: string;
  fileName: string;
  sizeBytes?: number;
}

export function isActiveJob(job: ExtractionJob): boolean {
  return job.status === 'queued' || job.status === 'analyzing';
}

const DISPLAY_ORDER: Record<ExtractionJob['status'], number> = {
  analyzing: 0,
  error: 1,
  queued: 2,
  completed: 3,
  cancelled: 4,
};

/** What is running or needs attention first, so it stays in view in a long queue. */
export function jobsForDisplay(jobs: Array<ExtractionJob>): Array<ExtractionJob> {
  return [...jobs].sort((a, b) => DISPLAY_ORDER[a.status] - DISPLAY_ORDER[b.status]);
}

/**
 * Finds the guide already extracted from this video, if any. Drive videos match
 * on their file id; local files match on name + exact size (a renamed or
 * re-encoded copy counts as a different video).
 */
export function findExistingGuide(
  guides: Array<PaintingGuide>,
  video: VideoIdentity
): PaintingGuide | undefined {
  if (video.driveFileId) {
    return guides.find((g) => g.sourceVideo.driveFileId === video.driveFileId);
  }
  const name = video.fileName.toLowerCase();
  return guides.find(
    (g) =>
      !g.sourceVideo.driveFileId &&
      g.sourceVideo.fileName.toLowerCase() === name &&
      video.sizeBytes !== undefined &&
      g.sourceVideo.sizeBytes === video.sizeBytes
  );
}

/** True if this video is already waiting or running in the queue. */
export function isAlreadyQueued(jobs: Array<ExtractionJob>, video: VideoIdentity): boolean {
  const name = video.fileName.toLowerCase();
  return jobs.some(
    (j) =>
      isActiveJob(j) &&
      (video.driveFileId
        ? j.fileId === video.driveFileId
        : !j.fileId &&
          j.fileName.toLowerCase() === name &&
          j.sizeBytes === video.sizeBytes)
  );
}

/**
 * The stages a video should go through. Only the server compresses, and a local file
 * analysed in the browser needs no fetching.
 */
export function plannedStages(source: {
  fromDrive: boolean;
  onServer: boolean;
  kind?: ExtractionJob['kind'];
}): Array<ExtractionStage> {
  if (source.kind === 'pdf') {
    // Small PDFs skip the upload; those stages then show as passed.
    return [
      ...(source.onServer || source.fromDrive ? (['fetch'] as const) : []),
      'upload',
      'process',
      'extract',
      'photos',
    ];
  }
  return [
    ...(source.fromDrive || source.onServer ? (['fetch'] as const) : []),
    ...(source.onServer ? (['compress'] as const) : []),
    'upload',
    'process',
    'extract',
    // Every video is gone through a second time for steps missed or merged.
    'check',
    'photos',
  ];
}

/**
 * Moves a job on to `stage`. Planned stages it turned out not to need (a small video is
 * sent in one request, with no upload) stay in the bar and simply show as passed: a bar
 * that loses parts halfway looks broken.
 */
export function enterStage(
  job: Pick<ExtractionJob, 'stage' | 'stages'>,
  stage: ExtractionStage | undefined
): Pick<ExtractionJob, 'stage' | 'stages'> {
  const stages = job.stages ?? [];
  const from = job.stage ? stages.indexOf(job.stage) : -1;
  const to = stage ? stages.indexOf(stage) : -1;
  if (to <= from) {return { stage: job.stage, stages: job.stages };}
  return { stage, stages };
}

/** 0..1 share of a job's stages that are behind it. */
function jobFraction(job: ExtractionJob): number {
  if (!isActiveJob(job)) {return 1;}
  if (job.status !== 'analyzing' || !job.stage || !job.stages) {return 0;}
  return Math.max(0, job.stages.indexOf(job.stage)) / job.stages.length;
}

/** 0..1 progress through the whole queue, counting stages done in the video under way. */
export function queueFraction(jobs: Array<ExtractionJob>): number {
  if (jobs.length === 0) {return 0;}
  return jobs.reduce((sum, job) => sum + jobFraction(job), 0) / jobs.length;
}

export const MAX_AUTO_RETRIES = 3;

/** Wait before automatic retry number `attempt` (1-based): 15s, 45s, 90s. */
export function retryDelayMs(attempt: number): number {
  return [15_000, 45_000, 90_000][Math.min(Math.max(attempt, 1), 3) - 1];
}

export interface QueueSummary {
  total: number;
  completed: number;
  failed: number;
  cancelled: number;
  /** Queued + running. */
  remaining: number;
  /** 0..1, see queueFraction. */
  fraction: number;
  /** Estimated ms until the queue drains, or null before the first job completes. */
  etaMs: number | null;
}

export function summarizeQueue(jobs: Array<ExtractionJob>, now: number): QueueSummary {
  const completed = jobs.filter((j) => j.status === 'completed');
  const failed = jobs.filter((j) => j.status === 'error').length;
  const cancelled = jobs.filter((j) => j.status === 'cancelled').length;
  const active = jobs.filter(isActiveJob);
  const total = jobs.length;

  const durations = completed.flatMap((j) =>
    j.startedAt !== undefined && j.finishedAt !== undefined
      ? [j.finishedAt - j.startedAt]
      : []
  );
  let etaMs: number | null = null;
  if (active.length > 0 && durations.length > 0) {
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    // Each job under way has the rest of an average job to go; each waiting one has it all.
    // Jobs that run side by side share the clock.
    const running = active.filter((j) => j.status !== 'queued');
    const left = active.reduce(
      (sum, j) =>
        sum + (j.status === 'queued' ? avg : Math.max(0, avg - (now - (j.startedAt ?? now)))),
      0
    );
    etaMs = left / Math.max(1, running.length);
  }

  return {
    total,
    completed: completed.length,
    failed,
    cancelled,
    remaining: active.length,
    fraction: queueFraction(jobs),
    etaMs,
  };
}

export function formatEta(ms: number): string {
  const mins = Math.round(ms / 60_000);
  if (mins < 1) {return 'under a minute left';}
  if (mins < 60) {return `about ${mins} min left`;}
  const hours = Math.floor(mins / 60);
  return `about ${hours} h ${mins % 60} min left`;
}

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|flv|mpe?g|3gp)$/i;

export function isPdfFile(file: { type: string; name: string }): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

/** Folder picks include every file; some video types (e.g. .mkv) report no MIME type. */
export function isLikelyVideoFile(file: { type: string; name: string }): boolean {
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.test(file.name);
}

/** Minutes to hold the queue after Gemini keeps refusing: longer each time in a row. */
const RATE_LIMIT_HOLD_MINUTES = [2, 5, 15];
/**
 * How many times in a row the queue holds and tries again by itself: about an hour in
 * all. It used to go on every quarter of an hour for as long as the page was open, which
 * left overnight on a key at its limit is a night of requests, and on a paid key may be money.
 * After these the queue stops, says so once, and waits to be told to try.
 */
export const MOST_RATE_LIMIT_HOLDS = 5;

/**
 * How long to hold the queue after Gemini has refused `strikes` times in a row, or null
 * when it has been held as often as it will be and must now stop and wait to be told.
 */
export function rateLimitHoldMs(strikes: number): number | null {
  if (strikes >= MOST_RATE_LIMIT_HOLDS) {return null;}
  return RATE_LIMIT_HOLD_MINUTES[Math.min(strikes, RATE_LIMIT_HOLD_MINUTES.length - 1)] * 60_000;
}
