// Talks to Ollama, a program that runs AI models on this computer. Used when Gemini's
// daily allowance is spent, so guides can still be made - more slowly and less well.
import http from 'node:http';
import https from 'node:https';

/** Where Ollama listens. OLLAMA_HOST is Ollama's own setting, and may lack a scheme. */
export function ollamaUrl(host = process.env.OLLAMA_HOST): string {
  const raw = (host || '').trim() || '127.0.0.1:11434';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  // 0.0.0.0 is an address to listen on, not one to call.
  return withScheme.replace('://0.0.0.0', '://127.0.0.1').replace(/\/+$/, '');
}

export interface LocalModel {
  name: string;
  /**
   * The model thinks before answering. That is asked to be turned off, but some models
   * think regardless and, held to a fixed answer format, never stop: so models that do
   * not think are chosen first, and one that keeps thinking is cut off.
   */
  thinks: boolean;
  /** Its size on disk, which decides how much video it is safely given at once. */
  sizeBytes?: number;
}

/**
 * How much the model is asked to hold in mind, in tokens, when LOCAL_MODEL_CONTEXT does
 * not say. Memory for this comes on top of the model itself, so a larger model gets
 * less: the aim is to stay on the graphics card, where it is many times faster.
 */
export function defaultContextFor(model: LocalModel): number {
  const gb = (model.sizeBytes ?? Infinity) / 1024 ** 3;
  return gb <= 9 ? 65_536 : gb <= 17 ? 32_768 : 16_384;
}

/** A model that reads images, answers directly, and fits most graphics cards. */
export const SUGGESTED_MODEL = 'qwen3-vl:8b-instruct';

export interface LocalModelStatus {
  model: LocalModel | null;
  /**
   * A second model, for judging and cropping photos, when the main one cannot say where
   * things are in a picture and one that can is installed.
   */
  photoModel?: LocalModel;
  /** Why there is none, in words for the user. */
  problem?: string;
}

/**
 * Whether the model was trained to give the position of things in a picture. Others
 * will still write down a box when asked, and it is usually wrong: cropping to it cuts
 * the miniature in half.
 */
export function canPoint(model: Pick<LocalModel, 'name'>): boolean {
  // Only Qwen's vision models: the app knows how they write a box (localExtraction's boxFromLocal).
  // Others taught to point each write one their own way, which it has not been taught to read.
  return /qwen[\d.]*-?vl/i.test(model.name);
}

interface JsonReply {
  status: number;
  body: unknown;
}

/** One JSON request to Ollama. Uses node:http so a slow answer is not cut off by fetch's timeouts. */
function request(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
    /** Called for each line of a streamed (newline-delimited JSON) answer. */
    onLine?: (line: unknown) => void;
  } = {}
): Promise<JsonReply> {
  const { method = 'GET', body, signal, timeoutMs, onLine } = options;
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = (target.protocol === 'https:' ? https : http).request(
      target,
      {
        method,
        signal,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': payload.length }
          : undefined,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        let text = '';
        let pending = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (!onLine || status >= 400) {
            text += chunk;
            return;
          }
          pending += chunk;
          const lines = pending.split('\n');
          pending = lines.pop() ?? '';
          for (const line of lines) {
            if (line.trim()) {onLine(JSON.parse(line));}
          }
        });
        res.on('error', reject);
        res.on('end', () => {
          try {
            if (onLine && status < 400) {
              if (pending.trim()) {onLine(JSON.parse(pending));}
              resolve({ status, body: null });
            } else {
              resolve({ status, body: text ? JSON.parse(text) : null });
            }
          } catch {
            resolve({ status, body: text });
          }
        });
      }
    );
    if (timeoutMs) {
      req.setTimeout(timeoutMs, () => req.destroy(new Error('Ollama did not answer in time. Check that it is running.')));
    }
    req.on('error', reject);
    req.end(payload ?? undefined);
  });
}

/** Ollama's own explanation of a refused request, when it gave one. */
function ollamaError(reply: JsonReply): string {
  const message = (reply.body as { error?: unknown } | null)?.error;
  return typeof message === 'string' && message ? message : `HTTP ${reply.status}`;
}

interface InstalledModel {
  name: string;
  size: number;
}

/** A model larger than this on disk is unlikely to fit a graphics card together with a long video. */
const COMFORTABLE_BYTES = 16 * 1024 ** 3;

/**
 * Which installed model to use: the one named in OLLAMA_MODEL, or else the largest
 * model that can see images, answers without thinking first, and is not too large to
 * run well.
 */
export async function findLocalModel(
  options: { baseUrl?: string; wanted?: string; wantedForPhotos?: string; signal?: AbortSignal } = {}
): Promise<LocalModelStatus> {
  const baseUrl = options.baseUrl ?? ollamaUrl();
  const wanted = (options.wanted ?? process.env.OLLAMA_MODEL ?? '').trim();
  const wantedForPhotos = (options.wantedForPhotos ?? process.env.OLLAMA_PHOTO_MODEL ?? '').trim();
  let installed: Array<InstalledModel>;
  try {
    const reply = await request(`${baseUrl}/api/tags`, { timeoutMs: 2500, signal: options.signal });
    if (reply.status !== 200) {throw new Error(ollamaError(reply));}
    const models = (reply.body as { models?: Array<Partial<InstalledModel>> } | null)?.models;
    installed = (Array.isArray(models) ? models : []).flatMap((m) =>
      typeof m.name === 'string' ? [{ name: m.name, size: Number(m.size) || 0 }] : []
    );
  } catch {
    return { model: null, problem: 'Ollama is not running on this computer.' };
  }

  const capabilities = async (name: string): Promise<Array<string>> => {
    try {
      const reply = await request(`${baseUrl}/api/show`, {
        method: 'POST',
        body: { model: name },
        timeoutMs: 5000,
        signal: options.signal,
      });
      const list = (reply.body as { capabilities?: unknown } | null)?.capabilities;
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  };

  /** Adds the model that looks at photos, when the main one is not suited to it. */
  /** An installed model as one that can be asked, or null if it cannot read images. */
  const asModel = async (found: InstalledModel): Promise<LocalModel | null> => {
    const can = await capabilities(found.name);
    return can.includes('vision') ? { name: found.name, thinks: can.includes('thinking'), sizeBytes: found.size } : null;
  };
  const withPhotoModel = async (model: LocalModel): Promise<LocalModelStatus> => {
    if (wantedForPhotos) {
      const named = installed.find((m) => m.name === wantedForPhotos || m.name === `${wantedForPhotos}:latest`);
      const photoModel = named && named.name !== model.name ? await asModel(named) : null;
      return photoModel ? { model, photoModel } : { model };
    }
    if (canPoint(model)) {return { model };}
    // The smallest that can point leaves the most room for the main model beside it.
    const pointers = installed
      .filter((m) => m.name !== model.name && canPoint(m))
      .sort((a, b) => a.size - b.size)
      .slice(0, 6);
    let thinker: LocalModel | undefined;
    for (const candidate of pointers) {
      const photoModel = await asModel(candidate);
      if (photoModel && !photoModel.thinks) {return { model, photoModel };}
      thinker ??= photoModel ?? undefined;
    }
    return thinker ? { model, photoModel: thinker } : { model };
  };

  if (wanted) {
    const match = installed.find((m) => m.name === wanted || m.name === `${wanted}:latest`);
    if (!match) {
      return { model: null, problem: `Ollama does not have the model "${wanted}". Run: ollama pull ${wanted}` };
    }
    const can = await capabilities(match.name);
    if (!can.includes('vision')) {
      return { model: null, problem: `The model "${wanted}" cannot read images, so it cannot read videos.` };
    }
    return withPhotoModel({ name: match.name, thinks: can.includes('thinking'), sizeBytes: match.size });
  }

  // Largest comfortable model first, then any larger ones from the smallest up.
  const ordered = [
    ...installed.filter((m) => m.size <= COMFORTABLE_BYTES).sort((a, b) => b.size - a.size),
    ...installed.filter((m) => m.size > COMFORTABLE_BYTES).sort((a, b) => a.size - b.size),
  ].slice(0, 12);
  let thinker: LocalModel | null = null;
  for (const candidate of ordered) {
    const can = await capabilities(candidate.name);
    if (!can.includes('vision')) {continue;}
    if (!can.includes('thinking')) {
      return withPhotoModel({ name: candidate.name, thinks: false, sizeBytes: candidate.size });
    }
    thinker ??= { name: candidate.name, thinks: true, sizeBytes: candidate.size };
  }
  // Only thinking models installed: better than nothing, and cut off if it will not answer.
  if (thinker) {return withPhotoModel(thinker);}
  return {
    model: null,
    problem: `Ollama has no model that can read images. Run: ollama pull ${SUGGESTED_MODEL}`,
  };
}

/** Thinking beyond this, with nothing answered yet, means the model is not going to answer. */
const THINKING_LIMIT_CHARS = 6000;

export interface LocalMessage {
  role: 'system' | 'user';
  content: string;
  /** Base64 images shown with this message. */
  images?: Array<string>;
}

export interface LocalAskOptions {
  baseUrl?: string;
  model: LocalModel;
  messages: Array<LocalMessage>;
  /** JSON schema the answer must follow. */
  schema: object;
  /** How much the model can hold in mind at once, in tokens. */
  contextTokens: number;
  /** The longest answer allowed, in tokens. */
  answerTokens: number;
  signal?: AbortSignal;
  /** Called as the answer is written, with its length so far in characters. */
  onWriting?: (characters: number) => void;
}

/**
 * How many tokens these messages cost this model, by asking it. Models differ too much
 * to guess: one frame can cost 250 tokens or over a thousand. Null if it would not say.
 */
export async function countPromptTokens(options: {
  baseUrl?: string;
  model: LocalModel;
  messages: Array<LocalMessage>;
  signal?: AbortSignal;
}): Promise<number | null> {
  try {
    const reply = await request(`${options.baseUrl ?? ollamaUrl()}/api/chat`, {
      method: 'POST',
      signal: options.signal,
      body: {
        model: options.model.name,
        messages: options.messages,
        stream: false,
        keep_alive: '20m',
        ...(options.model.thinks ? { think: false } : null),
        options: { num_predict: 1, num_ctx: 8192 },
      },
    });
    const count = Number((reply.body as { prompt_eval_count?: unknown } | null)?.prompt_eval_count);
    return reply.status === 200 && Number.isFinite(count) && count > 0 ? count : null;
  } catch (error) {
    if (options.signal?.aborted) {throw error;}
    return null;
  }
}

/**
 * Whether the loaded model sits wholly in the graphics card's memory. When part of it
 * spills into ordinary memory it still works, many times slower. Null if unknown.
 */
export async function runsOnGraphicsCard(
  model: LocalModel,
  baseUrl = ollamaUrl()
): Promise<boolean | null> {
  try {
    const reply = await request(`${baseUrl}/api/ps`, { timeoutMs: 3000 });
    const loaded = (reply.body as { models?: Array<{ name?: unknown; size?: unknown; size_vram?: unknown }> } | null)?.models;
    const entry = Array.isArray(loaded) ? loaded.find((m) => m.name === model.name) : undefined;
    const size = Number(entry?.size);
    const onCard = Number(entry?.size_vram);
    if (!entry || !Number.isFinite(size) || !Number.isFinite(onCard) || size <= 0) {return null;}
    return onCard >= size * 0.98;
  } catch {
    return null;
  }
}

/** Asks the local model one question and returns its answer, which follows the schema. */
export async function askLocalModel(options: LocalAskOptions): Promise<string> {
  const { model, messages, schema, contextTokens, answerTokens, signal, onWriting } = options;
  let answer = '';
  let failure = '';
  let thoughts = 0;
  // Stops a model that only thinks, without waiting for it to use up the whole answer.
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  if (signal?.aborted) {stop.abort();}
  const reply = await request(`${options.baseUrl ?? ollamaUrl()}/api/chat`, {
    method: 'POST',
    signal: stop.signal,
    body: {
      model: model.name,
      messages,
      format: schema,
      stream: true,
      // Keep the model loaded between a video and its photos, and between videos.
      keep_alive: '20m',
      ...(model.thinks ? { think: false } : null),
      options: { temperature: 0.1, num_ctx: contextTokens, num_predict: answerTokens },
    },
    onLine: (line) => {
      const part = line as { message?: { content?: unknown; thinking?: unknown }; error?: unknown } | null;
      if (typeof part?.error === 'string') {failure = part.error;}
      if (typeof part?.message?.content === 'string') {
        answer += part.message.content;
        onWriting?.(answer.length);
      }
      if (typeof part?.message?.thinking === 'string') {
        thoughts += part.message.thinking.length;
        if (!answer && thoughts > THINKING_LIMIT_CHARS) {stop.abort();}
      }
    },
  }).catch((error: unknown) => {
    if (signal?.aborted || !stop.signal.aborted) {throw error;}
    throw new Error(
      `${model.name} keeps thinking instead of answering. Use a model that answers directly: ollama pull ${SUGGESTED_MODEL}, then set OLLAMA_MODEL="${SUGGESTED_MODEL}" in .env.`
    );
  }).finally(() => signal?.removeEventListener('abort', onAbort));
  if (reply.status >= 400) {throw new Error(`The local model could not answer: ${ollamaError(reply)}`);}
  if (failure) {throw new Error(`The local model could not answer: ${failure}`);}
  if (!answer.trim()) {throw new Error('The local model gave no answer. Try again.');}
  return answer;
}
