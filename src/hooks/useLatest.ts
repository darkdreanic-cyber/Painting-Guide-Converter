import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/**
 * A ref that always holds the latest of a value that changes from render to render, for a
 * timer or a listener set up once to call whichever is current when it fires.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
