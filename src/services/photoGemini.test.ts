import test from 'node:test';
import assert from 'node:assert/strict';
import { GLARE_REPAIR_MODELS, locateModels, repairGlare } from './photoGemini';
import type { PhotoGeminiClient } from './photoGemini';
import { GEMINI_FALLBACK_MODEL } from './guideExtraction';

const PHOTO = { mimeType: 'image/jpeg', data: 'QUJD' };
const NOTHING = { box: null, usable: false };

function fakeGemini(reply: (model: string) => { output_text?: string; output_image?: { data?: string; mime_type?: string } }) {
  const asked: Array<{ model: string; images: number; wantsImage: boolean }> = [];
  const ai: PhotoGeminiClient = {
    interactions: {
      create: async (request) => {
        asked.push({
          model: request.model,
          images: request.input.filter((part) => part.type === 'image').length,
          wantsImage: 'response_modalities' in request,
        });
        return reply(request.model);
      },
    },
  };
  return { ai, asked };
}

const notFound = (model: string) => new Error(`models/${model} is not found`);

test('one request locates the model in every photo, in order', async () => {
  const { ai, asked } = fakeGemini(() => ({
    output_text: JSON.stringify({
      boxes: [
        { found: true, usable: true, box_2d: [100, 200, 900, 800] },
        { found: false, usable: false, box_2d: [0, 0, 1000, 1000] },
        { found: true, usable: false, box_2d: ['10', '20', '30', '40'] },
      ],
    }),
  }));
  const boxes = await locateModels({
    ai, model: 'm', whereToFixKey: 'Fix it.', subject: 'Ork Boy (Orks)', photos: [PHOTO, PHOTO, PHOTO],
  });
  assert.deepEqual(boxes, [
    { box: [100, 200, 900, 800], usable: true },
    { box: null, usable: false },
    // Found, but under a title card: boxed, and marked as not a clear view.
    { box: [10, 20, 30, 40], usable: false },
  ]);
  assert.deepEqual(asked, [{ model: 'm', images: 3, wantsImage: false }]);
});

test('missing, short or malformed answers leave photos uncropped instead of failing', async () => {
  const answer = async (output_text: string | undefined) =>
    locateModels({
      ai: fakeGemini(() => ({ output_text })).ai,
      model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO, PHOTO],
    });
  assert.deepEqual(await answer(JSON.stringify({ boxes: [{ found: true, box_2d: [1, 2, 3, 4] }] })), [
    { box: [1, 2, 3, 4], usable: true },
    NOTHING,
  ]);
  assert.deepEqual(await answer(JSON.stringify({ boxes: [{ found: true, box_2d: [1, 2] }, null] })), [
    { box: null, usable: true },
    NOTHING,
  ]);
  assert.deepEqual(await answer('{}'), [NOTHING, NOTHING]);
  assert.deepEqual(await answer(undefined), [NOTHING, NOTHING]);
  assert.deepEqual(await locateModels({ ai: fakeGemini(() => ({})).ai, model: 'm', whereToFixKey: '', subject: 's', photos: [] }), []);
});

test('locating falls back when the configured model does not exist', async () => {
  const { ai, asked } = fakeGemini((model) => {
    if (model === 'm') {throw notFound(model);}
    return { output_text: JSON.stringify({ boxes: [{ found: true, box_2d: [0, 0, 500, 500] }] }) };
  });
  assert.deepEqual(
    await locateModels({ ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO] }),
    [{ box: [0, 0, 500, 500], usable: true }]
  );
  assert.deepEqual(asked.map((a) => a.model), ['m', GEMINI_FALLBACK_MODEL]);
});

test('a rejected key is reported in plain words', async () => {
  const { ai } = fakeGemini(() => {
    throw Object.assign(new Error('400'), { status: 400, body: 'API key not valid' });
  });
  await assert.rejects(
    locateModels({ ai, model: 'm', whereToFixKey: 'Fix it here.', subject: 's', photos: [PHOTO] }),
    /rejected the API key\. Fix it here\./
  );
});

test('glare repair returns the edited image', async () => {
  const { ai, asked } = fakeGemini(() => ({ output_image: { data: 'RURJVA==', mime_type: 'image/png' } }));
  assert.deepEqual(await repairGlare({ ai, whereToFixKey: '', photo: PHOTO }), {
    mimeType: 'image/png',
    data: 'RURJVA==',
  });
  assert.deepEqual(asked, [{ model: GLARE_REPAIR_MODELS[0], images: 1, wantsImage: true }]);
});

test('glare repair tries the next image model, and gives up quietly when there is none', async () => {
  const second = fakeGemini((model) => {
    if (model === GLARE_REPAIR_MODELS[0]) {throw notFound(model);}
    return { output_image: { data: 'T0s=' } };
  });
  assert.deepEqual(await repairGlare({ ai: second.ai, whereToFixKey: '', photo: PHOTO }), {
    mimeType: 'image/png',
    data: 'T0s=',
  });
  assert.deepEqual(second.asked.map((a) => a.model), GLARE_REPAIR_MODELS);

  const none = fakeGemini((model) => {
    throw notFound(model);
  });
  assert.equal(await repairGlare({ ai: none.ai, whereToFixKey: '', photo: PHOTO }), null);

  const noImage = fakeGemini(() => ({ output_text: 'I cannot edit this image.' }));
  assert.equal(await repairGlare({ ai: noImage.ai, whereToFixKey: '', photo: PHOTO }), null);
});
