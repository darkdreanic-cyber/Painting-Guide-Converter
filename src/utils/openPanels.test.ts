import assert from 'node:assert/strict';
import { test } from 'bun:test';
import { openPanels, setPanelOpen } from './openPanels';

function memory() {
  const held = new Map<string, string>();
  return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value) };
}

test('panels are shut until opened, and stay as they were left', () => {
  const storage = memory();
  assert.deepEqual(openPanels(storage), []);
  assert.deepEqual(setPanelOpen(storage, 'my-paints', true), ['my-paints']);
  assert.deepEqual(setPanelOpen(storage, 'shopping-list', true), ['my-paints', 'shopping-list']);
  // Opening one twice does not list it twice.
  assert.deepEqual(setPanelOpen(storage, 'my-paints', true), ['shopping-list', 'my-paints']);
  assert.deepEqual(setPanelOpen(storage, 'my-paints', false), ['shopping-list']);
  assert.deepEqual(openPanels(storage), ['shopping-list']);
});

test('storage that refuses, or holds something else, means every panel is shut', () => {
  const refusing = {
    getItem: (): string => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(openPanels(refusing), []);
  assert.deepEqual(setPanelOpen(refusing, 'my-paints', true), ['my-paints']);
  assert.deepEqual(openPanels(undefined), []);
  const odd = memory();
  odd.setItem('brushwork_codex_open_panels', '{"my-paints":true}');
  assert.deepEqual(openPanels(odd), []);
});
