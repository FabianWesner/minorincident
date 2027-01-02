import { bindL10LabFixture } from '../../src/levels/L10/labFixtures';
import { spawnEscortFixture } from '../helpers/escortFixture';
import { setBreachLeg, sirenLured } from '../../src/levels/L4/actorState';
import { rebaseTicks } from '../../src/core/ticks';
import { infectedTicks } from '../../src/sim/world/entityTicks';
import { expect, test, vi } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { Box3, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ColliderDesc, Ray, ShapeType } from '@dimforge/rapier3d-compat';
import {
  l4,
  l4InfectedArchetypes,
  l4Route,
  l4RoutePose,
  l4ConvoyStations,
  l4RearTruckParkOffset,
  l4CollapseGroups,
} from '../../src/levels/L4/data';
import physicsAssets from '../../src/data/physicsAssets';
import { l4BreachSite, l4PerimeterSegments, l4PerimeterWalls, l4WallSlots } from '../../src/levels/L4/perimeter';
import { infectedDef } from '../../src/data/infected';
import {
  barEligible,
  bossChip,
  bossChipFadeTicks,
  bossChipHoldTicks,
  bossChipMinPx,
  followerBarsAlwaysMax,
  followerPipSize,
  HealthBars,
  nearbyAttackerBarLimit,
  nearestHealthyAttackers,
} from '../../src/render/HealthBars';
import { bossHitFlashChip, bossHitFlashExposed } from '../../src/render/vfx/effects/shared';
import { bossHitFlashTicks, hitFlashTicks } from '../../src/render/crowd/shared';
import { pickBodies } from '../../src/render/characters/PickBodies';
import { viewProbes } from '../../src/presentation/ViewQa';
import { updateAlly } from '../../src/sim/outbreak/Allies';
import { respawnAtCheckpoint } from '../../src/sim/missions/Respawn';
import { markerAnchor } from '../../src/presentation/markerAnchor';
import { runL4 } from '../../tools/qa/acceptance/levels/L4/runner';
import { loadLevel, loadMission } from '../../tools/sim-runner/load';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { obbHitsAabb } from '../qa/invariants/oracles';
import { l4Of } from '../../src/levels/L4/access';
import { l3Of } from '../../src/levels/L3/access';
import { testInternals as l3Internals } from '../../src/levels/L3/LevelThreeCollapse';
import { testInternals as l4Internals } from '../../src/levels/L4/LevelFourWar';
import { testInternals as directorInternals } from '../../src/levels/L4/L4Collapse';
import { testInternals as outbreakInternals } from '../../src/sim/outbreak/Outbreak';
import { testInternals as barsInternals } from '../../src/render/HealthBars';
import { spawnDummy } from '../../src/debug/dummies';

async function checkMortalCellarEscape(): Promise<void> {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('line-break');
    expect(l4.director.escape.route).toEqual(l4.finale.route);
    // PO 12-17 flow: the siren (checkpoint 'line-break') now comes before the key, so the checkpoint resumes on the key
    // run to the SE armoury truck and the cellar becomes the destination only once the key is taken.
    expect(mission.state.steps.key?.status, 'the line-break checkpoint resumes on the key run').toBe('active');
    expect(markerAnchor(mission)!.x, 'the key run points at the armoury truck, not the cellar').toBeCloseTo(
      mission.def.anchors['l4-armoury'].x,
    );
    mission.completeObjective('key');
    expect(mission.state.steps.hide?.status, 'the cellar run follows the key').toBe('active');
    const nav = world.systems.infected!.nav,
      door = mission.def.anchors['l4-cellar-door'];
    const westHarbor = nav.nearestCell(-44, -37.4, 0.45),
      cellar = nav.nearestCell(door.x, door.z, 0.45);
    expect(nav.clear(door.x, door.z, 0.45), 'the cellar interaction anchor stays clear at the final approach').toBe(true);
    expect(nav.path(westHarbor, cellar, [], 100000), 'the final Harbor approach remains connected to the cellar door').toBeTruthy();
    const player = world.entities.get(1)!;
    // Visible-input LOW reached this approach and stopped inside a ring only
    // 14 cm away while the finer hint grid still required its exact cell.
    Object.assign(player.transform, { x: -3.3777, z: 40.9899 });
    const cornerMarker = markerAnchor(mission)!;
    expect(cornerMarker.x).toBeCloseTo(door.x);
    expect(cornerMarker.z).toBeCloseTo(door.z);
    Object.assign(player.transform, { x: -80, z: -40 });
    const finalMarker = markerAnchor(mission);
    expect(finalMarker, 'the fixed destination remains the cellar entrance').not.toBeNull();
    expect(finalMarker!.x).toBeCloseTo(door.x);
    expect(finalMarker!.z).toBeCloseTo(door.z);
    Object.assign(player.transform, { x: 48.5, z: -37.4 });
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.update();
    expect(player.survivor!.checkpoint.x).toBeCloseTo(48.5);
    expect(player.survivor!.checkpoint.z).toBeCloseTo(-37.4);
    const next = { x: 0, z: 0 };
    l4Of(mission)!.cellarDistance(next);
    expect(next.x).toBeLessThan(player.transform.x);
    expect(mission.state.l4!.phase).toBe('collapse');
  } finally {
    world.dispose();
  }
}

function checkCompactFollowerOverlap(): void {
  const followers = Array.from({ length: 6 }, (_, i) => ({
    id: 16 + i,
    faction: 'civilian',
    health: { current: 60, max: 60 },
    transform: { x: 500, y: 0.7, z: 500 },
    civilian: { state: 'calm', survivor: { mode: 'follow' } },
  }));
  const player = { id: 1, transform: { x: 500, y: 0.7, z: 500 } };
  const all = [player, ...followers];
  const world = {
    scenario: 'L6',
    systems: { missions: null },
    events: { on: () => () => {} },
    entities: { iterate: () => all.values(), get: (id: number) => all.find(e => e.id === id) },
    physics: { world: null },
  } as unknown as SimWorld;
  const camera = new PerspectiveCamera(25, 1280 / 720, 0.1, 600);
  camera.position.set(500, 4, 510);
  camera.lookAt(500, 0.8, 500);
  camera.updateMatrixWorld();
  const body = new Box3(new Vector3(499.7, 0, 499.7), new Vector3(500.3, 1, 500.3));
  const hero = new Box3(new Vector3(499.3, 0, 499.3), new Vector3(500.7, 2, 500.7));
  const bounds = vi.spyOn(pickBodies, 'bounds').mockImplementation((id, out) => (id === 16 ? out.copy(body) : null));
  const top = vi.spyOn(pickBodies, 'top').mockImplementation(id => (id === 16 ? new Vector3(500, 1, 500).project(camera).y : null));
  // The bar probe (snapshot().bars) is a QA observer slot, filled by src/debug/viewQa in QA builds.
  viewProbes.healthBars = true;
  const bars = new HealthBars(world, out => {
    out.copy(hero);
    return true;
  });
  try {
    bars.update(camera, 1280, 720);
    expect(bars.count).toBe(1);
    const bar = bars.snapshot().bars[0];
    expect(bar).toMatchObject({ id: 16, width: 18, height: 3 });
    const heroTop = Math.min(
      ...[hero.min.x, hero.max.x].flatMap(x =>
        [hero.min.y, hero.max.y].flatMap(y => [hero.min.z, hero.max.z].map(z => (1 - new Vector3(x, y, z).project(camera).y) * 360)),
      ),
    );
    expect(bar.y + bar.height / 2).toBeLessThan(heroTop);
    bars.update(camera, 1280, 720, () => true);
    expect(bars.count, 'ordinary followers respect occlusion').toBe(0);
    bars.setUnoccludedEntities([16]);
    bars.update(camera, 1280, 720, () => true);
    expect(bars.count, 'a level can retain a selected follower bar through occlusion').toBe(1);
    bars.setUnoccludedEntities([]);
    Object.assign(followers[0], { faction: 'infected', archetype: 'infected.runner', civilian: undefined, infected: { targetId: 1 } });
    bars.update(camera, 1280, 720);
    expect(bars.count, 'ordinary attacker bars crossing the courier do not pile above her head').toBe(0);
    Object.assign(followers[0], { archetype: 'infected.alpha' });
    bars.update(camera, 1280, 720);
    expect(bars.count, 'mandatory Alpha bars retain their information above the courier').toBe(1);
    Object.assign(followers[0], { archetype: 'infected.armored', infected: { special: 'armor', hitByPlayer: true } });
    bars.update(camera, 1280, 720);
    expect(bars.count, 'player-hit armored bars remain visible at melee overlap').toBe(1);
    bars.update(camera, 1280, 720, () => true);
    expect(bars.count, 'revealed close armor retains hit feedback through district occlusion').toBe(1);
  } finally {
    bars.dispose();
    bounds.mockRestore();
    top.mockRestore();
    viewProbes.healthBars = false;
  }
}

async function scriptedPartyEngagement() {
  for (const level of ['L3', 'L4', 'L5', 'L6', 'L7'] as const) {
    const w = await loadLevel(level, 1);
    try {
      if (level === 'L4') w.systems.missions!.loadCheckpoint('turn');
      if (level === 'L3') {
        const m = w.systems.missions!,
          s = m.state.l3!,
          armory = m.def.anchors['l3-armory'];
        const sergeant = w.entities.get(s.squadIds[0])!;
        expect(
          Math.hypot(sergeant.transform.x - armory.x, sergeant.transform.z - armory.z),
          'briefing leaves the armory approach clear',
        ).toBeGreaterThan(3.5);
        l3Of(m)!.completed('defend');
        for (let wave = 0; wave < 3; wave++) {
          const cohort = s.waves.filter(q => q.wave === wave);
          expect(cohort.filter(q => q.dir === 'station').length, 'exactly one in five wave members comes from the station').toBe(
            cohort.length / 5,
          );
          expect(new Set(cohort.map(q => q.dir)).size, 'every wave uses all five directions').toBe(5);
        }
        expect(s.squad).toHaveLength(4);
        expect(
          s.officerIds.filter(id => !!w.entities.get(id)?.civilian?.ally?.follow),
          'six gate officers do not join the escort',
        ).toHaveLength(4);
        expect(
          new Set(s.squad.map(q => w.entities.get(q.id)!.civilian!.ally!.follow!.moveMs)).size,
          'every squad slot has the same walking pace',
        ).toBe(1);
        for (const q of s.squad) expect(w.entities.get(q.id)!.civilian!.ally!.follow).toMatchObject({ minM: 3, maxM: 6 });
        const courier = w.entities.get(1)!,
          at = { ...sergeant.transform },
          facing = courier.transform.yaw;
        const targetId = w.systems.infected!.spawn('infected.runner', { x: courier.transform.x + 8, z: courier.transform.z });
        Object.assign(sergeant.transform, { x: courier.transform.x - 4, z: courier.transform.z });
        courier.survivor!.velocity.x = 4;
        courier.transform.yaw = Math.PI;
        sergeant.civilian!.ally!.targetId = targetId;
        sergeant.civilian!.ally!.nextAttack = w.tick + 120;
        sergeant.civilian!.ally!.follow!.breakoutUntil = w.tick - 1;
        const sight = vi.spyOn(w.systems.combat!.query, 'shotVisible').mockReturnValue(true);
        const movement = vi.spyOn(w.followers, 'move').mockReturnValue(true);
        const clear = vi.spyOn(w.systems.infected!.nav, 'clear').mockReturnValue(true);
        const visible = vi.spyOn(w.systems.infected!.nav, 'visible').mockReturnValue(true);
        try {
          updateAlly(w, sergeant, () => true);
          expect(movement, 'firing inside the follow band must keep the formation walking at its follow pace').toHaveBeenCalledWith(
            sergeant,
            expect.any(Object),
            sergeant.civilian!.ally!.follow!.moveMs,
            sergeant.civilian,
            expect.any(Number),
          );
          expect(movement.mock.calls[0][1].x, 'aiming backwards must not swing the moving formation ahead of the courier').toBeLessThan(
            courier.transform.x,
          );
          movement.mockClear();
          Object.assign(sergeant.transform, { x: courier.transform.x - 2, z: courier.transform.z });
          updateAlly(w, sergeant, () => true);
          expect(movement, 'clearing the moving courier inside the band keeps the same squad pace').toHaveBeenCalledWith(
            sergeant,
            expect.any(Object),
            sergeant.civilian!.ally!.follow!.moveMs,
            sergeant.civilian,
            0.15,
          );
          Object.assign(sergeant.transform, { x: courier.transform.x - 7, z: courier.transform.z });
          Object.assign(w.entities.get(targetId)!.transform, { x: sergeant.transform.x + 1, z: sergeant.transform.z });
          const retreating = sergeant.civilian!.ally!;
          retreating.engaged = false;
          retreating.targetId = 0;
          retreating.strikeAt = 0;
          retreating.nextAttack = w.tick;
          retreating.step = undefined;
          updateAlly(w, sergeant, () => true);
          expect(retreating.baton, 'a straggler outside the follow band can shove a contact attacker while the courier runs').toBe(true);
          expect(retreating.strikeTarget).toBe(targetId);
          expect(retreating.strikeAt).toBeGreaterThan(w.tick);
          const retreat = l3Internals(l3Of(m)!);
          const saved = { phase: s.phase, pending: s.pending, spillIds: s.spillIds, spills: s.spills, courier: { ...courier.transform } };
          const hidden = vi.spyOn(w.systems.infected!.director, 'offscreen').mockReturnValue(true);
          const admission = vi.spyOn(retreat, 'emerge').mockReturnValue(targetId);
          const pursuit = vi.spyOn(w.systems.infected!, 'press').mockReturnValue(true);
          try {
            s.phase = 'corridor';
            s.pending = [];
            s.spillIds = [];
            s.spills = {};
            Object.assign(courier.transform, { x: -55, z: 30 });
            Object.assign(sergeant.transform, { x: -15, z: 0 });
            retreat.spill({ x: -15, z: 0 });
            expect(s.pending.length, 'authored side-street cohort is planned').toBeGreaterThan(0);
            expect(
              s.pending.every(q => q.targetId === sergeant.id),
              'spill keeps its officer identity',
            ).toBe(true);
            sergeant.transform.x += 12;
            retreat.emergePending(true);
            expect(pursuit, 'arrival pursues the officer who moved after the shot').toHaveBeenCalledWith(
              targetId,
              sergeant.id,
              w.tick + 90 * 60,
            );
          } finally {
            hidden.mockRestore();
            admission.mockRestore();
            pursuit.mockRestore();
            s.phase = saved.phase;
            s.pending = saved.pending;
            s.spillIds = saved.spillIds;
            s.spills = saved.spills;
            Object.assign(courier.transform, saved.courier);
          }
        } finally {
          sight.mockRestore();
          movement.mockRestore();
          clear.mockRestore();
          visible.mockRestore();
          courier.transform.yaw = facing;
          courier.survivor!.velocity.x = 0;
          Object.assign(sergeant.transform, at);
          w.systems.infected!.release(w.entities.get(targetId)!);
        }
        const biter = w.systems.infected!.spawn('infected.runner', { x: sergeant.transform.x + 1, z: sergeant.transform.z });
        const wave = s.waves.find(q => q.dir === 'station')!;
        wave.id = biter;
        w.systems.infected!.press(biter, courier.id, w.tick + 1800, 4);
        const brain = w.entities.get(biter)!.infected!.human!;
        brain.search.completeApproach = true;
        expect(brain.focusId).toBe(courier.id);
        l3Internals(l3Of(m)!).fallback('time');
        expect(brain.focusId, 'fallback releases the scripted courier preference').toBeUndefined();
        expect(brain.focusUntil).toBeUndefined();
        expect(brain.focusBiasM).toBeUndefined();
        expect(brain.search.completeApproach, 'ordinary senses may interrupt the released approach').toBe(false);
        expect(brain.search.until).toBeLessThanOrEqual(w.tick);
        const beforeRefresh = w.tick;
        const focus = vi.spyOn(w.systems.infected!, 'press');
        const exit = vi.spyOn(w.systems.infected!, 'rush');
        const outside = vi.spyOn(w.systems.infected!.director, 'offscreen').mockReturnValue(true);
        try {
          w.tick = Math.ceil((w.tick + 1) / 120) * 120;
          l3Of(m)!.update();
          expect(focus, 'periodic fallback refresh and late arrivals never renew courier focus').not.toHaveBeenCalled();
          expect(exit, 'late arrivals retain an interruptible finite doorway exit').toHaveBeenCalled();
          for (const q of s.waves.filter(q => q.id)) {
            const arrival = w.entities.get(q.id)?.infected?.human;
            if (arrival) {
              expect(arrival.focusId).toBeUndefined();
              expect(arrival.search.completeApproach).toBe(false);
            }
          }
        } finally {
          focus.mockRestore();
          exit.mockRestore();
          outside.mockRestore();
          w.tick = beforeRefresh;
        }
        w.events.emit({
          type: 'outbreak.bite',
          tick: w.tick,
          sourceId: biter,
          targetId: sergeant.id,
          position: { x: sergeant.transform.x, z: sergeant.transform.z },
          turns: true,
        });
        expect(s.squad).toHaveLength(3);
        expect(sergeant.civilian!.ally!.follow, 'a recorded bite loss immediately retires its escort role').toBeUndefined();
        expect(s.lost.at(-1)).toMatchObject({ id: sergeant.id, cause: 'bite' });
      }

      w.storyLock = null;
      const ai = w.systems.infected!,
        p = w.entities.get(1)!;
      vi.spyOn(ai.director, 'update').mockImplementation(() => {});
      for (const e of [...ai.active]) ai.release(e);
      for (const e of w.entities.iterate()) if (e.civilian || e.companion) e.hidden = true;
      delete p.hidden;
      delete p.passengerOf;
      delete p.attachedTo;
      w.physics.playerCollider!.setEnabled(true);
      const nav = ai.nav;
      let cell = -1,
        best = Infinity;
      for (let i = 0; i < nav.blocked.length; i++) {
        const x = nav.x(i),
          z = nav.z(i),
          d = Math.hypot(x - p.transform.x, z - p.transform.z);
        if (
          d < best &&
          [-1, 0, 1].every(dz => [0, 2, 4, 6, 8].every(dx => nav.clear(x + dx, z + dz, 0.5))) &&
          nav.visible({ x, z }, { x: x + 8, z }, 0.4)
        ) {
          cell = i;
          best = d;
        }
      }
      expect(cell, `${level} open approach lane`).toBeGreaterThanOrEqual(0);
      const start = { x: nav.x(cell), z: nav.z(cell) };
      for (const route of ['script', 'rush'] as const) {
        Object.assign(p.transform, { ...start, y: 0.7 + (w.systems.districts?.pavingHeight(start.x, start.z) ?? 0) });
        w.physics.playerBody!.setTranslation(p.transform, true);
        w.physics.playerBody!.setNextKinematicTranslation(p.transform);
        p.health.current = p.health.max;
        w.systems.player!.locomotion.reset();
        const group = [-1, 0, 1].map(z => {
          const e = w.entities.get(ai.spawn('infected.runner', { x: start.x + 5, z: start.z + z }, { yaw: Math.PI }))!;
          if (route === 'script') e.infected!.scripted = { x: start.x + 12, z: start.z + z };
          else ai.rush(e.id, { x: start.x + 12, z: start.z + z }, w.tick + 600, true);
          return e;
        });
        const seen = new Set<number>();
        for (let tick = 0; tick < 120 && seen.size < group.length; tick++) {
          w.applyInput(
            { ...emptyInput(), move: { x: 0.3, z: 0 }, strafe: true, aim: { x: 1, z: 0 }, aimPoint: { x: start.x + 8, z: start.z } },
            'mouse-keyboard',
          );
          w.update();
          for (const e of group)
            if (
              !e.infected!.scripted &&
              (e.infected!.heardTargetId === 1 || e.infected!.human?.targetId === 1) &&
              ['chase', 'attack'].includes(e.infected!.state)
            )
              seen.add(e.id);
        }
        expect(seen.size, `${level} ${route}: all three directed infected notice WASD courier within 2 s`).toBe(group.length);
        group.forEach(e => ai.release(e));
      }
      const noisy = w.entities.get(ai.spawn('infected.runner', { x: start.x + 5, z: start.z }, { yaw: 0 }))!;
      noisy.infected!.scripted = { x: start.x + 12, z: start.z };
      ai.noise(start, 10, 1);
      expect(noisy.infected!.scripted, `${level}: a heard courier shot interrupts travel`).toBeUndefined();
      ai.release(noisy);
      if (level === 'L3' || level === 'L4' || level === 'L6') {
        Object.assign(p.transform, start);
        const bystanderId = spawnEscortFixture(w, { x: start.x + 2, z: start.z });
        const bystander = w.entities.get(bystanderId)!;
        bystander.escort!.order = bystander.escort!.state = 'wait';
        for (const archetype of level === 'L4' ? l4InfectedArchetypes : ['infected.runner']) {
          const arrival = w.entities.get(ai.spawn(archetype, { x: start.x + 3, z: start.z }, { yaw: Math.PI }))!;
          ai.press(arrival.id, 1, w.tick + 600, 1);
          if (arrival.infected!.human) arrival.infected!.human.search.completeApproach = true;
          w.systems.combat!.damage.apply({
            sourceId: bystanderId,
            targetId: arrival.id,
            attackId: 0,
            actionId: 'weapon.pistol',
            origin: bystander.transform,
            direction: { x: 1, z: 0 },
            base: 1,
            multiplier: 1,
            type: 'bullet',
            stagger: 0,
            knockback: 0,
          });
          const attacks = new Set<number>();
          const stop = w.events.on('infected.attack', e => {
            if (e.type === 'infected.attack' && e.sourceId === arrival.id) attacks.add(e.targetId);
          });
          const grab = w.events.on('civilian.grabbed', e => {
            if (e.type === 'civilian.grabbed' && e.sourceId === arrival.id) attacks.add(e.targetId);
          });
          const windup = w.events.on('telegraph', e => {
            if (e.type === 'telegraph' && e.sourceId === arrival.id && e.target) attacks.add(e.target.id);
          });
          for (let tick = 0; tick < 180 && !attacks.has(bystanderId); tick++) {
            w.tick++;
            ai.update();
          }
          stop();
          grab();
          windup();
          expect(
            attacks.has(bystanderId),
            `${level}/${archetype}: finite courier focus retains normal perception and attacks the closer follower (G-18)`,
          ).toBe(true);
          ai.release(arrival);
        }
        bystander.hidden = true;
        if (level === 'L4') {
          const routed = w.entities.get(ai.spawn('infected.firefighter', { x: start.x + 8, z: start.z }))!;
          ai.press(routed.id, 1, w.tick + 600);
          routed.infected!.scripted = { ...start };
          setBreachLeg(routed, 'inside');
          const until = routed.infected!.pressureTarget!.until;
          rebaseTicks(routed.infected!, infectedTicks, 60);
          expect(routed.infected!.pressureTarget!.until).toBe(until + 60);
          w.tick++;
          ai.update();
          expect(routed.infected!.scripted, 'remote hearing must retain the routed courtyard approach').toBeDefined();
          Object.assign(routed.transform, { x: start.x + 1, z: start.z });
          w.tick++;
          ai.update();
          expect(routed.infected!.scripted, 'close visible contact releases the routed leg').toBeUndefined();
          respawnAtCheckpoint(w, start);
          expect(routed.infected!.pressureTarget, 'respawn drops the finite courier assignment during grace').toBeUndefined();
          ai.release(routed);
        }
      }
      Object.assign(p.transform, { x: start.x - 30, z: start.z });
      const escortId = spawnEscortFixture(w, start),
        escort = w.entities.get(escortId)!;
      escort.escort!.order = escort.escort!.state = 'wait';
      const pursuer = w.entities.get(ai.spawn('infected.runner', { x: start.x + 1, z: start.z }, { yaw: Math.PI }))!;
      pursuer.infected!.scripted = { x: start.x + 12, z: start.z };
      for (let t = 0; t < 120; t++) {
        w.tick++;
        ai.update();
      }
      expect(pursuer.infected!.scripted, `${level}: escort contact interrupts travel`).toBeUndefined();
      expect(pursuer.infected!.heardTargetId || pursuer.infected!.human?.targetId, `${level}: escort is a normal human target`).toBe(
        escortId,
      );
    } finally {
      w.dispose();
      vi.restoreAllMocks();
    }
  }
}

test('health bars: only the nearest healthy attackers show; damaged infected keep their own bar', async () => {
  const player = { x: 0, z: 0 };
  const crowd = Array.from(
    { length: 12 },
    (_, i) =>
      ({
        id: i + 10,
        faction: 'infected',
        archetype: 'infected.runner',
        health: { current: 60, max: 60 },
        transform: { x: i + 1, z: 0 },
        infected: { targetId: 1 },
      }) as unknown as EntitySnapshot,
  );
  const shown = nearestHealthyAttackers(crowd, player);
  expect(shown.size, 'a healthy horde keeps only a small local threat cue').toBe(nearbyAttackerBarLimit);
  expect([...shown]).toEqual([10, 11, 12, 13, 14, 15]);
  crowd[11].health.current--;
  crowd[11].infected!.hitByPlayer = true;
  expect(nearestHealthyAttackers(crowd, player).has(crowd[11].id), 'damaged infected do not consume the healthy-attacker cap').toBe(false);
  expect(barEligible(crowd[11], player, true), 'damaged infected retain their bar independently of the cap').toBe(true);
});

test('L4 mission has no level cinematics and keeps the west breach anchor', async () => {
  const cameraCheck = await loadLevel('L4', 1);
  try {
    expect(Object.keys(cameraCheck.systems.missions!.def.cinematics ?? {}).filter(id => id.startsWith('l4-'))).toEqual([]);
    expect(cameraCheck.systems.missions!.def.anchors['l4-breach-west']).toBeDefined();
  } finally {
    cameraCheck.dispose();
  }
}, 60_000);

test('L4: parked army cargo trucks do not cross the perimeter', async () => {
  const route = l4Route(),
    stations = l4ConvoyStations(route.length),
    violations: string[] = [];
  for (const [index, vehicle] of l4.convoy.vehicles.entries()) {
    if (vehicle.asset !== 'veh.military-truck') continue;
    const pose = l4RoutePose(route, stations.end[index]);
    if (vehicle.id === 'truck-2') {
      pose.x += l4RearTruckParkOffset.x;
      pose.z += l4RearTruckParkOffset.z;
    }
    for (const [boxIndex, box] of physicsAssets['veh.military-truck'].boxes.entries())
      for (const wall of l4PerimeterWalls) {
        const aabb = {
          min: [wall.x - wall.halfX, wall.y - wall.halfY, wall.z - wall.halfZ],
          max: [wall.x + wall.halfX, wall.y + wall.halfY, wall.z + wall.halfZ],
        };
        if (
          obbHitsAabb(
            pose.x,
            pose.z,
            pose.yaw,
            (box.max[0] - box.min[0]) / 2,
            (box.max[2] - box.min[2]) / 2,
            box.min[1] + 0.7,
            box.max[1] + 0.7,
            aabb,
          )
        )
          violations.push(`${vehicle.id} collider ${boxIndex} overlaps ${wall.id}`);
      }
  }
  expect(violations, 'PO 2026-11-08: parked army cargo trucks do not cross the perimeter').toEqual([]);
}, 60_000);

test('L4: the mortal cellar escape', async () => {
  await checkMortalCellarEscape();
}, 120_000);

test('L4: no wall; arrivals reach the courier and nobody stalls at the old wire line', async () => {
  await checkOutsideWireRouting();
  // About 90 s on the Mac; the runners need more than 5 minutes when both slots are busy.
}, 900_000);

test('followers: compact groups do not overlap; five keep full bars, larger groups use thin pips', () => {
  checkCompactFollowerOverlap();
  expect(followerBarsAlwaysMax, 'five-person groups retain full bars').toBe(5);
  expect(followerPipSize, 'larger groups use thin, short pips').toEqual({ width: 18, height: 3 });
});

test('L4: scripted party engagement', async () => {
  await scriptedPartyEngagement();
}, 120_000);

test('boss hit chips stay visible for tiny hits, fade, and never pass the bar end; hit flash is stronger on bosses', () => {
  // r26-l8hitreact: L8 boss hit reaction is render-only; chip stays visible for tiny hits, fades out, never passes the bar end.
  expect(bossChip(1, 0.95, 0, 64)).toBeGreaterThanOrEqual(bossChipMinPx);
  expect(bossChip(1, 1 - 7 / 240, 0, 64), 'a frontal MG hit has a visible chip even when the missing red slice is narrower').toBe(
    bossChipMinPx,
  );
  expect(bossChip(1, 1 - 7 / 240, 0, 64, true), 'a heavy hit expands the chip').toBe(bossChipMinPx + 4);
  expect(bossChip(1, 1 - 7 / 240, 6, 64, true), 'the chip contracts before the next rapid hit').toBe(bossChipMinPx);
  expect(bossChip(1, 0.9, bossChipHoldTicks + bossChipFadeTicks - 1, 64)).toBeLessThan(bossChip(1, 0.9, bossChipHoldTicks, 64));
  expect(bossChip(1, 0.9, bossChipHoldTicks + bossChipFadeTicks, 64)).toBe(0);
  expect(bossChip(1, 0.02, 0, 64)).toBeLessThanOrEqual(0.98 * 64);
  expect(bossHitFlashExposed).toBeGreaterThan(bossHitFlashChip);
  expect(1 + bossHitFlashExposed).toBeLessThan(2);
  expect(bossHitFlashTicks).toBeGreaterThan(hitFlashTicks);
});

test('L4: a progressed tier-2 courier survives a close-range riot duel', async () => {
  // A progressed, close-range tier-2 MP duel remains survivable after the riot contact fix.
  const duel = await loadMission('L4', 1);
  try {
    duel.mission.loadCheckpoint('turn');
    const dAI = duel.world.systems.infected!,
      player = duel.world.entities.get(1)!;
    expect(player.survivor!.gearTier).toBeGreaterThanOrEqual(2);
    expect(player.weapons?.RIGHT?.rack.some(slot => slot.id === 'weapon.army-mg')).toBe(true);
    vi.spyOn(dAI.director, 'update').mockImplementation(() => {});
    for (const e of [...dAI.active]) dAI.release(e);
    for (const e of duel.world.entities.iterate())
      if (e.civilian?.ally) {
        e.civilian.ally.nextAttack = duel.world.tick + 100_000;
        e.civilian.ally.strikeAt = 0;
      }
    const dog = [...duel.world.entities.iterate()].find(e => e.companion)!;
    Object.assign(player.transform, { x: -17, z: 3 });
    Object.assign(dog.transform, { x: -17, z: 5 });
    duel.world.physics.playerBody!.setTranslation(player.transform, true);
    duel.world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    const id = dAI.spawn('infected.riot', { x: -16.1, z: 3 }, { yaw: Math.PI, state: 'chase' });
    const riot = duel.world.entities.get(id)!;
    riot.infected!.scripted = { ...riot.transform };
    const start = duel.world.tick,
      healthAtStart = player.health.current;
    duel.world.setInput({ aim: { x: 1, z: 0 }, right: { down: false, held: true, up: false } });
    while (duel.world.tick - start < 360 && riot.health.current > 0 && player.health.current > 0) {
      const dx = riot.transform.x - player.transform.x,
        dz = riot.transform.z - player.transform.z,
        d = Math.hypot(dx, dz) || 1;
      duel.world.setInput({ aim: { x: dx / d, z: dz / d }, aimPoint: { x: riot.transform.x, z: riot.transform.z } });
      duel.world.update();
    }
    duel.world.clearInput();
    const elapsed = (duel.world.tick - start) / 60;
    const duelAttacks = duel.world.events
      .events(start)
      .filter(event => event.type === 'infected.attack' && event.sourceId === id && event.targetId === player.id && event.amount > 0);
    expect(riot.health.current).toBe(0);
    expect(player.health.current / player.health.max).toBeGreaterThanOrEqual(0.4);
    expect(healthAtStart).toBe(player.health.max);
    expect(elapsed).toBeLessThan(3);
    expect(duelAttacks.length).toBeGreaterThan(0);
  } finally {
    duel.world.dispose();
  }
}, 120_000);

test("health bars: a lamp that blocks the torso ray keeps a cop's bar when the drawn head is visible (Q-285)", async () => {
  // Q-285 real-L4 reproduction: this lamp blocks the torso ray, while the
  // cop's drawn head is visible. Test the actual bar updater and collision world.
  const occlusion = await loadMission('L4', 1);
  try {
    occlusion.mission.loadCheckpoint('line-break');
    const w = occlusion.world;
    for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
    // Alarm, street-edge waves, collapse/perimeter pressure and street/door
    // groups all use LevelFourWar.emerge -> this pool. Alpha has its own
    // mission caller; re-routed stragglers retain the same entity and health.
    // Check every role in both ordinary and scripted arrival states exactly
    // at the café/hydrant street; conversion paths are exercised above.
    const player = w.entities.get(1)!;
    Object.assign(player.transform, { x: -60.6, z: 51.5 });
    for (const archetype of [...l4InfectedArchetypes, 'infected.alpha'])
      for (const scripted of [false, true]) {
        const e = w.entities.get(w.systems.infected!.spawn(archetype, { x: -61.5, z: 51.5 }, { yaw: 0 }))!;
        if (scripted) e.infected!.scripted = { x: -62, z: 52 };
        expect(e.health.current, `${archetype} street arrival: positive HP`).toBeGreaterThan(0);
        e.infected!.heardTargetId = 1;
        expect(barEligible(e, player.transform, infectedDef(archetype).bar === true), `${archetype} street arrival: bar eligible`).toBe(
          true,
        );
        expect(
          w.systems.combat!.damage.apply({
            attackId: e.id + w.tick,
            actionId: 'weapon.army-mg',
            sourceId: 1,
            targetId: e.id,
            origin: { x: -64.5, z: 51.5 },
            shotOrigin: { x: -64.5, z: 51.5 },
            direction: { x: 1, z: 0 },
            base: 1,
            multiplier: 1,
            type: 'bullet',
            knockback: 0,
            stagger: 0,
          }),
          `${archetype} street arrival: flank damage`,
        ).toBeGreaterThan(0);
        w.systems.infected!.release(e);
      }
    const id = w.systems.infected!.spawn('infected.riot', { x: -61.5, z: 51.5 });
    for (const e of w.entities.iterate()) if (e.id !== id && e.id !== 1) e.hidden = true;
    Object.assign(w.entities.get(1)!.transform, { x: -58.5, z: 51.5 });
    const box = new Box3(new Vector3(-61.765522, 0.130002, 50.727024), new Vector3(-60.728104, 1.425033, 52.141804));
    const camera = new PerspectiveCamera(25, 1280 / 720, 0.1, 600);
    camera.position.set(-47.630833, 11.27792, 62.369167);
    camera.lookAt(-58.5, 0.11, 51.5);
    camera.updateMatrixWorld();
    const top = new Vector3(-61.25, box.max.y, 51.43).project(camera).y;
    const boundsProbe = vi.spyOn(pickBodies, 'bounds').mockImplementation((actorId, out) => (actorId === id ? out.copy(box) : null));
    const topProbe = vi.spyOn(pickBodies, 'top').mockImplementation(actorId => (actorId === id ? top : null));
    const bars = new HealthBars(w);
    try {
      const cast = (target: Vector3) => {
        const direction = target.clone().sub(camera.position),
          distance = direction.length();
        direction.normalize();
        return w.physics.world!.castRay(
          new Ray(camera.position, direction),
          distance - 0.01,
          true,
          undefined,
          undefined,
          undefined,
          undefined,
          collider => !collider.isSensor() && collider.shapeType() === ShapeType.Cuboid,
        );
      };
      const center = box.getCenter(new Vector3()),
        head = center.clone();
      head.y = box.max.y - 0.05;
      expect(cast(center), 'the former body-center visibility ray hits the existing lamp').not.toBeNull();
      expect(cast(head), 'the drawn head is clear above that obstruction').toBeNull();
      bars.update(camera, 1280, 720);
      expect(bars.count, 'a real lamp covering the torso must not erase a visible head bar').toBe(1);
      const enemyLayers = barsInternals(bars).enemyMeshes;
      expect(enemyLayers[3].count, 'an untouched riot has no damage chip').toBe(0);
      // L6's production hatch front keeps the existing armored 600 HP while
      // carrying the real riot shield. A 14-damage MG round chips just 2.52.
      w.entities.get(id)!.health.current = w.entities.get(id)!.health.max = 600;
      w.systems.combat!.damage.apply({
        attackId: 910_001,
        actionId: 'weapon.army-mg',
        sourceId: 1,
        targetId: id,
        origin: { x: -58.5, z: 51.5 },
        shotOrigin: { x: -58.5, z: 51.5 },
        direction: { x: -1, z: 0 },
        base: 14,
        multiplier: 1,
        type: 'bullet',
        knockback: 0,
        stagger: 0,
      });
      bars.update(camera, 1280, 720);
      expect(enemyLayers[3].count, 'a tiny shield chip stays visible when red-fill movement is subpixel').toBe(1);
      // A first hit can reveal a previously hidden armored bar. The hit
      // event must seed its chip before the first eligible render.
      const armored = w.entities.get(w.systems.infected!.spawn('infected.armored', { x: -61.5, z: 51.5 }, { yaw: 0 }))!;
      const armorBars = new HealthBars(w);
      try {
        w.systems.combat!.damage.apply({
          attackId: 910_002,
          actionId: 'weapon.army-mg',
          sourceId: 1,
          targetId: armored.id,
          origin: { x: -58.5, z: 51.5 },
          direction: { x: -1, z: 0 },
          base: 14,
          multiplier: 1,
          type: 'bullet',
          knockback: 0,
          stagger: 0,
        });
        const chips = barsInternals(armorBars).chips;
        expect(chips.get(armored.id)!.from).toBe(1);
        expect(chips.get(armored.id)!.last).toBeLessThan(1);
      } finally {
        armorBars.dispose();
        w.systems.infected!.release(armored);
      }
      w.physics.world!.createCollider(ColliderDesc.cuboid(0.7, 2, 0.7).setTranslation(-60.7, 2, 52.3));
      w.physics.world!.step();
      bars.update(camera, 1280, 720);
      expect(bars.count, 'full-height solid cover still hides the bar').toBe(0);
    } finally {
      bars.dispose();
      boundsProbe.mockRestore();
      topProbe.mockRestore();
    }
  } finally {
    occlusion.world.dispose();
  }
}, 120_000);

test('L4: every contact archetype interrupts approach/lure and attacks within 3 s; soldiers remain biteable and corgi protected', async () => {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const ai = world.systems.infected!,
      courier = world.entities.get(1)!;
    vi.spyOn(ai.director, 'update').mockImplementation(() => {});
    for (const e of [...ai.active]) ai.release(e);
    // PO 2026-12-16: L4 has no wall any more; the shared wire vault is checked on one old wire slot placed by hand.
    const slot = l4WallSlots[7],
      rail = world.entities.get(world.systems.barricades!.spawn(slot))!;
    rail.archetype = 'l4.wire-wall';
    const seg = l4PerimeterSegments[7];
    world.solids.setBarrier(slot.id, { x: seg.x, z: seg.z, y: 0.56, halfY: 0.56, halfX: seg.length / 2 + 0.01, halfZ: 0.2 });
    expect(rail.barricade?.intact).toBe(true);
    const railAt = rail.transform;
    for (const archetype of l4InfectedArchetypes.filter(a => a !== 'infected.crawler')) {
      const climber = world.entities.get(ai.spawn(archetype, { x: railAt.x, z: railAt.z - 1.1 }))!;
      const occupiedLanding = { x: railAt.x, z: railAt.z + 0.9, y: 1, halfY: 1, halfX: 1, halfZ: 0.6 };
      ai.infectedNav.setBlocker(990_401, occupiedLanding, true);
      expect(world.systems.barricades!.vault(climber, rail), `${archetype}: occupied landing cannot start a vault`).toBe(false);
      expect(climber.infected!.vault).toBeUndefined();
      ai.infectedNav.setBlocker(990_401, occupiedLanding, false);
      expect(world.systems.barricades!.vault(climber, rail), `${archetype}: enters the authored wire vault`).toBe(true);
      const vault = climber.infected!.vault!;
      world.tick = vault.started + 18;
      world.systems.barricades!.vault(climber);
      expect(climber.transform.z, 'lift before crossing the full-height wire').toBeCloseTo(vault.from.z);
      expect(climber.transform.y).toBeGreaterThan(1.12 + 0.35);
      world.tick = vault.started + 60;
      world.systems.barricades!.vault(climber);
      expect(climber.transform.z).toBeGreaterThan(railAt.z);
      expect(climber.infected!.vault).toBeUndefined();
      ai.release(climber);
    }
    Object.assign(courier.transform, { x: -17, z: 3 });
    const distraction = spawnDummy(world, 'test.noise-source', { x: -27, z: 3 }, { faction: 'environment' });
    // Bite/script conversion keeps the person's identity but must receive the
    // same health/bar/damage contract as pooled, scripted and director spawns.
    const outbreak = world.systems.npcs!.civilians.outbreak!;
    for (const model of ['npc.national-guard', 'npc.firefighter-alive', 'npc.civilian-man-a']) {
      const e = world.entities.get(outbreak.spawnPedestrian({ x: -16, z: 3 }, { model }))!;
      outbreak.turnNow(e);
      e.transform.yaw = Math.PI;
      e.infected!.heardTargetId = 1;
      expect(barEligible(e, courier.transform, infectedDef(e.archetype).bar === true), `converted ${model} has a bar`).toBe(true);
      expect(
        world.systems.combat!.damage.apply({
          attackId: e.id,
          actionId: 'weapon.army-mg',
          sourceId: 1,
          targetId: e.id,
          origin: { x: e.transform.x + 3, z: e.transform.z },
          direction: { x: -1, z: 0 },
          base: 1,
          multiplier: 1,
          type: 'bullet',
          knockback: 0,
          stagger: 0,
        }),
        `converted ${model} takes flank damage`,
      ).toBeGreaterThan(0);
      ai.release(e);
    }
    {
      // PO 11-29: an infected blow that empties a human turns it (same entity) instead of leaving a body; at a full
      // cap the body waits down with open eyes and rises once a slot frees.
      const human = world.entities.get(outbreak.spawnPedestrian({ x: -16, z: 3 }, { model: 'npc.civilian-man-a' }))!;
      const brute = world.entities.get(ai.spawn('infected.brute', { x: -18, z: 3 }))!;
      const tick0 = world.tick;
      human.health.current = 5;
      world.systems.combat!.damage.apply({
        attackId: 912_001,
        actionId: 'infected.charge',
        sourceId: brute.id,
        targetId: human.id,
        origin: brute.transform,
        direction: { x: 1, z: 0 },
        base: 30,
        multiplier: 1,
        type: 'melee',
        knockback: 0,
        stagger: 0,
        knockdownTicks: 72,
      });
      expect(human.infection, 'a fatal infected hit starts the turn').toBeDefined();
      expect(human.civilian!.state).not.toBe('finished');
      ai.release(brute);
      const slot = vi.spyOn(ai.population, 'riseRoom').mockReturnValue(false);
      try {
        for (let i = 0; i < 300; i++) {
          outbreak.update();
          world.tick++;
        }
        expect(human.infection?.phase, 'no slot: the body waits with open eyes').toBe('eyes');
        expect(human.infection?.holdUntil).toBeGreaterThan(world.tick);
      } finally {
        slot.mockRestore();
      }
      for (let i = 0; i < 120 && !human.infected; i++) {
        outbreak.update();
        world.tick++;
      }
      expect(human.infected, 'a freed slot lets the waiting body rise').toBeDefined();
      ai.release(human);
      world.tick = tick0;
    }
    const soldier = world.entities.get(mission.state.l4!.soldierIds[1])!;
    Object.assign(soldier.transform, { x: -15, z: 5 });
    // A healthy shielded threat stays eligible beyond the ordinary 15 m
    // healthy-infected cutoff; this is the normal-zoom L4 riot-bar control.
    const distantRiot = world.entities.get(ai.spawn('infected.riot', { x: courier.transform.x + 16, z: courier.transform.z }))!;
    expect(distantRiot.health.current).toBe(distantRiot.health.max);
    expect(distantRiot.combat?.shield, 'riot actor carries its authored shield').toBeTruthy();
    expect(
      barEligible(distantRiot, courier.transform, infectedDef(distantRiot.archetype).bar === true),
      'healthy riot at 16 m keeps its health bar',
    ).toBe(true);
    ai.release(distantRiot);
    const contactOrigin = { ...courier.transform };
    const distantAlpha = world.entities.get(ai.spawn('infected.alpha', { x: courier.transform.x + 16, z: courier.transform.z }))!;
    const distantRunner = world.entities.get(ai.spawn('infected.runner', { x: courier.transform.x + 16, z: courier.transform.z }))!;
    expect(
      barEligible(distantAlpha, courier.transform, infectedDef(distantAlpha.archetype).bar === true),
      'Alpha always keeps its mandatory bar',
    ).toBe(true);
    const priorLevel = world.level;
    bindL10LabFixture(world);
    distantAlpha.infected!.pursuit = true;
    expect(
      barEligible(distantAlpha, courier.transform, true, new Set([distantAlpha.id]), false, false, { level: world.level }),
      'pursuing Mega is hidden before L10 cure installation',
    ).toBe(false);
    expect(
      barEligible(distantAlpha, courier.transform, true, undefined, false, false, { level: world.level }),
      'pursuing Mega bar appears after L10 cure installation',
    ).toBe(true);
    delete distantAlpha.infected!.pursuit;
    world.level = priorLevel;
    distantAlpha.health.current--;
    expect(
      barEligible(distantAlpha, courier.transform, infectedDef(distantAlpha.archetype).bar === true),
      'damaged Alpha keeps its bar beyond 15 m',
    ).toBe(true);
    expect(
      barEligible(distantRunner, courier.transform, infectedDef(distantRunner.archetype).bar === true),
      'unengaged ordinary infected has no bar',
    ).toBe(false);
    distantRunner.health.current--;
    expect(barEligible(distantRunner, courier.transform, true), 'ally-only damage does not reveal a bar').toBe(false);
    for (const type of ['bullet', 'melee', 'explosive', 'status'] as const) {
      delete distantRunner.infected!.hitByPlayer;
      world.systems.combat!.damage.apply({
        attackId: 7,
        actionId: 'weapon.test',
        sourceId: 1,
        targetId: distantRunner.id,
        origin: distantRunner.transform,
        direction: { x: 0, z: 0 },
        base: 0.1,
        multiplier: 1,
        type,
        knockback: 0,
        stagger: 0,
      });
      expect(distantRunner.infected!.hitByPlayer, type).toBe(true);
      expect(barEligible(distantRunner, courier.transform, true), 'player hit survives distance').toBe(true);
    }
    // The runner stands on the authored road; fuel patches now require unpaved ground.
    let fireId: number | null = null;
    for (const [x, z] of [
      [0, 8],
      [0, -8],
      [8, 0],
      [-8, 0],
      [0, 16],
      [0, -16],
    ]) {
      fireId = world.systems.hazards!.ignitePatch({ x: distantRunner.transform.x + x, z: distantRunner.transform.z + z }, 1, 2);
      if (fireId !== null) break;
    }
    expect(fireId, 'a nearby unpaved fuel patch is available').not.toBeNull();
    const fire = world.entities.get(fireId!)!;
    delete distantRunner.infected!.hitByPlayer;
    world.systems.combat!.damage.apply({
      attackId: 8,
      actionId: 'hazard.fire',
      sourceId: fire.id,
      targetId: distantRunner.id,
      origin: fire.transform,
      direction: { x: 0, z: 0 },
      base: 0.1,
      multiplier: 1,
      type: 'status',
      knockback: 0,
      stagger: 0,
    });
    expect(distantRunner.infected!.hitByPlayer, 'weapon ground fire retains player attribution').toBe(true);
    expect(barEligible(soldier, courier.transform, false), 'following soldier always keeps a bar').toBe(!!soldier.civilian?.ally?.follow);
    delete distantRunner.infected!.hitByPlayer;
    distantRunner.transform.x = courier.transform.x + 3;
    expect(barEligible(distantRunner, courier.transform, true), 'near idle zombie stays hidden').toBe(false);
    distantRunner.infected!.heardTargetId = 1;
    expect(barEligible(distantRunner, courier.transform, true), 'near courier target shows bar').toBe(true);
    distantRunner.infected!.heardTargetId = soldier.id;
    expect(barEligible(distantRunner, courier.transform, true), 'targeting an ally does not reveal a bar').toBe(false);
    distantRunner.infected!.hitByPlayer = true;
    distantRunner.health.current = 0;
    expect(barEligible(distantRunner, courier.transform, true), 'dead player-hit zombie has no bar').toBe(false);
    ai.release(distantAlpha);
    ai.release(distantRunner);
    const reused = world.entities.get(ai.spawn('infected.runner', { x: courier.transform.x + 20, z: courier.transform.z }))!;
    expect(reused.infected!.hitByPlayer, 'pool reuse clears player-hit history').toBe(false);
    ai.release(reused);
    for (const archetype of [...l4InfectedArchetypes, 'infected.alpha'])
      for (const state of ['attracted', 'attack', 'stagger'] as const) {
        // New Alpha grabs throw the courier. Each independent contact probe starts at the same position.
        world.solids.relocate(courier, contactOrigin, 'scripted.teleport');
        courier.health.current = courier.health.max;
        const e = world.entities.get(
          ai.spawn(
            archetype,
            { x: -17, z: 3.8 },
            { yaw: Math.PI, ...(archetype === 'infected.alpha' ? { alphaType: 'brute' as const } : {}) },
          ),
        )!;
        e.infected!.heardTargetId = 1;
        expect(
          barEligible(e, courier.transform, infectedDef(archetype).bar === true),
          `${archetype}: hostile live L4 spawn has a bar`,
        ).toBe(true);
        expect(e.health.max, `${archetype}: positive health`).toBeGreaterThan(0);
        const flankDamage = world.systems.combat!.damage.apply({
          attackId: world.tick + e.id,
          actionId: 'weapon.army-mg',
          sourceId: 1,
          targetId: e.id,
          origin: { x: e.transform.x + 3, z: e.transform.z },
          shotOrigin: { x: e.transform.x + 3, z: e.transform.z },
          direction: { x: -1, z: 0 },
          base: 1,
          multiplier: 1,
          type: 'bullet',
          knockback: 0,
          stagger: 0,
        });
        expect(flankDamage, `${archetype}: a flank shot always moves its health bar`).toBeGreaterThan(0);
        e.infected!.state = state;
        e.infected!.scripted = { x: -27, z: 3 };
        e.noiseTarget = { id: distraction, until: world.tick + 600 };
        if (e.infected!.human) {
          e.infected!.human.mode = 'attracted';
          e.infected!.human.search.completeApproach = true;
        }
        if (state === 'attack') {
          e.infected!.until = world.tick + 21;
          e.infected!.heardTargetId = soldier.id;
          e.combat!.attacking = true;
        }
        const before = world.tick;
        // Keep the loaded campaign and its D-FAIR collision/target registries;
        // isolate the enemy brain from unrelated army gunfire during this probe.
        for (let tick = 0; tick < 180; tick++) {
          world.tick++;
          ai.update();
        }
        const hit = world.events
          .events(before)
          .find(event => event.type === 'infected.attack' && event.sourceId === e.id && event.targetId === 1 && event.amount > 0);
        expect(hit, `${archetype} ${state}: contact must land through its telegraph within 3 s`).toBeDefined();
        expect(hit!.tick - before).toBeLessThanOrEqual(180);
        expect(courier.health.current).toBeLessThan(courier.health.max);
        ai.release(e);
      }
    // The L4 job director must hand non-Brutes to their own brains instead of requesting rejected charge/slam moves.
    {
      const state = mission.state.l4!,
        savedIds = state.alphaIds,
        savedJobs = state.director.alphaJobs;
      const controller = directorInternals(l4Internals(l4Of(mission)!).director);
      const orders = vi.spyOn(ai, 'startSpecial'),
        pressure = vi.spyOn(ai, 'press');
      try {
        for (const alphaType of ['thrower', 'armoured'] as const) {
          const alpha = world.entities.get(ai.spawn('infected.alpha', { x: 0, z: 0 }, { alphaType }))!;
          state.alphaIds = [alpha.id];
          state.director.alphaJobs = [{ alphaId: alpha.id, job: 'line', stage: 'charge', startedAt: world.tick }];
          controller.alphaJobs();
          expect(
            pressure.mock.calls.some(call => call[0] === alpha.id),
            alphaType,
          ).toBe(true);
          expect(
            orders.mock.calls.some(call => call[0] === alpha.id && (call[1] === 'alpha.charge' || call[1] === 'alpha.ground-slam')),
            alphaType,
          ).toBe(false);
          ai.release(alpha);
        }
        const site = l4BreachSite('west');
        const alpha = world.entities.get(ai.spawn('infected.alpha', site.stage, { alphaType: 'brute' }))!;
        Object.assign(alpha.transform, site.stage);
        state.alphaIds = [alpha.id];
        state.director.alphaJobs = [{ alphaId: alpha.id, job: 'west', breach: 'west', stage: 'charge', startedAt: world.tick }];
        const visible = vi.spyOn(ai.director, 'inPlayerView').mockReturnValue(false);
        try {
          controller.alphaJobs();
          const approach = alpha.infected!.scripted;
          expect(approach, 'offscreen Brute approaches the wire instead of retrying a hidden windup').toBeDefined();
          expect(Math.hypot(approach!.x - site.centre.x, approach!.z - site.centre.z)).toBeLessThan(3);
        } finally {
          visible.mockRestore();
          ai.release(alpha);
        }
      } finally {
        state.alphaIds = savedIds;
        state.director.alphaJobs = savedJobs;
        orders.mockRestore();
        pressure.mockRestore();
      }
    }
    for (const actor of world.entities.iterate()) if (actor.companion) actor.hidden = true;
    Object.assign(courier.transform, { x: -25, z: 3 });
    Object.assign(soldier.transform, { x: -17, z: 3 });
    for (const human of world.entities.iterate()) if (human.civilian && human.id !== soldier.id) human.hidden = true;
    // A courier within the scripted notice radius owns the handoff even when
    // an army soldier is at contact range.
    const arrival = world.entities.get(ai.spawn(l4InfectedArchetypes[0], { x: -17, z: 3.8 }))!;
    mission.state.l4!.origin[arrival.id] = 3;
    arrival.infected!.scripted = { x: -27, z: 3 };
    world.tick++;
    ai.update();
    expect(arrival.infected!.scripted, 'nearby courier interrupts the authored arrival').toBeUndefined();
    expect(arrival.infected!.heardTargetId).toBe(1);
    ai.release(arrival);
    soldier.hidden = false;
    soldier.civilian!.state = 'calm';
    soldier.civilian!.panic!.graceUntil = 0;
    const riot = world.entities.get(ai.spawn('infected.riot', { x: -17, z: 3.8 }))!;
    const before = world.tick;
    for (let tick = 0; tick < 90; tick++) {
      world.tick++;
      ai.update();
    }
    expect(
      world.events
        .events(before)
        .some(event => event.type === 'civilian.grabbed' && event.sourceId === riot.id && event.targetId === soldier.id),
    ).toBe(true);
    const corgi = [...world.entities.iterate()].find(e => e.companion)!;
    expect(world.events.events().some(event => event.type === 'infected.attack' && event.targetId === corgi.id)).toBe(false);
    // Native arrivals can be penned against the cellar-yard sheds by their
    // authored endpoint. A courier in their normal sight range must interrupt
    // that route and draw a response within the same three-second bound.
    for (const e of world.entities.iterate()) if (e.civilian) e.hidden = true;
    Object.assign(courier.transform, { x: -17, z: 3, yaw: 0 });
    for (const archetype of l4InfectedArchetypes) {
      courier.health.current = courier.health.max;
      const at = Array.from({ length: 32 }, (_, k) => ({
        x: courier.transform.x + Math.cos((k * Math.PI) / 16) * 5,
        z: courier.transform.z + Math.sin((k * Math.PI) / 16) * 5,
      })).find(
        p => ai.nav.clear(p.x, p.z, 0.6) && ai.hearing.lineOfSight({ ...p, y: 0.7 } as typeof courier.transform, courier.transform),
      )!;
      expect(at, `${archetype}: visible approach fixture`).toBeDefined();
      const e = world.entities.get(ai.spawn(archetype, at, { yaw: -Math.atan2(courier.transform.z - at.z, courier.transform.x - at.x) }))!;
      expect(ai.hearing.notices(e, courier.transform, 1), `${archetype}: normal senses see the courier`).toBe(true);
      e.infected!.state = 'attracted';
      e.infected!.scripted = { x: -27, z: 3 };
      if (e.infected!.human) {
        e.infected!.human.mode = 'attracted';
        e.infected!.human.search.completeApproach = true;
      }
      const start = { ...e.transform },
        before = world.tick;
      for (let tick = 0; tick < 180; tick++) {
        world.tick++;
        ai.update();
      }
      expect(e.infected!.scripted, `${archetype}: visible player interrupts authored arrival`).toBeUndefined();
      expect(
        Math.hypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z),
        `${archetype}: route resumes toward player`,
      ).toBeLessThan(Math.hypot(start.x - courier.transform.x, start.z - courier.transform.z));
      expect(world.tick - before).toBe(180);
      ai.release(e);
    }
    // Normal perception retains the route behind real cover, outside hearing.
    // The former L4 shortcut detected the courier through this shed at 6 m.
    courier.health.current = courier.health.max;
    Object.assign(courier.transform, { x: -35, z: -3 });
    for (const archetype of l4InfectedArchetypes) {
      const e = world.entities.get(ai.spawn(archetype, { x: -33, z: -8.5 }, { yaw: Math.PI }))!;
      delete e.emerging;
      delete e.infectionRise;
      expect(e.pendingAdmission, `${archetype}: shed-side probe is admitted`).toBeUndefined();
      const corgi = [...world.entities.iterate()].find(actor => actor.companion)!;
      corgi.hidden = true;
      expect(world.systems.combat!.query.visible(e.transform, courier.transform), `${archetype}: shed-side probe is occluded`).toBe(false);
      e.infected!.state = 'attracted';
      e.infected!.scripted = { x: -27, z: -8.5 };
      if (e.infected!.human) {
        e.infected!.human.mode = 'attracted';
        e.infected!.human.targetId = 0;
        e.infected!.human.hasGoal = false;
        e.infected!.human.search.completeApproach = true;
      }
      const distance = Math.hypot(e.transform.x - courier.transform.x, e.transform.z - courier.transform.z);
      expect(distance).toBeLessThanOrEqual(6);
      world.tick++;
      ai.update();
      expect(e.infected!.heardTargetId, `${archetype}: no through-cover target acquisition`).not.toBe(courier.id);
      expect(e.infected!.scripted, `${archetype}: unheard, occluded courier does not cancel travel`).toBeDefined();
      ai.release(e);
    }
    // The same roles still attack in the adjacent levels. Their ordinary
    // perception remains unchanged: only L4 assigns these approach scripts.
    for (const level of ['L3', 'L5'] as const) {
      const other = await loadLevel(level, 1);
      try {
        const ai = other.systems.infected!,
          p = other.entities.get(1)!;
        vi.spyOn(ai.director, 'update').mockImplementation(() => {});
        for (const e of [...ai.active]) ai.release(e);
        for (const e of other.entities.iterate()) if (e.civilian) e.hidden = true;
        delete p.hidden;
        delete p.passengerOf;
        delete p.attachedTo;
        const nav = ai.nav;
        let cell = -1,
          nearest = Infinity;
        for (let i = 0; i < nav.blocked.length; i++) {
          const x = nav.x(i),
            z = nav.z(i),
            distance = Math.hypot(x - p.transform.x, z - p.transform.z);
          if (distance < nearest && nav.clear(x, z, 0.6) && nav.clear(x + 0.8, z, 0.4)) {
            cell = i;
            nearest = distance;
          }
        }
        expect(cell).toBeGreaterThanOrEqual(0);
        Object.assign(p.transform, {
          x: nav.x(cell),
          z: nav.z(cell),
          y: 0.7 + (other.systems.districts?.pavingHeight(nav.x(cell), nav.z(cell)) ?? 0),
        });
        for (const archetype of l4InfectedArchetypes) {
          p.health.current = p.health.max;
          const e = other.entities.get(ai.spawn(archetype, { x: p.transform.x + 0.8, z: p.transform.z }))!;
          const before = other.tick;
          for (let tick = 0; tick < 180; tick++) {
            other.tick++;
            ai.update();
          }
          expect(
            other.events.events(before).some(event => event.type === 'infected.attack' && event.sourceId === e.id && event.targetId === 1),
            `${level} ${archetype}`,
          ).toBe(true);
          ai.release(e);
        }
      } finally {
        other.dispose();
      }
    }
    // Refuge groups at a full door must spread to distinct spots or choose another door.
    const refugeOutbreak = world.systems.npcs!.civilians.outbreak!,
      door = refugeOutbreak.refuges.find(r => r.id === 'refuge-door-22')!;
    const ids = mission.state.l4!.residentIds.slice(0, 10),
      people = ids.map(id => world.entities.get(id)!);
    for (const person of world.entities.iterate()) if (person.civilian) person.hidden = !ids.includes(person.id);
    people.forEach(person => {
      person.transform.x = door.x - 8;
      person.transform.z = door.z;
      person.civilian!.panic!.target = null;
    });
    const assigned: { x: number; z: number }[] = [];
    for (const person of people.slice(0, 9)) {
      const spot = outbreakInternals(refugeOutbreak).refugeSpot(person, door);
      if (spot) {
        expect(
          assigned.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) >= 0.85),
          'shelter spots keep a body-width gap',
        ).toBe(true);
        person.civilian!.panic!.target = spot;
        assigned.push(spot);
      }
    }
    expect(assigned.length).toBeGreaterThanOrEqual(8);
    const last = people[9];
    last.civilian!.state = 'flee';
    last.civilian!.threat.x = door.x + 5;
    last.civilian!.threat.z = door.z;
    last.civilian!.panic!.target = null;
    last.civilian!.panic!.refuge = null;
    last.civilian!.panic!.repickAt = 0;
    outbreakInternals(refugeOutbreak).flee(last);
    expect(last.civilian!.panic!.target, 'a full refuge must route elsewhere instead of overlapping a settled person').not.toEqual(
      assigned[0],
    );
    expect(last.civilian!.panic!.refuge).not.toBe(door.id);
    for (const [i, spot] of assigned.entries()) {
      const person = people[i],
        c = person.civilian!,
        d = Math.hypot(spot.x - door.x, spot.z - door.z);
      delete c.ally;
      c.state = 'flee';
      c.story = null;
      Object.assign(person.transform, { x: spot.x + (spot.x - door.x) / d, z: spot.z + (spot.z - door.z) / d });
      c.panic!.target = spot;
      c.panic!.refuge = door.id;
      c.panic!.repickAt = world.tick + 100_000;
      delete c.panic!.doorAt;
      c.path.length = 0;
      c.goal = -1;
    }
    const queued = people.slice(0, assigned.length);
    // This door stays shut: nobody is gone before it while she can see them. She watches for a while, then leaves.
    const watching = 600;
    for (let tick = 0; tick < watching + 1200 && queued.some(e => !e.hidden); tick++) {
      if (tick === watching) {
        expect(
          queued.every(e => !e.hidden),
          'nobody vanishes before a shut door in her sight',
        ).toBe(true);
        world.entities.get(1)!.transform.x = door.x - 90;
        world.systems.infected!.director.camera.x = door.x - 90;
      }
      world.tick++;
      world.systems.npcs!.update();
      const idle = queued.filter(
        e =>
          !e.hidden && e.civilian!.state === 'calm' && e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.anchor === 'refuge/shelter',
      );
      for (let i = 0; i < idle.length; i++)
        for (const other of idle.slice(i + 1))
          expect(
            Math.hypot(idle[i].transform.x - other.transform.x, idle[i].transform.z - other.transform.z),
            'idle shelter figures retain both body radii',
          ).toBeGreaterThanOrEqual(0.7);
    }
    expect(
      queued.every(e => e.hidden),
      'the spaced refuge queue walks to the doorway and enters shelter',
    ).toBe(true);
  } finally {
    world.dispose();
  }
}, 300_000);

async function checkOutsideWireRouting(): Promise<void> {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.loadCheckpoint('turn');
    const state = mission.state.l4!,
      ai = world.systems.infected!;
    expect(state.phase).toBe('war');
    for (const e of [...ai.active]) ai.release(e);
    // Keep the route test focused on perimeter navigation rather than the camp's soldiers killing the test actor.
    for (const e of world.entities.iterate()) if (e.civilian && e.id !== 1) e.hidden = true;
    // PO 2026-12-16: no wall. An arrival just outside the old wire line walks straight in to the courier.
    expect(
      [...world.entities.iterate()].some(e => e.barricade?.slot.groupId === 'l4-wall'),
      'no wall segment exists',
    ).toBe(false);
    const perimeter = l4.perimeter;
    const id = ai.spawn('infected.runner', { x: -20, z: perimeter.z1 + 1.4 });
    const infected = world.entities.get(id)!,
      player = world.entities.get(1)!;
    ai.press(id, 1, world.tick + 900, 1);
    let closest = Infinity;
    for (let tick = 0; tick < 900 && closest > 2.5; tick++) {
      world.update();
      closest = Math.min(closest, Math.hypot(infected.transform.x - player.transform.x, infected.transform.z - player.transform.z));
    }
    expect(closest, 'an infected outside the old wire line reaches the courier in the camp within 15 s').toBeLessThanOrEqual(2.5);
  } finally {
    world.dispose();
  }

  // Replay real perimeter arrivals: a clear route must not retain an idle
  // exterior waypoint after a breach opens (including a hull-blocked approach).
  const { world: replay, mission: campaign } = await loadMission('L4', 1);
  try {
    const nav = replay.systems.infected!.nav;
    const streetEntry = nav.nearestCell(-64, -39.5, 0.45);
    for (const index of [20, 22]) {
      const [x, z] = l4CollapseGroups[index];
      const cell = nav.nearestCell(x, z, 0.45);
      expect(cell, `L4 collapse encounter ${index} has a walkable spawn`).toBeGreaterThanOrEqual(0);
      expect(nav.path(cell, streetEntry, [], 1000000), `L4 collapse encounter ${index} can reach western Harbor`).toBeTruthy();
      const routeDistance = Math.min(
        ...l4.finale.route.slice(1).map(([bx, bz], i) => {
          const [ax, az] = l4.finale.route[i],
            dx = bx - ax,
            dz = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(x - ax - t * dx, z - az - t * dz);
        }),
      );
      expect(routeDistance, `L4 collapse encounter ${index} leaves the cellar route clear`).toBeGreaterThan(8);
    }
    const windows = new Map<number, { tick: number; x: number; z: number; travel: number }[]>();
    const stopped = new Map<number, unknown>();
    let breachState = '';
    const hits = new Map<number, number[]>();
    replay.events.on('barricade.damaged', event => {
      if (event.type === 'barricade.damaged' && event.amount > 0)
        hits.set(event.sourceId, [...(hits.get(event.sourceId) ?? []), event.tick]);
    });
    // Only query expensive connectivity when an actor has actually stopped for the full observation window.
    const result = runL4(replay, campaign, 'complete', {
      seed: 1,
      god: true,
      maxSeconds: 520,
      stopWhen: () => {
        let goal: number | undefined;
        const breaches = JSON.stringify(campaign.state.l4!.breaches);
        if (breaches !== breachState) {
          windows.clear();
          breachState = breaches;
        }
        const seen = new Set<number>();
        for (const e of replay.systems.infected!.active) {
          // The town-hall siren holds its lured bodies at the horns for its 25 s by design (PO 2026-12-16).
          if (e.health.current <= 0 || e.hidden || e.emerging || sirenLured(e)) continue;
          const { x, z } = e.transform,
            p = l4.perimeter;
          if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) continue;
          if (
            !l4PerimeterWalls.some(
              w => !(Math.hypot(Math.max(0, Math.abs(x - w.x) - w.halfX), Math.max(0, Math.abs(z - w.z) - w.halfZ)) > 2),
            )
          )
            continue;
          seen.add(e.id);
          const rows = windows.get(e.id) ?? [],
            last = rows.at(-1);
          const travel = (last?.travel ?? 0) + (last ? Math.hypot(x - last.x, z - last.z) : 0);
          rows.push({ tick: replay.tick, x, z, travel });
          while (rows.length && rows[0].tick < replay.tick - 301) rows.shift();
          windows.set(e.id, rows);
          if (rows.length > 301 && travel - rows[0].travel < 0.1) {
            if (goal === undefined) {
              const player = replay.entities.get(1)!;
              goal = nav.nearestCell(player.transform.x, player.transform.z, 0.35);
            }
            const from = nav.nearestCell(x, z, e.combat?.radius ?? 0.35);
            if (from < 0 || goal < 0 || !nav.path(from, goal, [], 1000000)) continue;
            const damageTicks = (hits.get(e.id) ?? []).filter(t => t >= rows[0].tick && t <= replay.tick);
            // Repeated damage to the rail is active combat, not a lost route. Neither is a body that holds a live route but is
            // hemmed in by the crowd at the wall (about 16 living and dead neighbours in the observed jam).
            let crowd = 0;
            for (const other of replay.entities.iterate())
              if (other !== e && other.infected && !other.hidden && Math.hypot(other.transform.x - x, other.transform.z - z) < 1.2) crowd++;
            const hemmedIn = crowd >= 8 && (e.infected?.path?.length ?? 0) > 0;
            if (damageTicks.length < 2 && !hemmedIn && !stopped.has(e.id))
              stopped.set(e.id, {
                id: e.id,
                start: rows[0].tick,
                end: replay.tick,
                position: { ...e.transform },
                scripted: e.infected?.scripted,
                damageTicks,
                job: structuredClone(campaign.state.l4!.director.alphaJobs.find(j => j.alphaId === e.id)),
                breaches: structuredClone(campaign.state.l4!.breaches),
              });
          }
        }
        for (const id of windows.keys()) if (!seen.has(id)) windows.delete(id);
        return false;
      },
    });
    expect(result.outcome).toBe('complete');
    expect([...stopped.values()], 'real perimeter actors keep routing through an available entrance').toEqual([]);
  } finally {
    replay.dispose();
  }
}
