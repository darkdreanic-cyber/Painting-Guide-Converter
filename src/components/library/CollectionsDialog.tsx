import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { usePresenceOpen } from '../Presence';
import { field, iconButton, primaryButton, secondaryButton } from './styles';

interface CollectionsDialogProps {
  guide: PaintingGuide;
  /** Every collection already in the library. */
  collections: Array<string>;
  onSave: (guide: PaintingGuide, names: Array<string>) => void;
  onClose: () => void;
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Puts one guide into the owner's own sets, or starts a new set with it. */
export function CollectionsDialog({ guide, collections, onSave, onClose }: CollectionsDialogProps) {
  const open = usePresenceOpen();
  const [chosen, setChosen] = useState<Array<string>>(guide.collections ?? []);
  const [added, setAdded] = useState<Array<string>>([]);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!open) {return;}
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const all = [...collections, ...added.filter((a) => !collections.some((c) => sameName(a, c)))];
  const name = draft.trim().slice(0, 80);

  const toggle = (collection: string) =>
    setChosen((was) =>
      was.some((c) => sameName(c, collection))
        ? was.filter((c) => !sameName(c, collection))
        : [...was, collection]
    );

  const addDraft = () => {
    if (!name) {return;}
    const existing = all.find((c) => sameName(c, name));
    if (!existing) {setAdded((was) => [...was, name]);}
    if (!chosen.some((c) => sameName(c, name))) {setChosen((was) => [...was, existing ?? name]);}
    setDraft('');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Typing a name and pressing Done means "add it", not "throw it away".
    const names = name && !chosen.some((c) => sameName(c, name)) ? [...chosen, name] : chosen;
    onSave(guide, names);
    onClose();
  };

  return (
    <div
      className="fade-in-out scrim-blur fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="collections-dialog-title"
    >
      <form
        onSubmit={submit}
        className="dialog-panel w-full max-w-md max-h-full flex flex-col rounded-lg bg-surface border border-slate-200 shadow-lg"
      >
        <div className="pl-6 pr-3 pt-4 flex items-start justify-between gap-4">
          <div className="min-w-0 pt-2">
            <h2 id="collections-dialog-title" className="text-base font-semibold text-slate-900">
              Collections
            </h2>
            <p className="mt-1 text-sm text-slate-600 truncate">{guide.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 pt-4 overflow-y-auto overscroll-contain">
          {all.length === 0 ? (
            <p className="text-sm text-slate-600 leading-relaxed">
              A collection is your own set of guides, such as an army you are building. Name the
              first one below.
            </p>
          ) : (
            <ul className="-mx-2">
              {all.map((collection) => (
                <li key={collection}>
                  <label className="flex items-center gap-3 min-h-11 px-2 rounded-md text-sm text-slate-900 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={chosen.some((c) => sameName(c, collection))}
                      onChange={() => toggle(collection)}
                      className="size-[18px] shrink-0 accent-link"
                    />
                    <span className="truncate">{collection}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4">
            <label htmlFor="new-collection-input" className="block text-xs font-medium text-slate-600 mb-1">
              New collection
            </label>
            <div className="flex items-center gap-2">
              <input
                id="new-collection-input"
                type="text"
                value={draft}
                maxLength={80}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !name) {return;}
                  e.preventDefault();
                  addDraft();
                }}
                placeholder="e.g. Crusade army"
                className={field}
              />
              <button type="button" onClick={addDraft} disabled={!name} className={secondaryButton}>
                <Plus className="size-4" aria-hidden="true" />
                Add
              </button>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex items-center justify-end gap-3">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" className={primaryButton}>
            Done
          </button>
        </div>
      </form>
    </div>
  );
}
