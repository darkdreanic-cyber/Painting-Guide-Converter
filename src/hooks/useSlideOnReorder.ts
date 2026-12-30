import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

const DURATION_MS = 300;

/**
 * Slides a list's rows to their new places when their order changes. Rows need a
 * `data-row` id, and the list must be positioned so offsetTop is measured from it.
 */
export function useSlideOnReorder(listRef: RefObject<HTMLElement | null>, order: string): void {
  const before = useRef<{ order: string; tops: Map<string, number> }>({ order: '', tops: new Map() });
  const running = useRef(new Map<string, Animation>());

  // Runs after every render: rows also change height between moves, and a slide has to
  // start from where the row really was.
  useLayoutEffect(() => {
    const list = listRef.current;
    const tops = new Map<string, number>();
    const rows = list ? Array.from(list.querySelectorAll<HTMLElement>('[data-row]')) : [];
    for (const row of rows) {tops.set(row.dataset.row ?? '', row.offsetTop);}
    const previous = before.current;
    before.current = { order, tops };
    if (!list || previous.order === order) {return;}
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {return;}

    const viewTop = list.scrollTop;
    const viewBottom = viewTop + list.clientHeight;
    const inView = (top: number, height: number) => top < viewBottom && top + height > viewTop;

    for (const row of rows) {
      const id = row.dataset.row ?? '';
      const oldTop = previous.tops.get(id);
      const newTop = row.offsetTop;
      if (oldTop === undefined || oldTop === newTop) {continue;}
      if (!inView(oldTop, row.offsetHeight) && !inView(newTop, row.offsetHeight)) {continue;}

      // A row caught mid-slide carries on from where it is on screen.
      const current = running.current.get(id);
      const offset = current ? new DOMMatrix(getComputedStyle(row).transform).m42 : 0;
      current?.cancel();
      const slide = row.animate(
        [{ transform: `translateY(${oldTop - newTop + offset}px)` }, { transform: 'none' }],
        { duration: DURATION_MS, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }
      );
      running.current.set(id, slide);
      slide.addEventListener('finish', () => {
        if (running.current.get(id) === slide) {running.current.delete(id);}
      });
    }
  });
}
