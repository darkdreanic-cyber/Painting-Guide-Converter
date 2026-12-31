import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGuideFromModelJson } from '../services/guideExtraction';
import { withMaker } from './guideMaker';
import { withReviewFlag } from './guideDb';
import { isAppTag, reviewPoints, unseenPaints, unseenPaintTags } from './reviewNotes';

const PHOTO = { id: 'img_1', dataUrl: 'data:image/jpeg;base64,AAAA', caption: 'Front', source: 'video-frame' as const };

function made(extra: object = {}) {
  return buildGuideFromModelJson(
    JSON.stringify({
      title: 'Captain',
      instructor: 'Duncan Rhodes',
      model: { name: 'Primaris Captain' },
      faction: { name: 'Ultramarines' },
      paints: [
        { name: 'Macragge Blue', brand: 'Citadel', areaApplied: 'Armour', evidence: 'label' },
        { name: 'retributor armor', brand: 'Citadel', areaApplied: 'Trim', evidence: 'spoken' },
        { name: 'Bold Titanium White', brand: 'Pro Acryl', areaApplied: 'Eyes', evidence: 'seen' },
        { name: 'Kantor Blue', brand: 'Citadel', areaApplied: 'Shadows', evidence: 'on-screen' },
      ],
      steps: [{ title: 'Basecoat', instruction: 'Two thin coats.', paintsUsed: ['Macragge Blue'], timestamp: '0:10' }],
      ...extra,
    }),
    { fileName: 'captain.mp4', mimeType: 'video/mp4', fileSize: 1 },
    [PHOTO]
  );
}

test('paints whose names were only heard or guessed are noted on the guide, under the names they ended up with', () => {
  const guide = made();
  // The spelling was put right by the catalogue; the note follows the paint.
  assert.deepEqual(unseenPaints(guide), ['Retributor Armour', 'Bold Titanium White']);
  assert.ok(guide.tags.every(isAppTag), 'kept as notes, not shown as tags');

  // Listed twice, once read off the pot: the pot settles it.
  const twice = unseenPaintTags(
    [{ name: 'Nuln Oil', evidence: 'spoken' }, { name: 'Citadel Nuln Oil', evidence: 'label' }, { name: 'Mystery', evidence: 'seen' }, { name: 'Unsaid' }],
    [{ name: 'Nuln Oil' }, { name: 'Mystery' }, { name: 'Unsaid' }]
  );
  assert.deepEqual(twice, ['unseen-paint:Mystery']);
  // Never more than leaves room for the person's own tags, and none too long to store.
  const many = Array.from({ length: 30 }, (_, i) => ({ name: `Paint number ${i} ${'x'.repeat(90)}`, evidence: 'spoken' }));
  const tags = unseenPaintTags(many, many);
  assert.equal(tags.length, 8);
  assert.ok(tags.every((tag) => tag.length <= 80));
});

test('a reviewer is told what to look at, likeliest mistakes first', () => {
  const guide = withReviewFlag(made(), true);
  assert.deepEqual(reviewPoints(guide), [
    'Retributor Armour and Bold Titanium White: these names were only heard or judged by eye, never read off a pot or the screen.',
  ]);

  const rough = withMaker(
    withReviewFlag(
      {
        ...made({
          instructor: '',
          paints: [{ name: 'Zzyzx Purple', brand: 'Citadel', areaApplied: 'Armour', evidence: 'label' }],
          steps: [{ title: 'Shade', instruction: 'Wash.', paintsUsed: ['Some Wash'] }],
        }),
        finishedImages: [],
      },
      true
    ),
    'local'
  );
  const points = reviewPoints({ ...rough, steps: rough.steps.map((s) => ({ ...s, paintsUsed: ['Some Wash'] })) });
  assert.match(points[0], /^Made by a model on this computer/);
  assert.ok(points.some((p) => /^Zzyzx Purple: does not match the paint library\. See the suggestions under Paint Colours\./.test(p)), points.join(' | '));
  assert.ok(points.some((p) => /^Some Wash: used in a step, but missing from the paint list/.test(p)));
  assert.ok(points.includes('The instructor could not be identified.'));
  assert.ok(points.includes('No photo of the finished model was found.'));
});

test('marking a guide reviewed clears the notes, and a paint fixed in the editor drops off the list', () => {
  const guide = withReviewFlag(made(), true);
  const reviewed = withReviewFlag(guide, false);
  assert.deepEqual(unseenPaints(reviewed), []);
  assert.deepEqual(reviewed.tags, []);

  const renamed = { ...guide, paints: guide.paints.map((p) => (p.name === 'Bold Titanium White' ? { ...p, name: 'Titanium White' } : p)) };
  assert.deepEqual(unseenPaints(renamed), ['Retributor Armour']);
});

test('a name put right from a near-miss is flagged for a glance, wherever it was said to come from', () => {
  const guide = made({
    paints: [
      // A transcript's spelling, though the model claims to have read it off the pot.
      { name: 'Baelor Brown', brand: 'Citadel', areaApplied: 'Leather', evidence: 'label' },
      { name: 'Macragge Blue', brand: 'Citadel', areaApplied: 'Armour', evidence: 'label' },
    ],
    steps: [{ title: 'Leather', instruction: 'Basecoat.', paintsUsed: ['baelor brown'], timestamp: '0:10' }],
  });
  assert.deepEqual(guide.paints.map((p) => p.name), ['Balor Brown', 'Macragge Blue']);
  assert.deepEqual(guide.steps[0].paintsUsed, ['Balor Brown']);
  assert.deepEqual(unseenPaints(guide), ['Balor Brown']);
});
