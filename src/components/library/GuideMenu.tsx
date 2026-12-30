import { useEffect, useId, useRef, useState } from 'react';
import { FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { PaintingGuide } from '../../types/paintingGuide';
import { iconButton } from './styles';

interface GuideMenuProps {
  guide: PaintingGuide;
  onEdit: (guide: PaintingGuide) => void;
  onCollections: (guide: PaintingGuide) => void;
  onDelete: (guide: PaintingGuide) => void;
}

/** The menu's width in pixels (w-52). */
const MENU_WIDTH = 208;

const item =
  'w-full flex items-center gap-2.5 min-h-11 px-3 text-sm text-left rounded-md whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link';

/** Everything that changes a guide, kept off the card face so a stray touch can't delete one. */
export function GuideMenu({ guide, onEdit, onCollections, onDelete }: GuideMenuProps) {
  const [open, setOpen] = useState(false);
  /** Opens rightwards when opening leftwards would run off the screen. */
  const [alignLeft, setAlignLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {return;}
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {setOpen(false);}
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {return;}
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (act: (guide: PaintingGuide) => void) => () => {
    setOpen(false);
    act(guide);
  };

  return (
    <div ref={rootRef} className={`relative shrink-0 ${open ? 'z-20' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`More actions for ${guide.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          const edge = buttonRef.current?.getBoundingClientRect();
          setAlignLeft(Boolean(edge && edge.right - MENU_WIDTH < 8));
          setOpen((was) => !was);
        }}
        className={iconButton}
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${guide.title}`}
          className={`icon-in absolute top-full z-20 mt-1 w-52 p-1 rounded-lg bg-raised border border-slate-300 shadow-lg ${
            alignLeft ? 'left-0 origin-top-left' : 'right-0 origin-top-right'
          }`}
        >
          <button type="button" role="menuitem" autoFocus onClick={choose(onEdit)} className={`${item} text-slate-900 hover:bg-slate-200`}>
            <Pencil className="size-4 text-slate-500" aria-hidden="true" />
            Edit guide
          </button>
          <button type="button" role="menuitem" onClick={choose(onCollections)} className={`${item} text-slate-900 hover:bg-slate-200`}>
            <FolderPlus className="size-4 text-slate-500" aria-hidden="true" />
            Collections
          </button>
          <button type="button" role="menuitem" onClick={choose(onDelete)} className={`${item} text-red-700 hover:bg-red-50`}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete guide
          </button>
        </div>
      )}
    </div>
  );
}
