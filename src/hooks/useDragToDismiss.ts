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
  onDismiss: () => void;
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
    el.style.touchAction = horizontal ? 'pan-y' : 'pan-x';

    let pointerId: number | null = null;
    let dragging = false;
    let origin = { main: 0, cross: 0 };
    /** Where the surface was when the drag took hold of it. */
    let grabbedAt = 0;
    let offset = 0;
    let samples: Array<PointerSample> = [];
    let frame = 0;

    const size = () => (horizontal ? el.offsetWidth : el.offsetHeight) || 1;
    const main = (e: PointerEvent) => (horizontal ? e.clientX : e.clientY);
    const cross = (e: PointerEvent) => (horizontal ? e.clientY : e.clientX);

    const place = (next: number) => {
      offset = next;
      el.style.transform = horizontal ? `translate3d(${next}px, 0, 0)` : `translate3d(0, ${next}px, 0)`;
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

    const release = () => {
      el.style.transition = '';
      el.style.transform = '';
      optionsRef.current.onProgress?.(0);
    };

    const settle = (target: number, velocity: number) => {
      const dismissing = target !== 0;
      const finish = () => {
        if (dismissing) {
          place(target);
          optionsRef.current.onDismiss();
        } else {
          release();
        }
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
      if (frame) {
        // Caught mid-flight: carry on from where it is, not from where it was going.
        cancelAnimationFrame(frame);
        frame = 0;
        grabbedAt = offset;
        dragging = true;
        el.setPointerCapture(e.pointerId);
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
        el.setPointerCapture(e.pointerId);
        return;
      }
      samples.push({ at: main(e), time: e.timeStamp });
      if (samples.length > 12) {samples.shift();}
      const wanted = grabbedAt + moved;
      const { towards } = optionsRef.current;
      const wrongWay = towards !== 0 && Math.sign(wanted) === -towards;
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
      const direction = towards || Math.sign(offset || velocity) || 1;
      const leaves = shouldDismiss(offset * direction, velocity * direction, size());
      // Far enough to be fully out of view, whatever the surface is inside.
      const away = horizontal ? Math.max(size(), window.innerWidth) : Math.max(size(), window.innerHeight);
      settle(leaves ? direction * away : 0, velocity);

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
