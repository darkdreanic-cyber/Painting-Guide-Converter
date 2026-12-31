import { useRef, useState } from 'react';
import { Folder, Loader2 } from 'lucide-react';
import type { DeviceFolders } from '../../hooks/useDeviceFolders';
import type { DeviceFolder } from '../../services/deviceFolders';
import { isPdfFile } from '../../utils/extractionQueue';
import { canKeepFolders, pickFiles } from '../../utils/fileOrigins';
import { checkbox, primaryButton, quietButton, secondaryButton } from './styles';

const VIDEO_AND_PDF_FILES = {
  description: 'Videos and PDF guides',
  accept: {
    'video/*': ['.mp4', '.m4v', '.mov', '.mkv', '.avi', '.webm'],
    'application/pdf': ['.pdf'],
  },
};

interface DeviceSectionProps {
  device: DeviceFolders;
  isDropTarget: boolean;
  notice: string | null;
  /** Nothing else on the page offers a way to begin, so choosing a folder is the main action. */
  isFirstStep: boolean;
  /** A folder was added; the caller may select what is left in it. */
  onFolderAdded: (folder: DeviceFolder) => void;
  onFolderRemoved: (folder: DeviceFolder) => void;
  /** One-off videos and PDFs for this batch, outside any remembered folder. */
  onAddFiles: (files: Array<File>) => void;
  onNotice: (notice: string | null) => void;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function checkedAgo(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) {return 'checked just now';}
  if (minutes < 60) {return `checked ${plural(minutes, 'minute')} ago`;}
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {return `checked ${plural(hours, 'hour')} ago`;}
  return `checked ${new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

function contents(folder: DeviceFolder): string {
  const pdfs = folder.entries.filter((e) => isPdfFile({ type: e.type, name: e.path.at(-1) ?? '' })).length;
  const videos = folder.entries.length - pdfs;
  if (folder.entries.length === 0) {return 'No videos or PDFs found';}
  return [plural(videos, 'video'), ...(pdfs > 0 ? [plural(pdfs, 'PDF')] : [])].join(' and ');
}

/** The folders on this device the owner keeps videos in, each with how current its list is. */
export function DeviceSection({
  device,
  isDropTarget,
  notice,
  isFirstStep,
  onFolderAdded,
  onFolderRemoved,
  onAddFiles,
  onNotice,
}: DeviceSectionProps) {
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [choosing, setChoosing] = useState(false);
  /** The folder whose removal is waiting for a second, deliberate tap. */
  const [removing, setRemoving] = useState<string | null>(null);

  const chooseFolder = async () => {
    setChoosing(true);
    onNotice(null);
    try {
      const result = await device.choose();
      if (result === 'use-input') {folderInputRef.current?.click();}
      else if (result === 'already-added') {onNotice('That folder is already in your list.');}
      else if (result) {onFolderAdded(result);}
    } catch {
      onNotice('That folder could not be read. Try choosing it again.');
    } finally {
      setChoosing(false);
    }
  };

  const addFiles = async () => {
    const chosen = await pickFiles(VIDEO_AND_PDF_FILES).catch(() => null);
    if (chosen === null) {filesInputRef.current?.click();}
    else if (chosen.length > 0) {onAddFiles(chosen);}
  };

  return (
    <section
      aria-labelledby="local-videos-heading"
      className={`px-5 py-3 transition-colors ${isDropTarget ? 'bg-blue-50' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="local-videos-heading" className="text-base font-medium text-slate-900">
          This device
        </h2>
        <div className="flex shrink-0 flex-wrap items-center gap-1 max-sm:-ml-3">
        <input
          ref={filesInputRef}
          type="file"
          accept="video/*,.mkv,.avi,.mov,application/pdf,.pdf"
          multiple
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (chosen.length > 0) {onAddFiles(chosen);}
          }}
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
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (chosen.length === 0) {return;}
            const folder = device.addFromFiles(chosen);
            if (folder) {onFolderAdded(folder);}
            else {onNotice('No videos or PDFs found in that folder.');}
          }}
          className="hidden"
          aria-label="Folder of videos on this device"
        />
        {/* Phone browsers can't pick folders. */}
        <button
          type="button"
          onClick={() => void chooseFolder()}
          disabled={choosing}
          className={`${isFirstStep ? primaryButton : secondaryButton} max-sm:hidden`}
        >
          {device.folders.length === 0 ? 'Choose a folder' : 'Add another folder'}
        </button>
        <button
          type="button"
          onClick={() => void addFiles()}
          // On a phone this is the only way in, so there it is the filled action, not a quiet one.
          className={`${quietButton} ${
            isFirstStep
              ? 'max-sm:bg-accent max-sm:px-5 max-sm:font-semibold max-sm:text-on-accent max-sm:hover:bg-accent-strong max-sm:hover:text-on-accent'
              : 'max-sm:border max-sm:border-slate-300 max-sm:bg-surface'
          }`}
        >
          Add single files
        </button>
        </div>
      </div>

      {device.folders.length === 0 ? (
        <p className="mt-1 text-sm text-slate-600">
          {isDropTarget ? (
            'Drop to add these files.'
          ) : (
            <>
              <span className="max-sm:hidden">
                {canKeepFolders()
                  ? 'Choose the folder you keep your painting videos in. It is remembered, with every folder inside it, so you can see what is done and what is left.'
                  : 'Choose the folder you keep your painting videos in. This browser cannot remember folders, so you choose it again each visit.'}{' '}
                Videos and PDFs can also be dropped anywhere on this page.
              </span>
              <span className="sm:hidden">
                Add videos or PDFs from this device. On a computer, a whole folder can be chosen
                and remembered.
              </span>
            </>
          )}
        </p>
      ) : (
        <ul className="mt-1 -mx-2">
          {device.folders.map((folder) => {
            const trouble = device.troubleFor(folder.id);
            return (
              <li key={folder.id} className="flex flex-wrap items-center gap-x-3 px-2 py-1 sm:flex-nowrap">
                <Folder className="size-5 shrink-0 text-slate-500" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] text-slate-900">{folder.name}</p>
                  <p
                    aria-live="polite"
                    className={`truncate text-[13px] leading-snug ${
                      trouble === 'missing' ? 'text-red-700' : 'text-slate-600'
                    }`}
                  >
                    {trouble === 'checking' ? (
                      <>
                        <Loader2 className="mr-1.5 inline size-3.5 animate-spin" aria-hidden="true" />
                        Looking for new files…
                      </>
                    ) : trouble === 'needs-permission' ? (
                      `${contents(folder)} when last checked. Allow access to ${folder.watch ? 'carry on watching it' : 'look for new files'}.`
                    ) : trouble === 'missing' ? (
                      'Not found. It may have been moved or renamed, or its drive is unplugged.'
                    ) : folder.watch ? (
                      `${contents(folder)} · new files are made into guides while this page is open`
                    ) : folder.handle ? (
                      `${contents(folder)} · ${checkedAgo(folder.checkedAt)}`
                    ) : (
                      `${contents(folder)} · for this visit only`
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1 max-sm:-ml-3 max-sm:basis-full max-sm:pl-8">
                  {folder.handle && removing !== folder.id && (
                    <label
                      title="While this page is open, new videos and PDFs put in this folder are made into guides without being asked for."
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <input
                        type="checkbox"
                        checked={folder.watch === true}
                        onChange={(e) => device.setWatch(folder.id, e.target.checked)}
                        aria-label={`Make guides from new files in ${folder.name}`}
                        className={checkbox}
                      />
                      Watch
                    </label>
                  )}
                  {folder.handle && removing !== folder.id && (
                    <button
                      type="button"
                      onClick={() => void device.recheck(folder.id)}
                      disabled={trouble === 'checking'}
                      aria-label={`${
                        trouble === 'needs-permission' ? 'Allow access to' : 'Check for new files in'
                      } ${folder.name}`}
                      className={trouble === 'needs-permission' ? secondaryButton : quietButton}
                    >
                      {trouble === 'needs-permission'
                        ? 'Allow access'
                        : trouble === 'missing'
                          ? 'Try again'
                          : 'Check for new files'}
                    </button>
                  )}
                  {removing === folder.id ? (
                    <>
                      <button
                        type="button"
                        autoFocus
                        onClick={() => {
                          setRemoving(null);
                          device.remove(folder.id);
                          onFolderRemoved(folder);
                        }}
                        aria-label={`Yes, remove ${folder.name} from the list`}
                        className={`${secondaryButton} text-red-700`}
                      >
                        Remove from list
                      </button>
                      <button type="button" onClick={() => setRemoving(null)} className={quietButton}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRemoving(folder.id)}
                      aria-label={`Remove ${folder.name} from the list`}
                      className={quietButton}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {notice && !isDropTarget && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {notice}
        </p>
      )}

    </section>
  );
}
