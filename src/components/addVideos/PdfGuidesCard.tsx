import { useRef } from 'react';
import { FileText, X } from 'lucide-react';
import { formatBytes } from '../../utils/guideDb';
import { pickFiles, pickFolder } from '../../utils/fileOrigins';
import { fileKey, videoTitle } from '../../utils/videoPicks';
import { iconButton, secondaryButton } from './styles';

const PDF_FILES = { description: 'PDF guides', accept: { 'application/pdf': ['.pdf'] } };

interface PdfGuidesCardProps {
  files: Array<File>;
  isDropTarget: boolean;
  /** Shown when the last choice held no PDFs. */
  notice: string | null;
  onAddFiles: (files: Array<File>) => void;
  onRemoveFile: (file: File) => void;
}

export function PdfGuidesCard({
  files,
  isDropTarget,
  notice,
  onAddFiles,
  onRemoveFile,
}: PdfGuidesCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (chosen.length > 0) {onAddFiles(chosen);}
  };

  /** A picker that lets a waiting PDF be found again after the app is closed, where the browser has one. */
  const choose = async (pick: () => Promise<Array<File> | null>, input: HTMLInputElement | null) => {
    const chosen = await pick().catch(() => null);
    if (chosen === null) {input?.click();}
    else if (chosen.length > 0) {onAddFiles(chosen);}
  };

  return (
    <section
      aria-labelledby="pdf-guides-heading"
      className={`rounded-xl border border-dashed p-5 transition-colors ${
        isDropTarget ? 'border-link bg-blue-50' : 'border-slate-300 bg-surface'
      }`}
    >
      <div className="flex flex-col gap-x-6 gap-y-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="pdf-guides-heading" className="text-lg font-medium text-slate-900">
            PDF guides
          </h2>
          <p className="mt-1 max-w-[65ch] text-sm text-slate-600">
            {isDropTarget
              ? 'Drop to add these PDFs.'
              : 'Choose painting guides saved as PDFs, or a folder of them, or drop them anywhere on this page. Each one is scanned for the guides inside it, and one PDF can hold several. PDFs in your Google Drive folder appear in the list below.'}
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={handleChange}
          className="hidden"
          aria-label="PDFs on this device"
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
          aria-label="Folder of PDFs on this device"
        />
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void choose(() => pickFiles(PDF_FILES), inputRef.current)}
            className={secondaryButton}
          >
            Choose PDFs
          </button>
          {/* Phone browsers can't pick folders. */}
          <button
            type="button"
            onClick={() => void choose(pickFolder, folderInputRef.current)}
            className={`${secondaryButton} max-sm:hidden`}
          >
            Choose a folder
          </button>
        </div>
      </div>

      {notice && !isDropTarget && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {notice}
        </p>
      )}

      {files.length > 0 && (
        <ul
          aria-label="PDFs chosen from this device"
          className="mt-3 grid max-h-56 gap-x-6 overflow-y-auto lg:grid-cols-2"
        >
          {files.map((file) => (
            <li key={fileKey(file)} className="flex min-w-0 items-center gap-3">
              <FileText className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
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
    </section>
  );
}
