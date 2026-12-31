import { ChevronDown } from 'lucide-react';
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
  /** A time of day to start at, or empty to start at once. */
  startAt: string;
  onStartAtChange: (startAt: string) => void;
  /** The model on this computer that stands in when Gemini's daily limit runs out, if any. */
  localModel?: LocalModelInfo | null;
  instructor: string;
  /**
   * What to say of the Drive videos selected, if any are: 'fetched-first' in the local
   * app, which fetches them now and works from the copies; 'an-hour' on the site, where
   * Drive's pass runs out after about an hour.
   */
  driveNotice?: 'fetched-first' | 'an-hour' | null;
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
  startAt,
  onStartAtChange,
  driveNotice,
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
  const optionsOn = [
    quickScan && pdfCount < selectedCount ? 'quick scan' : '',
    startAt ? `starting at ${startAt}` : '',
    repairGlare ? 'glare repair' : '',
  ].filter(Boolean);
  // With Drive not connected, only what is on this device can be made now.
  const nowCount = Math.max(0, makeCount - driveBlockedCount);

  return (
    <section
      aria-label={pdfCount > 0 ? 'Selected videos and PDFs' : 'Selected videos'}
      className="dock stand sticky bottom-[calc(var(--rim)_+_0.75rem)] z-10 rounded-md bg-raised p-4"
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
      {/* Settings that rarely change stay folded away, and say what is on while they are. */}
      <details className="group mb-2">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-md text-sm text-slate-700 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link [&::-webkit-details-marker]:hidden">
          <ChevronDown
            className="size-4 -rotate-90 transition-transform duration-200 ease-out group-open:rotate-0"
            aria-hidden="true"
          />
          <span>
            Options
            <span className="text-slate-600">
              {optionsOn.length > 0 ? `: ${optionsOn.join(' and ')} on` : ': none on'}
            </span>
          </span>
        </summary>
        <div className="pt-2">
        <label className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
          <span>Start at</span>
          <input
            type="time"
            value={startAt}
            onChange={(e) => onStartAtChange(e.target.value)}
            aria-label="Time to start making guides"
            className="min-h-11 rounded-lg border border-slate-300 bg-surface px-3 text-sm text-slate-900"
          />
          <span className="text-slate-600">
            {startAt ? 'The queue waits until then. Leave this page open; this is for running overnight.' : 'Leave empty to start at once.'}
          </span>
        </label>
        {/* In the local app there is something to say only once a time is set. */}
        {driveNotice && (driveNotice === 'an-hour' || startAt) && (
          <p className="mb-3 max-w-[70ch] border-l-2 border-slate-400 pl-3 text-sm text-slate-700" data-drive-notice>
            {driveNotice === 'fetched-first'
              ? 'Drive videos are fetched now and made into guides at the time you set.'
              : 'Google signs this page out of Drive after an hour. A longer batch stops then and waits: tap Connect Google Drive and it carries on where it stopped.'}
          </p>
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
        </div>
      </details>
      {localModel && pdfCount < selectedCount && (
        <p className="mb-3 text-sm text-slate-600">
          <span className="text-slate-700">Backup model ready.</span> If Gemini’s daily limit runs
          out, videos are read on this computer with {localModel.name}
          {localModel.hearsSpeech ? '' : ', from pictures only'}: slower, and worth a closer check.
        </p>
      )}
      <p aria-live="polite" className="mb-2 text-sm leading-relaxed text-slate-700 tabular-nums">
        <span className="font-medium text-slate-900">{selectedCount} selected</span>
        {totalBytes > 0 && (
          <>
            <span aria-hidden="true"> · </span>
            {formatBytes(totalBytes)}
          </>
        )}
        {hiddenCount > 0 && <>, {hiddenCount} not shown</>}.{' '}
        {makeCount === 0 ? (
          <>Nothing will be made: every one of these already has a guide.</>
        ) : nowCount === 0 ? null : (
          <>
            {pdfCount === 0
              ? `${count(nowCount, 'guide')} will be made${driveBlockedCount > 0 ? ' now' : ''}`
              : `Guides will be made from ${count(nowCount, pdfCount === selectedCount ? 'PDF' : 'file')}`}
            {folderCount > 1 && driveBlockedCount === 0 ? `, from ${folderCount} folders` : ''}, and{' '}
            {nowCount === 1 && pdfCount === 0 ? 'joins' : 'join'} the queue at the top of this page.
            {pdfCount > 0 && ' A PDF becomes one guide for each scheme inside it.'}
            {skipCount > 0 &&
              ` ${skipCount} already ${skipCount === 1 ? 'has a guide and is' : 'have guides and are'} left out.`}
          </>
        )}
        {driveBlockedCount > 0 && (
          <span role="status" className="text-amber-900">
            {driveBlockedCount === selectedCount
              ? `${driveBlockedCount === 1 ? 'It is' : 'They are'} in Google Drive, which is not connected.`
              : ` ${driveBlockedCount} of these ${driveBlockedCount === 1 ? 'is' : 'are'} in Google Drive, which is not connected, and ${driveBlockedCount === 1 ? 'stays' : 'stay'} selected.`}
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:items-end">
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
                Connect Google Drive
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
