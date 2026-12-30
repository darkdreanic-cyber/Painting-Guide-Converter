import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanGuide } from '../library/cleanGuide.ts';
import type { PaintingGuide } from '../types/paintingGuide.ts';
import { comparableGuides, compareParts, comparePaints } from './compareGuides.ts';

const paint = (name: string, hexColor: string, finish = 'Matte', brand = 'Citadel') => ({ id: `p_${name}`, name, brand, finish, hexColor, areaApplied: '' });
const step = (section: string, title: string, paintsUsed: Array<string> = []) => ({ section, title, instruction: 'Paint.', paintsUsed });
function guide(id: string, model: string, faction: string, paints: Array<object>, steps: Array<object>): PaintingGuide {
  const made = cleanGuide({ id, title: id, model: { name: model }, faction: { name: faction }, paints, steps });
  assert.ok(made);
  return made;
}

const a = guide('a', 'Primaris Captain', 'Ultramarines',
  [paint('Macragge Blue', '#0D407F'), paint('Retributor Armour', '#C39E5A', 'Metallic'), paint('Nuln Oil', '#14100E', 'Wash / Shade'), paint('Mephiston Red', '#9A1115')],
  [step('Armour', 'Basecoat', ['Macragge Blue']), step('Armour', 'Shade', ['Nuln Oil']), step('Gold trim', 'Pick out the trim', ['Retributor Armour']), step('Cloak', 'Red cloak', ['Mephiston Red'])]);
const b = guide('b', 'primaris  captain', 'Ultramarines',
  [paint('Macragge Blue', '#0D407F'), paint('Homebrew Gold', '#C4873E', 'Metallic', 'Other'), paint('Homebrew Dark Wash', '#5F5754', 'Wash / Shade', 'Other'), paint('Bright Green', '#00C040', 'Matte', 'Other')],
  [step('Blue armour', 'Airbrush the armour', ['Macragge Blue']), step('Gold', 'Gold details', ['Homebrew Gold']), step('Base', 'Texture the base', ['Bright Green'])]);
const c = guide('c', 'Intercessor', 'Ultramarines', [], [step('Armour', 'x')]);
const d = guide('d', 'Ork Boy', 'Orks', [], [step('Skin', 'x')]);

test('other guides of the same model are offered first, then the rest of its faction', () => {
  assert.deepEqual(comparableGuides([d, c, a, b], a).map((each) => `${each.guide.id}${each.sameModel ? ' (same model)' : ''}`), ['b (same model)', 'c', 'd']);
});

test('the paints of two guides are matched: the same, near in colour and of a kind, or only in one', () => {
  const paints = comparePaints(a, b);
  assert.deepEqual(paints.shared.map((each) => each.name), ['Macragge Blue']);
  // A gold for a gold and a wash for a wash; never a wash for a paint of a like colour.
  assert.deepEqual(paints.close.map((each) => `${each.left.name} ~ ${each.right.name}`), ['Retributor Armour ~ Homebrew Gold', 'Nuln Oil ~ Homebrew Dark Wash']);
  assert.ok(paints.close.every((each) => each.distance > 0 && each.distance <= 6));
  assert.deepEqual(paints.onlyLeft.map((each) => each.name), ['Mephiston Red']);
  assert.deepEqual(paints.onlyRight.map((each) => each.name), ['Bright Green']);
});

test('each part of the model is set beside the other guide\'s way of painting it', () => {
  const parts = compareParts(a, b);
  assert.deepEqual(
    parts.map((part) => `${part.label}: ${part.left.map((recipe) => recipe.section).join('+') || '-'} | ${part.right.map((recipe) => recipe.section).join('+') || '-'}`),
    ['Gold, brass & bronze: Gold trim | Gold', 'Cloth & robes: Cloak | -', 'Armour: Armour | Blue armour', 'Bases: - | Base']
  );
});
