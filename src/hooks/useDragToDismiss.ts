import { useCallback, useEffect, useRef } from 'react';
import {
  releaseVelocity,
  rubberband,
  SETTLE,
  shouldDismiss,
  springAt,
  springIsResting,
  THROWN,
} from '../utils/fluid';
import type { PointerSample } from '../utils/fluid';

interface DragToDismissOptions {
  /** The axis the surface leaves along. */
  axis: 'x' | 'y';
  /** Which way dismisses: -1 is left or up, 1 is right or down, 0 is either. */
  towards: -1 | 0 | 1;
  /** Called once the surface has left, with the way it went: -1 left or up, 1 right or down. */
  onDismiss: (direction: -1 | 1) => void;
  /** May the surface leave this way? When not, it resists and comes back. */
  canLeave?: (direction: -1 | 1) => boolean;
  /**
   * For paging: after leaving one side, the surface comes back in from the other,
   * still moving at the speed it was thrown. `onDismiss` is where its content changes.
   */
  reenter?: boolean;
  /** Set when two gestures share one surface, each on its own axis. */
  touchAction?: string;
  /** 0 when in place, 1 when gone. For fading whatever sits behind the surface. */
  onProgress?: (progress: number) => void;
}

/** A finger has to travel this far before a drag is told apart from a tap or a scroll. */
const HYSTERESIS_PX = 10;
/** Release speeds above this count as a throw, and earn a little overshoot. */
const THROW_SPEED = 300;

function swallow(click: MouseEvent) {
  click.stopPropagation();
  click.preventDefault();
}

/**
 * Lets a surface be dragged away along one axis. It follows the finger exactly, resists
 * when pulled the wrong way, and on release goes where the gesture was heading at the
 * speed it was moving. It can be caught again at any moment, including mid-animation.
 *
 * Returns a ref callback for the surface.
 */
export function useDragToDismiss(options: DragToDismissOptions): (el: HTMLElement | null) => (() => void) | undefined {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  return useCallback((el: HTMLElement | null) => {
    if (!el) {return undefined;}
    const { axis } = optionsRef.current;
    const horizontal = axis === 'x';
    // Leave the other axis to the browser, so lists inside the surface still scroll.
    el.style.touchAction = optionsRef.current.touchAction ?? (horizontal ? 'pan-y' : 'pan-x');

    let pointerId: number | null = null;
    let dragging = false;
    let origin = { main: 0, cross: 0 };
    /** Where the surface was when the drag took hold of it. */
    let grabbedAt = 0;
    let offset = 0;
    let samples: Array<PointerSample> = [];
    let frame = 0;
    /** Set while the surface is on its way out: where to, and how fast it was thrown. */
    let leaving: { target: number; velocity: number } | null = null;

    const size = () => (horizontal ? el.offsetWidth : el.offsetHeight) || 1;
    const main = (e: PointerEvent) => (horizontal ? e.clientX : e.clientY);
    const cross = (e: PointerEvent) => (horizontal ? e.clientY : e.clientX);

    /** Keeps the drag coming here if the pointer strays off the surface. */
    const capture = (id: number) => {
      try {
        el.setPointerCapture(id);
      } catch {
        // The pointer is already gone (lifted between events). The drag ends on its own.
      }
    };

    /** How far a page moves to leave: far enough to read as a slide, short enough to be quick. */
    const pageTravel = () => Math.max(160, size() * 0.6);

    const place = (next: number) => {
      offset = next;
      el.style.transform = horizontal ? `translate3d(${next}px, 0, 0)` : `translate3d(0, ${next}px, 0)`;
      // A page fades out as it goes, so it only has to travel part of the way to be gone.
      if (optionsRef.current.reenter) {
        el.style.opacity = String(Math.max(0, 1 - Math.abs(next) / pageTravel()));
      }
      const { towards } = optionsRef.current;
      // Pulled the wrong way, the surface is not leaving, so nothing behind it should clear.
      const leaving = towards === 0 || Math.sign(next) === towards;
      optionsRef.current.onProgress?.(leaving ? Math.min(1, Math.abs(next) / size()) : 0);
    };

    /** Where the surface is on screen right now, mid-animation included. */
    const presentationOffset = () => {
      const matrix = new DOMMatrix(getComputedStyle(el).transform);
      return horizontal ? matrix.m41 : matrix.m42;
    };

    /** Hands the surface back to the stylesheet, exactly at rest. */
    const release = () => {
      // Without this the surface's own CSS transition would replay the last stretch, and
      // a touch arriving meanwhile would find it somewhere it was never dragged to.
      el.style.transition = 'none';
      el.style.transform = '';
      el.style.opacity = '';
      void el.offsetWidth;
      el.style.transition = '';
      offset = 0;
      optionsRef.current.onProgress?.(0);
    };

    /** The surface has gone: tell the owner, and bring the next one in if this is paging. */
    const completeLeave = (animateIn: boolean) => {
      if (!leaving) {return;}
      const { target, velocity } = leaving;
      leaving = null;
      place(target);
      optionsRef.current.onDismiss(target > 0 ? 1 : -1);
      if (!optionsRef.current.reenter) {return;}
      if (animateIn) {
        // Out one side, in from the other, without losing speed on the way.
        place(-target);
        settle(0, velocity);
      } else {
        release();
      }
    };

    const settle = (target: number, velocity: number) => {
      const dismissing = target !== 0;
      leaving = dismissing ? { target, velocity } : null;
      const finish = () => {
        if (dismissing) {completeLeave(true);}
        else {release();}
      };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        finish();
        return;
      }
      const config = Math.abs(velocity) > THROW_SPEED ? THROWN : SETTLE;
      const from = offset - target;
      const started = performance.now();
      const step = (now: number) => {
        const state = springAt(from, velocity, (now - started) / 1000, config);
        // A surface that is leaving is done once it is out of sight, bounce or not.
        const gone = dismissing && Math.abs(target + state.offset) >= Math.abs(target);
        if (springIsResting(state) || gone) {
          frame = 0;
          finish();
          return;
        }
        place(target + state.offset);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (pointerId !== null || (e.pointerType === 'mouse' && e.button !== 0)) {return;}
      pointerId = e.pointerId;
      dragging = false;
      origin = { main: main(e), cross: cross(e) };
      samples = [{ at: main(e), time: e.timeStamp }];
      if (frame && optionsRef.current.reenter) {
        // When paging, the next touch does not catch a page in flight: whatever was
        // happening is finished at once, and this touch starts fresh on the page it
        // leaves. That way quick swipes in a row each turn exactly one page.
        cancelAnimationFrame(frame);
        frame = 0;
        if (leaving) {completeLeave(false);}
        else {release();}
      } else if (frame) {
        // Caught mid-flight: carry on from where it is, not from where it was going.
        // A surface being dismissed can be caught on its way out and brought back.
        cancelAnimationFrame(frame);
        frame = 0;
        leaving = null;
        grabbedAt = offset;
        dragging = true;
        capture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) {return;}
      const moved = main(e) - origin.main;
      if (!dragging) {
        if (Math.abs(cross(e) - origin.cross) > HYSTERESIS_PX) {
          // The gesture is a scroll, not a dismissal.
          pointerId = null;
          return;
        }
        if (Math.abs(moved) < HYSTERESIS_PX) {return;}
        dragging = true;
        grabbedAt = presentationOffset();
        // Count from here, so the surface does not jump by the distance it took to decide.
        origin = { main: main(e), cross: cross(e) };
        el.style.transition = 'none';
        capture(e.pointerId);
        return;
      }
      samples.push({ at: main(e), time: e.timeStamp });
      if (samples.length > 12) {samples.shift();}
      const wanted = grabbedAt + moved;
      const { towards } = optionsRef.current;
      const way = wanted > 0 ? 1 : -1;
      const wrongWay =
        (towards !== 0 && way === -towards) || optionsRef.current.canLeave?.(way) === false;
      place(wrongWay ? rubberband(wanted, size()) : wanted);
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) {return;}
      pointerId = null;
      if (!dragging) {return;}
      dragging = false;
      // A finger held still sends no movement, so the release itself is the last sample:
      // otherwise a drag that paused before lifting would still count as a throw.
      samples.push({ at: main(e), time: e.timeStamp });
      const velocity = e.type === 'pointercancel' ? 0 : releaseVelocity(samples);
      const { towards } = optionsRef.current;
      // With no fixed direction, the surface leaves the way it is already going.
      // With no fixed direction, a flick goes the way it was thrown; a slow drag, the way
      // it has moved.
      const heading = Math.abs(velocity) > THROW_SPEED ? velocity : offset || velocity;
      const direction: -1 | 1 = (towards || Math.sign(heading) || 1) > 0 ? 1 : -1;
      const leaves =
        optionsRef.current.canLeave?.(direction) !== false &&
        shouldDismiss(offset * direction, velocity * direction, size());
      // Just far enough to be out of view, measured from where the surface rests.
      const rect = el.getBoundingClientRect();
      const restStart = (horizontal ? rect.left : rect.top) - offset;
      const viewport = horizontal ? window.innerWidth : window.innerHeight;
      const away = direction > 0 ? viewport - restStart : restStart + size();
      const distance = optionsRef.current.reenter ? Math.min(away, pageTravel()) : away;
      settle(leaves ? direction * Math.max(distance, 1) : 0, velocity);

      // The click that ends a drag is not a tap on whatever was under the finger.
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0);
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerEnd);
    el.addEventListener('pointercancel', onPointerEnd);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerEnd);
      el.removeEventListener('pointercancel', onPointerEnd);
    };
  }, []);
}
