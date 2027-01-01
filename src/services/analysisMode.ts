// Lightweight settings + server detection. Kept separate from browserAnalysis.ts
// so the Gemini SDK is only downloaded when a video is actually analysed in the browser.
import { DEFAULT_GEMINI_MODEL } from './guideExtraction';
import { isModelId, modelList } from './geminiModels';

const GEMINI_KEY_STORAGE = 'brushwork_codex_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'brushwork_codex_gemini_model';

export class GeminiKeyMissingError extends Error {
  constructor(
    message = 'Add your Gemini API key (sidebar → Gemini API key) before extracting a guide.'
  ) {
    super(message);
    this.name = 'GeminiKeyMissingError';
  }
}

export function getStoredGeminiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

const GEMINI_BACKUP_KEY_STORAGE = 'brushwork_codex_gemini_backup_api_key';

/** The backup key kept in this browser, for the site: it takes over when the main key is refused. Empty when there is none. */
export function getStoredBackupKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_BACKUP_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveBackupKey(apiKey: string): void {
  const key = apiKey.trim();
  if (key) {window.localStorage.setItem(GEMINI_BACKUP_KEY_STORAGE, key);}
  else {window.localStorage.removeItem(GEMINI_BACKUP_KEY_STORAGE);}
}

/** What the app on this computer will say of a key it holds: never the key. */
export interface KeyShown {
  from: 'typed' | 'settings file' | 'none';
  /** Its last four characters. */
  ends: string;
  inSettingsFile: boolean;
}
export interface ServerKeys {
  main: KeyShown;
  backup: KeyShown;
}

/** Asks the app on this computer which keys it holds. Null when it cannot be asked. */
export async function getServerKeys(): Promise<ServerKeys | null> {
  try {
    const res = await fetch('/api/gemini-keys');
    return res.ok ? ((await res.json()) as ServerKeys) : null;
  } catch {
    return null;
  }
}

/**
 * Gives the app on this computer a key to use, or with null has it forget one, so the
 * settings file's is used again. The key goes to this computer only. Throws with the
 * app's own words when it will not take it.
 */
export async function saveServerKeys(change: { main?: string | null; backup?: string | null }): Promise<ServerKeys> {
  const res = await fetch('/api/gemini-keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) });
  const data = (await res.json().catch(() => null)) as (ServerKeys & { error?: string }) | null;
  if (!res.ok || !data) {throw new Error(data?.error ?? 'The key could not be saved on this computer.');}
  return data;
}

export function getStoredGeminiModel(): string {
  try {
    return window.localStorage.getItem(GEMINI_MODEL_STORAGE) || DEFAULT_GEMINI_MODEL;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveGeminiSettings(apiKey: string, model: string): void {
  const key = apiKey.trim();
  const mdl = model.trim();
  if (key) {window.localStorage.setItem(GEMINI_KEY_STORAGE, key);}
  else {window.localStorage.removeItem(GEMINI_KEY_STORAGE);}
  if (mdl && mdl !== DEFAULT_GEMINI_MODEL) {
    window.localStorage.setItem(GEMINI_MODEL_STORAGE, mdl);
  } else {
    window.localStorage.removeItem(GEMINI_MODEL_STORAGE);
  }
}

const STAND_INS_STORAGE = 'brushwork_codex_gemini_stand_ins';
const SECOND_LOOK_STORAGE = 'brushwork_codex_gemini_second_look';

/** Which models do what, as chosen on this device. Anything not chosen is left out, and is then as the app has always done it. */
export interface StoredModelPlan {
  /** Writes the guide. Left out while it is the app's usual model. */
  writer?: string;
  /** Stand in, in this order, when the writer cannot answer. */
  standIns?: Array<string>;
  /** Makes the second look for missed or merged steps. */
  secondLook?: string;
}

/** The model plan kept on this device. */
export function getStoredModelPlan(): StoredModelPlan {
  try {
    const writer = window.localStorage.getItem(GEMINI_MODEL_STORAGE) ?? '';
    const standIns = window.localStorage.getItem(STAND_INS_STORAGE);
    const secondLook = window.localStorage.getItem(SECOND_LOOK_STORAGE) ?? '';
    return {
      writer: isModelId(writer) ? writer : undefined,
      standIns: standIns === null ? undefined : modelList(standIns),
      secondLook: isModelId(secondLook) ? secondLook : undefined,
    };
  } catch {
    return {};
  }
}

/** Keeps who stands in and who makes the second look. Undefined puts either back to the app's usual way. */
export function saveModelPlan(plan: Pick<StoredModelPlan, 'standIns' | 'secondLook'>): void {
  try {
    if (plan.standIns === undefined) {window.localStorage.removeItem(STAND_INS_STORAGE);}
    else {window.localStorage.setItem(STAND_INS_STORAGE, plan.standIns.join(','));}
    if (plan.secondLook) {window.localStorage.setItem(SECOND_LOOK_STORAGE, plan.secondLook);}
    else {window.localStorage.removeItem(SECOND_LOOK_STORAGE);}
  } catch {
    // Private browsing: the choice lasts for this visit only where it can.
  }
}

/** Until when Gemini is given up on (epoch ms), after it went on refusing through every hold. */
let givenUpUntil = 0;
/** How long videos go to the model on this computer before Gemini is tried again. */
export const GIVEN_UP_FOR_MS = 60 * 60_000;

/** Gemini has gone on refusing: for a while, the app on this computer is asked to use its own model. */
export function giveGeminiUp(now = Date.now()): void {
  givenUpUntil = now + GIVEN_UP_FOR_MS;
}
/** Asked to try Gemini by hand, or it answered: it is no longer given up on. */
export function tryGeminiAgain(): void {
  givenUpUntil = 0;
}
export const isGeminiGivenUp = (now = Date.now()): boolean => now < givenUpUntil;

/** The plan as headers for the app on this computer, which otherwise goes by its own settings. */
export function modelPlanHeaders(plan: StoredModelPlan = getStoredModelPlan()): { [header: string]: string } {
  return {
    ...(isGeminiGivenUp() ? { 'X-Gemini-Given-Up': '1' } : null),
    ...(plan.writer ? { 'X-Gemini-Model': plan.writer } : null),
    ...(plan.standIns ? { 'X-Gemini-Stand-Ins': plan.standIns.join(',') } : null),
    ...(plan.secondLook ? { 'X-Second-Look-Model': plan.secondLook } : null),
  };
}

const AT_A_TIME_STORAGE = 'brushwork_codex_videos_at_a_time';
/** How many videos the app on this computer works on at once unless told otherwise, and the most it may be told. */
export const USUAL_AT_A_TIME = 2;
export const MOST_AT_A_TIME = 4;

/** How many videos are worked on at once, as chosen on this device: one to four, two when nothing is chosen. */
export function getVideosAtATime(): number {
  try {
    const chosen = Number(window.localStorage.getItem(AT_A_TIME_STORAGE));
    return Number.isInteger(chosen) && chosen >= 1 && chosen <= MOST_AT_A_TIME ? chosen : USUAL_AT_A_TIME;
  } catch {
    return USUAL_AT_A_TIME;
  }
}

export function saveVideosAtATime(count: number): void {
  try {
    if (count === USUAL_AT_A_TIME) {window.localStorage.removeItem(AT_A_TIME_STORAGE);}
    else {window.localStorage.setItem(AT_A_TIME_STORAGE, String(Math.min(MOST_AT_A_TIME, Math.max(1, Math.round(count)))));}
  } catch {
    // Private browsing: it stays at the usual number.
  }
}

/** What the app on this computer says of the models its key may call, and which it is set to use. */
export interface ServerModels {
  models: Array<{ id: string; name: string }>;
  using: { writer: string; standIns: Array<string>; secondLook: string | null };
  /** Why the list could not be had, in words. */
  problem?: string;
}

/** Asks the app on this computer which models its key may call. Null when it cannot be asked. */
export async function getServerModels(): Promise<ServerModels | null> {
  try {
    const res = await fetch('/api/gemini-models');
    return res.ok ? ((await res.json()) as ServerModels) : null;
  } catch {
    return null;
  }
}

export interface ServerInfo {
  /** The Express backend (which holds its own Gemini key) is reachable. */
  available: boolean;
  /** It is the local app running on this computer (bun run app). */
  local: boolean;
  /** The model on this computer that reads videos when Gemini cannot be used today, if one is set up. */
  localModel: LocalModelInfo | null;
  /** Spoken commands can be heard on this computer (Whisper is installed). */
  hearsCommands: boolean;
}

export interface LocalModelInfo {
  name: string;
  /** A speech-to-text tool is installed, so it gets a transcript as well as pictures. */
  hearsSpeech: boolean;
}

interface HealthReply {
  ok?: boolean;
  local?: boolean;
  localModel?: { name?: unknown; hearsSpeech?: unknown } | null;
  hearsCommands?: boolean;
}

let serverProbe: Promise<ServerInfo> | null = null;

export function getServerInfo(): Promise<ServerInfo> {
  if (!serverProbe) {
    serverProbe = fetch('/api/health')
      .then(async (res) => {
        const data = res.ok
          ? ((await res.json().catch(() => null)) as HealthReply | null)
          : null;
        const available = data?.ok === true;
        const model = available ? data.localModel : null;
        return {
          available,
          local: available && data.local === true,
          localModel:
            typeof model?.name === 'string' && model.name
              ? { name: model.name, hearsSpeech: model.hearsSpeech === true }
              : null,
          hearsCommands: available && data.hearsCommands === true,
        };
      })
      .catch(() => ({ available: false, local: false, localModel: null, hearsCommands: false }));
  }
  return serverProbe;
}

export function hasAnalysisServer(): Promise<boolean> {
  return getServerInfo().then((info) => info.available);
}

