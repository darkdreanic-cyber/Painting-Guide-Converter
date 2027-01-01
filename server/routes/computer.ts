// "Check this computer": the tools the app leans on, and the Gemini keys, each tried once.
import type { Express } from 'express';
import type { KeyName } from '../../src/services/geminiKeys.ts';
import { parseRateLimit } from '../../src/services/geminiRetry.ts';
import { describeGeminiError } from '../../src/services/guideExtraction.ts';
import { IS_LOCAL_APP, createGeminiClient, modelsFor } from '../appState.ts';
import { checkComputer } from '../computerCheck.ts';
import { heldKeys, keyShown } from '../geminiKeys.ts';
import { asyncHandler, whenClosed } from '../replies.ts';

export interface KeyCheck {
  key: KeyName;
  /** Its last four characters. */
  ends: string;
  accepted: boolean;
  /** What happened, in words: Gemini's own where it refused. */
  said: string;
}

export function computerRoutes(app: Express): void {
  // Costs nothing: ffmpeg, Whisper and the local model.
  app.get('/api/check-computer', asyncHandler(async (_req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'This is checked in the app on your own computer.' });
      return;
    }
    res.json({ checks: await checkComputer(whenClosed(res)) });
  }));

  // One small request on each key, which a paid key is charged for: only when asked.
  app.post('/api/check-keys', asyncHandler(async (_req, res) => {
    if (!IS_LOCAL_APP) {
      res.status(404).json({ error: 'This is checked in the app on your own computer.' });
      return;
    }
    const model = modelsFor().writer;
    const gone = whenClosed(res);
    const keys: Array<KeyCheck> = [];
    for (const key of heldKeys()) {
      const { ends } = keyShown(key);
      try {
        // Asked as a guide would be, of the model that writes them, so a refusal here is the refusal a video would meet.
        await createGeminiClient(key).interactions.create(
          { model, input: [{ type: 'text', text: 'Reply with the one word: ready' }], store: false },
          { signal: gone, retry_codes: [] }
        );
        keys.push({ key, ends, accepted: true, said: `Gemini answered with ${model}.` });
      } catch (error) {
        const refusal = parseRateLimit(error);
        keys.push({ key, ends, accepted: false, said: refusal?.said ?? describeGeminiError(error, model, 'Check the key.').message });
      }
    }
    res.json({ keys, model });
  }));
}
