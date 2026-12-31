// Accuracy: how well the app makes guides, measured against guides the owner has put
// right (answer keys). Local app only: the scoring is done on this computer, from the
// videos themselves. Plain markup; the designer finishes it.
import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { getServerModels } from '../services/analysisMode';
import { ConfirmDialog } from './ConfirmDialog';
import { Presence } from './Presence';
import { primaryButton, secondaryButton, textInput } from './addVideos/styles';

/** A guide's score against its answer key, as the app on this computer sends it. */
interface CaseResult {
  name: string;
  seconds?: number;
  madeBy?: string;
  problem?: string;
  score?: {
    overall: number;
    paints: { missed: Array<string>; extra: Array<string> };
    steps: { missed: Array<string>; repeated: number };
    names: { model: boolean; faction: boolean; instructor: boolean };
  };
}
interface Run {
  label: string;
  results: Array<CaseResult>;
}
interface Scoring {
  at: string;
  secondLook?: string;
  runs: Array<Run>;
}
interface AccuracyState {
  keys: Array<{ name: string; video: string; found: boolean }>;
  videosFolder: string;
  scoring: boolean;
  latest: Scoring | null;
  previous: Scoring | null;
}

const AS_SET_UP = '';
const average = (run: Run | undefined): number | null => {
  const scored = (run?.results ?? []).flatMap((each) => (each.score ? [each.score.overall] : []));
  return scored.length > 0 ? scored.reduce((sum, value) => sum + value, 0) / scored.length : null;
};
const shown = (score: number | null | undefined) => (score === null || score === undefined ? '–' : score.toFixed(1));
const moved = (now: number | null | undefined, before: number | null | undefined) => {
  if (now === null || now === undefined || before === null || before === undefined) {return '';}
  const by = now - before;
  return Math.abs(by) < 0.05 ? ' (no change)' : ` (${by > 0 ? '+' : ''}${by.toFixed(1)})`;
};

/** Which way a score moved, as a mark beside the words: up, down, or nothing for no change. Seen without colour. */
function Moved({ now, before }: { now: number | null | undefined; before: number | null | undefined }) {
  if (now === null || now === undefined || before === null || before === undefined || Math.abs(now - before) < 0.05) {return null;}
  return now > before ? <ArrowUp className="size-4" aria-hidden="true" /> : <ArrowDown className="size-4" aria-hidden="true" />;
}

/** What a guide got wrong, in words. Empty when nothing stands out. */
function faults(result: CaseResult): Array<string> {
  if (!result.score) {return [];}
  const { paints, steps, names } = result.score;
  const wrong = (['model', 'faction', 'instructor'] as const).filter((name) => !names[name]);
  return [
    steps.missed.length > 0 ? `Steps missed: ${steps.missed.join('; ')}` : '',
    steps.repeated > 0 ? `${steps.repeated} ${steps.repeated === 1 ? 'step' : 'steps'} told twice` : '',
    paints.missed.length > 0 ? `Paints missed: ${paints.missed.join(', ')}` : '',
    paints.extra.length > 0 ? `Paints that are not there: ${paints.extra.join(', ')}` : '',
    wrong.length > 0 ? `Wrong: ${wrong.join(', ')}` : '',
  ].filter(Boolean);
}

export function AccuracyView() {
  const [state, setState] = useState<AccuracyState | null>(null);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [model, setModel] = useState(AS_SET_UP);
  const [compareWith, setCompareWith] = useState(AS_SET_UP);
  const [folder, setFolder] = useState('');
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false);
  /** While a scoring runs: what has come back so far, and what is being worked on. */
  const [live, setLive] = useState<{ runs: Array<Run>; working: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const found = (await (await fetch('/api/accuracy')).json()) as AccuracyState;
      setState(found);
      setFolder((was) => was || found.videosFolder);
    } catch {
      setProblem('The app on this computer could not be asked for its answer keys.');
    }
  }, []);
  useEffect(() => {
    // Asked of the app on this computer once the page is open.
    const asked = window.setTimeout(() => {
      void load();
      void getServerModels().then((found) => setModels(found?.models ?? []));
    }, 0);
    return () => window.clearTimeout(asked);
  }, [load]);

  const saveFolder = async () => {
    setProblem('');
    const res = await fetch('/api/accuracy/videos-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder }),
    });
    if (!res.ok) {
      setProblem(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That folder could not be used.');
      return;
    }
    await load();
  };

  const chosen = [model, compareWith].filter((each, i, all) => each !== AS_SET_UP && all.indexOf(each) === i);
  const ready = state?.keys.filter((key) => key.found).length ?? 0;
  const requests = ready * Math.max(1, chosen.length) * 2;

  const score = async () => {
    setAsking(false);
    setProblem('');
    setLive({ runs: [], working: 'Starting...' });
    try {
      const res = await fetch('/api/accuracy/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ models: chosen }),
      });
      if (!res.ok || !res.body) {
        throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The scoring could not be started.');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      const take = (line: string) => {
        if (!line.trim()) {return;}
        const said = JSON.parse(line) as { model?: string; name?: string; working?: boolean; progress?: string; result?: CaseResult; done?: boolean };
        if (said.result && said.model) {
          const { model: label, result } = said;
          setLive((was) => {
            const runs = was?.runs ?? [];
            const has = runs.some((run) => run.label === label);
            return {
              working: was?.working ?? '',
              runs: has
                ? runs.map((run) => (run.label === label ? { ...run, results: [...run.results, result] } : run))
                : [...runs, { label, results: [result] }],
            };
          });
        } else if (said.name) {
          const doing = `${said.name}${said.model && said.model !== 'as set up' ? ` with ${said.model}` : ''}${said.progress ? `: ${said.progress}` : ''}`;
          setLive((was) => ({ runs: was?.runs ?? [], working: doing }));
        }
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {break;}
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) {take(line);}
      }
      take(pending);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The scoring stopped before it finished.');
    } finally {
      setLive(null);
      await load();
    }
  };

  if (!state) {
    return <p className="py-10 text-sm text-slate-600" role="status">{problem || 'Looking for answer keys...'}</p>;
  }

  const showing = live ? { at: '', runs: live.runs } : state.latest;
  const before = state.previous;
  const names = Array.from(new Set((showing?.runs ?? []).flatMap((run) => run.results.map((each) => each.name))));
  const select = (value: string, onChange: (next: string) => void, label: string, none: string) => (
    <label className="block text-sm font-medium text-slate-800">
      {label}
      {models.length > 0 ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} className={`${textInput} mt-1.5`}>
          <option value={AS_SET_UP}>{none}</option>
          {models.map((each) => (
            <option key={each.id} value={each.id}>{each.name === each.id ? each.id : `${each.name} (${each.id})`}</option>
          ))}
        </select>
      ) : (
        <input type="text" value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder={none} spellCheck={false} className={`${textInput} mt-1.5`} />
      )}
    </label>
  );

  return (
    <div className="space-y-6" data-accuracy>
      <header>
        {/* The header names the page; here it is for a screen reader. */}
        <h1 className="sr-only">Accuracy</h1>
        <p className="max-w-[70ch] text-[15px] leading-relaxed text-slate-700">
          How well the app makes guides, measured against guides you have put right. Open a guide you have checked,
          choose “Save as answer key”, and it is listed here. Scoring makes each of those videos into a guide again and
          compares it with yours.
        </p>
      </header>

      <section aria-labelledby="accuracy-keys" className="stand rounded-md bg-surface p-5 sm:p-6">
        <h2 id="accuracy-keys" className="label-caps text-sm">Answer keys</h2>
        {state.keys.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">None yet. Three or four videos you know well, from different instructors, are enough to start.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200 text-[15px]">
            {state.keys.map((key) => (
              <li key={key.name} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                <span className="font-medium text-slate-900">{key.name}</span>
                <span className={key.found ? 'text-slate-600' : 'text-red-700'}>
                  {key.video}{key.found ? '' : ': video not found in the folder below'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="accuracy-videos" className="stand rounded-md bg-surface p-5 sm:p-6">
        <h2 id="accuracy-videos" className="label-caps text-sm">Where the videos are</h2>
        <p className="mt-1 text-sm text-slate-600">The folder on this computer that holds those videos, written out in full. Folders inside it are looked in too.</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <label className="min-w-0 flex-1 text-sm">
            <span className="sr-only">Folder the videos are in</span>
            <input type="text" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="D:\Painting videos" spellCheck={false} className={textInput} />
          </label>
          <button type="button" onClick={() => void saveFolder()} disabled={!folder.trim() || folder === state.videosFolder} className={secondaryButton}>
            Use this folder
          </button>
        </div>
      </section>

      <section aria-labelledby="accuracy-score" className="stand rounded-md bg-surface p-5 sm:p-6">
        <h2 id="accuracy-score" className="label-caps text-sm">Score the app</h2>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          {select(model, setModel, 'Model to score', 'As the app is set up')}
          {select(compareWith, setCompareWith, 'Compare with', 'No other model')}
        </div>
        <p className="mt-3 text-sm text-slate-600">
          {ready === 0
            ? 'There is nothing to score yet: it needs an answer key whose video can be found.'
            : `This reads ${ready} ${ready === 1 ? 'video' : 'videos'} twice${chosen.length > 1 ? ' with each model' : ''}: about ${requests} requests on your Gemini key.`}
        </p>
        <button type="button" onClick={() => setAsking(true)} disabled={ready === 0 || live !== null || state.scoring} className={`${primaryButton} mt-3`}>
          {live || state.scoring ? 'Scoring...' : 'Score the app against them'}
        </button>
        {live && <p className="mt-3 text-sm text-slate-700" role="status">{live.working}</p>}
        {problem && <p className="mt-3 text-sm text-red-700" role="alert">{problem}</p>}
      </section>

      {showing && showing.runs.length > 0 && (
        <section aria-labelledby="accuracy-results" className="stand rounded-md bg-surface p-5 sm:p-6">
          <h2 id="accuracy-results" className="label-caps text-sm">
            {live ? 'Results so far' : 'The last scoring'}
          </h2>
          {!live && state.latest && (
            <p className="mt-1 text-sm text-slate-600">
              {new Date(state.latest.at).toLocaleString()}
              {before ? `. Changes are against the one before, on ${new Date(before.at).toLocaleString()}.` : '.'}
            </p>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-y-2 border-slate-400 text-left text-[15px]">
              <thead>
                <tr className="border-b border-slate-400 text-xs uppercase tracking-[0.08em] text-slate-600">
                  <th scope="col" className="py-2.5 pr-4 font-semibold">Guide</th>
                  {showing.runs.map((run) => (
                    <th key={run.label} scope="col" className="py-2.5 pr-4 font-semibold">{run.label === 'as set up' ? 'As set up' : run.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {names.map((name) => (
                  <tr key={name} className="border-b border-slate-200 align-top">
                    <th scope="row" className="max-w-[24ch] py-3 pr-4 font-semibold leading-snug text-slate-900">{name}</th>
                    {showing.runs.map((run) => {
                      const result = run.results.find((each) => each.name === name);
                      const earlier = before?.runs.find((each) => each.label === run.label)?.results.find((each) => each.name === name)?.score?.overall;
                      return (
                        <td key={run.label} className="py-3 pr-4 text-slate-800">
                          {result ? (
                            <>
                              {/* The score is what is looked for: large, and first. */}
                              <span className="text-2xl font-bold leading-none tabular-nums text-slate-900">{shown(result.score?.overall)}</span>
                              {!live && (
                                <span className="ml-1.5 inline-flex items-center gap-0.5 text-sm font-medium text-slate-700 tabular-nums">
                                  <Moved now={result.score?.overall} before={earlier} />
                                  {moved(result.score?.overall, earlier)}
                                </span>
                              )}
                              {result.problem && <span className="mt-1 block text-red-700">{result.problem}</span>}
                              {faults(result).map((fault) => (
                                <span key={fault} className="mt-0.5 block text-sm text-slate-700">{fault}</span>
                              ))}
                            </>
                          ) : (
                            <span className="text-slate-500">–</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50">
                  <th scope="row" className="py-3 pr-4 pl-2 font-semibold text-slate-900">Average</th>
                  {showing.runs.map((run) => (
                    <td key={run.label} className="py-3 pr-4 tabular-nums text-slate-900">
                      <span className="text-2xl font-bold leading-none">{shown(average(run))}</span>
                      {!live && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-sm font-medium text-slate-700">
                          <Moved now={average(run)} before={average(before?.runs.find((each) => each.label === run.label))} />
                          {moved(average(run), average(before?.runs.find((each) => each.label === run.label)))}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 max-w-[70ch] text-[13px] text-slate-600">
            Out of 100: paints 35, steps 35, the paints within steps 10, names 15, times 5. A point or two is within what one run varies by; look at what was missed.
          </p>
        </section>
      )}

      <Presence show={asking}>
        <ConfirmDialog
          title="Score the app now?"
          description={`This makes about ${requests} requests on your Gemini key, which is a paid one, and takes about as long as making ${ready * Math.max(1, chosen.length)} ${ready * Math.max(1, chosen.length) === 1 ? 'guide' : 'guides'}. Nothing in your library is changed.`}
          confirmLabel="Score them"
          cancelLabel="Not now"
          onConfirm={() => void score()}
          onCancel={() => setAsking(false)}
        />
      </Presence>
    </div>
  );
}
