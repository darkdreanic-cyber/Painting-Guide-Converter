import { useCallback, useEffect, useRef, useState } from 'react';

export interface ScreenWakeLockState {
  supported: boolean;
  active: boolean;
  blocked: boolean;
  requestNow: () => Promise<void>;
}

/**
 * Keeps the phone/device screen awake using the Screen Wake Lock API while `shouldHold` is true.
 * Automatically re-acquires the lock if the user switches back to the tab while work is still running,
 * and releases it as soon as work finishes or the component unmounts.
 */
export function useScreenWakeLock(shouldHold: boolean): ScreenWakeLockState {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const shouldHoldRef = useRef(shouldHold);
  // Declared before the effects below so they always read the current value.
  useEffect(() => {
    shouldHoldRef.current = shouldHold;
  }, [shouldHold]);

  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';

  const [active, setActive] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const releaseLock = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    setActive(false);
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore release errors when browser already dropped the lock
      }
    }
  }, []);

  const acquireLock = useCallback(
    async (force = false) => {
      if (!supported || typeof document === 'undefined') {return;}
      if (document.visibilityState !== 'visible') {return;}
      if (sentinelRef.current && !sentinelRef.current.released) {
        setActive(true);
        setBlocked(false);
        return;
      }

      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (!force && !shouldHoldRef.current) {
          // Work finished while request was in flight
          await sentinel.release().catch(() => undefined);
          return;
        }

        const handleRelease = () => {
          sentinel.removeEventListener('release', handleRelease);
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
            setActive(false);
          }
        };

        sentinel.addEventListener('release', handleRelease);
        sentinelRef.current = sentinel;
        setActive(true);
        setBlocked(false);
      } catch {
        // Can be rejected by iframe Permissions-Policy, low-power mode, or background tab
        setActive(false);
        setBlocked(true);
      }
    },
    [supported]
  );

  const requestNow = useCallback(() => acquireLock(true), [acquireLock]);

  useEffect(() => {
    if (shouldHold) {
      void acquireLock();
    } else {
      setBlocked(false);
      void releaseLock();
    }
  }, [shouldHold, acquireLock, releaseLock]);

  useEffect(() => {
    if (!supported || typeof document === 'undefined') {return;}

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && shouldHoldRef.current) {
        void acquireLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseLock();
    };
  }, [supported, acquireLock, releaseLock]);

  return {
    supported,
    active,
    blocked,
    requestNow,
  };
}
