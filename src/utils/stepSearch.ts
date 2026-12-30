// Finds steps across every guide: "gold trim" brings back each step, from any guide,
// that deals with gold trim, so different instructors' ways can be read side by side.
import type { GuideStep, PaintingGuide } from '../types/paintingGuide';

export interface StepHit {
  guide: PaintingGuide;
  step: GuideStep;
  /** The step's place in its guide, counting from 0. */
  index: number;
  score: number;
}

/** How much a word found in each part of a step counts: what the step is beats what it mentions. */
const WEIGHTS = { title: 6, section: 4, paints: 4, technique: 3, area: 3, instruction: 2, tip: 1, guide: 1 };

/** Search words, lowercased. A plural matches its singular: "highlights" finds "highlight". */
export function searchWords(query: string): Array<string> {
  return query
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean)
    .map((word) => (word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word));
}

/**
 * Every step that has all the words, best first. Words may be anywhere in the step: its
 * title, section, paints, the areas those paints are for, technique, instruction or tip,
 * or in the guide's model, faction and instructor.
 */
export function searchSteps(guides: Array<PaintingGuide>, query: string, limit = 80): Array<StepHit> {
  const words = searchWords(query);
  if (words.length === 0) {return [];}
  const hits: Array<StepHit> = [];
  for (const guide of guides) {
    const areaByPaint = new Map(guide.paints.map((p) => [p.name.toLowerCase(), p.areaApplied.toLowerCase()]));
    const aboutGuide = [guide.model.name, guide.faction.name, guide.faction.subfaction ?? '', guide.instructor]
      .join(' ')
      .toLowerCase();
    guide.steps.forEach((step, index) => {
      const fields = {
        title: step.title.toLowerCase(),
        section: step.section.toLowerCase(),
        paints: step.paintsUsed.join(' ').toLowerCase(),
        technique: (step.technique ?? '').toLowerCase(),
        area: step.paintsUsed.map((name) => areaByPaint.get(name.toLowerCase()) ?? '').join(' '),
        instruction: step.instruction.toLowerCase(),
        tip: (step.instructorTip ?? '').toLowerCase(),
        guide: aboutGuide,
      };
      let score = 0;
      for (const word of words) {
        let best = 0;
        for (const [field, text] of Object.entries(fields) as Array<[keyof typeof WEIGHTS, string]>) {
          if (text.includes(word)) {best = Math.max(best, WEIGHTS[field]);}
        }
        // Every word has to be somewhere, or the step is about something else.
        if (best === 0) {return;}
        score += best;
      }
      hits.push({ guide, step, index, score });
    });
  }
  return hits
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.guide.updatedAt.localeCompare(a.guide.updatedAt) ||
        a.index - b.index
    )
    .slice(0, limit);
}
