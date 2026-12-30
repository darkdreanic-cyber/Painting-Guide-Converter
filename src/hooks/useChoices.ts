import { useCallback, useState } from 'react';
import type { Choices } from '../utils/variations';

const KEY = 'brushwork_codex_ways_';

/** The ways chosen through a guide's forks, as last left on this device. */
export function saved(guideId: string): Choices {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY + guideId) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Choices) : {};
  } catch {
    return {};
  }
}

/**
 * Which way of painting was chosen at each fork of a guide (light skin or dark skin),
 * remembered on this device so the guide's page and the workbench agree.
 */
export function useChoices(guideId: string): [Choices, (firstStep: number, option: string | undefined) => void] {
  const [choices, setChoices] = useState<Choices>(() => saved(guideId));
  const choose = useCallback(
    (firstStep: number, option: string | undefined) => {
      setChoices((was) => {
        const next = { ...was, [firstStep]: option };
        try {
          window.localStorage.setItem(KEY + guideId, JSON.stringify(next));
        } catch {
          // Private browsing: the choice lasts for this visit.
        }
        return next;
      });
    },
    [guideId]
  );
  return [choices, choose];
}
