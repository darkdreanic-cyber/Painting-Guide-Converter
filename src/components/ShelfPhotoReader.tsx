import { useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { rangeOf } from '../paints/data/index';
import { ownedKeyOf } from '../paints/swap';
import { GeminiKeyMissingError } from '../services/analysisMode';
import type { ShelfFind } from '../services/shelfPhoto';
import { readShelfPhoto } from '../services/shelfPhotoClient';
import { PaintSwatch } from './PaintSwatch';
import { checkbox, primaryButton, secondaryButton } from './addVideos/styles';

interface ShelfPhotoReaderProps {
  /** The keys of the paints already owned. */
  owned: Set<string>;
  /** Adds paints to the shelf, by their keys. */
  onAdd: (keys: Array<string>) => void;
}

/**
 * Owned paints from a photo of the shelf: a model reads the labels, each is matched to
 * the paint library, and the painter confirms the list before anything is ticked.
 */
export function ShelfPhotoReader({ owned, onAdd }: ShelfPhotoReaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isReading, setIsReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [finds, setFinds] = useState<Array<ShelfFind> | null>(null);
  const [by, setBy] = useState<string | undefined>();
  /** The library ids of the finds left unticked. */
  const [left, setLeft] = useState<Set<string>>(new Set());

  const read = async (file: File | undefined) => {
    if (!file) {return;}
    setIsReading(true);
    setProblem(null);
    setFinds(null);
    try {
      const reading = await readShelfPhoto(file);
      setFinds(reading.finds);
      setBy(reading.by);
      // A guess is left for the painter to tick: it may be another paint.
      setLeft(new Set(reading.finds.flatMap((find) => (find.paint && find.guessed ? [find.paint.id] : []))));
    } catch (error) {
      setProblem(
        error instanceof GeminiKeyMissingError
          ? 'Reading a photo needs a Gemini key: add one under "Gemini API key" in the sidebar.'
          : error instanceof Error ? error.message : 'The photo could not be read.'
      );
    } finally {
      setIsReading(false);
    }
  };

  const matched = (finds ?? []).flatMap((find) => (find.paint ? [{ ...find, paint: find.paint }] : []));
  const unknown = (finds ?? []).filter((find) => !find.paint);
  const fresh = matched.filter((find) => !owned.has(ownedKeyOf(find.paint)));
  const toAdd = fresh.filter((find) => !left.has(find.paint.id));

  return (
    <div className="mt-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo of your paints"
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button type="button" disabled={isReading} onClick={() => inputRef.current?.click()} className={secondaryButton}>
        {isReading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
        {isReading ? 'Reading the labels…' : 'Read my paints from a photo'}
      </button>
      <p className="mt-1 text-xs text-slate-600">Labels facing the camera, a row or two at a time, reads best.</p>

      {problem && <p role="alert" className="mt-2 text-sm text-red-700">{problem}</p>}

      {finds && (
        <div role="group" aria-label="Paints read from the photo" className="mt-3 rounded-md border border-slate-300 p-3">
          {finds.length === 0 ? (
            <p className="text-sm text-slate-700">No label could be read in that photo. Try closer, with the labels facing the camera.</p>
          ) : (
            <>
              <p className="text-sm text-slate-900">
                {matched.length} {matched.length === 1 ? 'paint' : 'paints'} read{by ? ` by ${by}` : ''}
                {matched.length - fresh.length > 0 ? `, ${matched.length - fresh.length} already on your shelf` : ''}.
              </p>
              <ul className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
                {fresh.map(({ paint, read: label, guessed }) => (
                  <li key={paint.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm text-slate-900 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={!left.has(paint.id)}
                        onChange={() =>
                          setLeft((was) => {
                            const next = new Set(was);
                            if (next.has(paint.id)) {next.delete(paint.id);}
                            else {next.add(paint.id);}
                            return next;
                          })
                        }
                        aria-label={`Add ${paint.name} (${rangeOf(paint.range).label})`}
                        className={checkbox}
                      />
                      <PaintSwatch size="sm" paint={{ name: paint.name, brand: paint.brand, range: rangeOf(paint.range).label }} />
                      <span className="min-w-0">
                        {paint.name}
                        <span className="text-slate-600"> · {rangeOf(paint.range).short}</span>
                        {guessed && <span className="block text-xs text-amber-800">Label read as “{label.name}”: is this it?</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {unknown.length > 0 && (
                <p className="mt-2 text-xs text-slate-600">
                  Not in the paint library: {unknown.map((find) => find.read.name).join(', ')}.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={toAdd.length === 0}
                  onClick={() => {
                    onAdd(toAdd.map((find) => ownedKeyOf(find.paint)));
                    setFinds(null);
                  }}
                  className={primaryButton}
                >
                  Add {toAdd.length} to my paints
                </button>
                <button type="button" onClick={() => setFinds(null)} className={secondaryButton}>
                  Discard
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
