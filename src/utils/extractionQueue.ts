// Pure helpers behind the extraction queue (see hooks/useExtractionQueue.ts).
import type { ExtractionJob, PaintingGuide } from '../types/paintingGuide';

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
  /** 0..1 share of jobs that are finished one way or another. */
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
    const running = active.find((j) => j.status !== 'queued');
    const elapsed = running?.startedAt !== undefined ? now - running.startedAt : 0;
    const queuedCount = active.length - (running ? 1 : 0);
    etaMs = Math.max(0, running ? avg - elapsed : 0) + queuedCount * avg;
  }

  return {
    total,
    completed: completed.length,
    failed,
    cancelled,
    remaining: active.length,
    fraction: total === 0 ? 0 : (total - active.length) / total,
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

/** Folder picks include every file; some video types (e.g. .mkv) report no MIME type. */
export function isLikelyVideoFile(file: { type: string; name: string }): boolean {
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.test(file.name);
}
