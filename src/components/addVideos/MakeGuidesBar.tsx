import type { LocalModelInfo } from '../../services/analysisMode';
import { formatBytes } from '../../utils/guideDb';
import { checkbox, primaryButton, quietButton, textInput } from './styles';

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
  /** Drive videos are selected but Drive is not connected. */
  needsDrive: boolean;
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
  needsDrive,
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:items-end">
        <p aria-live="polite" className="flex min-h-11 items-center text-sm text-slate-900 tabular-nums">
          <span>
            {selectedCount} selected
            <span className="text-slate-600">
              {pdfCount > 0 && pdfCount < selectedCount && (
                <>
                  : {count(selectedCount - pdfCount, 'video')} and {count(pdfCount, 'PDF')}
                </>
              )}
              {totalBytes > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {formatBytes(totalBytes)}
                </>
              )}
              {hiddenCount > 0 && <>, {hiddenCount} not shown</>}
              {skipCount > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  {skipCount} with {skipCount === 1 ? 'a guide' : 'guides'} skipped
                </>
              )}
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
          {needsDrive ? (
            <button type="button" onClick={onConnectDrive} className={primaryButton}>
              Connect Drive to continue
            </button>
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
