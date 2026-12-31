import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  FileText,
  FileVideo,
  Film,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import type { ExtractionJob } from '../../types/paintingGuide';
import { formatBytes, formatDurationMs } from '../../utils/guideDb';
import { isMissingKeyError } from '../../utils/keyTrouble';
import { Presence } from '../Presence';
import { fileKey, videoTitle } from '../../utils/videoPicks';
import {
  groupByFolder,
  inTab,
  isDone,
  isInQueue,
  isLeft,
  matchesSearch,
  tally,
} from '../../utils/videoLibrary';
import type { ItemStatus, LibraryItem, LibraryTab, Tally } from '../../utils/videoLibrary';
import { checkbox, iconButton, linkButton, secondaryButton, textInput } from './styles';

export interface LibraryRow {
  item: LibraryItem;
  status: ItemStatus;
}

interface FolderListProps {
  /** Every video and PDF in the collection, whatever the tab or search. */
  rows: Array<LibraryRow>;
  tab: LibraryTab;
  search: string;
  selectedKeys: Set<string>;
  /** One-off files added for this batch, outside any folder. */
  pickedFiles: Array<File>;
  onTabChange: (tab: LibraryTab) => void;
  onSearchChange: (search: string) => void;
  onSelect: (keys: Array<string>, selected: boolean) => void;
  onOpenGuide: (guideId: string) => void;
  onRetry: (job: ExtractionJob) => void;
  onRemovePicked: (file: File) => void;
}

const TABS: Array<{ id: LibraryTab; label: string }> = [
  { id: 'todo', label: 'To do' },
  { id: 'failed', label: 'Failed' },
  { id: 'done', label: 'Has a guide' },
  { id: 'all', label: 'All' },
];

/** Folders opened or shut by hand, kept while the page is open so leaving the tab does not undo it. */
const setByHand = new Map<string, boolean>();

const canSelect = (row: LibraryRow) => !isInQueue(row.status.state);

function Thumbnail({ src, isPdf }: { src: string | undefined; isPdf: boolean }) {
  // Drive's thumbnail links expire after a few hours, so a saved list can hold dead ones.
  const [failedSrc, setFailedSrc] = useState<string | undefined>();
  // Only Drive has pictures; a file on this device gets a small mark, not an empty frame.
  if (!src || src === failedSrc) {
    const Icon = isPdf ? FileText : Film;
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-slate-100">
        <Icon className="size-4 text-slate-500" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex aspect-video w-16 shrink-0 overflow-hidden rounded-md bg-slate-100 sm:w-24">
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        className="size-full object-cover"
      />
    </span>
  );
}

function Progress({ counts, label }: { counts: Tally; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={counts.total}
      aria-valuenow={counts.done}
      className="h-1 overflow-hidden rounded-full bg-slate-200"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ease-out ${
          counts.done === counts.total ? 'bg-emerald-600' : 'bg-link'
        }`}
        style={{ width: counts.total > 0 ? `${(counts.done / counts.total) * 100}%` : '0%' }}
      />
    </div>
  );
}

/** In words, how far through a folder (or the whole collection) the owner is. */
function Counts({ counts }: { counts: Tally }) {
  if (counts.total > 0 && counts.done === counts.total) {
    return <span className="text-emerald-700">All {counts.total} done</span>;
  }
  return (
    <>
      <span className="text-slate-900">
        {counts.done} of {counts.total}
      </span>{' '}
      done
      {counts.inQueue > 0 && (
        <>
          <span aria-hidden="true"> · </span>
          {counts.inQueue} in the queue
        </>
      )}
      {counts.failed > 0 && (
        <>
          <span aria-hidden="true"> · </span>
          <span className="text-red-700">{counts.failed} failed</span>
        </>
      )}
    </>
  );
}

function StateCell({
  row,
  onOpenGuide,
  onRetry,
}: {
  row: LibraryRow;
  onOpenGuide: (guideId: string) => void;
  onRetry: (job: ExtractionJob) => void;
}) {
  const { state, guide, job } = row.status;
  const title = videoTitle(row.item.name);
  if (state === 'waiting') {
    return <span className="inline-flex min-h-11 items-center px-3 text-sm text-slate-600">Waiting in the queue</span>;
  }
  if (state === 'making') {
    return (
      <span className="inline-flex min-h-11 items-center gap-2 px-3 text-sm text-slate-700">
        <Loader2 className="size-4 animate-spin text-link" aria-hidden="true" />
        Making guide
      </span>
    );
  }
  if (state === 'failed' && job) {
    return (
      <button type="button" onClick={() => onRetry(job)} aria-label={`Try ${title} again`} className={linkButton}>
        Try again
      </button>
    );
  }
  if (!guide) {return null;}
  return (
    <>
      {state === 'unchecked' && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">Not checked</span>
      )}
      {state === 'backup' && (
        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-800">
          Backup model
        </span>
      )}
      <button
        type="button"
        onClick={() => onOpenGuide(guide.id)}
        aria-label={`Open guide for ${title}`}
        className={linkButton}
      >
        Open guide
      </button>
    </>
  );
}

export function FolderList({
  rows,
  tab,
  search,
  selectedKeys,
  pickedFiles,
  onTabChange,
  onSearchChange,
  onSelect,
  onOpenGuide,
  onRetry,
  onRemovePicked,
}: FolderListProps) {
  const [, setTurns] = useState(0);
  const [shutInSearch, setShutInSearch] = useState<{ query: string; keys: Array<string> }>({
    query: '',
    keys: [],
  });
  const searching = search.trim().length > 0;

  const { overall, tabCounts, groups, folderRows } = useMemo(() => {
    const matching = rows.filter((row) => matchesSearch(row.item, search));
    const count = (id: LibraryTab) => matching.filter((row) => inTab(row.status.state, id)).length;
    const byFolder = new Map(groupByFolder(rows).map((g) => [g.key, g.rows]));
    return {
      overall: tally(rows.map((row) => row.status.state)),
      tabCounts: { todo: count('todo'), failed: count('failed'), done: count('done'), all: matching.length },
      groups: groupByFolder(matching.filter((row) => inTab(row.status.state, tab))),
      folderRows: byFolder,
    };
  }, [rows, search, tab]);

  // A handful of folders can all stand open; a long list is easier to take in folded.
  const openByDefault = searching || groups.length <= 2;
  // A search opens everything it matches; otherwise what was set by hand stays as it was left.
  // Folders shut during this search; a different search opens everything it matches again.
  const shutNow = shutInSearch.query === search ? shutInSearch.keys : [];
  const isOpen = (key: string) =>
    searching ? !shutNow.includes(key) : (setByHand.get(key) ?? openByDefault);
  const turn = (key: string) => {
    if (searching) {
      setShutInSearch({
        query: search,
        keys: shutNow.includes(key) ? shutNow.filter((k) => k !== key) : [...shutNow, key],
      });
      return;
    }
    setByHand.set(key, !isOpen(key));
    setTurns((n) => n + 1);
  };

  if (rows.length === 0 && pickedFiles.length === 0) {return null;}

  return (
    <section aria-labelledby="video-list-heading" className="space-y-3">
      <h2 id="video-list-heading" className="sr-only">
        Your videos and PDFs, by folder
      </h2>

      {rows.length > 0 && (
        <div className="rounded-md bg-surface stand px-5 py-4">
          <p className="mb-2.5 text-sm text-slate-600 tabular-nums">
            {overall.done === overall.total ? (
              <span className="font-medium text-emerald-700">
                All {overall.total} have guides
              </span>
            ) : (
              <>
                <span className="font-medium text-slate-900">
                  {overall.done} of {overall.total}
                </span>{' '}
                have guides
                <span aria-hidden="true"> · </span>
                {overall.left} left
                {overall.inQueue > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {overall.inQueue} in the queue
                  </>
                )}
                {overall.failed > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-red-700">{overall.failed} failed</span>
                  </>
                )}
              </>
            )}
          </p>
          <Progress counts={overall} label="Videos and PDFs with guides" />
        </div>
      )}

      {pickedFiles.length > 0 && (
        <div className="overflow-hidden rounded-md bg-surface stand">
          <h3 className="flex min-h-12 items-center justify-between gap-3 px-4 font-sans text-sm font-medium tracking-normal text-slate-900">
            Added for this batch
            <span className="font-mono text-xs font-normal text-slate-500 tabular-nums">{pickedFiles.length}</span>
          </h3>
          <ul aria-label="Files added for this batch" className="divide-y divide-slate-100 border-t border-slate-100">
            {pickedFiles.map((file) => (
              <li key={fileKey(file)} className="flex items-center gap-3 py-1 pl-4 pr-1">
                {/\.pdf$/i.test(file.name) ? (
                  <FileText className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
                ) : (
                  <FileVideo className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 truncate text-[15px] text-slate-900">{videoTitle(file.name)}</span>
                <span className="text-[13px] text-slate-500 tabular-nums">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  onClick={() => onRemovePicked(file)}
                  aria-label={`Remove ${file.name}`}
                  className={iconButton}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div role="group" aria-label="Show videos" className="-mx-1 flex gap-1 overflow-x-auto px-1">
            {TABS.map(({ id, label }) =>
              // Failures get a tab only while there are some.
              id === 'failed' && tabCounts.failed === 0 && tab !== 'failed' ? null : (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => onTabChange(id)}
                  className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link ${
                    tab === id
                      ? 'bg-plinth font-medium text-brass-pale'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {label}
                  <span className={`tabular-nums ${tab === id ? '' : id === 'failed' ? 'text-red-700' : 'text-slate-600'}`}>
                    {tabCounts[id]}
                  </span>
                </button>
              )
            )}
          </div>
          <div className="relative sm:w-72">
            <label htmlFor="drive-video-search" className="sr-only">
              Search videos and folders
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="drive-video-search"
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search videos and folders"
              className={`${textInput} pl-10`}
            />
          </div>
        </div>
      )}

      {rows.length > 0 && groups.length === 0 && (
        <div className="py-12 text-center">
          <p className="text-sm text-slate-600">
            {searching
              ? `Nothing here matches “${search.trim()}”.`
              : tab === 'todo'
                ? 'Nothing left to do. Every video and PDF has a guide.'
                : tab === 'failed'
                  ? 'Nothing has failed.'
                  : 'None of these has a guide yet.'}
          </p>
          {searching && (
            <button type="button" onClick={() => onSearchChange('')} className={`${secondaryButton} mt-4`}>
              Clear search
            </button>
          )}
        </div>
      )}

      {groups.length > 0 && (
        <ul className="stand divide-y divide-slate-200 overflow-hidden rounded-md bg-surface">
          {groups.map((group) => {
            const all = folderRows.get(group.key) ?? group.rows;
            const counts = tally(all.map((row) => row.status.state));
            const left = all.filter((row) => isLeft(row.status.state)).map((row) => row.item.key);
            const leftSelected = left.length > 0 && left.every((key) => selectedKeys.has(key));
            const selectedHere = all.filter((row) => canSelect(row) && selectedKeys.has(row.item.key)).length;
            const open = isOpen(group.key);
            const shown = group.rows.flatMap((row) => (canSelect(row) ? [row.item.key] : []));
            const allShownSelected = shown.length > 0 && shown.every((key) => selectedKeys.has(key));
            const panelId = `folder-${group.key.replaceAll(/[^a-zA-Z0-9]+/g, '-')}`;

            return (
              <li key={group.key}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 pl-1.5 pr-3">
                  <h3 className="min-w-0 flex-1 basis-64 font-sans tracking-normal">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => turn(group.key)}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
                    >
                      <ChevronDown
                        className={`size-4 shrink-0 text-slate-500 transition-transform duration-200 ease-out ${
                          open ? '' : '-rotate-90'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        {/* A folder is known by its own name, which is the end of its path: that is
                            written in full, and the folders above it are the quieter line over it. */}
                        {group.label.includes(' / ') && (
                          <span className="block truncate text-xs font-normal text-slate-600">
                            {group.label.slice(0, group.label.lastIndexOf(' / '))}
                            <span className="sr-only"> / </span>
                          </span>
                        )}
                        <span className="block text-base font-semibold leading-snug text-slate-900 line-clamp-2">
                          {group.label.slice(group.label.lastIndexOf(' / ') + (group.label.includes(' / ') ? 3 : 1))}
                        </span>
                        <span className="mt-0.5 block text-[13px] font-normal text-slate-600 tabular-nums">
                          {group.source === 'device' ? 'This device' : 'Google Drive'}
                          <span aria-hidden="true"> · </span>
                          <Counts counts={counts} />
                          {selectedHere > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-medium text-link">{selectedHere} selected</span>
                            </>
                          )}
                        </span>
                        {/* A bar only once there is progress to show; the count says the rest. */}
                        {counts.done > 0 && (
                          <span className="mt-2 block max-w-80">
                            <Progress counts={counts} label={`Guides made in ${group.label}`} />
                          </span>
                        )}
                      </span>
                    </button>
                  </h3>
                  {left.length > 0 && (
                    <button
                      type="button"
                      aria-pressed={leftSelected}
                      onClick={() => onSelect(left, !leftSelected)}
                      aria-label={`${leftSelected ? 'Deselect' : 'Select'} the ${left.length} left in ${group.label}`}
                      className={`${secondaryButton} max-sm:ml-9 tabular-nums ${leftSelected ? 'border-link text-link' : ''}`}
                    >
                      {leftSelected ? `Deselect ${left.length}` : `Select ${left.length} left`}
                    </button>
                  )}
                </div>

                <Presence show={open} exitMs={220}>
                  <div id={panelId} className="fold">
                  <div className="min-h-0 overflow-hidden border-t border-slate-100">
                    {shown.length > 1 && (
                      <label className="flex min-h-11 cursor-pointer items-center gap-4 border-b border-slate-100 px-4 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          checked={allShownSelected}
                          onChange={() => onSelect(shown, !allShownSelected)}
                          className={checkbox}
                        />
                        Select all {shown.length} shown
                      </label>
                    )}
                    <ul className="divide-y divide-slate-100">
                      {group.rows.map((row) => {
                        const { item, status } = row;
                        const selectable = canSelect(row);
                        const isSelected = selectable && selectedKeys.has(item.key);
                        const facts = [
                          item.isPdf ? 'PDF' : '',
                          item.durationMs ? formatDurationMs(item.durationMs) : '',
                          item.sizeBytes ? formatBytes(item.sizeBytes) : '',
                        ].filter(Boolean);
                        return (
                          <li
                            key={item.key}
                            className={`flex flex-wrap items-center pr-2 sm:flex-nowrap ${
                              isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                            }`}
                          >
                            <label
                              className={`flex min-w-0 flex-1 items-center gap-4 py-2.5 pl-4 pr-2 ${
                                selectable ? 'cursor-pointer' : ''
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={!selectable}
                                onChange={() => onSelect([item.key], !isSelected)}
                                className={checkbox}
                              />
                              <Thumbnail src={item.drive?.thumbnailLink} isPdf={item.isPdf} />
                              <span className="min-w-0 flex-1">
                                <span
                                  className={`line-clamp-2 text-[15px] leading-snug break-words ${
                                    isDone(status.state) ? 'text-slate-600' : 'text-slate-900'
                                  }`}
                                >
                                  {videoTitle(item.name)}
                                </span>
                                {facts.length > 0 && (
                                  <span className="mt-0.5 block text-[13px] leading-snug text-slate-500 tabular-nums">
                                    {facts.join(' · ')}
                                  </span>
                                )}
                                {status.state === 'failed' && (
                                  <span className="mt-1 flex items-start gap-1.5 text-[13px] leading-snug text-red-700">
                                    <AlertCircle className="mt-px size-4 shrink-0" aria-hidden="true" />
                                    <span className="line-clamp-3 break-words">
                                      {isMissingKeyError(status.job?.error)
                                        ? 'Not made: there is no Gemini key yet.'
                                        : `Failed${status.job?.error ? `: ${status.job.error}` : '.'}`}
                                    </span>
                                  </span>
                                )}
                                {status.state === 'backup' && (
                                  <span className="mt-1 block text-[13px] leading-snug text-slate-600">
                                    Its guide came from a backup model and has not been checked.
                                    Select it to make the guide again.
                                  </span>
                                )}
                              </span>
                            </label>
                            <div className="flex min-w-0 shrink-0 items-center gap-1 max-sm:-mt-2 max-sm:w-full max-sm:pl-[3.25rem] max-sm:empty:hidden">
                              <StateCell row={row} onOpenGuide={onOpenGuide} onRetry={onRetry} />
                              {item.drive?.webViewLink && (
                                <a
                                  href={item.drive.webViewLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`${item.isPdf ? 'Open' : 'Watch'} ${videoTitle(item.name)} in Google Drive`}
                                  title={item.isPdf ? 'Open in Google Drive' : 'Watch in Google Drive'}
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
                  </div>
                </Presence>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
