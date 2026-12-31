// Keeps the keyboard inside whatever dialog is open, and puts it back where it was when
// the dialog closes. One keeper for every dialog, sheet and drawer in the app: anything
// with role="dialog" is looked after, with nothing to add to the dialog itself.
//
// - As a dialog opens, focus moves into it: to the element marked data-autofocus, if
//   there is one, and otherwise to the dialog itself, so that a screen reader says its
//   name. Not to its first field: on a tablet that raises the keyboard over the dialog.
// - Tab and Shift+Tab go round inside the dialog on top, and do not leave it.
// - As it closes, focus goes back to what had it before: the button that opened it.
import { useEffect } from 'react';

const DIALOG = '[role="dialog"]';
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Dialogs that are open: on the page and not in the middle of closing. The last is the one on top. */
function openDialogs(): Array<HTMLElement> {
  return Array.from(document.querySelectorAll<HTMLElement>(DIALOG)).filter((dialog) => !dialog.closest('[inert]'));
}

/** What Tab can reach inside a dialog, in order. */
function reachable(dialog: HTMLElement): Array<HTMLElement> {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (each) => !each.closest('[inert]') && each.getClientRects().length > 0
  );
}

function focusInto(dialog: HTMLElement): void {
  const wanted = dialog.querySelector<HTMLElement>('[data-autofocus]');
  if (wanted) {
    wanted.focus({ preventScroll: true });
    return;
  }
  if (!dialog.hasAttribute('tabindex')) {dialog.setAttribute('tabindex', '-1');}
  dialog.focus({ preventScroll: true });
}

/** The thing as an element that can be given focus, or null if it is not one. */
function asElement(thing: EventTarget | null): HTMLElement | null {
  return thing !== null && 'closest' in thing && 'focus' in thing ? (thing as HTMLElement) : null;
}

/** Call once, at the top of the app. */
export function useDialogFocus(): void {
  useEffect(() => {
    /** What had focus before each open dialog took it. */
    const openers = new Map<HTMLElement, HTMLElement | null>();
    /** The last thing pressed: some browsers do not give a button focus when it is clicked. */
    let pressed: HTMLElement | null = null;
    const onPress = (event: Event) => {
      pressed = asElement(event.target)?.closest<HTMLElement>('button, a[href], [role="menuitem"], summary') ?? null;
    };

    const look = () => {
      const open = openDialogs();
      for (const dialog of open) {
        if (openers.has(dialog)) {continue;}
        const focused = asElement(document.activeElement);
        const had = focused && focused !== document.body ? focused : pressed;
        // Something inside the dialog itself is no place to go back to.
        openers.set(dialog, had && !dialog.contains(had) ? had : null);
        // A frame later: a dialog that focuses something of its own has done so by then.
        window.requestAnimationFrame(() => {
          if (dialog.isConnected && !dialog.closest('[inert]') && !dialog.contains(document.activeElement)) {focusInto(dialog);}
        });
      }
      for (const [dialog, opener] of openers) {
        if (open.includes(dialog)) {continue;}
        openers.delete(dialog);
        const at = document.activeElement;
        // Only if focus was left with the dialog: not if the person has moved on elsewhere.
        const stranded = !at || at === document.body || dialog.contains(at);
        if (stranded && opener?.isConnected && !opener.closest('[inert]')) {opener.focus({ preventScroll: true });}
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') {return;}
      const top = openDialogs().at(-1);
      if (!top) {return;}
      const stops = reachable(top);
      if (stops.length === 0) {
        event.preventDefault();
        return;
      }
      const [first, last] = [stops[0], stops.at(-1) ?? stops[0]];
      const at = document.activeElement;
      const outside = !at || !top.contains(at);
      if (event.shiftKey && (outside || at === first || at === top)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (outside || at === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    const watcher = new MutationObserver(look);
    watcher.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['inert'] });
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('keydown', onKey, true);
    look();
    return () => {
      watcher.disconnect();
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
}
