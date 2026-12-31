// How the guide library is arranged on screen: grouping, collections and what is being painted.
import type { PaintingGuide } from '../types/paintingGuide';

export const GROUP_OPTIONS = ['none', 'faction', 'model', 'instructor', 'collection'] as const;
export type GroupBy = (typeof GROUP_OPTIONS)[number];

export const GROUP_LABELS: Record<GroupBy, string> = {
  none: 'No grouping',
  faction: 'Faction',
  model: 'Model',
  instructor: 'Instructor',
  collection: 'Collection',
};

export interface GuideGroup {
  key: string;
  label: string;
  guides: Array<PaintingGuide>;
}

const UNGROUPED: Record<Exclude<GroupBy, 'none'>, string> = {
  faction: 'No faction',
  model: 'No model',
  instructor: 'No instructor',
  collection: 'Not in a collection',
};

function groupNames(guide: PaintingGuide, by: Exclude<GroupBy, 'none'>): Array<string> {
  if (by === 'collection') {return guide.collections ?? [];}
  const name =
    by === 'faction' ? guide.faction.name : by === 'model' ? guide.model.name : guide.instructor;
  return name.trim() ? [name.trim()] : [];
}

/**
 * Splits guides into named groups, A to Z, keeping each group in the order given. A guide
 * in several collections appears in each. Guides with no name for the grouping come last.
 */
export function groupGuides(guides: Array<PaintingGuide>, by: GroupBy): Array<GuideGroup> {
  if (by === 'none') {return [{ key: '', label: '', guides }];}
  const groups = new Map<string, GuideGroup>();
  const rest: Array<PaintingGuide> = [];
  for (const guide of guides) {
    const names = groupNames(guide, by);
    if (names.length === 0) {rest.push(guide);}
    for (const name of names) {
      const key = name.toLowerCase();
      const group = groups.get(key);
      if (group) {group.guides.push(guide);}
      else {groups.set(key, { key, label: name, guides: [guide] });}
    }
  }
  const sorted = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
  return rest.length > 0
    ? [...sorted, { key: '\u0000rest', label: UNGROUPED[by], guides: rest }]
    : sorted;
}

/** Every collection name in the library, A to Z. */
export function listCollections(guides: Array<PaintingGuide>): Array<string> {
  const names = new Map<string, string>();
  for (const guide of guides) {
    for (const name of guide.collections ?? []) {
      if (!names.has(name.toLowerCase())) {names.set(name.toLowerCase(), name);}
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

const finished = (g: PaintingGuide) => (nextStepNumber(g) === null ? 1 : 0);

/**
 * Guides being painted, the one touched most recently first. Those with every step done
 * come last, so a finished guide never leads over one still on the bench.
 */
export function guidesInProgress(guides: Array<PaintingGuide>): Array<PaintingGuide> {
  return guides
    .filter((g) => g.progress)
    .sort(
      (a, b) =>
        finished(a) - finished(b) ||
        Date.parse(b.progress?.at ?? '') - Date.parse(a.progress?.at ?? '')
    );
}

/** The step to paint next, or null when every step is done. */
export function nextStepNumber(guide: PaintingGuide): number | null {
  const done = guide.progress?.stepNumber ?? 0;
  return done >= guide.steps.length ? null : done + 1;
}

/** In words: where a guide being painted has got to. */
export function describeProgress(guide: PaintingGuide): string {
  const total = guide.steps.length;
  const next = nextStepNumber(guide);
  if (total === 0) {return 'Started';}
  if (next === null) {return `All ${total} steps done`;}
  return next === 1 ? `Not started · ${total} ${total === 1 ? 'step' : 'steps'}` : `Step ${next} of ${total}`;
}

const RECENT_KEY = 'brushwork.recentGuides';
const MAX_RECENT = 8;

/** Ids of the guides last opened on this device, newest first. */
export function readRecentGuideIds(): Array<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRecentGuide(id: string): Array<string> {
  const next = [id, ...readRecentGuideIds().filter((other) => other !== id)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Private browsing: the list simply lasts for this visit.
  }
  return next;
}
