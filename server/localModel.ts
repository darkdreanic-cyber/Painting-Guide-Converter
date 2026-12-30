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
  /** The model can think before answering, which is turned off: it only costs time here. */
  thinks: boolean;
}

export interface LocalModelStatus {
  model: LocalModel | null;
  /** Why there is none, in words for the user. */
  problem?: string;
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
      req.setTimeout(timeoutMs, () => req.destroy(new Error('Ollama did not answer in time.')));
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
const COMFORTABLE_BYTES = 24 * 1024 ** 3;

/**
 * Which installed model to use: the one named in OLLAMA_MODEL, or else the largest
 * model that can see images and is not too large to run well.
 */
export async function findLocalModel(
  options: { baseUrl?: string; wanted?: string; signal?: AbortSignal } = {}
): Promise<LocalModelStatus> {
  const baseUrl = options.baseUrl ?? ollamaUrl();
  const wanted = (options.wanted ?? process.env.OLLAMA_MODEL ?? '').trim();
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

  if (wanted) {
    const match = installed.find((m) => m.name === wanted || m.name === `${wanted}:latest`);
    if (!match) {
      return { model: null, problem: `Ollama does not have the model "${wanted}". Run: ollama pull ${wanted}` };
    }
    const can = await capabilities(match.name);
    if (!can.includes('vision')) {
      return { model: null, problem: `The model "${wanted}" cannot read images, so it cannot read videos.` };
    }
    return { model: { name: match.name, thinks: can.includes('thinking') } };
  }

  // Largest comfortable model first, then any larger ones from the smallest up.
  const ordered = [
    ...installed.filter((m) => m.size <= COMFORTABLE_BYTES).sort((a, b) => b.size - a.size),
    ...installed.filter((m) => m.size > COMFORTABLE_BYTES).sort((a, b) => a.size - b.size),
  ].slice(0, 12);
  for (const candidate of ordered) {
    const can = await capabilities(candidate.name);
    if (can.includes('vision')) {
      return { model: { name: candidate.name, thinks: can.includes('thinking') } };
    }
  }
  return {
    model: null,
    problem: 'Ollama has no model that can read images. Run: ollama pull qwen3-vl:8b',
  };
}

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

/** Asks the local model one question and returns its answer, which follows the schema. */
export async function askLocalModel(options: LocalAskOptions): Promise<string> {
  const { model, messages, schema, contextTokens, answerTokens, signal, onWriting } = options;
  let answer = '';
  let failure = '';
  const reply = await request(`${options.baseUrl ?? ollamaUrl()}/api/chat`, {
    method: 'POST',
    signal,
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
      const part = line as { message?: { content?: unknown }; error?: unknown } | null;
      if (typeof part?.error === 'string') {failure = part.error;}
      if (typeof part?.message?.content === 'string') {
        answer += part.message.content;
        onWriting?.(answer.length);
      }
    },
  });
  if (reply.status >= 400) {throw new Error(`The local model could not answer: ${ollamaError(reply)}`);}
  if (failure) {throw new Error(`The local model could not answer: ${failure}`);}
  if (!answer.trim()) {throw new Error('The local model returned an empty answer.');}
  return answer;
}
