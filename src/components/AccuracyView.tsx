// Accuracy: how well the app makes guides, measured against guides the owner has put
// right (answer keys). Local app only: the scoring is done on this computer, from the
// videos themselves. Each part is a leaf; the results are a ledger, with the score in the
// margin where it is read at a glance.
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, Equal, Loader2 } from 'lucide-react';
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
    steps: { missed: Array<string>; merged?: Array<string>; repeated: number };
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
  keys: Array<{ name: string; title?: string; video: string; found: boolean }>;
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
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Up 4 since last time.", or nothing when there is no last time to go by. */
function sinceLast(now: number | null | undefined, before: number | null | undefined): string {
  if (now === null || now === undefined || before === null || before === undefined) {return '';}
  const by = Math.round(now) - Math.round(before);
  return by === 0 ? 'The same as last time.' : `${by > 0 ? 'Up' : 'Down'} ${Math.abs(by)} since last time.`;
}

/** "86 out of 100. 2 steps missing, 1 merged, 1 paint missing.", or why there is no score. */
function verdict(result: CaseResult): string {
  if (!result.score) {return result.problem ?? 'No guide was made.';}
  const { paints, steps } = result.score;
  const merged = steps.merged?.length ?? 0;
  const missing = steps.missed.length - merged;
  const found = [
    missing > 0 ? `${count(missing, 'step')} missing` : '',
    merged > 0 ? `${merged} merged` : '',
    paints.missed.length > 0 ? `${count(paints.missed.length, 'paint')} missing` : '',
  ].filter(Boolean);
  const wrong = missing + merged === 0 && found.length === 0 ? 'No steps missing or merged.' : `${found.join(', ')}.`;
  // With steps all there but a paint missed, both are worth saying.
  const said = missing + merged === 0 && found.length > 0 ? `No steps missing or merged; ${found.join(', ')}.` : wrong;
  return `${Math.round(result.score.overall)} out of 100. ${said}`;
}

/** Which steps and paints, and which names, for whoever wants to go and look. */
function details(result: CaseResult): Array<string> {
  if (!result.score) {return [];}
  const { paints, steps, names } = result.score;
  const merged = steps.merged ?? [];
  const missing = steps.missed.filter((title) => !merged.includes(title));
  const wrong = (['model', 'faction', 'instructor'] as const).filter((name) => !names[name]);
  return [
    missing.length > 0 ? `Steps missing: ${missing.join('; ')}` : '',
    merged.length > 0 ? `Steps merged into another: ${merged.join('; ')}` : '',
    steps.repeated > 0 ? `${count(steps.repeated, 'step')} told twice` : '',
    paints.missed.length > 0 ? `Paints missing: ${paints.missed.join(', ')}` : '',
    paints.extra.length > 0 ? `Paints that should not be there: ${paints.extra.join(', ')}` : '',
    wrong.length > 0 ? `Names wrong: ${wrong.join(', ')}` : '',
  ].filter(Boolean);
}

/**
 * The change since the last scoring: an arrow drawn from the two numbers, then the words.
 * The arrow is what is seen at a glance, and it does not lean on colour.
 */
function Since({ now, before }: { now: number | null | undefined; before: number | null | undefined }) {
  const said = sinceLast(now, before);
  if (!said || now === null || now === undefined || before === null || before === undefined) {return null;}
  const by = Math.round(now) - Math.round(before);
  const Arrow = by > 0 ? ArrowUp : by < 0 ? ArrowDown : Equal;
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap font-medium text-slate-800">
      <Arrow className="size-3.5 shrink-0 self-center" strokeWidth={2.5} aria-hidden="true" />
      {said}
    </span>
  );
}

/** The score in the ledger's margin: the number large, "out of 100." small beneath it. */
function Score({ overall }: { overall: number }) {
  return (
    <span className="col-start-1 row-span-3 row-start-1 text-right leading-none text-slate-700">
      <span className="block text-[1.75rem] font-bold tabular-nums text-slate-950">{Math.round(overall)}</span>
      <span className="mt-1 block text-xs"> out of 100.</span>
    </span>
  );
}

const leaf = 'stand rounded-md bg-surface p-5 sm:p-6';
const heading = 'label-caps text-xs';
const ledgerRow = 'grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-5 py-3.5';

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
      setProblem('The answer keys could not be read. Check that the app is still running on this computer.');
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
  /** How many guides a scoring makes again: each one found, with each model. */
  const toMake = ready * Math.max(1, chosen.length);
  const requests = toMake * 2;
  const titleOf = (name: string) => state?.keys.find((key) => key.name === name)?.title ?? name;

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
        throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The scoring could not be started. Try again.');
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
        } else if (said.name && said.working) {
          const { name } = said;
          setLive((was) => {
            const done = (was?.runs ?? []).reduce((sum, run) => sum + run.results.length, 0);
            return { runs: was?.runs ?? [], working: `Scoring ${done + 1} of ${toMake}: ${titleOf(name)}...` };
          });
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
    return <p className="py-10 text-sm text-slate-700" role="status">{problem || 'Looking for answer keys...'}</p>;
  }

  const showing = live ? { at: '', runs: live.runs } : state.latest;
  const before = state.previous;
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
    <div className="rise-each mx-auto max-w-4xl space-y-5" data-accuracy>
      <header>
        <h1 className="sr-only">Accuracy</h1>
        <p className="max-w-[70ch] text-[15px] leading-relaxed text-slate-800">
          How closely the app’s guides match the ones you have checked. Each answer key is a guide you put right by
          hand; scoring makes its video into a guide again and compares the two.
        </p>
      </header>

      <section aria-labelledby="accuracy-keys" className={leaf}>
        <h2 id="accuracy-keys" className={heading}>Answer keys</h2>
        {state.keys.length === 0 ? (
          <p className="mt-3 max-w-[70ch] text-[15px] leading-relaxed text-slate-800">
            No answer keys yet. Open a guide you have checked, and choose More, then Save as answer key. Three to five
            from different kinds of video is plenty.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-300 text-[15px]">
            {state.keys.map((key) => (
              <li key={key.name} className="py-2.5">
                <span className="font-medium text-slate-950">{key.title ?? key.name}</span>
                {!key.found && (
                  <span className="mt-1 flex items-start gap-1.5 text-sm text-red-800">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{key.video} was not found. Say where your videos are, below.</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="accuracy-videos" className={leaf}>
        <h2 id="accuracy-videos" className={heading}>Where your videos are</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-64 text-sm font-medium text-slate-800">
            Folder your videos are in
            <input type="text" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="D:\Painting videos" spellCheck={false} className={`${textInput} mt-1.5`} />
          </label>
          <button type="button" onClick={() => void saveFolder()} disabled={!folder.trim() || folder === state.videosFolder} className={secondaryButton}>
            Use this folder
          </button>
        </div>
      </section>

      <section aria-labelledby="accuracy-score" className={leaf}>
        <h2 id="accuracy-score" className={heading}>Score the app</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {select(model, setModel, 'Model to score', 'As the app is set up')}
          {select(compareWith, setCompareWith, 'Compare with', 'No other model')}
        </div>
        <button type="button" onClick={() => setAsking(true)} disabled={ready === 0 || live !== null || state.scoring} className={`${primaryButton} mt-5`}>
          Score the app
        </button>
        {live && (
          <p className="mt-4 flex items-center gap-2 text-[15px] text-slate-800" role="status">
            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            {live.working}
          </p>
        )}
        {problem && (
          <p className="mt-4 flex items-start gap-1.5 text-[15px] text-red-800" role="alert">
            <AlertCircle className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{problem}</span>
          </p>
        )}
      </section>

      {showing && showing.runs.length > 0 && (
        <section aria-labelledby="accuracy-results" className={leaf} data-accuracy-results>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="accuracy-results" className={heading}>
              {live ? 'Results so far' : 'The last scoring'}
            </h2>
            {!live && state.latest && <p className="text-sm text-slate-700">{new Date(state.latest.at).toLocaleString()}</p>}
          </div>
          {showing.runs.map((run) => {
            const earlier = before?.runs.find((each) => each.label === run.label);
            return (
              <div key={run.label} className="mt-4 first-of-type:mt-2" data-model={run.label}>
                {showing.runs.length > 1 && (
                  <h3 className="border-b border-slate-400 pb-1.5 text-base font-semibold text-slate-950">{run.label === 'as set up' ? 'As the app is set up' : run.label}</h3>
                )}
                <ul className="divide-y divide-slate-300 text-[15px] leading-relaxed">
                  {run.results.map((result) => {
                    const said = verdict(result);
                    // "86 out of 100." goes in the margin; what was found stays in the line.
                    const found = result.score ? said.slice(said.indexOf('. ') + 2) : said;
                    return (
                      <li key={result.name} className={`${ledgerRow} text-slate-800`}>
                        <span className="col-start-2 font-semibold text-slate-950">
                          {titleOf(result.name)}
                          <span className="sr-only">: </span>
                        </span>
                        {result.score ? (
                          <Score overall={result.score.overall} />
                        ) : (
                          <AlertCircle className="col-start-1 row-start-1 mt-1 size-5 justify-self-end text-red-800" aria-hidden="true" />
                        )}
                        <span className="col-start-2">
                          <span className={result.score ? '' : 'text-red-800'}> {found}</span>{' '}
                          {!live && (
                            <Since now={result.score?.overall} before={earlier?.results.find((each) => each.name === result.name)?.score?.overall} />
                          )}
                        </span>
                        {details(result).length > 0 && (
                          <span className="col-start-2 mt-1 block text-sm text-slate-700">
                            {details(result).map((line) => (
                              <span key={line} className="block">{line}</span>
                            ))}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {average(run) !== null && (
                  <p className={`${ledgerRow} items-center border-t-[3px] border-double border-slate-500 text-[15px] text-slate-800`}>
                    <span className="col-start-2 row-start-1 font-semibold text-slate-950">
                      Average<span className="sr-only">: </span>
                    </span>
                    <Score overall={average(run) ?? 0} />
                    {!live && (
                      <span className="col-start-2">
                        {' '}
                        <Since now={average(run)} before={average(earlier)} />
                      </span>
                    )}
                  </p>
                )}
              </div>
            );
          })}
          {showing.runs.length > 1 && (
            <p className="mt-3 max-w-[70ch] border-t border-slate-300 pt-3 text-sm text-slate-700">
              A point or two between models is no more than one run varies by, so read the missing steps and paints before choosing.
            </p>
          )}
          <p className="mt-3 max-w-[70ch] text-[13px] text-slate-600" data-accuracy-caveat>
            A step shown as missing may in fact have been merged where the scorer cannot tell: two steps of the same paint made into one, or a step with no paint. A step shown as merged always was.
          </p>
        </section>
      )}

      <Presence show={asking}>
        <ConfirmDialog
          title="Score the app?"
          description={`This makes about ${count(requests, 'request')} on your Gemini key. The key is a paid one, so they cost money. It takes about as long as making ${count(toMake, 'guide')}, and nothing in your library is changed.`}
          confirmLabel="Start"
          cancelLabel="Not now"
          onConfirm={() => void score()}
          onCancel={() => setAsking(false)}
        />
      </Presence>
    </div>
  );
}
