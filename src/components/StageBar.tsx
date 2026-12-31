import type { ExtractionJob, ExtractionStage } from '../types/paintingGuide';

const LABELS: Record<ExtractionStage, string> = {
  fetch: 'Get video',
  compress: 'Compress',
  upload: 'Upload',
  process: 'Gemini processing',
  extract: 'Write guide',
  check: 'Second look',
  photos: 'Photos',
};

/** A PDF is sent and read, not fetched and watched. */
const PDF_LABELS: Record<ExtractionStage, string> = {
  ...LABELS,
  fetch: 'Get PDF',
  process: 'Gemini reading',
  extract: 'Find guides',
  photos: 'Page photos',
};

/** Stages that only happen when the file is sent to Gemini. */
const GEMINI_ONLY = new Set<ExtractionStage>(['upload', 'process']);

/**
 * What each stage is called for this job. Once the model on this computer has taken the job
 * over, nothing is sent to Gemini, so the bar must not say it is.
 */
export function stageLabels(job: Pick<ExtractionJob, 'kind' | 'reader'>): Record<ExtractionStage, string> {
  const labels = job.kind === 'pdf' ? PDF_LABELS : LABELS;
  if (job.reader !== 'local') {return labels;}
  return {
    ...labels,
    process: job.kind === 'pdf' ? 'Draw pages' : 'Prepare',
    extract: 'Local model reading',
  };
}

/** The stages to show: those Gemini alone needs are dropped once the local model has the job. */
export function shownStages(job: Pick<ExtractionJob, 'kind' | 'reader' | 'stages'>): Array<ExtractionStage> {
  const stages = job.stages ?? [];
  if (job.reader !== 'local') {return stages;}
  // A PDF's pages are drawn in the "process" stage before the local model reads them.
  return stages.filter((stage) => !GEMINI_ONLY.has(stage) || (job.kind === 'pdf' && stage === 'process'));
}

/** One segment per stage. The app can't tell how far through a stage it is, so none part-fill. */
export function StageBar({ job, title }: { job: ExtractionJob; title: string }) {
  const stages = shownStages(job);
  if (stages.length === 0) {return null;}
  const current = job.stage ? stages.indexOf(job.stage) : -1;
  const labels = stageLabels(job);

  return (
    <div
      role="progressbar"
      aria-label={`Progress of ${title}`}
      aria-valuemin={0}
      aria-valuemax={stages.length}
      aria-valuenow={Math.max(current, 0)}
      aria-valuetext={
        job.stage ? `Stage ${current + 1} of ${stages.length}: ${labels[job.stage]}` : 'Not started'
      }
      className="mt-2 mb-1 flex gap-1.5"
    >
      {stages.map((stage, i) => (
        <div key={stage} className="min-w-0 flex-1">
          <div className="h-1 overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full bg-link transition-opacity duration-300 ${
                i < current ? '' : i === current ? 'stage-pulse' : 'opacity-0'
              }`}
            />
          </div>
          <span
            className={`mt-1 block text-xs leading-tight text-balance transition-colors max-sm:hidden ${
              i === current ? 'text-slate-900' : 'text-slate-500'
            }`}
          >
            {labels[stage]}
          </span>
        </div>
      ))}
    </div>
  );
}
