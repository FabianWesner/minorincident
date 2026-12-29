import { expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { updateAlly } from '../../src/sim/outbreak/Allies';
import { allyState } from '../../src/sim/npc/types';
import { FarRoutes } from '../../src/sim/followers/farRoute';
import { runCompanion } from '../../src/sim/followers/companion';
import type { CompanionFollow } from '../../src/sim/followers/types';

async function decisions(extra: boolean) {
  const w = new SimWorld();
  await w.init();
  try {
    w.loadScenario('horde-arena', 7);
    const ai = w.systems.infected!, npcs = w.systems.npcs!;
    for (const enemy of [...ai.active]) ai.release(enemy);
    if (extra) w.entities.create({ kind: 'prop', archetype: 'unrelated', faction: 'neutral', transform: { x: 100, y: 0, z: 100, yaw: 0 }, health: { current: 1, max: 1 } });
    const ally = w.entities.get(npcs.civilians.spawn('cashier', { x: 6, z: 6 }))!;
    ally.civilian!.ally = { ...allyState('soldier'), engaged: true };
    w.scenario = 'L7';
    const alpha = w.entities.get(ai.spawn('infected.alpha', { x: 12, z: 6 }, { state: 'idle' }))!;
    const allyTrace = [];
    for (let tick = 0; tick < 90; tick++) {
      w.tick = tick;
      updateAlly(w, ally, () => true);
      const a = ally.civilian!.ally!;
      allyTrace.push({ x: ally.transform.x, z: ally.transform.z, target: w.entities.get(a.targetId)?.agent?.key, next: a.nextAttack, hits: a.hits, hp: alpha.health.current });
    }
    const alphaType = alpha.infected!.alphaType;
    ai.release(alpha);
    const follower = w.entities.get(npcs.civilians.spawn('cashier', { x: -10, z: -10 }))!;
    follower.civilian!.panic = { walkSpeed: 1, fleeSpeed: 2, startleTicks: 30, refuge: null, target: null, repickAt: 0, noticed: -1 };
    const routes = new FarRoutes(w), followerTrace = [];
    for (let tick = 0; tick < 60; tick++) {
      w.tick = tick;
      const next = routes.destination(follower, { x: 8, z: -10 }, ai.nav, 2);
      followerTrace.push(next ? { ...next } : null);
    }
    const dog = w.entities.get(npcs.companion.spawn())!, player = w.entities.get(1)!;
    Object.assign(player.transform, { x: 0, z: 0 });
    player.survivor!.velocity = { x: 1, z: 0 };
    Object.assign(dog.transform, { x: -2, z: 0 });
    dog.companion!.velocity = { x: 1, z: 0 };
    const plan: CompanionFollow = { band: { startM: 1, stopM: 0.5 }, threshold: null, shoulder: { x: 0, z: 1 }, rider: null, riderCapMs: 5, lead: { underThreatS: null, movingS: null, baseS: 0 }, minPaceMs: 0, farBudget: null, rest: false, warning: false };
    const pace = { progress: { x: 0, z: 0, tick: 0 }, yieldUntil: 0 }, dogTrace = [];
    for (let tick = 0; tick < 200; tick++) {
      w.tick = tick;
      runCompanion(w, dog, plan, pace);
      dogTrace.push({ x: dog.transform.x, z: dog.transform.z, velocity: { ...dog.companion!.velocity } });
    }
    expect(allyTrace.some(row => row.target !== undefined)).toBe(true);
    expect(followerTrace.some(Boolean)).toBe(true);
    expect(dogTrace.some(row => row.x !== -2 || row.z !== 0)).toBe(true);
    return { allyTrace, alphaType, followerTrace, dogTrace };
  } finally { w.dispose(); }
}

test('an unrelated entity created first preserves ally, follower, companion and Alpha decisions', async () => {
  expect(await decisions(true)).toEqual(await decisions(false));
});
