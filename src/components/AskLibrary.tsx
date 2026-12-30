import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Loader2, MessageCircleQuestion } from 'lucide-react';
import type { PaintingGuide } from '../types/paintingGuide';
import { GeminiKeyMissingError } from '../services/analysisMode';
import { askLibrary } from '../services/askLibraryClient';
import type { AskedAnswer } from '../services/askLibraryClient';
import { primaryButton, textInput } from './addVideos/styles';

interface AskLibraryProps {
  guides: Array<PaintingGuide>;
  onOpenStep: (guide: PaintingGuide, stepIndex: number) => void;
  /** Opens the place a Gemini key is entered, when one is needed and missing. */
  onNeedsKey?: () => void;
}

/**
 * A question about the guides, in plain words, answered from the guides themselves: the
 * steps that bear on it are found and a model answers from those alone, naming them.
 */
export function AskLibrary({ guides, onOpenStep, onNeedsKey }: AskLibraryProps) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<{ question: string; answer: AskedAnswer } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const running = useRef<AbortController | null>(null);

  const ask = async (e: FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    if (!text || isAsking) {return;}
    running.current?.abort();
    const abort = new AbortController();
    running.current = abort;
    setIsAsking(true);
    setProblem(null);
    try {
      const answer = await askLibrary(guides, text, abort.signal);
      if (!abort.signal.aborted) {setAsked({ question: text, answer });}
    } catch (error) {
      if (abort.signal.aborted) {return;}
      if (error instanceof GeminiKeyMissingError) {onNeedsKey?.();}
      setProblem(error instanceof Error ? error.message : 'The question could not be answered.');
    } finally {
      if (running.current === abort) {setIsAsking(false);}
    }
  };

  return (
    <section aria-labelledby="ask-title" className="stand rounded-md bg-surface p-5">
      <h2 id="ask-title" className="flex items-center gap-2 text-base font-bold text-slate-900">
        <MessageCircleQuestion className="size-5 text-slate-500" aria-hidden="true" />
        Ask your guides
      </h2>
      <p className="mt-0.5 text-[13px] text-slate-600">
        A question in your own words, answered from your guides alone, with the steps it came from.
      </p>
      <form onSubmit={(e) => void ask(e)} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="How do my guides shade gold armour?"
          aria-label="Your question"
          className={textInput}
        />
        <button type="submit" disabled={isAsking || question.trim() === ''} className={`${primaryButton} shrink-0`}>
          {isAsking && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {isAsking ? 'Reading your guides…' : 'Ask'}
        </button>
      </form>

      {problem && (
        <p role="alert" className="mt-3 text-sm text-red-700">{problem}</p>
      )}

      {asked && !problem && (
        <div className="mt-4 border-t border-slate-200 pt-4" aria-live="polite">
          <p className="text-[13px] font-medium text-slate-600">{asked.question}</p>
          <p className="mt-1.5 max-w-3xl whitespace-pre-line text-[15px] leading-relaxed text-slate-900">{asked.answer.answer}</p>
          {asked.answer.sources.length > 0 && (
            <ul aria-label="Where this comes from" className="mt-3 flex flex-col gap-1">
              {asked.answer.sources.map(({ number, hit }) => (
                <li key={number}>
                  <button
                    type="button"
                    onClick={() => onOpenStep(hit.guide, hit.index)}
                    className="press inline-flex min-h-11 items-center gap-2 rounded-md text-left text-sm text-link hover:text-link-strong"
                  >
                    <span className="font-mono text-xs tabular-nums text-slate-600">[{number}]</span>
                    <span>
                      <span className="font-medium">{hit.step.title}</span>
                      <span className="text-slate-600"> · {hit.guide.model.name} · {hit.guide.instructor} · step {hit.index + 1}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {asked.answer.by && <p className="mt-2 text-xs text-slate-500">Answered by {asked.answer.by}, from {asked.answer.sources.length === 0 ? 'your guides' : 'the steps above'}. Check it against them.</p>}
        </div>
      )}
    </section>
  );
}
