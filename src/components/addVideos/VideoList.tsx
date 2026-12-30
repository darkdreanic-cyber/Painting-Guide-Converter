import { useState } from 'react';
import { ExternalLink, FileText, Film, Loader2, Search } from 'lucide-react';
import type { DriveFileItem, ExtractionJob, PaintingGuide } from '../../types/paintingGuide';
import { formatBytes, formatDurationMs } from '../../utils/guideDb';
import { isPdfFile } from '../../utils/extractionQueue';
import { folderWithinRoot, videoTitle } from '../../utils/videoPicks';
import type { VideoTab } from '../../utils/videoPicks';
import { checkbox, iconButton, linkButton, quietButton, secondaryButton, textInput } from './styles';

interface VideoListProps {
  /** The videos in the current tab that match the search. */
  videos: Array<DriveFileItem>;
  counts: Record<VideoTab, number>;
  tab: VideoTab;
  search: string;
  rootName: string | undefined;
  selectedIds: Set<string>;
  guideFor: (video: DriveFileItem) => PaintingGuide | undefined;
  jobFor: (video: DriveFileItem) => ExtractionJob | undefined;
  onTabChange: (tab: VideoTab) => void;
  onSearchChange: (search: string) => void;
  onSelect: (videoIds: Array<string>, selected: boolean) => void;
  onOpenGuide: (guideId: string) => void;
}

const TABS: Array<{ id: VideoTab; label: string }> = [
  { id: 'todo', label: 'To do' },
  { id: 'done', label: 'Has a guide' },
  { id: 'all', label: 'All' },
];

function Thumbnail({ src, isPdf }: { src: string | undefined; isPdf: boolean }) {
  // Drive's thumbnail links expire after a few hours, so a saved list can hold dead ones.
  const [failedSrc, setFailedSrc] = useState<string | undefined>();
  return (
    <span className="flex aspect-video w-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 sm:w-28">
      {src && src !== failedSrc ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className="size-full object-cover"
        />
      ) : isPdf ? (
        <FileText className="size-5 text-slate-400" aria-hidden="true" />
      ) : (
        <Film className="size-5 text-slate-400" aria-hidden="true" />
      )}
    </span>
  );
}

export function VideoList({
  videos,
  counts,
  tab,
  search,
  rootName,
  selectedIds,
  guideFor,
  jobFor,
  onTabChange,
  onSearchChange,
  onSelect,
  onOpenGuide,
}: VideoListProps) {
  const selectable = videos.filter((v) => !jobFor(v)).map((v) => v.id);
  const allSelected = selectable.length > 0 && selectable.every((id) => selectedIds.has(id));

  return (
    <section aria-labelledby="video-list-heading">
      <h2 id="video-list-heading" className="sr-only">
        Drive videos and PDFs
      </h2>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Show videos" className="flex gap-1">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => onTabChange(id)}
              className={`${quietButton} ${tab === id ? 'bg-slate-200/70 text-slate-900' : ''}`}
            >
              {label}
              <span className="tabular-nums text-slate-600">{counts[id]}</span>
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <label htmlFor="drive-video-search" className="sr-only">
            Search videos and folders
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            id="drive-video-search"
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search videos and folders"
            className={`${textInput} pl-9`}
          />
        </div>
      </div>

      {videos.length === 0 ? (
        <div className="py-14 text-center">
          <p className="text-sm text-slate-600">
            {search.trim()
              ? `No videos here match “${search.trim()}”.`
              : tab === 'todo'
                ? 'Nothing left to do. Every video in this list has a guide.'
                : 'None of these videos has a guide yet.'}
          </p>
          {search.trim() && (
            <button type="button" onClick={() => onSearchChange('')} className={`${secondaryButton} mt-4`}>
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-surface">
          <label className="flex min-h-12 cursor-pointer items-center gap-4 border-b border-slate-100 px-4 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={allSelected}
              disabled={selectable.length === 0}
              onChange={() => onSelect(selectable, !allSelected)}
              className={checkbox}
            />
            Select all {selectable.length}
          </label>
          <ul className="divide-y divide-slate-100">
            {videos.map((video) => {
              const guide = guideFor(video);
              const job = jobFor(video);
              const facts = [
                isPdfFile({ type: video.mimeType, name: video.name }) ? 'PDF' : '',
                folderWithinRoot(video.folderPath, rootName),
                video.videoMediaMetadata?.durationMillis
                  ? formatDurationMs(video.videoMediaMetadata.durationMillis)
                  : '',
                video.size ? formatBytes(video.size) : '',
              ].filter(Boolean);
              const isSelected = !job && selectedIds.has(video.id);
              const isPdf = isPdfFile({ type: video.mimeType, name: video.name });

              return (
                <li
                  key={video.id}
                  className={`flex flex-wrap items-center pr-2 sm:flex-nowrap ${
                    isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <label
                    className={`flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 pr-2 ${job ? '' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={Boolean(job)}
                      onChange={() => onSelect([video.id], !isSelected)}
                      className={checkbox}
                    />
                    <Thumbnail src={video.thumbnailLink} isPdf={isPdf} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[15px] leading-snug text-slate-900 break-words">
                        {videoTitle(video.name)}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-slate-500 tabular-nums">
                        {facts.join(' · ')}
                      </span>
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center max-sm:-mt-3 max-sm:w-full max-sm:pl-[8.875rem] max-sm:empty:hidden">
                    {job ? (
                      <span className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-600 sm:px-3">
                        {job.status === 'queued' ? (
                          'Waiting'
                        ) : (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            Making guide
                          </>
                        )}
                      </span>
                    ) : (
                      guide && (
                        <button
                          type="button"
                          onClick={() => onOpenGuide(guide.id)}
                          aria-label={`Open guide for ${videoTitle(video.name)}`}
                          className={`${linkButton} max-sm:-ml-3`}
                        >
                          Open guide
                        </button>
                      )
                    )}
                    {video.webViewLink && (
                      <a
                        href={video.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${isPdf ? 'Open' : 'Watch'} ${videoTitle(video.name)} in Google Drive`}
                        title={isPdf ? 'Open in Google Drive' : 'Watch in Google Drive'}
                        className={`${iconButton} max-sm:hidden`}
                      >
                        <ExternalLink className="size-4" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
