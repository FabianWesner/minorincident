// Pool reuse must not leak a previous life or the record's key order into the simulation (wave 3 F7b).
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { canonicalJson } from '../../src/sim/world/stateHash';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { cloneData } from '../../src/core/clone';
import { dropPath } from '../../src/core/dropPath';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});
async function arena(): Promise<SimWorld> {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  w.systems.combat!.damage.god = true;
  w.systems.infected!.configureHumanBrain();
  return w;
}
const spawn = (w: SimWorld, role: string, x: number, z = 0) =>
  w.entities.get(w.systems.infected!.spawn(`infected.${role}`, { x, z }, { state: 'chase' }))!;
const step = (w: SimWorld, n: number) => {
  for (let i = 0; i < n; i++) w.update();
};

/** Same keys and values, inserted in reverse order (recursively; arrays keep their order). */
function reversed<T>(value: T): T {
  if (Array.isArray(value)) return value.map(reversed) as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).reverse()) out[key] = reversed((value as Record<string, unknown>)[key]);
  return out as T;
}
/** Rebuild every pooled record in place with its keys in reverse insertion order. */
function reversePool(w: SimWorld): void {
  for (const record of w.systems.infected!.pool) {
    const copy = reversed(record) as unknown as Record<string, unknown>;
    const target = record as unknown as Record<string, unknown>;
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, copy);
  }
}
/** A short fight with pool reuse: spawns, deaths back to the pool, respawns from reused records. */
function scenario(w: SimWorld): string {
  const first = ['runner', 'runner', 'crawler', 'runner', 'brute'].map((role, i) => spawn(w, role, 4 + i, i - 2));
  step(w, 120);
  for (const e of first.slice(0, 3)) w.systems.infected!.release(e);
  for (const [i, role] of ['runner', 'runner', 'crawler'].entries()) spawn(w, role, -5 - i, i);
  step(w, 240);
  const entities = [...w.entities.iterate()].sort((a, b) => a.id - b.id);
  return canonicalJson({ tick: w.tick, entities });
}

test('pool reuse: the simulation does not depend on the key insertion order of pooled records', async () => {
  const plain = await arena();
  const shuffled = await arena();
  reversePool(shuffled);
  expect(Object.keys(shuffled.systems.infected!.pool.at(-1)!)).not.toEqual(Object.keys(plain.systems.infected!.pool.at(-1)!));
  expect(scenario(shuffled)).toBe(scenario(plain));
}, 60_000);

test('pool reuse: a human brain draws from its own new identity, not from the previous life of the record', async () => {
  const brains = (w: SimWorld, reuse: boolean): EntitySnapshot['infected'][] => {
    const prior = spawn(w, 'crawler', 6);
    if (reuse) w.systems.infected!.release(prior); // the next spawn pops this record
    return [spawn(w, 'runner', 3), spawn(w, 'runner', 4, 1), spawn(w, 'runner', 5, 2)].map(e => e.infected);
  };
  const fresh = brains(await arena(), false);
  const reused = brains(await arena(), true);
  const speed = (b: EntitySnapshot['infected']) => [b!.human!.runSpeed, b!.human!.wanderSpeed, b!.human!.reaction];
  expect(reused.map(speed)).toEqual(fresh.map(speed));
  // Infected spawned together never share a speed (each brain is keyed by its own spawn ordinal).
  expect(new Set(fresh.map(b => b!.human!.runSpeed)).size).toBe(3);
  const world = await arena();
  const actor = spawn(world, 'runner', 7);
  actor.infected!.recoverAt = -2;
  actor.infected!.path = [1, 2, 3];
  actor.infected!.megaPhase = 2;
  actor.infected!.megaRocketIds = [4, 9];
  const expected = cloneData({
    ...actor, locomotion: undefined, motion: undefined,
    combat: { ...actor.combat!, reaction: undefined },
    infected: { ...actor.infected!, human: undefined, path: [], recoverAt: -1 },
  });
  expected.corpse = true;
  delete expected.locomotion;
  delete expected.motion;
  delete expected.combat!.reaction;
  delete expected.infected!.human;
  dropPath(expected.infected!, 'path');
  world.systems.infected!.settle(actor);
  expect(canonicalJson(world.entities.get(actor.id))).toBe(canonicalJson(expected));
}, 60_000);
