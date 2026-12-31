import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aboutWhen, clockTime, nextTimeOfDay } from './schedule';

test('a time of day is the next time the clock reads it: tonight, or tomorrow once it has passed', () => {
  const now = new Date(2026, 5, 10, 21, 30, 0);
  const at = (time: string) => {
    const moment = nextTimeOfDay(time, now);
    return moment === null ? null : new Date(moment);
  };
  assert.deepEqual([at('23:00')?.getDate(), at('23:00')?.getHours(), at('23:00')?.getMinutes()], [10, 23, 0]);
  assert.deepEqual([at('2:15')?.getDate(), at('2:15')?.getHours(), at('2:15')?.getMinutes()], [11, 2, 15]);
  assert.equal(at('21:30')?.getDate(), 11, 'this very minute means tomorrow');
  assert.deepEqual([at(''), at('25:00'), at('9:75'), at('soon')], [null, null, null, null]);
});

const onJune = (day: number, hour: number, minute: number) => new Date(2026, 5, day, hour, minute, 0).getTime();

test('when something will happen is said by this device\'s clock, with the day and the part of it', () => {
  const now = new Date(2026, 5, 10, 21, 30, 0).getTime();
  assert.equal(aboutWhen(onJune(11, 8, 1), now), `at about ${clockTime(onJune(11, 8, 1))} tomorrow morning`);
  assert.equal(aboutWhen(onJune(11, 15, 1), now), `at about ${clockTime(onJune(11, 15, 1))} tomorrow afternoon`);
  assert.equal(aboutWhen(onJune(10, 23, 1), now), `at about ${clockTime(onJune(10, 23, 1))} this evening`);
  assert.equal(aboutWhen(onJune(11, 0, 1), now), `at about ${clockTime(onJune(11, 0, 1))} tomorrow morning`);
});
