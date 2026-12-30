// Where in the app someone is, as the part of the address after "#". Kept in the address so
// that Back, a swipe back on a tablet, and a reload all land in the same place.

export const TABS = ['library', 'steps', 'drive', 'paints', 'schema'] as const;
export type Tab = (typeof TABS)[number];

export interface Route {
  tab: Tab;
  /** The guide that is open, in the library. */
  guideId: string | null;
}

/** The word each place goes by in the address. */
const WORDS: Record<Tab, string> = {
  library: 'library',
  steps: 'steps',
  drive: 'videos',
  paints: 'paints',
  schema: 'backups',
};

export const HOME: Route = { tab: 'library', guideId: null };

export function parseRoute(hash: string): Route {
  const [first = '', second = ''] = hash.replace(/^#\/?/, '').split('/');
  if (first === 'guide' && second) {
    try {
      return { tab: 'library', guideId: decodeURIComponent(second) };
    } catch {
      return HOME;
    }
  }
  const tab = TABS.find((candidate) => WORDS[candidate] === first);
  return tab ? { tab, guideId: null } : HOME;
}

export function formatRoute({ tab, guideId }: Route): string {
  return tab === 'library' && guideId ? `#/guide/${encodeURIComponent(guideId)}` : `#/${WORDS[tab]}`;
}
