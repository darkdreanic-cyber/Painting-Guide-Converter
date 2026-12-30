// Asking the library a question in plain words: "how does Duncan do worn leather?". The
// steps that bear on it are found by their words, and a model answers from those steps
// alone, saying which it used. Shared by the browser and the local app.
import type { GuideStep, PaintingGuide } from '../types/paintingGuide.ts';
import { sectionLabel } from '../utils/variations.ts';

export interface AskHit {
  guide: PaintingGuide;
  step: GuideStep;
  /** The step's place in its guide, counting from 0. */
  index: number;
}

/** Words that say nothing of what is being asked about. */
const EMPTY = new Set(
  'a an and are as at be by can could do does did for from had has have how i in into is it its my of on or over should than that the their them then there these this those to up use used using was we were what when where which who why will with would you your paint paints painted painting step steps guide guides'.split(' ')
);

/** The words of a question that carry it, each once. A plural counts as its singular. */
export function questionWords(question: string): Array<string> {
  return Array.from(
    new Set(
      question
        .toLowerCase()
        .split(/[^\p{L}\p{N}']+/u)
        .filter((word) => word.length > 1 && !EMPTY.has(word))
        .map((word) => (word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word))
    )
  );
}

/**
 * The steps most likely to bear on a question: those sharing the most of its words, a
 * rare word counting for more than a common one. Unlike the step search, a step need not
 * have every word.
 */
export function retrieveSteps(guides: Array<PaintingGuide>, question: string, limit = 24): Array<AskHit> {
  const words = questionWords(question);
  if (words.length === 0) {return [];}
  const all = guides.flatMap((guide) =>
    guide.steps.map((step, index) => ({
      hit: { guide, step, index },
      // What the step is counts twice: its title, section and paints are repeated.
      text: [
        step.title, step.title, step.section, step.section, step.paintsUsed.join(' '), step.paintsUsed.join(' '),
        step.technique ?? '', step.instruction, step.instructorTip ?? '',
        guide.title, guide.model.name, guide.faction.name, guide.instructor,
      ]
        .join(' ')
        .toLowerCase(),
    }))
  );
  const rarity = new Map(
    words.map((word) => [word, Math.log(1 + all.length / (1 + all.filter(({ text }) => text.includes(word)).length))])
  );
  return all
    .flatMap(({ hit, text }) => {
      const score = words.reduce((sum, word) => sum + (text.includes(word) ? (rarity.get(word) ?? 0) * Math.min(3, text.split(word).length - 1) : 0), 0);
      return score > 0 ? [{ hit, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ hit }) => hit);
}

/** The steps as numbered excerpts for a model to answer from. */
export function excerptsOf(hits: Array<AskHit>): string {
  return hits
    .map(({ guide, step, index }, i) =>
      [
        `[${i + 1}] From "${guide.title}" (${guide.model.name}${guide.faction.name ? `, ${guide.faction.name}` : ''}; instructor: ${guide.instructor}), step ${index + 1}: ${step.title}`,
        `Part: ${sectionLabel(step.section)}${step.technique ? `. Technique: ${step.technique}` : ''}${step.thinningRatio ? `. Thinning: ${step.thinningRatio}` : ''}`,
        step.paintsUsed.length > 0 ? `Paints: ${step.paintsUsed.join(', ')}` : '',
        step.instruction,
        step.instructorTip ? `Tip: ${step.instructorTip}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n\n');
}

export const ASK_SYSTEM = `You answer a miniature painter's question from their own library of painting guides.
You are given numbered excerpts: steps from those guides. Answer from the excerpts and nothing else.
- Be practical and specific: name the paints, the order, the thinning and the technique as the excerpts give them.
- Where instructors do it differently, say who does what.
- After each thing you state, give the number of the excerpt it comes from in square brackets, like [3].
- If the excerpts do not answer the question, say so plainly, and say what the library does have that is nearest. Do not fill the gap from general knowledge.
- A few short paragraphs or a short list. No preamble.`;

export const ASK_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'The answer, with excerpt numbers in square brackets.' },
    used: { type: 'array', items: { type: 'integer' }, description: 'The numbers of the excerpts the answer draws on.' },
  },
  required: ['answer', 'used'],
};

/** The question and its excerpts, as one message. */
export const askMessage = (question: string, hits: Array<AskHit>) => `Question: ${question.trim()}\n\nExcerpts:\n\n${excerptsOf(hits)}`;

export interface LibraryAnswer {
  answer: string;
  /** The steps the answer drew on, by their number in the answer. */
  sources: Array<{ number: number; hit: AskHit }>;
}

/** A model's reply as an answer with its sources: the excerpts it names, in the text or in its list. */
export function readAnswer(raw: unknown, hits: Array<AskHit>): LibraryAnswer {
  const reply = (raw ?? {}) as { answer?: unknown; used?: unknown };
  const answer = typeof reply.answer === 'string' ? reply.answer.trim() : '';
  const numbers = new Set<number>([
    ...Array.from(answer.matchAll(/\[(\d+)\]/g), (match) => Number(match[1])),
    ...(Array.isArray(reply.used) ? reply.used.map(Number) : []),
  ]);
  return {
    answer,
    sources: [...numbers]
      .filter((number) => Number.isInteger(number) && number >= 1 && number <= hits.length)
      .sort((a, b) => a - b)
      .map((number) => ({ number, hit: hits[number - 1] })),
  };
}
