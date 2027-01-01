import { useState } from 'react';

interface Check {
  name: string;
  forWhat: string;
  ok: boolean;
  found: string;
  toGet?: string;
}
interface KeyCheck {
  key: 'main' | 'backup';
  ends: string;
  accepted: boolean;
  said: string;
}

const plainButton =
  'inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60';

/**
 * "Check this computer", in the local app: whether ffmpeg, Whisper and the local model
 * are here and working, and, when asked, whether Gemini takes each key right now.
 */
export function ComputerCheck() {
  const [checks, setChecks] = useState<Array<Check> | null>(null);
  const [keys, setKeys] = useState<Array<KeyCheck> | null>(null);
  const [busy, setBusy] = useState<'computer' | 'keys' | null>(null);
  const [problem, setProblem] = useState('');

  const ask = async (what: 'computer' | 'keys') => {
    setBusy(what);
    setProblem('');
    try {
      const res = await fetch(what === 'computer' ? '/api/check-computer' : '/api/check-keys', { method: what === 'computer' ? 'GET' : 'POST' });
      const data = (await res.json()) as { checks?: Array<Check>; keys?: Array<KeyCheck>; error?: string };
      if (!res.ok) {throw new Error(data.error ?? 'The check could not be made. Make sure the app is still running on this computer, then try again.');}
      if (data.checks) {setChecks(data.checks);}
      if (data.keys) {setKeys(data.keys);}
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The check could not be made. Make sure the app is still running on this computer, then try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <fieldset className="mt-5" data-computer-check>
      <legend className="text-sm font-semibold text-slate-900">This computer</legend>
      <p className="mt-1.5 text-xs text-slate-600">
        Two checks for when something has gone wrong. Check this computer tries, once each, the programs the app leans on, and costs nothing.
        Check the keys makes one small request on each key; a paid key is charged for that request.
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        <button type="button" disabled={busy !== null} onClick={() => void ask('computer')} className={plainButton}>
          {busy === 'computer' ? 'Checking...' : 'Check this computer'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void ask('keys')} className={plainButton}>
          {busy === 'keys' ? 'Asking Gemini...' : 'Check the keys'}
        </button>
      </div>
      {problem && <p role="alert" className="mt-2 text-xs text-red-700">{problem}</p>}
      {checks && (
        <ul className="mt-3 divide-y divide-slate-200 text-sm" aria-label="What was found on this computer">
          {checks.map((check) => (
            <li key={check.name} className="py-2" data-check={check.name} data-ok={check.ok}>
              <p className="font-medium text-slate-900">
                {check.name}: <span className={check.ok ? 'text-emerald-800' : 'text-red-700'}>{check.ok ? 'working' : 'not working'}</span>
              </p>
              <p className="text-slate-800">{check.found}</p>
              <p className="text-xs text-slate-600">{check.forWhat}</p>
              {!check.ok && check.toGet && <p className="mt-0.5 text-xs text-slate-800">{check.toGet}</p>}
            </li>
          ))}
        </ul>
      )}
      {keys && (
        <ul className="mt-3 divide-y divide-slate-200 text-sm" aria-label="What Gemini said of each key">
          {keys.length === 0 && <li className="py-2 text-slate-800">There is no Gemini key to check. Add one under Keys, above.</li>}
          {keys.map((key) => (
            <li key={key.key} className="py-2" data-key-check={key.key} data-ok={key.accepted}>
              <p className="font-medium text-slate-900">
                {key.key === 'main' ? 'Main key' : 'Backup key'}, ending …{key.ends}:{' '}
                <span className={key.accepted ? 'text-emerald-800' : 'text-red-700'}>{key.accepted ? 'accepted' : 'refused'}</span>
              </p>
              <p className="text-slate-800">{key.accepted ? key.said : `Gemini said: “${key.said}” If the key itself is wrong, change it under Keys, above. A limit or a matter of payment is put right in Google AI Studio.`}</p>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
