// Changing screen as one movement: the plinth that was tapped grows into the guide's own,
// and shrinks back to its place on the shelf. Uses the browser's view transitions where it
// has them; elsewhere, and for anyone who asks for less motion, the screen simply changes.
import { flushSync } from 'react-dom';

/** The name both ends of the movement share. Only one thing on screen may hold it at a time. */
export const CARRIED = 'plinth';

interface Transition {
  finished: Promise<void>;
}
type Starter = (update: () => Promise<void>) => Transition;

/** Waits, briefly, for a screen that is still being fetched to be drawn. */
async function drawn(isDrawn: () => boolean): Promise<void> {
  for (let waited = 0; waited < 600 && !isDrawn(); waited += 16) {
    await new Promise((resolve) => {
      setTimeout(resolve, 16);
    });
  }
}

function starter(): Starter | null {
  const start = (document as Document & { startViewTransition?: Starter }).startViewTransition;
  if (!start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {return null;}
  return start.bind(document);
}

const hold = (el: Element | null | undefined): HTMLElement | null => {
  if (!el || !('style' in el)) {return null;}
  const styled = el as HTMLElement;
  styled.style.viewTransitionName = CARRIED;
  return styled;
};

/**
 * Makes a change of screen, carrying `from` across to whatever holds the name afterwards.
 * `landOn` finds the thing to land on once the new screen is drawn, when it does not
 * already hold the name.
 */
export function carry(
  from: Element | null | undefined,
  change: () => void,
  landOn: () => Element | null = () => document.querySelector(`[data-carried]`)
): void {
  const start = starter();
  if (!start) {
    change();
    return;
  }
  const held = [hold(from)];
  const transition = start(async () => {
    flushSync(change);
    // The plinth that was tapped has left with its screen; wait for the one it lands on.
    await drawn(() => landOn() !== null);
    held.push(hold(landOn()));
  });
  void transition.finished
    .catch(() => undefined)
    .then(() => {
      for (const el of held) {
        if (el) {el.style.viewTransitionName = '';}
      }
    });
}

const onScreen = (el: Element) => {
  const box = el.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
};

/**
 * Changes how the shelf is laid out, with the guides in view gliding to their new places.
 * Guides are told apart by `data-guide`; only those on screen move, the rest change at once.
 */
export function rearrange(change: () => void): void {
  const start = starter();
  if (!start) {
    change();
    return;
  }
  const held: Array<HTMLElement> = [];
  const names = new Map<string, string>();
  for (const el of document.querySelectorAll<HTMLElement>('[data-guide]')) {
    const id = el.dataset.guide;
    if (!id || names.has(id) || names.size >= 24 || !onScreen(el)) {continue;}
    names.set(id, `shelf-${names.size}`);
    el.style.viewTransitionName = `shelf-${names.size - 1}`;
    held.push(el);
  }
  const transition = start(() => {
    flushSync(change);
    for (const el of document.querySelectorAll<HTMLElement>('[data-guide]')) {
      const name = names.get(el.dataset.guide ?? '');
      // A guide that is no longer in view just fades; flying it in from off screen is noise.
      if (!name || !onScreen(el)) {continue;}
      names.delete(el.dataset.guide ?? '');
      el.style.viewTransitionName = name;
      held.push(el);
    }
    return Promise.resolve();
  });
  void transition.finished
    .catch(() => undefined)
    .then(() => {
      for (const el of held) {el.style.viewTransitionName = '';}
    });
}
