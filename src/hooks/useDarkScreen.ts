import { useLayoutEffect } from 'react';

/** Shows the whole window in the dark colours from index.css while `isDark` is true. */
export function useDarkScreen(isDark: boolean): void {
  // A layout effect, so the change lands in the same paint as the new screen.
  useLayoutEffect(() => {
    if (!isDark) {return;}
    document.documentElement.dataset.theme = 'dark';
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [isDark]);
}
