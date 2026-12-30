import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixColour, mixOf } from './mix.ts';

test('a mix is the light of its paints, in their parts', () => {
  assert.equal(mixColour(['#000000', '#FFFFFF'], [1, 1]), '#BCBCBC', 'half the light of white, not half its number');
  assert.equal(mixColour(['#FF0000', '#FF0000'], [3, 1]), '#FF0000');
  assert.equal(mixColour(['#FF0000', '#0000FF'], [1, 0]), '#FF0000');
  // More of one pulls the mix towards it.
  const [mostlyRed] = [mixColour(['#FF0000', '#0000FF'], [3, 1])];
  assert.ok(Number.parseInt(mostlyRed.slice(1, 3), 16) > Number.parseInt(mostlyRed.slice(5, 7), 16), mostlyRed);
  assert.equal(mixColour(['#336699'], []), '#336699');
});

const paints = ['Kantor Blue', 'Abaddon Black', 'Nuln Oil', 'Macragge Blue', 'White Scar'].map((name) => ({ name, brand: 'Citadel' }));
const step = (instruction: string, paintsUsed: Array<string>, thinningRatio?: string) => ({ title: 'Shadows', instruction, paintsUsed, thinningRatio });

test('a step that says it mixes its paints gets the mixed colour, in the parts it gives', () => {
  const dark = mixOf(step('Mix Kantor Blue and Abaddon Black 2:1 and paint the shadows.', ['Kantor Blue', 'Abaddon Black']), paints);
  assert.deepEqual([dark?.ratio, dark?.parts, dark?.paints.map((p) => p.name)], ['2:1', [2, 1], ['Kantor Blue', 'Abaddon Black']]);
  assert.match(dark?.hex ?? '', /^#[0-9A-F]{6}$/);
  // No parts given: equal parts.
  assert.equal(mixOf(step('A mix of Macragge Blue and White Scar for the highlight.', ['Macragge Blue', 'White Scar']), paints)?.ratio, 'equal parts');
  assert.equal(mixOf(step('Three parts blue.', ['Macragge Blue', 'White Scar', 'Abaddon Black'], '3:1:1 mix'), paints)?.ratio, '3:1:1');
});

test('paints used one after another, or one paint thinned, are not a mix', () => {
  // Two paints, no word of mixing.
  assert.equal(mixOf(step('Basecoat with Kantor Blue, then shade.', ['Kantor Blue', 'Abaddon Black']), paints), null);
  // One paint thinned with water.
  assert.equal(mixOf(step('Mix Kantor Blue 2:1 with water.', ['Kantor Blue']), paints), null);
  // Two paints mixed, and the ratio is the water's: the paints are in equal parts.
  assert.equal(mixOf(step('Mix Kantor Blue and Abaddon Black, thinned 2:1 with water.', ['Kantor Blue', 'Abaddon Black']), paints)?.ratio, 'equal parts');
  // A paint the catalogue does not know has no colour to mix.
  assert.equal(mixOf(step('Mix the two.', ['Kantor Blue', 'Kimera Red']), paints), null);
});
