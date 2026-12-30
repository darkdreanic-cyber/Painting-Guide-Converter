import type { ExtractionJob, ExtractionStage } from '../types/paintingGuide';

const LABELS: Record<ExtractionStage, string> = {
  fetch: 'Get video',
  compress: 'Compress',
  upload: 'Upload',
  process: 'Gemini processing',
  extract: 'Extract',
  photos: 'Photos',
};

/** A PDF is sent and read, not fetched and watched. */
const PDF_LABELS: Record<ExtractionStage, string> = {
  ...LABELS,
  fetch: 'Send PDF',
  process: 'Gemini reading',
  extract: 'Find guides',
  photos: 'Page photos',
};

/** One segment per stage. The app can't tell how far through a stage it is, so none part-fill. */
export function StageBar({ job, title }: { job: ExtractionJob; title: string }) {
  const stages = job.stages ?? [];
  if (stages.length === 0) {return null;}
  const current = job.stage ? stages.indexOf(job.stage) : -1;
  const labels = job.kind === 'pdf' ? PDF_LABELS : LABELS;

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
            className={`mt-1 block truncate text-xs transition-colors max-sm:hidden ${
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
