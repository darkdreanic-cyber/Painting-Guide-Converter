// What part of a model a run of steps paints: armour, gold, skin, a base. The recipe book
// files recipes by it. The model that makes a guide says it for each step, and the painter
// can say it for a recipe; without either it is guessed from the words of the section.
//
// What was said is kept in one of the guide's tags, "parts:" then four characters for each
// section: two for the section (a mark worked out from its name) and two for the part. It
// needs no field of its own, and a section that is renamed simply goes back to being guessed.
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { splitSection } from './variations.ts';

/** What is being painted. The first whose words are found is taken, so the particular come before the general. */
export const SUBJECTS = [
  { id: 'eyes', label: 'Eyes, lenses & gems', words: /\b(eyes?|lens(es)?|gems?|jewels?|visor|optics?)\b/ },
  { id: 'glow', label: 'Glow & energy', words: /\b(glow|osl|plasma|power (sword|weapon|fist|axe)|energy|lightning|flames?|fire|magic|object source)\b/ },
  { id: 'skin', label: 'Skin & flesh', words: /\b(skin|flesh|face|faces|hands?|muscles?)\b/ },
  { id: 'hair', label: 'Hair & fur', words: /\b(hair|fur|pelt|beard|mane|feathers?)\b/ },
  { id: 'leather', label: 'Leather & straps', words: /\b(leather|straps?|belts?|pouch(es)?|holsters?|boots?|gloves?)\b/ },
  { id: 'bone', label: 'Bone, horn & parchment', words: /\b(bones?|skulls?|horns?|claws?|teeth|tusks?|ivory|parchment|scrolls?|purity seals?)\b/ },
  { id: 'wood', label: 'Wood', words: /\b(wood|wooden|hafts?|staff|planks?|bark)\b/ },
  { id: 'gold', label: 'Gold, brass & bronze', words: /\b(gold|golden|brass|bronze|copper)\b/ },
  { id: 'steel', label: 'Steel & silver', words: /\b(steel|silver|iron|metal|metals|metallics?|chrome|gunmetal|nmm|chainmail)\b/ },
  { id: 'cloth', label: 'Cloth & robes', words: /\b(cloth|cloaks?|capes?|robes?|tabards?|banners?|fabric|loincloth|sash|hood|trousers|undersuit)\b/ },
  { id: 'weapons', label: 'Weapons', words: /\b(weapons?|guns?|bolters?|rifles?|swords?|blades?|axes?|spears?|casings?|barrels?)\b/ },
  { id: 'armour', label: 'Armour', words: /\b(armou?r|plates?|pauldrons?|shoulder pads?|helmets?|carapace|trim|panels?|hull|shields?)\b/ },
  { id: 'weathering', label: 'Weathering & damage', words: /\b(weather(ing|ed)?|rust|chipping|chips|battle damage|grime|dirt|dust|mud|verdigris|blood|scratches|streaks?)\b/ },
  { id: 'base', label: 'Bases', words: /\b(bas(e|es|ing)|rocks?|sand|grass|tufts?|snow|rubble|rim)\b/ },
  { id: 'priming', label: 'Priming & undercoat', words: /\b(prim(e|er|ing)|undercoat|zenithal)\b/ },
  { id: 'finishing', label: 'Varnish & finishing', words: /\b(varnish|sealing|seal|finishing touches|final)\b/ },
] as const;

export type SubjectId = (typeof SUBJECTS)[number]['id'] | 'other';

export const subjectLabel = (id: SubjectId) => SUBJECTS.find((subject) => subject.id === id)?.label ?? 'Everything else';

export const PART_IDS: Array<SubjectId> = [...SUBJECTS.map((subject) => subject.id), 'other'];

export const PARTS_TAG = 'parts:';
/** A tag holds 80 characters: room for this many sections. */
const MOST = 18;

const CODES: Record<SubjectId, string> = {
  eyes: 'ey', glow: 'gl', skin: 'sk', hair: 'ha', leather: 'le', bone: 'bo', wood: 'wo', gold: 'go', steel: 'st', cloth: 'cl',
  weapons: 'we', armour: 'ar', weathering: 'wt', base: 'ba', priming: 'pr', finishing: 'fi', other: 'ot',
};
const BY_CODE = new Map(PART_IDS.map((id) => [CODES[id], id]));
/** A part the model named. Its "other" says nothing: the words of the section may do better. */
const isPart = (value: unknown): value is SubjectId => typeof value === 'string' && value !== 'other' && value in CODES;

/** A section's mark: two characters from the name of its part, whichever way of painting it the step belongs to. */
export function partKey(section: string): string {
  const name = splitSection(section).part.trim().toLowerCase();
  let hash = 0;
  for (const char of name) {hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1296;}
  return hash.toString(36).padStart(2, '0');
}

/** What a guide's tags say its sections paint, by the section's mark. */
export function namedParts(tags: Array<string>): Map<string, SubjectId> {
  const named = new Map<string, SubjectId>();
  const tag = tags.find((each) => each.startsWith(PARTS_TAG));
  for (const [, key, code] of (tag ?? '').slice(PARTS_TAG.length).matchAll(/(..)(..)/g)) {
    const part = BY_CODE.get(code);
    if (part) {named.set(key, part);}
  }
  return named;
}

function tagOf(named: Map<string, SubjectId>): string | null {
  const entries = [...named].map(([key, part]) => `${key}${CODES[part]}`).slice(0, MOST);
  return entries.length > 0 ? `${PARTS_TAG}${entries.join('')}` : null;
}

const withTag = (tags: Array<string>, tag: string | null) => [...tags.filter((each) => !each.startsWith(PARTS_TAG)), ...(tag ? [tag] : [])];

/**
 * The tag for what the model said each step paints. A section is what most of its steps
 * were said to be; "other" and anything not on the list say nothing. Two sections whose
 * marks happen to be the same and whose parts differ are both left to be guessed.
 */
export function partsTag(steps: Array<{ section: string; part?: unknown }>): string | null {
  const votes = new Map<string, Map<string, Map<SubjectId, number>>>();
  for (const { section, part } of steps) {
    if (!isPart(part)) {continue;}
    const name = splitSection(section).part.trim().toLowerCase();
    const bySection = votes.get(partKey(section)) ?? new Map<string, Map<SubjectId, number>>();
    const counts = bySection.get(name) ?? new Map<SubjectId, number>();
    counts.set(part, (counts.get(part) ?? 0) + 1);
    bySection.set(name, counts);
    votes.set(partKey(section), bySection);
  }
  const named = new Map<string, SubjectId>();
  for (const [key, bySection] of votes) {
    const winners = new Set([...bySection.values()].map((counts) => [...counts].sort((a, b) => b[1] - a[1])[0][0]));
    if (winners.size === 1) {named.set(key, [...winners][0]);}
  }
  return tagOf(named);
}

/** The guide with a section filed under a part by hand, "Everything else" included. */
export function withPartNamed(guide: PaintingGuide, section: string, part: SubjectId): PaintingGuide {
  const named = namedParts(guide.tags);
  named.set(partKey(section), part);
  return { ...guide, tags: withTag(guide.tags, tagOf(named)) };
}
