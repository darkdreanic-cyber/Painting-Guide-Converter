// A small question to Gemini with a JSON answer: a few lines of text, perhaps a picture,
// tried on the lightest model first. For the things that are not making a guide: answering
// a question from the library, reading the labels on a shelf of paints.
import { describeGeminiError } from './guideExtraction.ts';
import { askFirstAvailable, photoModels } from './geminiModels.ts';
import { clientScope } from './geminiKeys.ts';
import { rateLimitGate, SDK_RETRY_CODES, withRateLimitRetry } from './geminiRetry.ts';

export type AskPart = { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string };

/** The part of the Gemini client this needs. */
export interface SmallAskClient {
  interactions: {
    create: (
      request: {
        model: string;
        system_instruction: string;
        input: Array<AskPart>;
        response_format: { type: 'text'; mime_type: 'application/json'; schema: object };
        store: false;
      },
      options: { signal?: AbortSignal; retry_codes?: Array<string> }
    ) => PromiseLike<{ output_text?: string }>;
  };
}

export interface SmallAsk {
  ai: SmallAskClient;
  /** The model chosen for guides; lighter ones are tried before it. */
  model: string;
  whereToFixKey: string;
  system: string;
  parts: Array<AskPart>;
  schema: object;
  signal?: AbortSignal;
}

/** Asks, and returns the answer parsed. Throws in words for the user when Gemini cannot be asked. */
export async function askGeminiJson<T>({ ai, model, whereToFixKey, system, parts, schema, signal }: SmallAsk): Promise<T> {
  let used = model;
  try {
    const choice = await askFirstAvailable(photoModels(model), (candidate) => {
      used = candidate;
      return withRateLimitRetry(
        () =>
          ai.interactions.create(
            { model: candidate, system_instruction: system, input: parts, response_format: { type: 'text', mime_type: 'application/json', schema }, store: false },
            { signal, retry_codes: SDK_RETRY_CODES }
          ),
        { signal, gate: rateLimitGate(clientScope(ai)) }
      );
    }, Date.now, clientScope(ai));
    const text = choice.value.output_text?.trim();
    if (!text) {throw new Error('Gemini gave no answer. Try again.');}
    return JSON.parse(text) as T;
  } catch (error) {
    throw describeGeminiError(error, used, whereToFixKey);
  }
}
