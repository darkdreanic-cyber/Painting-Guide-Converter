// Lightweight settings + server detection. Kept separate from browserAnalysis.ts
// so the Gemini SDK is only downloaded when a video is actually analysed in the browser.
import { DEFAULT_GEMINI_MODEL } from './guideExtraction';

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

