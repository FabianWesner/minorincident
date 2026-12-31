import { expect, test } from 'vitest';
import { attackingPlayer, BarPriority, endangered } from '../../../src/render/actions/barPriority';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const actor = (id: number, infected = {}) => ({ id, infected, health: { current: 10, max: 10 } }) as EntitySnapshot;
const row = (id: number, x = 0, priority = false) => ({
  e: actor(id), slot: { x, y: 0, displaySize: { width: 64, height: 8 }, priority, opacity: 0 },
});

test('one isolated infected stays visible', () => {
  const b = new BarPriority();
  expect(b.filter([row(2)], 1)[0].slot.opacity).toBe(1);
});
test('aim keeps the selected target', () => {
  expect(new BarPriority().important(actor(7), 7, 1)).toBe(true);
});
test('a player hit keeps its target for two seconds and a restore clears it', () => {
  const b = new BarPriority();
  b.begin(1, 0);
  b.hit(1, 8, 10);
  expect(b.important(actor(8), undefined, 129)).toBe(true);
  expect(b.important(actor(8), undefined, 130)).toBe(false);
  b.begin(2, 20);
  expect(b.important(actor(8), undefined, 20)).toBe(false);
});
test('an incoming hit keeps its source through recovery', () => {
  const b = new BarPriority();
  b.hit(9, 1, 8);
  expect(b.important(actor(9), undefined, 9)).toBe(true);
});
test('striking the player takes priority over an attack aimed elsewhere', () => {
  expect(attackingPlayer(actor(2, { state: 'attack', heardTargetId: 1 }), 1)).toBe(true);
  expect(attackingPlayer(actor(2, { state: 'attack', human: { targetId: 5 } }), 1)).toBe(false);
});
test('holds and bites keep their bars', () => {
  expect(attackingPlayer(actor(2, { grabUntil: 5 }), 1)).toBe(true);
  expect(attackingPlayer(actor(2, { specialAttack: { grabbedId: 1 } }), 1)).toBe(true);
  expect(attackingPlayer(actor(2, { state: 'bite', human: { biteTargetId: 1 } }), 1)).toBe(true);
});
test('hurt or grabbed friends are in danger', () => {
  const friend = actor(3);
  expect(endangered(friend)).toBe(false);
  friend.health.current--;
  expect(endangered(friend)).toBe(true);
  expect(endangered({ civilian: { state: 'grabbed' }, health: actor(4).health } as EntitySnapshot)).toBe(true);
});
test('all mandatory bars survive mutual overlap', () => {
  const b = new BarPriority();
  const bars = b.filter([row(2), row(3, 0, true), row(4, 0, true)], 1);
  expect(bars.map(r => r.e.id)).toEqual([3, 4]);
});
test('a neighbour fades, ignores a small gap and returns after sustained space', () => {
  const b = new BarPriority();
  const opacity = (tick: number, x: number, priority = false) => {
    const other = row(3, x, priority);
    b.filter([other, row(2, 0, true)], tick);
    return other.slot.opacity;
  };
  expect(opacity(0, 100)).toBe(1);
  expect(opacity(4, 0)).toBe(0.5);
  expect(opacity(8, 0)).toBe(0);
  expect(opacity(20, 70)).toBe(0);
  expect(opacity(21, 100)).toBe(0);
  expect(opacity(28, 100)).toBe(0);
  expect(opacity(29, 100)).toBeGreaterThan(0);
  expect(opacity(37, 100)).toBe(1);
  expect(opacity(45, 0)).toBe(0);
  expect(opacity(46, 0, true)).toBeGreaterThan(0);
});
