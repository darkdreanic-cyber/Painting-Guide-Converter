// Asking a Gemini key which models it may call. Shared by the server and the browser.
// What Gemini says of a model is its id, its name, what it can be asked to do and how
// much it can read at once. It does not say what a key's allowance for it is, nor
// whether it takes video: those are on AI Studio's rate-limit page and in its documents.

export interface UsableModel {
  /** As Gemini takes it in a request: "gemini-flash-latest". */
  id: string;
  /** As Gemini shows it to people: "Gemini Flash Latest". The id when it gives none. */
  name: string;
  /** The most it can read in one request, in tokens, when Gemini says. */
  inputTokenLimit?: number;
}

/** A model as the key's list describes it. */
interface ListedModel {
  name?: string;
  displayName?: string;
  inputTokenLimit?: number;
  supportedActions?: Array<string>;
}

/** The part of the Gemini client this needs: the list comes a page at a time. */
export interface ModelLister {
  models: { list: (params?: { config?: { pageSize?: number } }) => PromiseLike<AsyncIterable<ListedModel>> };
}

/** Models that answer questions, as opposed to making pictures, speech or embeddings. */
const WRITES_ANSWERS = /generateContent/i;
/** Ones that write answers but are not for reading a video and writing a guide. */
const NOT_FOR_GUIDES = /embedding|imagen|image-generation|tts|audio|aqa|veo|live|robotics|computer-use/i;

/**
 * The models this key may call that could write a guide, in the order Gemini lists
 * them. Throws what Gemini throws: a rejected key says so.
 */
export async function listUsableModels(ai: ModelLister): Promise<Array<UsableModel>> {
  const found = new Map<string, UsableModel>();
  for await (const model of await ai.models.list({ config: { pageSize: 200 } })) {
    const id = (model.name ?? '').replace(/^models\//, '');
    if (!id || found.has(id)) {continue;}
    if (!(model.supportedActions ?? []).some((action) => WRITES_ANSWERS.test(action)) || NOT_FOR_GUIDES.test(id)) {continue;}
    found.set(id, { id, name: model.displayName?.trim() || id, inputTokenLimit: model.inputTokenLimit });
  }
  return Array.from(found.values());
}
