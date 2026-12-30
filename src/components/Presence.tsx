import { Component, createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

const PresenceContext = createContext(true);

/** False while the surrounding Presence plays its exit, so shortcuts can stop listening. */
export const usePresenceOpen = () => useContext(PresenceContext);

/** While frozen, keeps showing what it last rendered. */
class Freeze extends Component<{ frozen: boolean; children: ReactNode }> {
  override shouldComponentUpdate(next: { frozen: boolean }) {
    return !next.frozen;
  }

  override render() {
    return this.props.children;
  }
}

interface PresenceProps {
  show: boolean;
  /** How long the exit lasts. Keep in step with the `data-closing` rules in index.css. */
  exitMs?: number;
  /** Start afresh when shown again mid-exit. For children that hold unsaved input. */
  resetOnReopen?: boolean;
  children: ReactNode;
}

/**
 * Keeps its children on screen, as they last looked, while they animate out. They can't be
 * clicked or focused during that time. Entrances are plain CSS (`@starting-style`).
 */
export function Presence({ show, exitMs = 200, resetOnReopen = false, children }: PresenceProps) {
  const [mounted, setMounted] = useState(show);
  const [wasShown, setWasShown] = useState(show);
  const [session, setSession] = useState(0);

  if (show !== wasShown) {
    setWasShown(show);
    if (show) {
      setMounted(true);
      if (resetOnReopen) {setSession((n) => n + 1);}
    }
  }

  useEffect(() => {
    if (show || !mounted) {return;}
    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [show, mounted, exitMs]);

  if (!show && !mounted) {return null;}

  return (
    <PresenceContext value={show}>
      <div key={session} className="contents" inert={!show} data-closing={show ? undefined : ''}>
        <Freeze frozen={!show}>{children}</Freeze>
      </div>
    </PresenceContext>
  );
}
