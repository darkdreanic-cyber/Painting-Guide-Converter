import type { LocalModelInfo } from '../../services/analysisMode';
import { formatBytes } from '../../utils/guideDb';
import { checkbox, primaryButton, quietButton, secondaryButton, textInput } from './styles';

interface MakeGuidesBarProps {
  selectedCount: number;
  /** How many of the selected are PDFs, which can each hold several guides. */
  pdfCount: number;
  /** The size of everything selected, where known. */
  totalBytes: number;
  /** Files on this device are being opened, just before they are queued. */
  isOpeningFiles: boolean;
  /** Selected videos that the current tab or search is hiding. */
  hiddenCount: number;
  withGuideCount: number;
  /** Of those, how many have an unchecked guide from a stand-in model, which can be made again. */
  redoCount: number;
  redoBackups: boolean;
  includeExisting: boolean;
  repairGlare: boolean;
  quickScan: boolean;
  /** The model on this computer that stands in when Gemini's daily limit runs out, if any. */
  localModel?: LocalModelInfo | null;
  instructor: string;
  /** How many of the selected are in Google Drive while Drive is not connected. */
  driveBlockedCount: number;
  /** How many folders the selected videos and PDFs come from. */
  folderCount: number;
  onMakeWithoutDrive: () => void;
  onIncludeExistingChange: (include: boolean) => void;
  onRedoBackupsChange: (redo: boolean) => void;
  onRepairGlareChange: (repair: boolean) => void;
  onQuickScanChange: (quick: boolean) => void;
  onInstructorChange: (instructor: string) => void;
  onClear: () => void;
  onConnectDrive: () => void;
  onMakeGuides: () => void;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function MakeGuidesBar({
  selectedCount,
  pdfCount,
  totalBytes,
  isOpeningFiles,
  hiddenCount,
  withGuideCount,
  redoCount,
  redoBackups,
  includeExisting,
  repairGlare,
  quickScan,
  localModel,
  instructor,
  driveBlockedCount,
  folderCount,
  onMakeWithoutDrive,
  onIncludeExistingChange,
  onRedoBackupsChange,
  onRepairGlareChange,
  onQuickScanChange,
  onInstructorChange,
  onClear,
  onConnectDrive,
  onMakeGuides,
}: MakeGuidesBarProps) {
  const makeCount = includeExisting
    ? selectedCount
    : selectedCount - withGuideCount + (redoBackups ? redoCount : 0);
  const noun = pdfCount === 0 ? 'video' : pdfCount === selectedCount ? 'PDF' : 'file';
  const skipCount = selectedCount - makeCount;
  // With Drive not connected, only what is on this device can be made now.
  const nowCount = Math.max(0, makeCount - driveBlockedCount);

  return (
    <section
      aria-label={pdfCount > 0 ? 'Selected videos and PDFs' : 'Selected videos'}
      className="dock material-raised sticky bottom-3 z-10 rounded-xl border border-slate-200 p-3"
    >
      {withGuideCount > 0 && (
        <label className="mb-3 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeExisting}
            onChange={(e) => onIncludeExistingChange(e.target.checked)}
            className={`${checkbox} mt-px`}
          />
          <span>
            {withGuideCount === selectedCount
              ? withGuideCount === 1
                ? `This ${noun} already has a guide.`
                : `These ${noun}s already have guides.`
              : `${withGuideCount} of these already ${withGuideCount === 1 ? 'has a guide' : 'have guides'}.`}{' '}
            {withGuideCount === 1
              ? 'Make a new guide for it too, and keep the old one.'
              : 'Make new guides for them too, and keep the old ones.'}
          </span>
        </label>
      )}
      {redoCount > 0 && !includeExisting && (
        <label className="mb-3 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={redoBackups}
            onChange={(e) => onRedoBackupsChange(e.target.checked)}
            className={`${checkbox} mt-px`}
          />
          <span>
            Redo backup-model guides.{' '}
            <span className="text-slate-600">
              {redoCount === 1 ? '1 of these has a guide' : `${redoCount} of these have guides`} made
              by a backup model that nobody has checked. {redoCount === 1 ? 'It is' : 'They are'} made
              again, and the old guide is replaced only if a better model makes the new one.
            </span>
          </span>
        </label>
      )}
      {pdfCount < selectedCount && (
        <label className="mb-3 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={quickScan}
            onChange={(e) => onQuickScanChange(e.target.checked)}
            className={`${checkbox} mt-px`}
          />
          <span>
            Quick scan.{' '}
            <span className="text-slate-600">
              Gemini watches at low detail: faster, and lighter on rate limits, but small text such
              as paint pot labels can be missed.
            </span>
          </span>
        </label>
      )}
      <label className="mb-3 flex cursor-pointer items-start gap-3 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={repairGlare}
          onChange={(e) => onRepairGlareChange(e.target.checked)}
          className={`${checkbox} mt-px`}
        />
        <span>
          Repair glare with AI.{' '}
          <span className="text-slate-600">
            An image model paints over bright reflections, so colours there are its guess. Photos it
            changes are marked AI-edited.
          </span>
        </span>
      </label>
      {localModel && pdfCount < selectedCount && (
        <p className="mb-3 text-sm text-slate-600">
          <span className="text-slate-700">Backup model ready.</span> If Gemini’s daily limit runs
          out, videos are read on this computer with {localModel.name}
          {localModel.hearsSpeech ? '' : ', from pictures only'}: slower, and worth a closer check.
        </p>
      )}
      <p aria-live="polite" className="mb-3 text-sm leading-relaxed text-slate-700">
        {makeCount === 0 ? (
          <>Nothing will be made: every one of these already has a guide.</>
        ) : nowCount === 0 ? (
          <>Nothing can be made until Google Drive is connected.</>
        ) : (
          <>
            <span className="text-slate-900">
              {pdfCount === 0
                ? `${count(nowCount, 'guide')} will be made${driveBlockedCount > 0 ? ' now' : ''}`
                : `Guides will be made from ${count(nowCount, pdfCount === selectedCount ? 'PDF' : 'file')}`}
            </span>
            {folderCount > 1 && driveBlockedCount === 0 ? `, from ${folderCount} folders` : ''}.{' '}
            {nowCount === 1 ? 'It joins' : 'They join'} the
            queue at the top of this page and are made one after another; you can leave the page open and
            come back.
            {pdfCount > 0 && ' A PDF becomes one guide for each scheme inside it.'}
            {skipCount > 0 &&
              ` ${skipCount} already ${skipCount === 1 ? 'has a guide and is' : 'have guides and are'} left out.`}
          </>
        )}
      </p>
      {driveBlockedCount > 0 && (
        <p role="status" className="mb-3 text-sm leading-relaxed text-amber-900">
          {driveBlockedCount === selectedCount
            ? `${driveBlockedCount === 1 ? 'This is' : 'These are'} in Google Drive, which is not connected.`
            : `${driveBlockedCount} of these ${driveBlockedCount === 1 ? 'is' : 'are'} in Google Drive, which is not connected. The rest can be made now; the Drive ${driveBlockedCount === 1 ? 'one stays' : 'ones stay'} selected.`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:items-end">
        <p className="flex min-h-11 items-center text-sm text-slate-900 tabular-nums">
          <span>
            {selectedCount} selected
            <span className="text-slate-600">
              {totalBytes > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {formatBytes(totalBytes)}
                </>
              )}
              {hiddenCount > 0 && <>, {hiddenCount} not shown</>}
            </span>
          </span>
        </p>
        <button type="button" onClick={onClear} className={`${quietButton} max-sm:ml-auto`}>
          Clear
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:basis-full sm:flex-row sm:items-end sm:justify-end">
          <div className="sm:w-64">
            <label htmlFor="instructor-hint-input" className="mb-1 block text-[13px] text-slate-600 max-sm:sr-only">
              Instructor for {selectedCount === 1 ? `this ${noun}` : 'all of these'} (optional)
            </label>
            <input
              id="instructor-hint-input"
              type="text"
              value={instructor}
              onChange={(e) => onInstructorChange(e.target.value)}
              placeholder="Instructor name"
              className={textInput}
            />
          </div>
          {driveBlockedCount > 0 ? (
            <>
              <button
                type="button"
                onClick={onConnectDrive}
                className={driveBlockedCount === selectedCount ? primaryButton : secondaryButton}
              >
                Connect Drive
              </button>
              {driveBlockedCount < selectedCount && (
                <button type="button" onClick={onMakeWithoutDrive} disabled={isOpeningFiles} className={primaryButton}>
                  Make the rest now
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onMakeGuides}
              disabled={makeCount === 0 || isOpeningFiles}
              className={primaryButton}
            >
              {/* A PDF can hold any number of guides, so there is no count to promise. */}
              {pdfCount > 0 ? 'Make guides' : makeCount === 1 ? 'Make 1 guide' : `Make ${makeCount} guides`}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
