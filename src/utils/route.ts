// Where in the app someone is, as the part of the address after "#". Kept in the address so
// that Back, a swipe back on a tablet, and a reload all land in the same place.

export const TABS = ['library', 'recipes', 'steps', 'projects', 'drive', 'paints', 'schema', 'accuracy'] as const;
export type Tab = (typeof TABS)[number];

export interface Route {
  tab: Tab;
  /** The guide that is open, in the library. */
  guideId: string | null;
  /** Whether that guide is open in its step-by-step view. */
  painting: boolean;
}

/** The word each place goes by in the address. */
const WORDS: Record<Tab, string> = {
  library: 'library',
  recipes: 'recipes',
  steps: 'steps',
  projects: 'projects',
  drive: 'videos',
  paints: 'paints',
  schema: 'backups',
  accuracy: 'accuracy',
};

export const HOME: Route = { tab: 'library', guideId: null, painting: false };

export function parseRoute(hash: string): Route {
  const [first = '', second = '', third = ''] = hash.replace(/^#\/?/, '').split('/');
  if (first === 'guide' && second) {
    try {
      return { tab: 'library', guideId: decodeURIComponent(second), painting: third === 'paint' };
    } catch {
      return HOME;
    }
  }
  const tab = TABS.find((candidate) => WORDS[candidate] === first);
  return tab ? { tab, guideId: null, painting: false } : HOME;
}

export function formatRoute({ tab, guideId, painting }: Route): string {
  return tab === 'library' && guideId
    ? `#/guide/${encodeURIComponent(guideId)}${painting ? '/paint' : ''}`
    : `#/${WORDS[tab]}`;
}
