import { useRef } from 'react';
import { FileVideo, X } from 'lucide-react';
import { formatBytes } from '../../utils/guideDb';
import { fileKey, videoTitle } from '../../utils/videoPicks';
import { iconButton, secondaryButton } from './styles';

interface LocalVideosCardProps {
  files: Array<File>;
  isDropTarget: boolean;
  /** Shown when the last choice held no videos. */
  notice: string | null;
  onAddFiles: (files: Array<File>) => void;
  onRemoveFile: (file: File) => void;
}

export function LocalVideosCard({
  files,
  isDropTarget,
  notice,
  onAddFiles,
  onRemoveFile,
}: LocalVideosCardProps) {
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (chosen.length > 0) {onAddFiles(chosen);}
  };

  return (
    <section
      aria-labelledby="local-videos-heading"
      className={`flex flex-col rounded-xl border border-dashed p-5 transition-colors ${
        isDropTarget ? 'border-[#1D4ED8] bg-blue-50' : 'border-slate-300 bg-white'
      }`}
    >
      <h2 id="local-videos-heading" className="text-lg font-medium text-slate-900">
        This device
      </h2>
      <p className="mt-1 text-sm text-slate-600 max-sm:hidden">
        {isDropTarget
          ? 'Drop to add these videos.'
          : 'Choose videos, or drop them anywhere on this page. Folders work too.'}
      </p>

      {notice && !isDropTarget && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {notice}
        </p>
      )}

      {files.length > 0 && (
        <ul aria-label="Videos chosen from this device" className="mt-3 max-h-56 overflow-y-auto">
          {files.map((file) => (
            <li key={fileKey(file)} className="flex items-center gap-3">
              <FileVideo className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-900">
                {videoTitle(file.name)}
              </span>
              <span className="text-[13px] text-slate-500 tabular-nums">{formatBytes(file.size)}</span>
              <button
                type="button"
                onClick={() => onRemoveFile(file)}
                aria-label={`Remove ${file.name}`}
                className={iconButton}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <input
          ref={filesInputRef}
          type="file"
          accept="video/*,.mkv,.avi,.mov"
          multiple
          onChange={handleChange}
          className="hidden"
          aria-label="Videos on this device"
        />
        <input
          ref={(el) => {
            folderInputRef.current = el;
            // Not in React's typings; makes the picker choose a whole folder (incl. subfolders).
            el?.setAttribute('webkitdirectory', '');
          }}
          type="file"
          multiple
          onChange={handleChange}
          className="hidden"
          aria-label="Folder of videos on this device"
        />
        <button type="button" onClick={() => filesInputRef.current?.click()} className={secondaryButton}>
          Choose videos
        </button>
        {/* Phone browsers can't pick folders. */}
        <button
          type="button"
          onClick={() => folderInputRef.current?.click()}
          className={`${secondaryButton} max-sm:hidden`}
        >
          Choose a folder
        </button>
      </div>
    </section>
  );
}
