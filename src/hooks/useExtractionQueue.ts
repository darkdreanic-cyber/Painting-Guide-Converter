import { byPath as inPathOrder } from '../utils/naturalOrder';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DriveFileItem,
  ExtractionJob,
  ExtractionReader,
  ExtractionStage,
  PaintingGuide,
} from '../types/paintingGuide';
import {
  analyzeDriveVideoOnServer,
  analyzeLocalVideoOnServer,
  DriveAuthError,
  discardDriveVideoAhead,
  downloadDriveFile,
  fetchDriveVideoAhead,
  noRoomToFetchAhead,
} from '../services/driveApi';
import { GeminiKeyMissingError, getServerInfo, getVideosAtATime, giveGeminiUp, hasAnalysisServer, isGeminiGivenUp, tryGeminiAgain } from '../services/analysisMode';
import { analyzePdf } from '../services/pdfAnalysis';
import { isWorthRetrying } from '../services/guideExtraction';
import { nextDailyReset } from '../services/geminiModels';
import { GeminiRateLimitError, RATE_LIMIT_NOTICE } from '../services/geminiRetry';
import { generateId } from '../utils/guideDb';
import { originOf, reopen } from '../utils/fileOrigins';
import { finishedPhotos } from '../utils/stepPhotos';
import { forgetJobs, holdSession, loadOrigin, loadSavedJobs, saveJobs, savedStartTime, saveStartTime } from '../utils/savedQueue';
import type { SavedJob } from '../utils/savedQueue';
import { buildLibraryContext } from '../utils/guideConsistency';
import { isBetterMaker, isRedoCandidate, madeBy, makerLabel } from '../utils/guideMaker';
import {
  enterStage,
  findExistingGuide,
  isActiveJob,
  isAlreadyQueued,
  isLikelyVideoFile,
  isPdfFile,
  MAX_AUTO_RETRIES,
  MOST_RATE_LIMIT_HOLDS,
  rateLimitHoldMs,
  plannedStages,
  retryDelayMs,
} from '../utils/extractionQueue';

/** This tab's name among the tabs that have queued work. */
const SESSION = generateId('session');

type JobSource = (
  | { kind: 'drive'; video: DriveFileItem }
  | { kind: 'local'; file: File }
  | { kind: 'pdf'; file: File }
) & {
  instructorHint: string;
  /** Opt-in: let an image model paint over glare in this job's photos. */
  repairGlare: boolean;
  /** Opt-in: have Gemini watch the video at low detail. Faster, but small text can be missed. */
  quickScan: boolean;
};

/** Why the queue has stopped picking up new jobs, if it has. */
export type QueuePauseReason =
  | 'drive-auth'
  | 'gemini-key'
  /** Gemini is still refusing after waiting. The queue tries again by itself, at `resumeAt`. */
  | 'rate-limit'
  /** The key's daily allowance is used up. Waiting a few minutes will not help. */
  | 'daily-limit'
  /** Held to start at a time of day, `resumeAt`: an overnight run. */
  | 'scheduled'
  | null;


export interface EnqueueOptions {
  /** Also make guides for videos that already have one. */
  includeExisting?: boolean;
  repairGlare?: boolean;
  quickScan?: boolean;
  /**
   * Make a video again when its guide came from a stand-in model and nobody has checked
   * it; the old guide is replaced if the new one comes from a better model. On by default.
   */
  redoBackups?: boolean;
}

/** What happened when work left over from an earlier session was picked up again. */
export interface CarryOnResult {
  restored: number;
  /** Files that have moved or gone, or that this browser kept no way back to. */
  missing: number;
  /** Files the browser wants permission for first; asking again continues with them. */
  needPermission: number;
}

export interface EnqueueResult {
  added: number;
  /** Videos left out because a guide already exists or they are already queued. */
  skipped: number;
}

interface QueueOptions {
  guides: Array<PaintingGuide>;
  getDriveToken: () => string | null;
  /** A guide was extracted; store it. */
  onGuide: (guide: PaintingGuide) => void;
  /** A better guide has been stored in place of this one; remove it. */
  onReplaceGuide: (guideId: string) => void;
  onDriveAuthExpired: () => void;
  onGeminiKeyMissing: () => void;
  /** The queue ran dry. Counts cover everything finished since it last ran dry. */
  onDrained: (result: { succeeded: number; failed: number; lastGuide?: PaintingGuide; lastError?: string }) => void;
}

/** Said of a Drive video while the local app fetches it ahead of the work, and once it has. */
const fetchingAhead = (place: number, of: number) =>
  of === 1 ? 'Fetching the video from Google Drive...' : `Fetching ${place} of ${of} from Google Drive...`;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        const err = new Error('Cancelled.');
        err.name = 'AbortError';
        reject(err);
      },
      { once: true }
    );
  });
}

/**
 * Runs video extractions a few at a time (keeps memory, bandwidth and Gemini
 * rate limits in check) with cancel, retry, automatic backoff on rate limits,
 * and pause/resume when Google Drive access or the Gemini key is missing.
 */
export function useExtractionQueue(options: QueueOptions) {
  const [jobs, setJobs] = useState<Array<ExtractionJob>>([]);
  const [pauseReason, setPauseReason] = useState<QueuePauseReason>(null);
  /** When a rate-limit hold ends, epoch ms. */
  const [resumeAt, setResumeAt] = useState<number | null>(null);
  /** Jobs still waiting when the app was last closed, until they are carried on or discarded. */
  const [leftOver, setLeftOver] = useState<Array<SavedJob>>([]);
  /** Ids of this session's jobs that are in the kept copy of the queue. */
  const savedIdsRef = useRef(new Set<string>());
  const resumeTimerRef = useRef<number | undefined>(undefined);
  const rateLimitStrikesRef = useRef(0);

  // Refs are the source of truth for the worker loop; state mirrors them for rendering.
  const jobsRef = useRef<Array<ExtractionJob>>([]);
  const sourcesRef = useRef(new Map<string, JobSource>());
  const pausedRef = useRef<QueuePauseReason>(null);
  /** Jobs under way, with the means to stop each. */
  const runningRef = useRef(new Map<string, AbortController>());
  /**
   * How many jobs may run at once. With the app's own server, as many as chosen (two unless changed): while Gemini reads
   * one video, the next is fetched, compressed and uploaded. In the browser alone, one,
   * since two uploads would only share the same connection and memory. Back to one for
   * the rest of the session as soon as Gemini rate limits, so it is not pushed harder.
   */
  const onServerRef = useRef(false);
  const rateLimitedRef = useRef(false);
  /** The model on this computer that can take over from Gemini, by name, if one is ready. */
  const localModelRef = useRef<string | null>(null);
  /** How many videos may be in hand at once, right now. The number chosen under "Videos at a time" is read each time, so a change takes hold at once. */
  const atOnce = () => (onServerRef.current && !rateLimitedRef.current ? getVideosAtATime() : 1);
  useEffect(() => {
    void hasAnalysisServer().then((onServer) => {
      onServerRef.current = onServer;
    });
    void getServerInfo().then((info) => {
      localModelRef.current = info.localModel?.name ?? null;
    });
  }, []);
  useEffect(() => {
    holdSession(SESSION);
    void loadSavedJobs().then((saved) => setLeftOver(saved.filter((job) => !savedIdsRef.current.has(job.id))));
  }, []);
  // A job that is finished, failed or cancelled is no longer waiting: forget it.
  useEffect(() => {
    const active = new Set(jobs.filter(isActiveJob).map((j) => j.id));
    const settled = Array.from(savedIdsRef.current).filter((id) => !active.has(id));
    for (const id of settled) {savedIdsRef.current.delete(id);}
    void forgetJobs(settled);
  }, [jobs]);
  const tallyRef = useRef<{ succeeded: number; failed: number; lastGuide?: PaintingGuide; lastError?: string }>({
    succeeded: 0,
    failed: 0,
  });
  // Latest callbacks and guides, without re-creating the worker loop on every render.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);
  // pump() re-enters itself after each job; going through a ref keeps that legal for hooks.
  const pumpRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});

  const commit = useCallback((next: Array<ExtractionJob>) => {
    jobsRef.current = next;
    setJobs(next);
  }, []);

  const patchJob = useCallback(
    (jobId: string, patch: Partial<ExtractionJob>) => {
      commit(
        jobsRef.current.map((j) => (j.id === jobId ? { ...j, ...patch } : j))
      );
    },
    [commit]
  );

  const pause = useCallback((reason: Exclude<QueuePauseReason, null>) => {
    // A timer set for an earlier pause must not end this one: with two videos in hand, one
    // could set a rate-limit timer and the other then find Drive disconnected.
    window.clearTimeout(resumeTimerRef.current);
    pausedRef.current = reason;
    setPauseReason(reason);
  }, []);

  const pump = useCallback(() => {
    if (pausedRef.current || runningRef.current.size >= atOnce()) {return;}
    const next = jobsRef.current.find((j) => j.status === 'queued' && !runningRef.current.has(j.id));
    if (!next) {return;}
    const source = sourcesRef.current.get(next.id);
    if (!source) {
      const gone = `The ${next.kind === 'pdf' ? 'PDF' : 'video'} is no longer available. Add it again.`;
      patchJob(next.id, { status: 'error', error: gone, message: gone });
      pumpRef.current();
      return;
    }

    const abort = new AbortController();
    runningRef.current.set(next.id, abort);
    const opts = () => optionsRef.current;

    const run = async () => {
      const startedAt = Date.now();
      let attempt = next.attempts ?? 0;
      const stages = plannedStages({
        fromDrive: source.kind === 'drive',
        onServer: await hasAnalysisServer(),
        kind: next.kind,
      });
      if (abort.signal.aborted) {
        patchJob(next.id, { status: 'cancelled', finishedAt: Date.now(), message: 'Cancelled.' });
        return;
      }
      for (;;) {
        attempt += 1;
        patchJob(next.id, {
          status: 'analyzing',
          startedAt,
          finishedAt: undefined,
          attempts: attempt,
          error: undefined,
          warning: undefined,
          message: 'Starting...',
          stages,
          stage: undefined,
          reader: undefined,
        });
        try {
          const onProgress = (message: string, stage?: ExtractionStage, reader?: ExtractionReader) => {
            if (message.startsWith(RATE_LIMIT_NOTICE)) {rateLimitedRef.current = true;}
            const job = jobsRef.current.find((j) => j.id === next.id);
            if (job) {
              patchJob(next.id, { message, ...enterStage(job, stage), reader: reader ?? job.reader });
            }
          };
          let warning: string | undefined;
          const onWarning = (message: string) => {
            warning = warning ? `${warning} ${message}` : message;
          };
          const callbacks = { onProgress, onWarning, signal: abort.signal, lowDetail: source.quickScan };
          const from = {
            folderPath: next.folderPath,
            instructorHint: source.instructorHint || undefined,
            // So instructors, factions and paints are spelled as they already are in the library.
            libraryContext: buildLibraryContext(opts().guides) || undefined,
          };
          let guides: Array<PaintingGuide>;
          if (source.kind === 'drive' && next.kind === 'pdf') {
            const token = opts().getDriveToken();
            if (!token) {throw new DriveAuthError();}
            onProgress('Downloading PDF from Google Drive...', 'fetch');
            const blob = await downloadDriveFile(token, source.video.id, 'PDF', abort.signal);
            const found = await analyzePdf(
              { ...from, file: new File([blob], source.video.name, { type: 'application/pdf' }) },
              callbacks
            );
            if (found.length === 0) {
              throw new Error('No painting guides were found in this PDF.');
            }
            // Tie the guides to the Drive file, so the list knows this PDF has been done.
            guides = found.map((guide) => ({
              ...guide,
              sourceVideo: {
                ...guide.sourceVideo,
                driveFileId: source.video.id,
                webViewLink: source.video.webViewLink,
              },
            }));
          } else if (source.kind === 'drive') {
            const token = opts().getDriveToken();
            if (!token) {throw new DriveAuthError();}
            guides = [
              await analyzeDriveVideoOnServer({
                ...from,
                ...callbacks,
                accessToken: token,
                video: source.video,
              }),
            ];
          } else if (source.kind === 'pdf') {
            guides = await analyzePdf({ ...from, file: source.file }, callbacks);
            if (guides.length === 0) {
              throw new Error('No painting guides were found in this PDF.');
            }
          } else {
            guides = [await analyzeLocalVideoOnServer({ ...from, ...callbacks, file: source.file })];
          }
          // Crop each photo to the model and even out its exposure. Never fatal: a photo
          // that cannot be improved is kept as it was captured.
          const { polishGuidePhotos } = await import('../services/photoPolish');
          const polished: Array<PaintingGuide> = [];
          for (const captured of guides) {
            const result = await polishGuidePhotos(
              captured,
              { repairGlare: source.repairGlare },
              callbacks
            );
            if (result.problem) {onWarning(result.problem);}
            polished.push(result.guide);
          }
          guides = polished;
          if (abort.signal.aborted) {throw new DOMException('Cancelled.', 'AbortError');}
          // Making a stand-in's guide again: the new one counts only if a better model made it.
          const replaced = next.replacesGuideId
            ? opts().guides.find((g) => g.id === next.replacesGuideId)
            : undefined;
          if (replaced && !isBetterMaker(madeBy(guides[0]), madeBy(replaced))) {
            rateLimitStrikesRef.current = 0;
            tallyRef.current.succeeded += 1;
            tallyRef.current.lastGuide = replaced;
            patchJob(next.id, {
              status: 'completed',
              guideId: replaced.id,
              guideCount: 1,
              finishedAt: Date.now(),
              message: `Still only ${makerLabel(madeBy(guides[0]))} available, so the guide you have was kept. Try again when the main model is back.`,
            });
            return;
          }
          for (const guide of guides) {opts().onGuide(guide);}
          if (replaced) {opts().onReplaceGuide(replaced.id);}
          rateLimitStrikesRef.current = 0;
          const [guide] = guides;
          tallyRef.current.succeeded += guides.length;
          tallyRef.current.lastGuide = guides.at(-1);
          patchJob(next.id, {
            status: 'completed',
            guideId: guide.id,
            guideCount: guides.length,
            warning,
            finishedAt: Date.now(),
            message:
              guides.length > 1
                ? `Found ${guides.length} guides: ${guides.map((g) => g.title).join(', ')}.`
                : `Found ${guide.paints.length} paints, ${guide.steps.length} steps and ${finishedPhotos(guide).length} ${
                    finishedPhotos(guide).length === 1 ? 'photo' : 'photos'
                  } for ${guide.model.name} (${guide.faction.name}).`,
          });
          return;
        } catch (error) {
          if (abort.signal.aborted) {
            patchJob(next.id, {
              status: 'cancelled',
              finishedAt: Date.now(),
              message: 'Cancelled.',
            });
            return;
          }
          if (error instanceof DriveAuthError) {
            // Keep the job (and everything behind it) queued until Drive is reconnected.
            patchJob(next.id, {
              status: 'queued',
              attempts: attempt - 1,
              message: 'Waiting for Google Drive to be reconnected...',
            });
            pause('drive-auth');
            opts().onDriveAuthExpired();
            return;
          }
          if (error instanceof GeminiRateLimitError) {
            // Each request has already waited as long as Gemini asked. Trying the next
            // video now would only be refused too, so hold the whole queue instead of
            // failing this one or starting it over straight away.
            patchJob(next.id, {
              status: 'queued',
              attempts: attempt - 1,
              stages,
              stage: undefined,
              // Gemini's own words go with it, so it can be told which limit this is.
              message: `${error.info.daily ? 'Waiting for Gemini’s daily limit to reset.' : 'Waiting for Gemini’s rate limit to clear.'}${
                error.info.said ? ` Gemini said: “${error.info.said}”` : ''
              }`,
            });
            rateLimitedRef.current = true;
            if (error.info.daily) {
              pause('daily-limit');
              // The allowance returns at midnight Pacific time. Carrying on by itself a
              // minute after is what lets a batch left running overnight finish.
              const at = nextDailyReset(Date.now()) + 60_000;
              setResumeAt(at);
              resumeTimerRef.current = window.setTimeout(() => resumeRef.current(), at - Date.now());
            } else if (pausedRef.current !== 'rate-limit') {
              // A refusal that no wait will clear is not held for: that is an hour of asking for nothing.
              if (error.info.out) {rateLimitStrikesRef.current = MOST_RATE_LIMIT_HOLDS;}
              const holdMs = rateLimitHoldMs(rateLimitStrikesRef.current);
              if (holdMs === null && localModelRef.current && !isGeminiGivenUp()) {
                // Gemini has gone on refusing and there is a model on this computer: it writes
                // the guides for the next hour, and Gemini is tried again after that.
                giveGeminiUp();
                patchJob(next.id, {
                  message: `Gemini went on refusing this API key, so ${localModelRef.current} on this computer will write this guide.${
                    error.info.said ? ` Gemini said: “${error.info.said}”` : ''
                  }`,
                });
                return;
              }
              rateLimitStrikesRef.current += 1;
              pause('rate-limit');
              if (holdMs === null) {
                // Refused again after every hold: stopped, until someone says to try.
                setResumeAt(null);
              } else {
                setResumeAt(Date.now() + holdMs);
                resumeTimerRef.current = window.setTimeout(() => resumeRef.current(), holdMs);
              }
            }
            return;
          }
          if (error instanceof GeminiKeyMissingError) {
            patchJob(next.id, {
              status: 'queued',
              attempts: attempt - 1,
              message: 'Waiting for a Gemini API key...',
            });
            pause('gemini-key');
            opts().onGeminiKeyMissing();
            return;
          }
          const msg =
            error instanceof Error
              ? error.message
              : `Could not make a guide from this ${next.kind === 'pdf' ? 'PDF' : 'video'}.`;
          if (isWorthRetrying(error) && attempt <= MAX_AUTO_RETRIES) {
            const waitMs = retryDelayMs(attempt);
            patchJob(next.id, {
              // The bar starts again; work already done for the video is carried on from.
              stages,
              stage: undefined,
              message: `${msg} Retrying in ${Math.round(waitMs / 1000)}s (retry ${attempt} of ${MAX_AUTO_RETRIES})...`,
            });
            try {
              await sleep(waitMs, abort.signal);
            } catch {
              patchJob(next.id, {
                status: 'cancelled',
                finishedAt: Date.now(),
                message: 'Cancelled.',
              });
              return;
            }
            continue;
          }
          tallyRef.current.failed += 1;
          tallyRef.current.lastError = msg;
          patchJob(next.id, {
            status: 'error',
            finishedAt: Date.now(),
            error: msg,
            message: msg,
          });
          return;
        }
      }
    };

    void run().finally(() => {
      runningRef.current.delete(next.id);
      const stillActive = jobsRef.current.some(isActiveJob);
      if (!stillActive) {
        const tally = tallyRef.current;
        tallyRef.current = { succeeded: 0, failed: 0 };
        if (tally.succeeded + tally.failed > 0) {opts().onDrained(tally);}
      }
      pumpRef.current();
    });
    // Fill any other free slot.
    pumpRef.current();
  }, [patchJob, pause]);

  useEffect(() => {
    pumpRef.current = pump;
  }, [pump]);

  const enqueue = useCallback(
    (
      entries: Array<{ job: Omit<ExtractionJob, 'id' | 'status' | 'message'>; source: JobSource }>,
      includeExisting: boolean,
      redoBackups = true
    ): EnqueueResult => {
      const created: Array<ExtractionJob> = [];
      /** The same jobs, as they are kept in case the app is closed before they are done. */
      const kept: Array<SavedJob> = [];
      let skipped = 0;
      for (const entry of entries) {
        const identity = {
          driveFileId: entry.job.fileId,
          fileName: entry.job.fileName,
          sizeBytes: entry.job.sizeBytes,
        };
        const queued = isAlreadyQueued([...jobsRef.current, ...created], identity);
        const existing = findExistingGuide(optionsRef.current.guides, identity);
        // A stand-in's unchecked guide is no reason to skip: this is the chance to replace it.
        const redo =
          redoBackups && entry.job.kind !== 'pdf' && existing !== undefined && isRedoCandidate(existing);
        if (queued || (existing && !includeExisting && !redo)) {
          skipped += 1;
          continue;
        }
        const id = generateId('job');
        sourcesRef.current.set(id, entry.source);
        const { source } = entry;
        kept.push({
          id,
          savedAt: Date.now() + kept.length,
          session: SESSION,
          job: {
            kind: entry.job.kind,
            fileId: entry.job.fileId,
            fileName: entry.job.fileName,
            folderPath: entry.job.folderPath,
            sizeBytes: entry.job.sizeBytes,
          },
          source:
            source.kind === 'drive'
              ? { kind: 'drive', video: source.video }
              : { kind: source.kind, origin: originOf(source.file) },
          instructorHint: source.instructorHint,
          repairGlare: source.repairGlare,
          quickScan: source.quickScan,
          includeExisting,
        });
        created.push({
          ...entry.job,
          // "Make a new one and keep the old" is a different request from "make it again".
          replacesGuideId: redo && !includeExisting ? existing.id : undefined,
          id,
          status: 'queued',
          message: 'Waiting',
        });
      }
      if (created.length > 0) {
        for (const job of kept) {savedIdsRef.current.add(job.id);}
        void saveJobs(kept);
        const wasIdle = !jobsRef.current.some(isActiveJob);
        commit([...jobsRef.current, ...created]);
        // Adding work to an empty queue that was holding for a rate limit is the user
        // saying "try again now".
        const holding = pausedRef.current === 'rate-limit' || pausedRef.current === 'daily-limit';
        if (wasIdle && holding) {resumeRef.current();}
        else {pump();}
      }
      return { added: created.length, skipped };
    },
    [commit, pump]
  );

  /** How many of the Drive videos being fetched ahead are on this computer, of how many. Null when none were. */
  const [fetchedAhead, setFetchedAhead] = useState<{ done: number; of: number } | null>(null);
  /** Drive videos already asked for ahead of the work, by job. */
  const aheadRef = useRef(new Set<string>());
  const fetchingAheadRef = useRef(false);
  /**
   * In the local app, fetches the waiting Drive videos onto this computer now, one after
   * another, while Drive is still connected: its pass lasts about an hour, and the work
   * can take all night. Each video is then made into a guide from its copy. A batch that
   * will not fit on the disk is refused before anything is fetched.
   */
  const fetchDriveAhead = useCallback(async () => {
    if (fetchingAheadRef.current) {return;}
    fetchingAheadRef.current = true;
    try {
      if (!(await getServerInfo()).local) {return;}
      const waiting = () =>
        jobsRef.current.filter(
          (job) =>
            job.status === 'queued' && job.kind !== 'pdf' && !aheadRef.current.has(job.id) &&
            !runningRef.current.has(job.id) && sourcesRef.current.get(job.id)?.kind === 'drive'
        );
      const batch = waiting();
      const refusal = await noRoomToFetchAhead(
        batch.reduce((sum, job) => sum + (job.sizeBytes ?? 0), 0),
        batch.length,
        batch.some((job) => !job.sizeBytes)
      );
      if (refusal) {
        for (const job of waiting()) {
          aheadRef.current.add(job.id);
          patchJob(job.id, { status: 'error', error: refusal, message: refusal, finishedAt: Date.now() });
        }
        return;
      }
      let place = 0;
      for (;;) {
        const [next] = waiting();
        if (!next) {return;}
        aheadRef.current.add(next.id);
        place += 1;
        // More may have been added since it began.
        const of = place + waiting().length;
        setFetchedAhead({ done: place - 1, of });
        const source = sourcesRef.current.get(next.id);
        const token = optionsRef.current.getDriveToken();
        // Drive has gone: what is left waits, and asks for it again when its turn comes.
        if (!token || source?.kind !== 'drive') {return;}
        const stillWaiting = () => jobsRef.current.some((job) => job.id === next.id && job.status === 'queued') && !runningRef.current.has(next.id);
        if (stillWaiting()) {patchJob(next.id, { message: fetchingAhead(place, of) });}
        try {
          await fetchDriveVideoAhead({ accessToken: token, video: source.video });
          if (stillWaiting()) {patchJob(next.id, { message: 'Waiting' });}
          setFetchedAhead({ done: place, of });
        } catch (error) {
          if (error instanceof DriveAuthError) {return;}
          // Not fetched: it is downloaded when its turn comes, as it always was.
          if (stillWaiting()) {patchJob(next.id, { message: 'Waiting' });}
        }
      }
    } finally {
      fetchingAheadRef.current = false;
    }
  }, [patchJob]);

  const enqueueDriveVideos = useCallback(
    (
      videos: Array<DriveFileItem>,
      fallbackFolderPath: string,
      instructorHint: string,
      { includeExisting = false, repairGlare = false, quickScan = false, redoBackups = true }: EnqueueOptions = {}
    ) => {
      const result = enqueue(
        videos.map((video) => ({
          job: {
            kind: isPdfFile({ type: video.mimeType, name: video.name }) ? ('pdf' as const) : undefined,
            fileId: video.id,
            fileName: video.name,
            folderPath: video.folderPath || fallbackFolderPath,
            sizeBytes: video.size ? Number(video.size) : undefined,
          },
          source: { kind: 'drive' as const, video, instructorHint, repairGlare, quickScan },
        })),
        includeExisting,
        redoBackups
      );
      if (result.added > 0) {void fetchDriveAhead();}
      return result;
    },
    [enqueue, fetchDriveAhead]
  );

  const enqueueLocalFiles = useCallback(
    (
      files: Array<File>,
      instructorHint: string,
      { includeExisting = false, repairGlare = false, quickScan = false, redoBackups = true }: EnqueueOptions = {}
    ) => {
      const videos = files.filter(isLikelyVideoFile).sort((x, y) =>
        inPathOrder((x.webkitRelativePath || x.name).split('/'), (y.webkitRelativePath || y.name).split('/'))
      );
      return enqueue(
        videos.map((file) => ({
          job: {
            fileName: file.name,
            // "Tutorials/Space Marines/video.mp4" -> "Tutorials / Space Marines"
            folderPath: file.webkitRelativePath
              ? file.webkitRelativePath.split('/').slice(0, -1).join(' / ') || undefined
              : undefined,
            sizeBytes: file.size,
          },
          source: { kind: 'local', file, instructorHint, repairGlare, quickScan },
        })),
        includeExisting,
        redoBackups
      );
    },
    [enqueue]
  );

  const enqueuePdfFiles = useCallback(
    (
      files: Array<File>,
      instructorHint: string,
      { includeExisting = false, repairGlare = false }: EnqueueOptions = {}
    ) =>
      enqueue(
        files.flatMap((file) =>
          isPdfFile(file)
            ? [
                {
                  job: {
                    kind: 'pdf' as const,
                    fileName: file.name,
                    folderPath: file.webkitRelativePath
                      ? file.webkitRelativePath.split('/').slice(0, -1).join(' / ') || undefined
                      : undefined,
                    sizeBytes: file.size,
                  },
                  source: { kind: 'pdf' as const, file, instructorHint, repairGlare, quickScan: false },
                },
              ]
            : []
        ),
        includeExisting
      ),
    [enqueue]
  );

  /** Puts the jobs left over from an earlier session back in the queue. Call it from a click. */
  const carryOn = useCallback(async (): Promise<CarryOnResult> => {
    const outcome: CarryOnResult = { restored: 0, missing: 0, needPermission: 0 };
    // Set to start at a time that has not yet come: it still waits for it. Held before
    // anything is put back, so that nothing starts in between.
    const startAt = savedStartTime();
    if (startAt !== null && !pausedRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      pause('scheduled');
      setResumeAt(startAt);
      resumeTimerRef.current = window.setTimeout(() => resumeRef.current(), Math.max(0, startAt - Date.now()));
    }
    const stillWaiting: Array<SavedJob> = [];
    const done: Array<string> = [];
    const entries: Array<{ entry: Parameters<typeof enqueue>[0][number]; includeExisting: boolean }> = [];
    // One at a time: the browser may ask for permission, and a folder is asked about once.
    for (const saved of leftOver) {
      const options = {
        instructorHint: saved.instructorHint,
        repairGlare: saved.repairGlare,
        quickScan: saved.quickScan,
      };
      if (saved.source.kind === 'drive') {
        entries.push({
          entry: { job: saved.job, source: { kind: 'drive', video: saved.source.video, ...options } },
          includeExisting: saved.includeExisting,
        });
        done.push(saved.id);
        continue;
      }
      // Only now, at the person's asking, is the reference to the file itself read back.
      const origin = saved.source.hasOrigin ? await loadOrigin(saved.id) : undefined;
      const file = origin ? await reopen(origin, true) : 'missing';
      if (file === 'needs-permission') {
        outcome.needPermission += 1;
        stillWaiting.push(saved);
      } else if (file === 'missing') {
        outcome.missing += 1;
        done.push(saved.id);
      } else {
        entries.push({
          entry: { job: saved.job, source: { kind: saved.source.kind, file, ...options } },
          includeExisting: saved.includeExisting,
        });
        done.push(saved.id);
      }
    }
    for (const includeExisting of [false, true]) {
      const group = entries.flatMap((e) => (e.includeExisting === includeExisting ? [e.entry] : []));
      if (group.length > 0) {outcome.restored += enqueue(group, includeExisting).added;}
    }
    void forgetJobs(done);
    setLeftOver(stillWaiting);
    return outcome;
  }, [enqueue, leftOver, pause]);

  const discardLeftOver = useCallback(() => {
    void forgetJobs(leftOver.map((job) => job.id));
    // The time they were to start at goes with them.
    saveStartTime(null);
    setLeftOver([]);
  }, [leftOver]);

  /** Clears the copies of Drive videos that were fetched ahead and are no longer wanted. */
  const discardFetched = useCallback((jobs: Array<ExtractionJob>) => {
    for (const job of jobs) {
      if (job.fileId && aheadRef.current.has(job.id)) {discardDriveVideoAhead(job.fileId);}
    }
  }, []);

  const cancelJob = useCallback(
    (jobId: string) => {
      const running = runningRef.current.get(jobId);
      if (running) {
        running.abort();
        return;
      }
      const job = jobsRef.current.find((j) => j.id === jobId);
      if (job?.status === 'queued') {
        patchJob(jobId, { status: 'cancelled', message: 'Cancelled.' });
        discardFetched([job]);
      }
    },
    [patchJob, discardFetched]
  );

  const cancelAll = useCallback(() => {
    discardFetched(jobsRef.current.filter((j) => j.status === 'queued' && !runningRef.current.has(j.id)));
    commit(
      jobsRef.current.map((j) =>
        j.status === 'queued' && !runningRef.current.has(j.id)
          ? { ...j, status: 'cancelled', message: 'Cancelled.' }
          : j
      )
    );
    for (const running of runningRef.current.values()) {running.abort();}
  }, [commit, discardFetched]);

  const requeue = useCallback(
    (shouldRetry: (job: ExtractionJob) => boolean) => {
      commit(
        jobsRef.current.map((j) =>
          (j.status === 'error' || j.status === 'cancelled') &&
          sourcesRef.current.has(j.id) &&
          shouldRetry(j)
            ? {
                ...j,
                status: 'queued',
                attempts: 0,
                error: undefined,
                startedAt: undefined,
                finishedAt: undefined,
                message: 'Waiting',
              }
            : j
        )
      );
      pump();
    },
    [commit, pump]
  );

  const retryJob = useCallback(
    (jobId: string) => requeue((j) => j.id === jobId),
    [requeue]
  );
  const retryFailed = useCallback(
    () => requeue((j) => j.status === 'error'),
    [requeue]
  );

  const clearFinished = useCallback(() => {
    const keep = jobsRef.current.filter(isActiveJob);
    const keepIds = new Set(keep.map((j) => j.id));
    for (const id of Array.from(sourcesRef.current.keys())) {
      if (!keepIds.has(id)) {sourcesRef.current.delete(id);}
    }
    commit(keep);
  }, [commit]);

  /** Holds the queue until a moment (epoch ms), then starts it by itself: for running overnight. */
  const holdUntil = useCallback(
    (at: number) => {
      window.clearTimeout(resumeTimerRef.current);
      pause('scheduled');
      setResumeAt(at);
      saveStartTime(at);
      resumeTimerRef.current = window.setTimeout(() => resumeRef.current(), Math.max(0, at - Date.now()));
    },
    [pause]
  );

  /** Call once the thing the queue was waiting for (Drive access, Gemini key) is back. */
  const resume = useCallback(() => {
    if (!pausedRef.current) {return;}
    // Started, by the clock or by hand: the time has done its work.
    if (pausedRef.current === 'scheduled') {saveStartTime(null);}
    window.clearTimeout(resumeTimerRef.current);
    setResumeAt(null);
    pausedRef.current = null;
    setPauseReason(null);
    pump();
  }, [pump]);
  useEffect(() => {
    resumeRef.current = resume;
  }, [resume]);
  /** Told to try by a person: the count of holds starts again. */
  const resumeByHand = useCallback(() => {
    rateLimitStrikesRef.current = 0;
    tryGeminiAgain();
    resume();
  }, [resume]);

  // Stop any in-flight request if the app unmounts.
  useEffect(
    () => () => {
      for (const running of runningRef.current.values()) {running.abort();}
      window.clearTimeout(resumeTimerRef.current);
    },
    []
  );

  return {
    jobs,
    pauseReason,
    resumeAt,
    holdUntil,
    enqueueDriveVideos,
    enqueueLocalFiles,
    enqueuePdfFiles,
    cancelJob,
    cancelAll,
    retryJob,
    retryFailed,
    clearFinished,
    resume: resumeByHand,
    leftOver,
    fetchedAhead,
    carryOn,
    discardLeftOver,
  };
}

export type ExtractionQueue = ReturnType<typeof useExtractionQueue>;
