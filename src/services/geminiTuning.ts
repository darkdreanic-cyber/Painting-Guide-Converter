// Settings that make Gemini answer sooner. Not every model accepts every setting, so each
// request falls back to plain defaults if these are refused. Shared by the server and the
// browser: no Node-only or DOM-only APIs.
import { parseRateLimit } from './geminiRetry.ts';

/**
 * How much private reasoning Gemini does before it answers. Turning a tutorial into a
 * guide is mostly careful transcription, so little is needed, and it is where much of
 * the wait in the extract step goes.
 */
export type ThinkingLevel = 'minimal' | 'low';

export interface GenerationTuning {
  generation_config?: { thinking_level: ThinkingLevel };
}

/** For reading a whole video or PDF: some reasoning, to sort steps and paints properly. */
export const CAREFUL: ThinkingLevel = 'low';
/** For Quick scan, and for simple questions such as "where is the model in this photo". */
export const QUICK: ThinkingLevel = 'minimal';

/** Frames per second Gemini samples in Quick scan. Its default is 1. */
export const QUICK_SCAN_FPS = 0.5;

/** Models that have refused these settings, so later requests to them do not try again. */
const refusedBy = new Set<string>();

function isRefusedRequest(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  const rec = (error ?? {}) as { message?: unknown; body?: unknown };
  const text = `${typeof rec.message === 'string' ? rec.message : ''} ${typeof rec.body === 'string' ? rec.body : ''}`;
  // A bad key is also a 400, and no change of settings will fix it.
  return status === 400 && !parseRateLimit(error) && !/API key/i.test(text);
}

/**
 * Sends a request with speed settings, and once more without them if the model rejects
 * the request as malformed. `send` is told whether to include them.
 */
export async function withTuning<T>(
  send: (tuned: boolean) => PromiseLike<T>,
  /** The model being asked: one model refusing the settings says nothing about another. */
  model = ''
): Promise<T> {
  if (refusedBy.has(model)) {return send(false);}
  try {
    return await send(true);
  } catch (error) {
    if (!isRefusedRequest(error)) {throw error;}
    const answer = await send(false);
    // It worked without them, so they were the problem.
    refusedBy.add(model);
    return answer;
  }
}

/** For tests. */
export function resetTuning(): void {
  refusedBy.clear();
}
