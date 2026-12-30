import { Loader2 } from 'lucide-react';
import type { SavedRootFolder } from '../../types/paintingGuide';
import type { RecursiveFolderScanProgress } from '../../services/driveApi';
import { primaryButton, quietButton, secondaryButton } from './styles';

interface DriveCardProps {
  isConnected: boolean;
  isChecking: boolean;
  needsPermission: boolean;
  isPickerOpen: boolean;
  rootFolder: SavedRootFolder | null;
  videoCount: number;
  pdfCount: number;
  folderCount: number;
  /** Set while the folder is being scanned. */
  scan: RecursiveFolderScanProgress | null;
  onConnect: () => void;
  onGrantPermission: () => void;
  onChooseFolder: () => void;
  onPickVideos: () => void;
  onRescan: () => void;
  onForgetFolder: () => void;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export function DriveCard({
  isConnected,
  isChecking,
  needsPermission,
  isPickerOpen,
  rootFolder,
  videoCount,
  pdfCount,
  folderCount,
  scan,
  onConnect,
  onGrantPermission,
  onChooseFolder,
  onPickVideos,
  onRescan,
  onForgetFolder,
}: DriveCardProps) {
  const busy = isChecking || isPickerOpen;

  let status: string;
  if (!isConnected) {
    status = rootFolder
      ? `Not connected. Your list from “${rootFolder.name}” is saved, but Drive must be connected to make guides from it.`
      : 'Connect Drive, then choose the folder where you keep your painting videos and PDF guides.';
  } else if (isChecking) {
    status = 'Checking Google Drive…';
  } else if (needsPermission) {
    status = 'Drive needs one more permission. When Google asks, tick the box to see and download your Drive files.';
  } else if (scan) {
    status = `Looking in ${scan.currentFolder || rootFolder?.name || 'your folder'}… ${plural(scan.videosFound, 'file')} so far`;
  } else if (rootFolder) {
    const found = [plural(videoCount, 'video'), ...(pdfCount > 0 ? [plural(pdfCount, 'PDF')] : [])].join(' and ');
    status = `${found} in “${rootFolder.name}”${
      folderCount > 1 ? ` and ${plural(folderCount - 1, 'folder')} inside it` : ''
    }`;
  } else {
    status = 'Choose the folder where you keep your painting videos and PDF guides. Every folder inside it is included.';
  }

  return (
    <section
      aria-labelledby="drive-videos-heading"
      className="flex flex-col rounded-xl border border-slate-200 bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="drive-videos-heading" className="text-lg font-medium text-slate-900">
          Google Drive
        </h2>
        {rootFolder && (
          <button type="button" onClick={onForgetFolder} className={`${quietButton} -my-2 -mr-3`}>
            Remove folder
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-1 text-sm text-slate-600 break-words">
        {(isChecking || scan) && (
          <Loader2 className="mr-1.5 inline size-4 animate-spin text-slate-500" aria-hidden="true" />
        )}
        {status}
      </p>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {!isConnected ? (
          <button type="button" onClick={onConnect} className={rootFolder ? secondaryButton : primaryButton}>
            Connect Google Drive
          </button>
        ) : needsPermission ? (
          <button type="button" onClick={onGrantPermission} className={primaryButton}>
            Allow folder access
          </button>
        ) : rootFolder ? (
          <>
            <button type="button" onClick={onRescan} disabled={busy || scan !== null} className={secondaryButton}>
              Check for new files
            </button>
            <button type="button" onClick={onChooseFolder} disabled={busy || scan !== null} className={quietButton}>
              Change folder
            </button>
          </>
        ) : (
          <button type="button" onClick={onChooseFolder} disabled={busy} className={primaryButton}>
            Choose folder
          </button>
        )}
        {isConnected && (
          <button type="button" onClick={onPickVideos} disabled={busy} className={quietButton}>
            Pick single videos
          </button>
        )}
      </div>
    </section>
  );
}
