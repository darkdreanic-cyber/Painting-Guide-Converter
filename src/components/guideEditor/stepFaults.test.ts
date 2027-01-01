import test from 'node:test';
import assert from 'node:assert/strict';
import { changesProgress, crossesProgress, stepNeeds, stepsNeedingAttention, withStepMoved } from './stepFaults.ts';

const step = (title: string, instruction: string, stepNumber = 0) => ({ title, instruction, stepNumber });

test('a step says what it still needs', () => {
  assert.equal(stepNeeds(step('Basecoat', 'Two thin coats.'), 3), null);
  assert.equal(stepNeeds(step(' ', 'Two thin coats.'), 3), 'Step 3 needs a title.');
  assert.equal(stepNeeds(step('Basecoat', ''), 3), 'Step 3 needs an instruction.');
  assert.equal(stepNeeds(step('', '  '), 3), 'Step 3 needs a title and an instruction.');
});

test('the steps that need attention are counted and named', () => {
  const fine = step('Basecoat', 'Two thin coats.');
  const bare = step('', '');
  assert.equal(stepsNeedingAttention([fine, fine]), null);
  assert.equal(stepsNeedingAttention([fine, bare]), '1 step needs attention: 2.');
  assert.equal(stepsNeedingAttention([fine, fine, bare, fine, fine, fine, step('Shade', '')]), '2 steps need attention: 3 and 7.');
  assert.equal(stepsNeedingAttention([bare, bare, bare]), '3 steps need attention: 1, 2 and 3.');
});

test('a step is moved up or down by changing places with its neighbour, and all are renumbered', () => {
  const steps = [step('A', 'a', 1), step('B', 'b', 2), step('C', 'c', 3)];
  assert.deepEqual(withStepMoved(steps, 2, 1).map((each) => `${each.stepNumber} ${each.title}`), ['1 A', '2 C', '3 B']);
  assert.deepEqual(withStepMoved(steps, 0, 1).map((each) => `${each.stepNumber} ${each.title}`), ['1 B', '2 A', '3 C']);
  // Off either end, nothing moves.
  assert.equal(withStepMoved(steps, 0, -1), steps);
  assert.equal(withStepMoved(steps, 2, 3), steps);
  assert.equal(steps[0].title, 'A', 'the list given is left as it was');
});

test('a move is across the place painting has reached only when it swaps a done step with one not done', () => {
  // Three of five steps done: places 2 and 3 (counting from 0) sit either side of the line.
  assert.equal(crossesProgress(3, 5, 2, 3), true);
  assert.equal(crossesProgress(3, 5, 3, 2), true);
  assert.equal(crossesProgress(3, 5, 1, 2), false);
  assert.equal(crossesProgress(3, 5, 3, 4), false);
  // Not being painted, not started, or finished: there is no line to cross.
  assert.equal(crossesProgress(undefined, 5, 2, 3), false);
  assert.equal(crossesProgress(0, 5, 0, 1), false);
  assert.equal(crossesProgress(5, 5, 3, 4), false);
});

test('a step added or removed before the place painting has reached changes what counts as done', () => {
  // Three steps done: places 0, 1 and 2 are before the line.
  assert.equal(changesProgress(3, 0), true);
  assert.equal(changesProgress(3, 2), true);
  assert.equal(changesProgress(3, 3), false);
  assert.equal(changesProgress(0, 0), false);
  assert.equal(changesProgress(undefined, 0), false);
});
