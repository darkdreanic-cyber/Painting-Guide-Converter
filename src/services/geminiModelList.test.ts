import test from 'node:test';
import assert from 'node:assert/strict';
import { listUsableModels } from './geminiModelList.ts';
import type { ModelLister } from './geminiModelList.ts';

const lister = (models: Array<object>): ModelLister => ({
  models: {
    list: async () => ({
      async *[Symbol.asyncIterator]() {
        yield* models;
      },
    }),
  },
});

test('a key is asked which models it may call, and those that could write a guide are kept', async () => {
  const models = await listUsableModels(
    lister([
      { name: 'models/gemini-helium', displayName: 'Gemini Helium', inputTokenLimit: 1_048_576, supportedActions: ['generateContent', 'countTokens'] },
      { name: 'models/gemini-4-neon', displayName: ' Gemini 4 Neon ', supportedActions: ['generateContent'] },
      // No name of its own to show: its id will do.
      { name: 'models/gemini-flash-latest', supportedActions: ['generateContent'] },
      // Listed twice.
      { name: 'models/gemini-helium', displayName: 'Gemini Helium again', supportedActions: ['generateContent'] },
      // Not for writing guides.
      { name: 'models/text-embedding-004', supportedActions: ['embedContent'] },
      { name: 'models/gemini-2.5-flash-preview-tts', supportedActions: ['generateContent'] },
      { name: 'models/imagen-4', supportedActions: ['predict'] },
      { supportedActions: ['generateContent'] },
      {},
    ])
  );
  assert.deepEqual(models, [
    { id: 'gemini-helium', name: 'Gemini Helium', inputTokenLimit: 1_048_576 },
    { id: 'gemini-4-neon', name: 'Gemini 4 Neon', inputTokenLimit: undefined },
    { id: 'gemini-flash-latest', name: 'gemini-flash-latest', inputTokenLimit: undefined },
  ]);
  assert.deepEqual(await listUsableModels(lister([])), []);
});

test('a key Gemini rejects says so, not that it has no models', async () => {
  const rejected: ModelLister = {
    models: {
      list: async () => {
        throw new Error('API key not valid');
      },
    },
  };
  await assert.rejects(listUsableModels(rejected), /API key not valid/);
});
