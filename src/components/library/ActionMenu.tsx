import { useEffect, useId, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { MoreHorizontal } from 'lucide-react';
import { secondaryButton } from './styles';

export interface MenuAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Destroys something: set in red and kept last. */
  danger?: boolean;
}

interface ActionMenuProps {
  /** What the menu is for, for someone who cannot see the button. */
  label: string;
  actions: Array<MenuAction>;
}

/** A labelled "More" button that opens the less-used actions for a page. */
export function ActionMenu({ label, actions }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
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

  return (
    <div ref={rootRef} className={`relative ${open ? 'z-20' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((was) => !was)}
        className={secondaryButton}
      >
        <MoreHorizontal className="size-5" aria-hidden="true" />
        More
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="on-plinth icon-in origin-top-right absolute right-0 top-full mt-1 w-60 p-1 rounded-md bg-raised shadow-lg"
        >
          {actions.map((action, place) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              // Focus goes into the menu as it opens, as a menu's should.
              autoFocus={place === 0}
              onClick={() => {
                setOpen(false);
                action.onSelect();
              }}
              className={`w-full flex items-center gap-2.5 min-h-11 px-3 text-sm text-left rounded-sm whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link ${
                action.danger ? 'text-red-700 hover:bg-red-50' : 'text-slate-900 hover:bg-slate-200'
              }`}
            >
              <action.icon
                className={`size-4 ${action.danger ? '' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
