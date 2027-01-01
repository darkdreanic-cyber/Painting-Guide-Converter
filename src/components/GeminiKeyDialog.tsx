import { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import {
  getServerKeys,
  getServerModels,
  getStoredBackupKey,
  getStoredGeminiKey,
  getStoredGeminiModel,
  getStoredModelPlan,
  getVideosAtATime,
  MOST_AT_A_TIME,
  saveBackupKey,
  saveGeminiSettings,
  saveModelPlan,
  saveServerKeys,
  saveVideosAtATime,
} from '../services/analysisMode';
import type { KeyShown, ServerKeys, ServerModels } from '../services/analysisMode';
import { GEMINI_LITE_MODEL } from '../services/geminiModels';
import { DEFAULT_GEMINI_MODEL, GEMINI_FALLBACK_MODEL } from '../services/guideExtraction';

/** Who stands in when nobody has chosen: the two lighter models, as the app has always had it. */
const USUAL_STAND_INS = [GEMINI_FALLBACK_MODEL, GEMINI_LITE_MODEL];
/** How many stand-ins can be put in order. */
const STAND_IN_PLACES = 3;
const NOBODY = '';
const sameList = (a: Array<string>, b: Array<string>) => a.length === b.length && a.every((each, i) => each === b[i]);
import { usePresenceOpen } from './Presence';
import { ComputerCheck } from './ComputerCheck';

/** What is said of a key the app on this computer holds: where it is from and how it ends, never the key. */
function describeKey(key: KeyShown | undefined, forgetting: boolean): string {
  if (!key) {return 'not known yet.';}
  if (forgetting) {return key.inSettingsFile ? 'the settings file’s, once this is saved.' : 'none, once this is saved.';}
  if (key.from === 'none') {return 'none.';}
  return `${key.from === 'typed' ? 'typed here' : 'from the settings file'}, ending …${key.ends}.`;
}

interface GeminiKeyDialogProps {
  /** The app on this computer holds the key (in its .env file): there is none to enter here, only models to choose. */
  usesServerKey?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function GeminiKeyDialog({ usesServerKey = false, onClose, onSaved }: GeminiKeyDialogProps) {
  const [apiKey, setApiKey] = useState(getStoredGeminiKey);
  const [model, setModel] = useState(getStoredGeminiModel);
  const [standIns, setStandIns] = useState<Array<string>>(() => getStoredModelPlan().standIns ?? USUAL_STAND_INS);
  const [secondLook, setSecondLook] = useState(() => getStoredModelPlan().secondLook ?? NOBODY);
  const [atATime, setAtATime] = useState(getVideosAtATime);
  /** The backup key: for the site, as kept in this browser; for the local app, one newly typed (what it holds is never sent here). */
  const [backupKey, setBackupKey] = useState(() => (usesServerKey ? '' : getStoredBackupKey()));
  /** The local app: a key typed to use in place of the settings file's. */
  const [otherMainKey, setOtherMainKey] = useState('');
  /** The local app: which keys it holds, and any to be forgotten when this is saved. */
  const [serverKeys, setServerKeys] = useState<ServerKeys | null>(null);
  const [forget, setForget] = useState<{ main: boolean; backup: boolean }>({ main: false, backup: false });
  const [keyProblem, setKeyProblem] = useState('');
  /** The models the key may call, once asked for. */
  const [listed, setListed] = useState<Array<{ id: string; name: string }>>([]);
  const [listProblem, setListProblem] = useState('');
  const [listing, setListing] = useState(false);
  /** What this computer's own settings say, for the local app. */
  const [server, setServer] = useState<ServerModels | null>(null);
  const open = usePresenceOpen();

  // The local app is asked at once: its list costs nothing and needs no key typed in.
  useEffect(() => {
    if (!usesServerKey) {return;}
    let wanted = true;
    void getServerKeys().then((keys) => {
      if (wanted) {setServerKeys(keys);}
    });
    void getServerModels().then((found) => {
      if (!wanted || !found) {return;}
      setServer(found);
      setListed(found.models);
      setListProblem(found.problem ?? '');
      // Nothing chosen on this device yet: show what .env gives, which is what is in use.
      const stored = getStoredModelPlan();
      if (!stored.writer) {setModel(found.using.writer);}
      if (!stored.standIns) {setStandIns(found.using.standIns);}
      if (!stored.secondLook) {setSecondLook(found.using.secondLook ?? NOBODY);}
    });
    return () => {
      wanted = false;
    };
  }, [usesServerKey]);

  const listForKey = async () => {
    setListing(true);
    setListProblem('');
    try {
      const { listModelsInBrowser } = await import('../services/browserAnalysis');
      setListed(await listModelsInBrowser(apiKey.trim()));
    } catch (error) {
      setListProblem(error instanceof Error ? error.message : 'The models could not be listed. Check the key and try again.');
    } finally {
      setListing(false);
    }
  };

  /** The choices for a model: the key's own list, with whatever is chosen now kept in it. */
  const choices = (chosen: string) => [
    ...listed,
    ...(chosen && !listed.some((each) => each.id === chosen) ? [{ id: chosen, name: chosen }] : []),
  ];
  const setStandIn = (place: number, id: string) =>
    setStandIns((was) => {
      const next = [...was];
      next[place] = id;
      // In order, without gaps or the same model twice.
      return next.filter((each, i) => each && next.indexOf(each) === i);
    });
  /** The local app's keys as changed here. Throws with the app's words when it will not take one. */
  const saveKeysOnThisComputer = async () => {
    const change: { main?: string | null; backup?: string | null } = {};
    if (otherMainKey.trim()) {change.main = otherMainKey.trim();}
    else if (forget.main) {change.main = null;}
    if (backupKey.trim()) {change.backup = backupKey.trim();}
    else if (forget.backup) {change.backup = null;}
    if (Object.keys(change).length > 0) {await saveServerKeys(change);}
  };
  const save = () => {
    const writer = model.trim() || DEFAULT_GEMINI_MODEL;
    if (!usesServerKey) {saveBackupKey(backupKey);}
    if (usesServerKey) {
      // Kept only where it differs from what this computer's own settings say.
      saveGeminiSettings(apiKey, server && writer === server.using.writer ? DEFAULT_GEMINI_MODEL : writer);
      saveModelPlan({
        standIns: server && sameList(standIns, server.using.standIns) ? undefined : standIns,
        secondLook: server && secondLook === (server.using.secondLook ?? NOBODY) ? undefined : secondLook || undefined,
      });
    } else {
      saveGeminiSettings(apiKey, writer);
      saveModelPlan({ standIns: sameList(standIns, USUAL_STAND_INS) ? undefined : standIns, secondLook: secondLook || undefined });
    }
    saveVideosAtATime(atATime);
  };

  useEffect(() => {
    if (!open) {return;}
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {onClose();}
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const inputClass =
    'mt-1.5 w-full min-h-11 px-3 py-2 text-base sm:text-sm font-mono text-slate-900 bg-surface border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-link/30 focus:border-link';

  return (
    <div
      className="fade-in-out scrim-blur fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-key-dialog-title"
    >
      <form
        className="dialog-panel stand max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-lg bg-surface p-6 md:max-w-3xl"
        onSubmit={(e) => {
          e.preventDefault();
          setKeyProblem('');
          void (usesServerKey ? saveKeysOnThisComputer() : Promise.resolve()).then(
            () => {
              save();
              onSaved();
              onClose();
            },
            (error: unknown) => setKeyProblem(error instanceof Error ? error.message : 'The key could not be saved on this computer. Try again.')
          );
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 p-2 rounded-md shrink-0 bg-blue-50 text-link">
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="gemini-key-dialog-title"
                className="text-base font-semibold text-slate-900"
              >
                {usesServerKey ? 'Gemini models' : 'Gemini API key'}
              </h2>
              {usesServerKey ? (
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  The key is in the .env file on this computer. Which models do the work is chosen here, and kept in this browser.
                </p>
              ) : (
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  Videos are analysed by Gemini directly from your browser. The key
                  is stored only in this browser and sent only to Google.{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-link hover:underline"
                  >
                    Get a key
                  </a>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gemini API key dialog"
            className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!usesServerKey && (
          <label className="mt-5 block text-xs font-semibold text-slate-700">
            API key
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste the key"
              className={inputClass}
            />
          </label>
        )}

        <fieldset className="mt-5" data-gemini-keys>
          <legend className="text-sm font-semibold text-slate-900">Keys</legend>
          <p className="mt-1.5 text-xs text-slate-600">
            The backup key takes over by itself when the main key is refused or reaches its limit. On a paid key every request costs money, whichever key makes it.
            {usesServerKey ? ' A key typed here is kept on this computer, in the app’s folder, and is sent only to Google.' : ' Both are stored only in this browser and sent only to Google.'}
          </p>
          {usesServerKey && (
            <div className="mt-3">
              <p className="text-xs text-slate-800" data-main-key>Main key: {describeKey(serverKeys?.main, forget.main)}</p>
              <label className="mt-2 block text-xs font-semibold text-slate-700">
                Use a different main key
                <input type="password" value={otherMainKey} onChange={(e) => setOtherMainKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste the key" className={inputClass} />
              </label>
              {serverKeys?.main.from === 'typed' && !forget.main && (
                <button type="button" onClick={() => setForget((was) => ({ ...was, main: true }))} className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-link hover:underline">
                  Forget this key and use the settings file’s again
                </button>
              )}
            </div>
          )}
          <div className="mt-3">
            {usesServerKey && <p className="text-xs text-slate-800" data-backup-key>Backup key: {describeKey(serverKeys?.backup, forget.backup)}</p>}
            <label className="mt-2 block text-xs font-semibold text-slate-700">
              {usesServerKey ? 'Use this backup key' : 'Backup API key (optional)'}
              <input type="password" value={backupKey} onChange={(e) => setBackupKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste the key" className={inputClass} />
            </label>
            {usesServerKey && serverKeys?.backup.from === 'typed' && !forget.backup && (
              <button type="button" onClick={() => setForget((was) => ({ ...was, backup: true }))} className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-link hover:underline">
                {serverKeys.backup.inSettingsFile ? 'Forget this key and use the settings file’s again' : 'Forget this key'}
              </button>
            )}
          </div>
          {keyProblem && <p className="mt-2 text-xs text-red-700" role="alert">{keyProblem}</p>}
        </fieldset>

        {usesServerKey && <ComputerCheck />}

        <fieldset className="mt-5 md:grid md:grid-cols-2 md:items-start md:gap-x-8" data-model-plan>
          <legend className="text-sm font-semibold text-slate-900">Which model does what</legend>
          {!usesServerKey && (
            <p className="mt-1.5 text-xs text-slate-600 md:col-span-2">
              <button
                type="button"
                disabled={!apiKey.trim() || listing}
                onClick={() => void listForKey()}
                className="inline-flex min-h-11 items-center font-medium text-link hover:underline disabled:text-slate-400 disabled:no-underline"
              >
                {listing ? 'Asking Gemini...' : 'List the models this key can use'}
              </button>
            </p>
          )}
          {listProblem && <p className="mt-1.5 text-xs text-red-700 md:col-span-2" role="alert">{listProblem}</p>}
          {server && (
            <p className="mt-1.5 text-xs text-slate-600 md:col-span-2" data-env-says>
              The app’s settings file (.env) starts with: {server.using.writer} writes the guide
              {server.using.standIns.length > 0 ? `, ${server.using.standIns.join(' then ')} ${server.using.standIns.length === 1 ? 'takes' : 'take'} over` : ', no model takes over'}
              {`, ${server.using.secondLook ?? server.using.writer} makes the second look`}. Anything chosen here is used in its place, in this browser only.
            </p>
          )}

          <label className="mt-4 block text-xs font-semibold text-slate-700">
            Writes the guide
            {listed.length > 0 ? (
              <select value={model} onChange={(e) => setModel(e.target.value)} className={inputClass}>
                {choices(model).map((each) => (
                  <option key={each.id} value={each.id}>{each.name === each.id ? each.id : `${each.name} (${each.id})`}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                spellCheck={false}
                placeholder={DEFAULT_GEMINI_MODEL}
                className={inputClass}
              />
            )}
          </label>

          <div className="mt-4 text-xs font-semibold text-slate-700 md:col-start-2 md:row-span-2">
            Takes over if it cannot answer
            {Array.from({ length: Math.min(STAND_IN_PLACES, standIns.length + 1) }, (_, place) => (
              <label key={place} className="mt-1.5 flex items-center gap-2 font-normal">
                <span className="w-10 shrink-0 text-slate-600">{place === 0 ? 'First' : 'Then'}</span>
                {listed.length > 0 ? (
                  <select
                    aria-label={`Takes over, ${place === 0 ? 'first' : `place ${place + 1}`}`}
                    value={standIns[place] ?? NOBODY}
                    onChange={(e) => setStandIn(place, e.target.value)}
                    className={inputClass}
                  >
                    <option value={NOBODY}>No model</option>
                    {choices(standIns[place] ?? NOBODY).map((each) => (
                      <option key={each.id} value={each.id}>{each.name === each.id ? each.id : `${each.name} (${each.id})`}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    aria-label={`Takes over, ${place === 0 ? 'first' : `place ${place + 1}`}`}
                    value={standIns[place] ?? ''}
                    onChange={(e) => setStandIn(place, e.target.value.trim())}
                    spellCheck={false}
                    placeholder="No model"
                    className={inputClass}
                  />
                )}
              </label>
            ))}
            <p className="mt-1.5 font-normal text-slate-600">In this order. Leave empty and a video waits for the first model instead.</p>
          </div>

          <label className="mt-4 block text-xs font-semibold text-slate-700 md:col-start-1">
            Makes the second look
            {listed.length > 0 ? (
              <select value={secondLook} onChange={(e) => setSecondLook(e.target.value)} className={inputClass}>
                <option value={NOBODY}>The same model</option>
                {choices(secondLook).map((each) => (
                  <option key={each.id} value={each.id}>{each.name === each.id ? each.id : `${each.name} (${each.id})`}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={secondLook}
                onChange={(e) => setSecondLook(e.target.value.trim())}
                spellCheck={false}
                placeholder="The same model"
                className={inputClass}
              />
            )}
            <span className="mt-1.5 block font-normal text-slate-600">
              Each video is read twice, once to write the guide and once for the second look, so each is two requests on your key. A lighter model for the second look is what makes a guide cost less.
            </span>
          </label>

          <p className="mt-3 text-xs text-slate-600 md:col-span-2">
            Gemini does not tell the app what each model costs or how much of it this key may use.{' '}
            <a
              href="https://aistudio.google.com/rate-limit"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-link hover:underline"
            >
              See the limits for your key
            </a>
            .
          </p>
        </fieldset>

        {usesServerKey && (
          <label className="mt-5 block text-xs font-semibold text-slate-700">
            Videos at a time
            <select value={atATime} onChange={(e) => setAtATime(Number(e.target.value))} className={inputClass}>
              {Array.from({ length: MOST_AT_A_TIME }, (_, i) => i + 1).map((count) => (
                <option key={count} value={count}>{count}</option>
              ))}
            </select>
            <span className="mt-1.5 block font-normal text-slate-600">
              More at once is quicker only if this computer keeps up: each video is compressed and photographed here. If Gemini slows the key down, the app drops to one by itself.
            </span>
          </label>
        )}

        {/* Always in reach: the foot of the dialog stays put while a long form scrolls above it. */}
        <div className="sticky -bottom-6 -mx-6 -mb-6 mt-6 flex items-center justify-end gap-3 border-t border-slate-200 bg-surface px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 text-sm font-medium text-slate-800 bg-surface border border-slate-300 rounded-md hover:bg-slate-50 press focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-block min-h-11 px-5 text-sm font-semibold text-on-accent rounded-md bg-accent hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
