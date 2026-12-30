// Painting techniques, each with what it is in a sentence or two and a way to recognise
// the steps that use it, so every example of a technique in the library can be read
// together. The explanations are our own wording.
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';

export interface Technique {
  id: string;
  name: string;
  /** What it is and when it is used. */
  means: string;
  /** Found in a step's technique, title or instruction. */
  words: RegExp;
}

export const TECHNIQUES: Array<Technique> = [
  { id: 'priming', name: 'Priming & undercoat', words: /\b(prim(e|ed|er|ing)|undercoat(ed|ing)?)\b/, means: 'A first coat, usually sprayed, that gives paint something to grip. Its colour sets the tone: black hides missed spots, white or grey keeps colours bright.' },
  { id: 'zenithal', name: 'Zenithal highlight', words: /\bzenithal\b/, means: 'A dark undercoat with a lighter colour sprayed from above, so the model is already shaded as if lit from overhead. One-coat paints and glazes then keep that light and shadow.' },
  { id: 'basecoat', name: 'Basecoat', words: /\bbase ?coat(s|ed|ing)?\b/, means: 'The first solid colour on an area. Two thin coats give a smooth, even surface where one thick coat fills detail.' },
  { id: 'shade', name: 'Shade & wash', words: /\b(shad(e|ed|ing)|wash(es|ed|ing)?|recess(es)?|pin ?wash)\b/, means: 'A thin, dark paint that runs into recesses and darkens them, giving depth. All over an area it also tints it; run only into the lines (a recess shade or pin wash) it leaves the panels clean.' },
  { id: 'layer', name: 'Layering', words: /\blayer(s|ed|ing)?\b/, means: 'Lighter colours painted over the basecoat on raised areas, each covering a little less than the last, building up to a highlight.' },
  { id: 'edge', name: 'Edge highlight', words: /\bedge highlight(s|ed|ing)?\b|\bedg(e|ing) the\b/, means: 'A thin line of a lighter colour along sharp edges, where light would catch. Using the side of the brush rather than the tip keeps the line fine and even.' },
  { id: 'highlight', name: 'Highlight', words: /\bhighlight(s|ed|ing)?\b/, means: 'Any lighter colour placed where light would fall: raised folds, knuckles, the top of a curve. It is what makes a shape read at arm\'s length.' },
  { id: 'drybrush', name: 'Drybrush', words: /\bdry ?brush(es|ed|ing)?\b/, means: 'Most of the paint is wiped off the brush, which is then dragged lightly over the surface so only raised detail catches it. Quick, and best on texture such as fur, chainmail and rock.' },
  { id: 'glaze', name: 'Glaze', words: /\bglaz(e|es|ed|ing)\b/, means: 'Very thin, see-through paint laid over an area to shift its colour or smooth a transition, built up in several passes with the brush drawn towards where the colour should be strongest.' },
  { id: 'blend', name: 'Blending', words: /\b(wet ?blend(s|ed|ing)?|blend(s|ed|ing)?|feather(s|ed|ing)?|transition(s)?)\b/, means: 'Making one colour pass into another without a visible step: by mixing them while wet on the model, or by feathering the edge of a layer out with a damp brush.' },
  { id: 'stipple', name: 'Stippling', words: /\bstippl(e|es|ed|ing)\b/, means: 'Dabbing with the tip of the brush to leave small dots rather than strokes. Good for worn leather, rust, and texture on cloth or skin.' },
  { id: 'contrast', name: 'One-coat paints', words: /\b(contrast|speedpaint|xpress|one[- ]coat)\b/, means: 'A paint that shades and highlights in one coat over a light undercoat: it gathers in recesses and stays thin on raised areas. Put on generously and leave it alone while it dries.' },
  { id: 'metal', name: 'Metallics', words: /\b(metallics?|true metallic|tmm)\b/, means: 'Paint with metal flakes in it. Basecoat, shade with a wash, then pick out edges with a brighter metal. Keep a separate water pot, since the flakes travel.' },
  { id: 'nmm', name: 'Non-metallic metal', words: /\b(nmm|non[- ]metallic)\b/, means: 'Painting metal with ordinary colours: strong contrast from near-black to near-white, placed as reflections would fall, tricks the eye into seeing a shine.' },
  { id: 'osl', name: 'Glow & object source lighting', words: /\b(osl|object source|glow(s|ing)?)\b/, means: 'Painting the light an object casts on what is around it: a thin, bright colour on nearby surfaces, strongest closest to the source and fading out.' },
  { id: 'weathering', name: 'Weathering', words: /\b(weather(ed|ing)?|chipp(ed|ing)|battle damage|spong(e|ed|ing)|rust(ed|ing)?|streak(s|ing)?|pigments?)\b/, means: 'Wear and dirt: chips dabbed on with a sponge, rust and grime streaked downwards, dust on the lower parts. A little goes a long way.' },
  { id: 'airbrush', name: 'Airbrush', words: /\bair ?brush(ed|ing)?\b/, means: 'Paint sprayed in a fine mist, for smooth basecoats and soft transitions that are slow to get with a brush. Thin the paint to about the thickness of milk.' },
  { id: 'texture', name: 'Texture & basing', words: /\b(texture paint|texture paste|bas(e|ing) (texture|paste)|tufts?|flock)\b/, means: 'Building the ground the model stands on: texture paste spread and drybrushed once dry, with tufts or scatter added last.' },
  { id: 'varnish', name: 'Varnish', words: /\bvarnish(ed|ing)?\b/, means: 'A clear coat that protects the paint from handling. Matt takes the shine off; gloss or satin can be put back on gems, lenses and wet effects.' },
];

export interface TechniqueStep {
  guide: PaintingGuide;
  step: GuideStep;
  /** The step's place in its guide, counting from 0. */
  index: number;
}

const textOf = (step: GuideStep) => `${step.technique ?? ''} ${step.title} ${step.instruction}`.toLowerCase();

/** Whether a step uses a technique: it names it as its technique, or in its title or instruction. */
export function usesTechnique(step: GuideStep, technique: Technique): boolean {
  return technique.words.test(textOf(step));
}

/** Every step in the library that uses a technique, the steps that name it as their technique first. */
export function stepsUsing(guides: Array<PaintingGuide>, technique: Technique): Array<TechniqueStep> {
  const found = guides.flatMap((guide) =>
    guide.steps.flatMap((step, index) => (usesTechnique(step, technique) ? [{ guide, step, index }] : []))
  );
  const named = (each: TechniqueStep) => technique.words.test(`${each.step.technique ?? ''} ${each.step.title}`.toLowerCase());
  return [...found.filter(named), ...found.filter((each) => !named(each))];
}

/** How many steps use each technique, leaving out techniques no step uses. */
export function techniqueCounts(guides: Array<PaintingGuide>): Array<{ technique: Technique; count: number }> {
  return TECHNIQUES.flatMap((technique) => {
    const count = guides.reduce((sum, guide) => sum + guide.steps.filter((step) => usesTechnique(step, technique)).length, 0);
    return count > 0 ? [{ technique, count }] : [];
  });
}
