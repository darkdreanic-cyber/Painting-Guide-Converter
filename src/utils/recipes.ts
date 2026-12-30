// The recipe book: every guide's steps regrouped by what is being painted, so all the
// ways your guides paint gold, or leather, or skin can be read side by side. A recipe is
// a run of steps a guide gives to one part of the model, with the paints it uses in order.
import { lookOf } from '../paints/look';
import type { ColorFamily, GuideStep, PaintColor, PaintingGuide } from '../types/paintingGuide';
import { classifyColorFamily } from './guideDb';
import { sectionLabel, splitSection } from './variations';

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

export interface RecipeStep {
  step: GuideStep;
  /** Its place in the guide, counting from 0. */
  index: number;
}

export interface Recipe {
  /** `<guide id>:<index of its first step>`. */
  id: string;
  guide: PaintingGuide;
  /** What the guide calls this part of the model, with the option where it is one of several ways: "Skin · Light skin". */
  section: string;
  subject: SubjectId;
  steps: Array<RecipeStep>;
  /** The paints used, in the order they are first reached for. Named as the steps name them. */
  paints: Array<PaintColor | { name: string }>;
  /** The colour of the recipe: that of its first paint that is not a wash. */
  colour?: ColorFamily;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What a run of steps is about: the section's own words first, then the steps' titles and where their paints go. */
function subjectOf(section: string, steps: Array<GuideStep>, areas: Map<string, string>): SubjectId {
  const also = steps
    .flatMap((step) => [step.title, ...step.paintsUsed.map((name) => areas.get(name.toLowerCase()) ?? '')])
    .join(' ');
  for (const text of [section, also]) {
    const found = SUBJECTS.find((subject) => subject.words.test(text.toLowerCase()));
    if (found) {return found.id;}
  }
  return 'other';
}

/** Every recipe in one guide: its steps, cut where the guide moves on to another part of the model. */
export function recipesOf(guide: PaintingGuide): Array<Recipe> {
  const byName = new Map(guide.paints.map((paint) => [paint.name.toLowerCase(), paint]));
  const areas = new Map(guide.paints.map((paint) => [paint.name.toLowerCase(), paint.areaApplied]));
  const runs: Array<Array<RecipeStep>> = [];
  guide.steps.forEach((step, index) => {
    const run = runs.at(-1);
    // Two ways of painting one part are two recipes: the option is part of what is compared.
    if (run && same(sectionLabel(run[0].step.section), sectionLabel(step.section))) {run.push({ step, index });}
    else {runs.push([{ step, index }]);}
  });
  return runs.map((steps): Recipe => {
    const names = Array.from(new Map(steps.flatMap(({ step }) => step.paintsUsed).map((name) => [name.toLowerCase(), name])).values());
    const paints = names.map((name) => byName.get(name.toLowerCase()) ?? { name });
    const section = steps[0].step.section.trim();
    // A wash is not what a recipe's colour is: gold shaded with brown is a gold.
    const main = paints.find((paint) => 'finish' in paint && paint.finish !== 'Wash / Shade' && paint.finish !== 'Technical' && paint.finish !== 'Primer');
    return {
      id: `${guide.id}:${steps[0].index}`,
      guide,
      section: sectionLabel(section) || 'General',
      // What it is depends on the part, not on which way of painting it this is.
      subject: subjectOf(splitSection(section).part, steps.map(({ step }) => step), areas),
      steps,
      paints,
      colour: main && 'finish' in main ? classifyColorFamily(lookOf(main).hex, main.finish) : undefined,
    };
  });
}

/** Every recipe in the library, the newest guides' first. */
export function buildRecipeBook(guides: Array<PaintingGuide>): Array<Recipe> {
  return guides.flatMap(recipesOf);
}

/** How many recipes each subject has, in the order the subjects are listed, leaving out those with none. */
export function subjectCounts(recipes: Array<Recipe>): Array<{ id: SubjectId; label: string; count: number }> {
  const ids: Array<SubjectId> = [...SUBJECTS.map((subject) => subject.id), 'other'];
  return ids.flatMap((id) => {
    const count = recipes.filter((recipe) => recipe.subject === id).length;
    return count > 0 ? [{ id, label: subjectLabel(id), count }] : [];
  });
}

/** The recipes that have every word, in their section, steps, paints or guide. */
export function searchRecipes(recipes: Array<Recipe>, query: string): Array<Recipe> {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (words.length === 0) {return recipes;}
  return recipes.filter((recipe) => {
    const text = [
      recipe.section,
      subjectLabel(recipe.subject),
      recipe.colour ?? '',
      recipe.guide.model.name,
      recipe.guide.faction.name,
      recipe.guide.instructor,
      ...recipe.paints.map((paint) => paint.name),
      ...recipe.steps.flatMap(({ step }) => [step.title, step.technique ?? '']),
    ]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
