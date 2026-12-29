/**
 * PO 2026-12-21: allied fighters have real health and can die; story beats referencing a specific soldier stay
 * completable when that soldier is dead; hurt fighters show the shared teal allied bar.
 */
import { expect, test, vi } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { loadLevel } from '../../tools/sim-runner/load';
import { emptyInput } from '../../src/core/InputFrame';
import { storyProtected } from '../../src/sim/targeting/storyProtection';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { Mission } from '../../src/sim/missions/Mission';
import type { EntitySnapshot } from '../../src/sim/world/types';
import type { DamageEvent } from '../../src/sim/combat/Damage';
import { pickBodies } from '../../src/render/characters/PickBodies';
import { viewProbes } from '../../src/presentation/ViewQa';
import {
  barEligible,
  HealthBars,
  isFightingAlly,
  isHurtFightingAlly,
  testInternals as barsInternals,
} from '../../src/render/HealthBars';
import { l4Of } from '../../src/levels/L4/access';
import { l4 } from '../../src/levels/L4/data';
import { l9Of } from '../../src/levels/L9/access';
import { cureHangar } from '../../src/levels/L10/data/story';

type HitType = DamageEvent['type'];

const hazardSources = new WeakMap<SimWorld, number>();
/** A neutral environmental source: hazards/fire/blasts from the world, never the courier's own friendly fire. */
function hazardSource(world: SimWorld): number {
  let id = hazardSources.get(world);
  if (id === undefined) {
    id = world.entities.create({
      kind: 'prop',
      archetype: 'prop.test-hazard',
      faction: 'environment',
      hidden: true,
      transform: { x: 1000, y: 0, z: 1000, yaw: 0 },
      health: { current: 1, max: 1 },
    }).id;
    hazardSources.set(world, id);
  }
  return id;
}

function strike(
  world: SimWorld,
  targetId: number,
  opts: { type: HitType; base?: number; actionId?: string; sourceId?: number; fire?: boolean; permanent?: boolean },
): number {
  const source = world.entities.get(opts.sourceId ?? hazardSource(world))!;
  return world.systems.combat!.damage.apply({
    attackId: world.tick + targetId,
    actionId: opts.actionId ?? 'weapon.rocket-launcher',
    sourceId: source.id,
    targetId,
    origin: source.transform,
    direction: { x: 1, z: 0 },
    base: opts.base ?? 9999,
    multiplier: 1,
    type: opts.type,
    knockback: 0,
    stagger: 0,
    ...(opts.fire ? { fire: true } : {}),
    ...(opts.permanent ? { permanent: true } : {}),
  });
}

function kill(world: SimWorld, target: EntitySnapshot, actionId = 'explosion.fuel-truck'): void {
  strike(world, target.id, { type: 'explosive', base: 99999, actionId });
}

function allDone(mission: Mission, id?: string): boolean {
  return mission.def.steps
    .filter(step => !id || step.id === id)
    .every(step => ['completed', 'cancelled'].includes(mission.state.steps[step.id].status));
}

/** Walk the mission graph through the production cheat completion path, handling cinematics and run-out. */
function finishMission(world: SimWorld, mission: Mission, max = 6000): void {
  let guard = 0;
  for (; guard < max && !['result', 'progression'].includes(mission.state.phase); guard++) {
    if (mission.state.phase === 'cinematic') {
      for (let frame = 0; frame < 40 && mission.state.phase === 'cinematic'; frame++) mission.advanceCinematic(emptyInput());
      continue;
    }
    if (mission.state.phase === 'retry') {
      mission.loadCheckpoint(mission.state.checkpoint ?? 'start');
      continue;
    }
    if (mission.state.phase === 'playing') {
      const active = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
      if (active) mission.completeObjective(active.id);
      else if (!allDone(mission)) {
        try {
          mission.completeObjective();
        } catch {
          // A level without an advance hook is waiting for a state transition supplied by its controller/tests.
        }
      }
    }
    world.update();
  }
  expect(mission.state.phase, `mission finishes within ${max} ticks`).toMatch(/^(result|progression)$/);
}

function activateStep(world: SimWorld, mission: Mission, id: string, max = 300): void {
  for (let guard = 0; guard < max && mission.state.steps[id].status !== 'active'; guard++) {
    if (mission.state.phase === 'cinematic') {
      for (let frame = 0; frame < 40 && mission.state.phase === 'cinematic'; frame++) mission.advanceCinematic(emptyInput());
      continue;
    }
    if (mission.state.phase === 'playing') {
      const active = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
      if (active) mission.completeObjective(active.id);
      else if (!allDone(mission)) {
        try {
          mission.completeObjective();
        } catch {
          // wait for the level controller's transition
        }
      }
    }
    world.update();
  }
  expect(mission.state.steps[id].status, `${id} is active`).toBe('active');
}

function explosiveCorpse(world: SimWorld, target: EntitySnapshot): void {
  target.health.current = target.health.max;
  kill(world, target);
  expect(target.health.current, 'hazard/explosive lethal damage empties health').toBe(0);
  expect(target.civilian?.state).toBe('finished');
}

test('L4 allied fighters have real health, infected kills turn them and blasts leave persistent corpses', async () => {
  const world = await loadLevel('L4', 1);
  try {
    const mission = world.systems.missions!,
      war = l4Of(mission)!;
    // Reach the turn (the machine gun issue starts the war and drops the off-duty protection).
    for (let guard = 0; guard < 300 && war.s.phase !== 'war'; guard++) {
      const active = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
      if (active) mission.completeObjective(active.id);
      world.update();
    }
    expect(war.s.phase).toBe('war');
    const qm = world.entities.get(war.s.qmId)!,
      soldier = world.entities.get(war.s.soldierIds[1])!,
      armedEntry = war.s.armed.find(a => !!world.entities.get(a.id)?.civilian?.ally),
      armed = world.entities.get(armedEntry!.id)!;
    expect(qm.civilian?.ally?.role).toBe('soldier');
    expect(storyProtected(world, qm), 'quartermaster is mortal once the gun is issued').toBe(false);
    expect(storyProtected(world, soldier), 'soldiers are not story-protected').toBe(false);
    expect(storyProtected(world, armed), 'armed civilians are not story-protected').toBe(false);

    const infected = world.systems.infected!.active.find(e => e.health.current > 0 && !e.corpse && !e.hidden);
    expect(infected, 'L4 war has a live infected source').toBeDefined();
    const hp = soldier.health.current;
    const melee = strike(world, soldier.id, { type: 'melee', actionId: 'infected.runner', base: 15, sourceId: infected!.id });
    expect(melee).toBeGreaterThan(0);
    expect(soldier.health.current, 'an infected blow takes health from a soldier').toBeLessThan(hp);

    const hpAfterMelee = soldier.health.current;
    const burn = strike(world, soldier.id, { type: 'status', actionId: 'hazard.fire', base: 10, fire: true });
    expect(burn).toBeGreaterThan(0);
    expect(soldier.health.current, 'fire/hazard damage takes health from a soldier').toBeLessThan(hpAfterMelee);

    const armedHp = armed.health.current;
    const blast = strike(world, armed.id, { type: 'explosive', actionId: 'explosion.fuel-truck', base: 20 });
    expect(blast).toBeGreaterThan(0);
    expect(armed.health.current, 'an explosion takes health from an armed civilian').toBeLessThan(armedHp);

    // A lethal infected blow turns the same entity instead of leaving an invulnerable 1-HP body.
    strike(world, soldier.id, { type: 'melee', actionId: 'infected.runner', base: 99999, sourceId: infected!.id });
    expect(soldier.health.current, 'the turning body stays at 1 HP during the 3 s turn').toBe(1);
    expect(soldier.infection, 'an infected kill starts the same-entity turn').toBeDefined();
    expect(soldier.id).toBe(war.s.soldierIds[1]);

    // A hazard kill (non-infected source) leaves a persistent corpse.
    const corpse = world.entities.get(war.s.soldierIds[2])!;
    explosiveCorpse(world, corpse);
    for (let tick = 0; tick < 90; tick++) world.update();
    expect(world.entities.get(corpse.id), 'the corpse entity persists').toBe(corpse);
    expect(corpse.health.current).toBe(0);
    expect(corpse.civilian?.state).toBe('finished');
  } finally {
    world.dispose();
  }
}, 120_000);

test('L1: the firefighter can die and the mission still completes', async () => {
  const world = await loadLevel('L1', 1);
  try {
    const mission = world.systems.missions!;
    activateStep(world, mission, 'firestation');
    let ff: EntitySnapshot | undefined;
    for (let i = 0; i < 30 && !ff; i++) {
      world.update();
      ff = world.entities.get(mission.state.l1?.firefighterId ?? 0);
    }
    expect(ff?.civilian?.ally?.role, 'the fire station firefighter spawned').toBe('firefighter');
    expect(storyProtected(world, ff!), 'the firefighter is not story-protected').toBe(false);
    kill(world, ff!);
    expect(ff!.health.current).toBe(0);
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L2: the firefighter crew can die and the mission still completes', async () => {
  const world = await loadLevel('L2', 1);
  try {
    const mission = world.systems.missions!;
    const crew = mission.state.l2!.crewIds.map(id => world.entities.get(id)!);
    expect(crew).toHaveLength(6);
    for (const e of crew) {
      expect(storyProtected(world, e), 'no firefighter damage immunity before the doors open').toBe(false);
      kill(world, e);
      expect(e.health.current).toBe(0);
    }
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L3: the sergeant and squad can die and the mission still completes', async () => {
  const world = await loadLevel('L3', 1);
  try {
    const mission = world.systems.missions!;
    const squad = mission.state.l3!.squadIds.map(id => world.entities.get(id)!);
    expect(squad.length).toBeGreaterThanOrEqual(4);
    for (const e of squad) {
      expect(storyProtected(world, e), 'officers/sergeant are not story-protected').toBe(false);
      kill(world, e);
      expect(e.health.current).toBe(0);
    }
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L4: with the quartermaster, army soldiers and squad Bravo dead the mission still completes', async () => {
  const world = await loadLevel('L4', 1);
  try {
    const mission = world.systems.missions!,
      war = l4Of(mission)!;
    for (let guard = 0; guard < 300 && war.s.phase !== 'war'; guard++) {
      const active = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
      if (active) mission.completeObjective(active.id);
      world.update();
    }
    expect(war.s.phase).toBe('war');
    // The quartermaster is the one off-duty story actor protected only until the machine gun is issued.
    const qm = world.entities.get(war.s.qmId)!;
    expect(storyProtected(world, qm)).toBe(false);
    kill(world, qm);
    for (const id of [...war.s.soldierIds]) {
      const e = world.entities.get(id);
      if (e && e.health.current > 0 && id !== qm.id) kill(world, e);
    }
    expect(war.liveSoldiers()).toHaveLength(0);
    // Sound the siren with the whole army down; squad Bravo still arrives, can be killed, and the beat adapts.
    const hold = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
    if (hold) mission.completeObjective(hold.id);
    const siren = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
    if (siren) mission.completeObjective(siren.id);
    const lines: string[] = [];
    const stop = world.events.on('dialogue.line', event => {
      if (event.type === 'dialogue.line') lines.push(event.id);
    });
    const teams = l4.opening.squad.fireteams.length;
    for (let guard = 0; guard < 1500 && (war.s.squadTeams ?? 0) < teams; guard++) {
      world.update();
      for (const id of war.s.squadIds ?? []) {
        const e = world.entities.get(id);
        if (e && e.health.current > 0) kill(world, e);
      }
    }
    expect(war.s.squadIds, 'squad Bravo still called').toBeDefined();
    expect(war.s.squadIds).toHaveLength(8);
    for (const id of war.s.squadIds!) {
      const e = world.entities.get(id);
      if (e && e.health.current > 0) kill(world, e);
    }
    for (let guard = 0; guard < 300 && !war.s.squadInAt; guard++) world.update();
    stop();
    expect(war.s.squadInAt, 'the squad beat resolves with no living member').toBeGreaterThan(0);
    expect(lines).toContain('L4.squad-lost');
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L6: the armed shelter guard can die and the mission still completes', async () => {
  const world = await loadLevel('L6', 1);
  try {
    const mission = world.systems.missions!;
    const first = world.entities.get(mission.state.l6!.survivors[0].id)!;
    expect(first.civilian?.ally?.role, 'the first survivor is the armed shelter guard').toBe('officer');
    expect(storyProtected(world, first), 'the armed shelter guard is not story-protected').toBe(false);
    kill(world, first);
    expect(first.health.current).toBe(0);
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L7: with the sixteen screening soldiers dead the mission still completes', async () => {
  const world = await loadLevel('L7', 1);
  try {
    const mission = world.systems.missions!;
    const soldiers = [...world.entities.iterate()].filter(e => e.civilian?.ally?.role === 'soldier');
    expect(soldiers.length).toBeGreaterThanOrEqual(16);
    for (const e of soldiers) {
      expect(storyProtected(world, e), 'the screening soldiers are not story-protected').toBe(false);
      kill(world, e);
      expect(e.health.current).toBe(0);
    }
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L8: Hale and Reyes can die and the mission still completes', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const mission = world.systems.missions!,
      actors = mission.state.actors;
    const hale = world.entities.get(actors.majorHale)!,
      reyes = world.entities.get(actors.privateReyes)!;
    expect(hale.civilian?.ally?.role).toBe('soldier');
    expect(reyes.civilian?.ally?.role).toBe('soldier');
    expect(storyProtected(world, hale), 'Major Hale is mortal').toBe(false);
    expect(storyProtected(world, reyes), 'Private Reyes is mortal').toBe(false);
    kill(world, hale);
    kill(world, reyes);
    expect(hale.health.current).toBe(0);
    expect(reyes.health.current).toBe(0);
    for (let tick = 0; tick < 30; tick++) world.update();
    expect(mission.state.states['hale-fallen'], 'the dead Major still closes his story state').toBe(true);
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L9: Sam/Reyes can die and the mission still completes', async () => {
  const world = await loadLevel('L9', 1);
  try {
    const mission = world.systems.missions!;
    const samId = l9Of(mission)!.driving.state.samId,
      sam = world.entities.get(samId)!;
    expect(sam.civilian?.ally, 'Sam/Reyes is an armed fighter').toBeDefined();
    expect(storyProtected(world, sam), 'Sam/Reyes is not story-protected').toBe(false);
    kill(world, sam, 'explosion.fuel-truck');
    expect(sam.health.current).toBe(0);
    // Complete the crossing graph: the approach objective, then the crash states (the controller cannot set them while dead).
    const approach = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
    expect(approach?.id).toBe('approach');
    mission.completeObjective('approach');
    mission.setState('crash-impacted', true);
    mission.setState('crash-finished', true);
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L10: the armed hangar guards can die and the hangar conversation/story still completes', async () => {
  const world = await loadLevel('L10', 1);
  try {
    const mission = world.systems.missions!;
    mission.loadCheckpoint('cure-research-entry');
    const player = world.entities.get(1)!;
    Object.assign(player.transform, { x: cureHangar.centre.x, z: cureHangar.centre.z });
    world.physics.playerBody!.setTranslation(player.transform, true);
    for (let guard = 0; guard < 300 && !mission.state.states['hangar-cast']; guard++) world.update();
    expect(mission.state.states['hangar-cast'], 'the hangar cast spawned').toBe(true);
    const guards = ['hangar-guard-west', 'hangar-guard-east'].map(key => world.entities.get(mission.state.actors[key])!);
    for (const e of guards) {
      expect(e.civilian?.ally?.role, 'a hangar guard is an armed soldier').toBe('soldier');
      expect(storyProtected(world, e), 'hangar guards are not story-protected').toBe(false);
      kill(world, e);
      expect(e.health.current).toBe(0);
    }
    finishMission(world, mission);
  } finally {
    world.dispose();
  }
}, 240_000);

test('health bars: a hurt fighting ally shows the teal allied bar; healthy fighters stay bare', () => {
  const player = { id: 1, transform: { x: 500, y: 0.7, z: 500 } };
  const hurt = {
    id: 16,
    faction: 'civilian',
    health: { current: 40, max: 100 },
    transform: { x: 500, y: 0.7, z: 500 },
    civilian: { state: 'calm', ally: { role: 'soldier' } },
  };
  const healthy = {
    id: 17,
    faction: 'civilian',
    health: { current: 100, max: 100 },
    transform: { x: 501, y: 0.7, z: 500 },
    civilian: { state: 'calm', ally: { role: 'soldier' } },
  };
  const all = [player, hurt, healthy];
  const world = {
    scenario: 'L4',
    systems: { missions: null },
    events: { on: () => () => {} },
    entities: { iterate: () => all.values(), get: (id: number) => all.find(e => e.id === id) },
    physics: { world: null },
    tick: 0,
  } as unknown as SimWorld;
  const camera = new PerspectiveCamera(25, 1280 / 720, 0.1, 600);
  camera.position.set(500, 4, 510);
  camera.lookAt(500, 0.8, 500);
  camera.updateMatrixWorld();
  const hero = new Box3(new Vector3(499.3, 0, 499.3), new Vector3(500.7, 2, 500.7));
  const body = new Box3(new Vector3(499.7, 0, 499.7), new Vector3(500.3, 1, 500.3));
  const bounds = vi.spyOn(pickBodies, 'bounds').mockImplementation((id, out) => (id === 16 || id === 17 ? out.copy(body) : null));
  const top = vi.spyOn(pickBodies, 'top').mockImplementation(id =>
    id === 16 || id === 17 ? new Vector3(500, 1, 500).project(camera).y : null,
  );
  viewProbes.healthBars = true;
  const bars = new HealthBars(world, out => {
    out.copy(hero);
    return true;
  });
  try {
    expect(isFightingAlly(hurt as unknown as EntitySnapshot)).toBe(true);
    expect(isHurtFightingAlly(hurt as unknown as EntitySnapshot)).toBe(true);
    expect(isHurtFightingAlly(healthy as unknown as EntitySnapshot)).toBe(false);
    expect(barEligible(hurt as unknown as EntitySnapshot, player.transform, false), 'hurt ally bar').toBe(true);
    expect(barEligible(healthy as unknown as EntitySnapshot, player.transform, false), 'healthy non-follower ally bare').toBe(false);
    bars.update(camera, 1280, 720);
    expect(bars.snapshot().bars.map(bar => bar.id)).toEqual([16]);
    const internals = barsInternals(bars) as unknown as {
      followerMeshes: { count: number }[];
      enemyMeshes: { count: number }[];
    };
    expect(internals.followerMeshes[1].count, 'drawn with the teal allied fill mesh').toBe(1);
    expect(internals.enemyMeshes[0].count, 'not drawn with the red infected bar mesh').toBe(0);
    // Healed: the fighter's bar disappears again.
    hurt.health.current = hurt.health.max;
    bars.update(camera, 1280, 720);
    expect(bars.snapshot().bars).toEqual([]);
  } finally {
    bars.dispose();
    bounds.mockRestore();
    top.mockRestore();
    viewProbes.healthBars = false;
  }
});
