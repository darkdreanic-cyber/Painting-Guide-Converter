import test from 'node:test';
import assert from 'node:assert/strict';
import { GLARE_REPAIR_MODELS, locateModels, repairGlare } from './photoGemini';
import type { PhotoGeminiClient } from './photoGemini';
import { GEMINI_LITE_MODEL, resetModelState } from './geminiModels';

const PHOTO = { mimeType: 'image/jpeg', data: 'QUJD' };
const NOTHING = { box: null, usable: false, score: 0, angle: undefined, caption: undefined };

function fakeGemini(reply: (model: string) => { output_text?: string; output_image?: { data?: string; mime_type?: string } }) {
  resetModelState();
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
        { found: true, usable: true, finished: true, score: 9, angle: ' Front ', caption: 'Gold trim from the front', box_2d: [100, 200, 900, 800] },
        { found: false, usable: false, finished: false, score: 7, box_2d: [0, 0, 1000, 1000] },
        { found: true, usable: false, finished: true, score: 6, box_2d: ['10', '20', '30', '40'] },
        { found: true, usable: true, finished: false, score: 8, box_2d: [0, 0, 500, 500] },
        { found: true, usable: true, finished: true, score: 42, box_2d: [0, 0, 500, 500] },
      ],
    }),
  }));
  const boxes = await locateModels({
    ai, model: 'm', whereToFixKey: 'Fix it.', subject: 'Ork Boy (Orks)', photos: [PHOTO, PHOTO, PHOTO, PHOTO, PHOTO],
  });
  assert.deepEqual(boxes, [
    { box: [100, 200, 900, 800], usable: true, score: 9, angle: 'Front', caption: 'Gold trim from the front' },
    { box: null, usable: false, score: 0, angle: undefined, caption: undefined },
    // Found, but under a title card: boxed, not a clear view, so it scores nothing.
    { box: [10, 20, 30, 40], usable: false, score: 0, angle: undefined, caption: undefined },
    // A clear view of a model that is still being painted is not a finished-model photo.
    { box: [0, 0, 500, 500], usable: false, score: 0, angle: undefined, caption: undefined, inProgressScore: 8 },
    // Scores are kept within 0-10.
    { box: [0, 0, 500, 500], usable: true, score: 10, angle: undefined, caption: undefined },
  ]);
  assert.deepEqual(asked, [{ model: GEMINI_LITE_MODEL, images: 5, wantsImage: false }], 'photos go to the lighter model');
});

const UNANSWERED = { ...NOTHING, unanswered: true };

test('photos a short answer leaves out are asked about once more, then stay unknown rather than rejected', async () => {
  // 3 photos; the first answer covers one, the second request covers one of the other two.
  const replies = [
    { boxes: [{ found: true, box_2d: [1, 2, 3, 4] }] },
    { boxes: [{ found: true, usable: false, box_2d: [5, 6, 7, 8] }] },
  ];
  const { ai, asked } = fakeGemini(() => ({ output_text: JSON.stringify(replies.shift() ?? {}) }));
  assert.deepEqual(
    await locateModels({ ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO, PHOTO, PHOTO] }),
    [
      // No score given: a usable picture counts as a middling one.
      { ...NOTHING, box: [1, 2, 3, 4], usable: true, score: 5 },
      // Judged, and not usable: that is an answer.
      { ...NOTHING, box: [5, 6, 7, 8] },
      // Never answered, even the second time: unknown, so photo clean-up keeps it as captured.
      UNANSWERED,
    ]
  );
  assert.deepEqual(asked.map((a) => a.images), [3, 2], 'only the missing photos are sent again');

  // An answer with nothing in it is not asked again: every photo is simply unknown.
  const empty = fakeGemini(() => ({ output_text: '{}' }));
  assert.deepEqual(
    await locateModels({ ai: empty.ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO, PHOTO] }),
    [UNANSWERED, UNANSWERED]
  );
  assert.equal(empty.asked.length, 1);
  const silent = fakeGemini(() => ({ output_text: undefined }));
  assert.deepEqual(
    await locateModels({ ai: silent.ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO] }),
    [UNANSWERED]
  );

  // A second request that fails leaves the first answer standing.
  let calls = 0;
  const flaky = fakeGemini(() => {
    calls += 1;
    if (calls === 2) {throw new Error('network error');}
    return { output_text: JSON.stringify({ boxes: [{ found: true, box_2d: [1, 2] }, null] }) };
  });
  assert.deepEqual(
    await locateModels({ ai: flaky.ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO, PHOTO] }),
    [{ ...NOTHING, usable: true, score: 5 }, UNANSWERED]
  );
  assert.deepEqual(await locateModels({ ai: fakeGemini(() => ({})).ai, model: 'm', whereToFixKey: '', subject: 's', photos: [] }), []);
});

test('a clear view of a model still being painted is not usable, but is remembered as a last resort', async () => {
  const { ai } = fakeGemini(() => ({
    output_text: JSON.stringify({
      boxes: [
        { found: true, usable: true, finished: false, score: 7, angle: 'Front', caption: 'Armour basecoated', box_2d: [0, 0, 500, 500] },
        // Covered by a title card: no last resort, whatever its score.
        { found: true, usable: false, finished: false, score: 8, box_2d: [0, 0, 500, 500] },
        { found: false, usable: true, finished: true, score: 9, box_2d: [0, 0, 1000, 1000] },
      ],
    }),
  }));
  const [inProgress, covered, empty] = await locateModels({ ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO, PHOTO, PHOTO] });
  assert.deepEqual(inProgress, { box: [0, 0, 500, 500], usable: false, score: 0, angle: 'Front', caption: 'Armour basecoated', inProgressScore: 7 });
  assert.equal(covered.inProgressScore, undefined);
  assert.equal(empty.inProgressScore, undefined);
});

test('photos use the configured model when the lighter one is missing or spent for the day', async () => {
  const { ai, asked } = fakeGemini((model) => {
    if (model === GEMINI_LITE_MODEL) {throw notFound(model);}
    return { output_text: JSON.stringify({ boxes: [{ found: true, box_2d: [0, 0, 500, 500] }] }) };
  });
  assert.deepEqual(
    await locateModels({ ai, model: 'm', whereToFixKey: '', subject: 's', photos: [PHOTO] }),
    [{ ...NOTHING, box: [0, 0, 500, 500], usable: true, score: 5 }]
  );
  assert.deepEqual(asked.map((a) => a.model), [GEMINI_LITE_MODEL, 'm']);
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
