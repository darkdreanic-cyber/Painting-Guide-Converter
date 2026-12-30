import { ExternalLink, Film, Folder, Loader2 } from 'lucide-react';
import type {
  DriveFileItem,
  ExtractionJob,
  PaintingGuide,
} from '../../types/paintingGuide';
import { formatBytes, formatDurationMs, isActiveJob } from '../../utils/guideDb';

interface DriveVideoTableProps {
  videos: Array<DriveFileItem>;
  jobs: Array<ExtractionJob>;
  extractedByDriveId: Map<string, PaintingGuide>;
  selectedIds: Set<string>;
  allSelected: boolean;
  onToggle: (videoId: string) => void;
  onToggleAll: () => void;
  /** False while Drive is disconnected; rows then offer to reconnect instead. */
  canExtract: boolean;
  onExtract: (video: DriveFileItem) => void;
  onReconnectDrive: () => void;
  onOpenGuideById: (guideId: string) => void;
}

export function DriveVideoTable({
  videos,
  jobs,
  extractedByDriveId,
  selectedIds,
  allSelected,
  onToggle,
  onToggleAll,
  canExtract,
  onExtract,
  onReconnectDrive,
  onOpenGuideById,
}: DriveVideoTableProps) {
  return (
    <table className="w-full text-left border-collapse">
      <thead>
        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
          <th className="py-2.5 pl-5 pr-2 w-10">
            <input
              type="checkbox"
              aria-label="Select all visible videos"
              checked={allSelected}
              onChange={onToggleAll}
              className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
            />
          </th>
          <th className="py-2.5 px-3">Video &amp; Subfolder</th>
          <th className="py-2.5 px-3 text-right">Duration</th>
          <th className="py-2.5 px-3 text-right">Size</th>
          <th className="py-2.5 px-3">Guide Status</th>
          <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 text-sm">
        {videos.map((video) => {
          const existingGuide = extractedByDriveId.get(video.id);
          const isRunning = jobs.some(
            (j) => j.fileId === video.id && isActiveJob(j)
          );

          return (
            <tr key={video.id} className="hover:bg-slate-50/80">
              <td className="py-3 pl-5 pr-2">
                <input
                  type="checkbox"
                  aria-label={`Select video ${video.name}`}
                  checked={selectedIds.has(video.id)}
                  onChange={() => onToggle(video.id)}
                  className="rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                />
              </td>
              <td className="py-3 px-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Film
                    className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate max-w-md">
                      {video.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                      {video.folderPath && (
                        <span className="inline-flex items-center gap-1 truncate max-w-md">
                          <Folder
                            className="w-3 h-3 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {video.folderPath}
                          </span>
                        </span>
                      )}
                      {video.webViewLink && (
                        <a
                          href={video.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-[#1D4ED8] whitespace-nowrap"
                        >
                          <span>Preview</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </td>
              <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                {formatDurationMs(
                  video.videoMediaMetadata?.durationMillis
                )}
              </td>
              <td className="py-3 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                {formatBytes(video.size)}
              </td>
              <td className="py-3 px-3 text-xs">
                {existingGuide ? (
                  <button
                    type="button"
                    onClick={() => onOpenGuideById(existingGuide.id)}
                    className="font-medium text-emerald-700 hover:underline whitespace-nowrap"
                  >
                    Extracted · View Guide
                  </button>
                ) : (
                  <span className="text-slate-500 whitespace-nowrap">
                    Not extracted
                  </span>
                )}
              </td>
              <td className="py-3 pl-3 pr-5 text-right">
                {!canExtract ? (
                  <button
                    type="button"
                    onClick={() => onReconnectDrive()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    Connect to Extract
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() =>
                      onExtract(video)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Analyzing...
                      </>
                    ) : existingGuide ? (
                      'Re-extract'
                    ) : (
                      'Extract Guide'
                    )}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
