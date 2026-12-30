import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newProject, progressOf, secondsSpent, timeLabel, withClock, withModelAt, withPhoto, withStepDoneOnAll, withoutPhoto } from './projects';

test('a squad is taken through a guide model by model, or a step at a time across all', () => {
  let project = newProject('  Intercessors ', 'guide-1', 3);
  assert.deepEqual([project.name, project.models.map((m) => m.label), project.seconds], ['Intercessors', ['Model 1', 'Model 2', 'Model 3'], 0]);
  assert.deepEqual(progressOf(project, 10), { share: 0, finished: 0, nextStep: 1 });

  // The sergeant is done ahead of the others.
  project = withModelAt(project, project.models[0].id, 4, 10);
  // Batch painting: the step the squad is on, done on those that are at it.
  project = withStepDoneOnAll(project, 10);
  assert.deepEqual(project.models.map((m) => m.stepsDone), [4, 1, 1]);
  assert.deepEqual(progressOf(project, 10), { share: 0.2, finished: 0, nextStep: 2 });

  for (let i = 0; i < 20; i += 1) {project = withStepDoneOnAll(project, 10);}
  assert.deepEqual(project.models.map((m) => m.stepsDone), [10, 10, 10], 'never past the last step');
  assert.deepEqual(progressOf(project, 10), { share: 1, finished: 3, nextStep: null });
  assert.equal(withStepDoneOnAll(project, 10), project, 'nothing left to do');
  assert.equal(withModelAt(project, project.models[1].id, -3, 10).models[1].stepsDone, 0);

  assert.equal(newProject('', 'g', 0).models.length, 1);
  assert.equal(newProject('', 'g', 500).models.length, 40);
  assert.deepEqual(newProject('', 'g', 1).models.map((m) => m.label), ['The model']);
});

test('time is logged by a clock that is started and stopped', () => {
  const start = 1_000_000;
  let project = withClock(newProject('Squad', 'g', 1), true, start);
  assert.equal(secondsSpent(project, start + 90_000), 90);
  assert.equal(withClock(project, true, start + 5000), project, 'already running');
  project = withClock(project, false, start + 25 * 60_000);
  assert.deepEqual([project.seconds, project.runningSince], [1500, undefined]);
  assert.equal(withClock(project, false), project, 'already stopped');
  // Left running overnight: capped, not a day of painting.
  const forgotten = withClock(withClock(project, true, start), false, start + 30 * 3_600_000);
  assert.equal(forgotten.seconds, 1500 + 6 * 3600);
  assert.deepEqual([timeLabel(20), timeLabel(45 * 60), timeLabel(3 * 3600 + 20 * 60)], ['under a minute', '45 min', '3 h 20 min']);
});

test('your own photos are kept with the project, the latest dozen', () => {
  let project = newProject('Squad', 'g', 1);
  for (let i = 0; i < 14; i += 1) {project = withPhoto(project, `data:image/jpeg;base64,${i}`);}
  assert.equal(project.photos.length, 12);
  assert.equal(project.photos.at(-1)?.dataUrl, 'data:image/jpeg;base64,13');
  assert.equal(withoutPhoto(project, project.photos[0].id).photos.length, 11);
});
