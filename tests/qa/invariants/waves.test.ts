import { l8LegWaves } from '../../../src/levels/L8/data/legWaves';
import { expect, test, vi } from 'vitest';
import { loadLevel } from './world';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { l2, l2TruckPath } from '../../../src/levels/L2/data';
import { l3 } from '../../../src/levels/L3/data';
import { l6, l6Entries, l6Doors, l6SpawnCandidates } from '../../../src/levels/L6/data';
import { LevelSevenEncounters } from '../../../src/levels/L7/LevelSevenEncounters';
import { l7Encounters } from '../../../src/levels/L7/data';
import { cureEncounters, cureEncounterSlots } from '../../../src/levels/L10/encounters';
import { cornerWalkM, followUnseen, type UnseenArrival } from '../../helpers/unseenWaves';
import { runLevel } from '../../../tools/sim-runner/levels';
import { followFrustum } from '../../../tools/qa/acceptance/frustum';
import { l4, l4Route, l4RoutePose, l4ConvoyStations } from '../../../src/levels/L4/data';
import { l4BreachSite } from '../../../src/levels/L4/perimeter';
import { l1Of } from '../../../src/levels/L1/access';
import { l2Of } from '../../../src/levels/L2/access';
import { l3Of } from '../../../src/levels/L3/access';
import { l6Of } from '../../../src/levels/L6/access';
import { l7EncountersOf } from '../../../src/levels/L7/services';
import { l8Of } from '../../../src/levels/L8/access';
import { l10EncountersOf } from '../../../src/levels/L10/services';
import { l4Of } from '../../../src/levels/L4/access';
import { testInternals as l2Internals } from '../../../src/levels/L2/LevelTwoRescue';
import { testInternals as l3Internals } from '../../../src/levels/L3/LevelThreeCollapse';
import { arrive } from '../../../src/levels/L4/war/convoy';
import { turn } from '../../../src/levels/L4/war/population';
import { testInternals as l6Internals } from '../../../src/levels/L6/LevelSixSubway';
import { testInternals as l7Internals } from '../../../src/levels/L7/LevelSevenEncounters';

const failure = (authored: number, ids: number[]) => ids.length !== authored || ids.some(id => id <= 0);
function observed(world: SimWorld, ids: number[]) {
  return ids.filter(id => {
    const e = world.entities.get(id);
    return e && !e.hidden && !e.pendingAdmission && e.infected && !e.infected.hidden;
  });
}
function reach(
  w: SimWorld,
  ids: number[] | (() => number[]),
  goal: (id: number, x: number, z: number) => boolean,
  frames = 1800,
  beforeTick?: () => void,
  retire = false,
  expectedCount = 0,
) {
  const admitted = new Set<number>(),
    reached = new Set<number>();
  const current = () => (typeof ids === 'function' ? ids() : ids);
  for (let tick = 0; tick < frames && reached.size < Math.max(expectedCount, current().length); tick++) {
    // Isolate navigation from damage: an ally killing an arrival before it reaches the test area is not a routing failure.
    for (const id of current()) {
      const e = w.entities.get(id);
      if (e) e.health.current = e.health.max = 1_000_000;
    }
    beforeTick?.();
    followFrustum(w);
    w.update();
    for (const id of observed(w, current())) {
      admitted.add(id);
      const e = w.entities.get(id)!;
      if (!e.emerging && goal(id, e.transform.x, e.transform.z)) {
        reached.add(id);
        if (retire) w.systems.infected!.release(e);
      }
    }
  }
  if (reached.size < Math.max(expectedCount, current().length))
    console.log(
      `[qa:invariants] unreached identities: ${JSON.stringify(
        current()
          .filter(id => !reached.has(id))
          .map(id => {
            const e = w.entities.get(id),
              brain = e?.infected?.human,
              target = brain && w.entities.get(brain.targetId);
            return {
              id,
              at: e?.transform,
              mode: brain?.mode,
              goal: brain && [brain.goalX, brain.goalZ],
              target: target && { id: target.id, at: target.transform },
              pending: e?.pendingAdmission,
              hidden: e?.hidden,
              emerging: e?.emerging,
            };
          }),
      )}`,
    );
  return { admitted: admitted.size, reached: reached.size, admittedIds: [...admitted], reachedIds: [...reached] };
}
async function withWorld(id: Parameters<typeof loadLevel>[0], tier: 'high' | 'low', action: (world: SimWorld) => void) {
  const w = await loadLevel(id, 1, tier);
  try {
    w.systems.combat!.damage.god = true;
    followFrustum(w);
    action(w);
  } finally {
    vi.restoreAllMocks();
    w.dispose();
  }
}

// Finite authored waves/alarms, including late mission controllers. Resident wandering populations are not waves.
// Counts are read from authoring data or the explicit controller batch contract, never inferred from the event count.
for (const tier of ['high', 'low'] as const)
  test(`5 @nightly authored wave census ${tier}: L1, L2, L3, L6, L7, L8 and L10`, async () => {
    const errors: string[] = [],
      receipt: Record<string, { authored: number; spawned: number; admitted: number; reached?: number }> = {};
    const record = (key: string, authored: number, ids: number[], w: SimWorld, movement?: { admitted: number; reached: number }) => {
      receipt[key] = {
        authored,
        spawned: ids.filter(id => id > 0).length,
        admitted: movement?.admitted ?? observed(w, ids).length,
        ...(movement ? { reached: movement.reached } : {}),
      };
      if (failure(authored, ids)) errors.push(`${key}: authored ${authored}, actual IDs ${ids.filter(id => id > 0).length}`);
      if (movement && movement.reached !== authored)
        errors.push(`${key}: authored ${authored}, admitted ${movement.admitted}, reached ${movement.reached}`);
    };
    await withWorld('L1', tier, w => {
      w.update();
      l1Of(w.systems.missions)!.advance();
      for (let i = 0; i < 600; i++) w.update();
      const ids = w.systems.missions!.state.l1!.exitIds;
      record(
        'L1/lab-exits',
        5,
        ids,
        w,
        reach(w, ids, () => true),
      );
    });
    await withWorld('L2', tier, w => {
      const c = l2Internals(l2Of(w.systems.missions!)!);
      w.update();
      const s = w.systems.missions!.state.l2!;
      // Open the market after the real arrival/disembark lifecycle, rather than with the whole crew still at the fire station.
      const truck = w.entities.get(s.truckId)!,
        stop = w.systems.missions!.def.anchors['l2-truck-stop'];
      Object.assign(truck.transform, { x: stop.x, z: stop.z, yaw: l2TruckPath.at(-1)!.yaw });
      c.arrive();
      c.crewExit();
      const player = w.entities.get(1)!,
        forecourt = w.systems.missions!.def.anchors['l2-forecourt'];
      Object.assign(player.transform, forecourt);
      w.physics.playerBody!.setTranslation(player.transform, true);
      w.physics.playerBody!.setNextKinematicTranslation(player.transform);
      w.spatial.set(1, player.transform.x, player.transform.z);
      c.openDoors();
      // This is a routing census, already isolated from damage. An immortal fleeing human outside the market
      // can legitimately intercept an ambusher forever; keep perception targets in the measured goal area.
      // Movement, obstacles, the cap, stagger and the exact authored quota remain the production paths.
      const humans = w.systems.infected!.humanPerception!.humans,
        all = humans.all.bind(humans),
        get = humans.get.bind(humans),
        within = humans.within.bind(humans);
      const inMarket = (id: number) => {
        const p = w.entities.get(id)?.transform;
        return !!p && p.x >= -64 && p.x <= -36 && p.z >= -52 && p.z <= -24;
      };
      vi.spyOn(humans, 'all').mockImplementation(() => all().filter(h => inMarket(h.id)));
      vi.spyOn(humans, 'get').mockImplementation(id => (inMarket(id) ? get(id) : undefined));
      vi.spyOn(humans, 'within').mockImplementation((p, r) => within(p, r).filter(h => inMarket(h.id)));
      // Observe/protect from the first staggered arrival: an early member may cross the forecourt and chase a fleeing
      // victim away before the last member spawns. Starting observation after the batch missed that real arrival.
      const movement = reach(
        w,
        () => s.ambush.map(a => a.id),
        (_id, x, z) => x >= -64 && x <= -36 && z >= -52 && z <= -24,
        3000,
      );
      const ids = s.ambush.map(a => a.id);
      record(
        'L2/market-ambush',
        l2.rescue.ambushDoors.reduce((n, [, count]) => n + count, 0),
        ids,
        w,
        movement,
      );
    });
    await withWorld('L3', tier, w => {
      const c = l3Internals(l3Of(w.systems.missions!)!);
      c.startAttack();
      const s = w.systems.missions!.state.l3!,
        all = s.waves.slice();
      s.pending.length = 0;
      s.populated.fill(true);
      vi.spyOn(c, 'checkFallback').mockImplementation(() => {});
      // Drain each authored stream in isolation from the next phase's cap. Admission and the production spawner stay live.
      for (let wave = 0; wave < l3.attack.waves.length; wave++) {
        const entries = all.filter(q => q.wave === wave),
          earliest = Math.min(...entries.map(q => q.at));
        for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
        for (const q of entries) q.at = w.tick + q.at - earliest;
        s.waves = entries;
        const yard = l3.map.yard,
          admitted = new Set<number>(),
          reached = new Set<number>();
        for (let i = 0; i < 3600 && (entries.some(q => !q.id) || reached.size < entries.length); i++) {
          followFrustum(w);
          c.emergeWaves();
          for (const e of w.entities.iterate())
            if (e.civilian && !e.infected) {
              e.health.current = e.health.max = 1_000_000;
              delete e.infection;
            }
          for (const q of entries) {
            const e = w.entities.get(q.id);
            if (e) e.health.current = e.health.max = 1_000_000;
          }
          w.update();
          for (const id of observed(
            w,
            entries.map(q => q.id),
          )) {
            const e = w.entities.get(id)!,
              p = e.transform;
            admitted.add(id);
            if (p.x > yard.x0 - 3 && p.x < yard.x1 + 3 && p.z > yard.z0 - 3 && p.z < yard.z1 + 3) {
              reached.add(id);
              w.systems.infected!.release(e);
            }
          }
        }
        record(
          `L3/station-wave-${wave}`,
          l3.attack.waves[wave].count,
          entries.map(q => q.id),
          w,
          { admitted: admitted.size, reached: reached.size },
        );
      }
    });
    await withWorld('L6', tier, w => {
      const c = l6Internals(l6Of(w.systems.missions!)!);
      const state = w.systems.missions!.state.l6!;
      const humanNav = w.systems.infected!.nav,
        infectedNav = w.systems.infected!.infectedNav;
      expect(infectedNav).not.toBe(humanNav);
      expect(infectedNav.walls.some(wall => (wall as { navOnly?: boolean }).navOnly)).toBe(true);
      expect(humanNav.walls.some(wall => (wall as { navOnly?: boolean }).navOnly)).toBe(false);
      for (const z of [14, 15, 16]) {
        expect(infectedNav.visible({ x: 241, z }, { x: 251, z }, 0.35), 'infected cannot cross the eastern tunnel end').toBe(false);
        expect(humanNav.visible({ x: 241, z }, { x: 251, z }, 0.35), 'the evacuation route remains open to humans').toBe(true);
      }
      const hatchWall = { x: 54, y: 1, z: 11.8, halfX: 1.55, halfY: 1, halfZ: 0.18 };
      expect(infectedNav.clear(54, 12.3, 0.35), 'an open side door is a real aperture in the infected wall').toBe(true);
      w.systems.infected!.setInfectedBlocker(920_002, hatchWall, true);
      expect(infectedNav.clear(54, 12.3, 0.35), 'a closed side hatch blocks infected passage').toBe(false);
      expect(humanNav.clear(54, 12.3, 0.35), 'the hatch wall does not strand the friendly escort route').toBe(true);
      w.systems.infected!.setInfectedBlocker(920_002, hatchWall, false);
      expect(infectedNav.clear(54, 12.3, 0.35), 'breaking the hatch reopens its infected route').toBe(true);
      state.breach1At = state.breach2At = Infinity;
      // Shelter breaches may engage any resident; hatch routing probes require courier contact across the tracks.
      let courierOnly = false;
      const humans = w.systems.infected!.humanPerception!.humans,
        all = humans.all.bind(humans),
        get = humans.get.bind(humans),
        within = humans.within.bind(humans);
      vi.spyOn(humans, 'all').mockImplementation(() => all().filter(h => !courierOnly || h.id === 1));
      vi.spyOn(humans, 'get').mockImplementation(id => (!courierOnly || id === 1 ? get(id) : undefined));
      vi.spyOn(humans, 'within').mockImplementation((p, r) => within(p, r).filter(h => !courierOnly || h.id === 1));
      const measured = new Set<number>(),
        apply = w.systems.combat!.damage.apply.bind(w.systems.combat!.damage);
      // An immortal route probe must also be protected from repeated gunfire stagger.
      vi.spyOn(w.systems.combat!.damage, 'apply').mockImplementation(hit =>
        hit.targetId === 1 || measured.has(hit.targetId) ? 0 : apply(hit),
      );
      // Four at the first breach, five at the second, and one per maintenance entry.
      for (const [name, count, doors, wave] of [
        ['breach-1', 4, [0, 1], 1],
        ['breach-2', 5, [0, 1], 2],
        ['retreat-reinforcement', 1, [2], 3],
        ...l6Entries.map((entry, i) => [`entry-${i}`, entry.count, [entry.door], 4]),
      ] as [string, number, number[], number][]) {
        courierOnly = wave === 4;
        for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
        if (wave === 4) {
          const door = l6Doors[doors[0]],
            p = w.entities.get(1)!;
          Object.assign(p.transform, { x: door.x - 24, z: 15 });
          w.spatial.set(1, p.transform.x, p.transform.z);
          w.physics.playerBody!.setTranslation(p.transform, true);
          w.physics.playerBody!.setNextKinematicTranslation(p.transform);
          followFrustum(w);
          const entry = state.entries!.find(e => e.door === doors[0])!;
          entry.closedAt = w.tick || 1;
          expect(c.spawn(count, doors, wave), 'a locked hatch cannot be bypassed by another spawn caller').toBe(0);
          entry.closedAt = 0;
        }
        const before = w.systems.missions!.state.l6!.spawnLog.length;
        c.spawn(count, doors, wave);
        const ids = w.systems.missions!.state.l6!.spawnLog.slice(before).map(q => q.id);
        if (wave === 4) {
          // He walks out of the hatch first: whoever stands beside it from the first moment shuts it before his nose (0.3 s).
          for (let i = 0; i < 180 && ids.some(id => w.entities.get(id)!.emerging); i++) {
            followFrustum(w);
            w.update();
          }
          // Q-327: admission beside the platform is insufficient. Put the courier
          // on the track opposite this actual spawn and require both arrivals to
          // cross the old continuous lane cut into melee distance.
          const door = l6Doors[doors[0]],
            p = w.entities.get(1)!;
          Object.assign(p.transform, { x: door.x, z: 15 });
          w.spatial.set(1, door.x, 15);
          w.physics.playerBody!.setTranslation(p.transform, true);
          w.physics.playerBody!.setNextKinematicTranslation(p.transform);
        }
        ids.forEach(id => measured.add(id));
        record(
          `L6/${name}`,
          count,
          ids,
          w,
          reach(
            w,
            ids,
            id => {
              const e = w.entities.get(id)!;
              return (!courierOnly || (e.infected!.human?.targetId || e.infected!.heardTargetId || 1) === 1) && e.combat!.attacking;
            },
            5400,
            () => {
              // Renew the short authored cue for this route probe; a two-second pressure cue is not a path deadline.
              for (const e of w.entities.iterate())
                if (e.civilian && !e.infected) {
                  e.health.current = e.health.max = 1_000_000;
                  delete e.infection;
                }
              if (courierOnly)
                for (const id of ids) {
                  w.systems.infected!.press(id, 1, w.tick + 120);
                  w.systems.infected!.rush(id, w.entities.get(1)!.transform, w.tick + 120, true);
                }
            },
            true,
          ),
        );
      }
      // Hold knockdowns retain their pool slots. Leave all six side arrivals
      // available even after the hold budget is full, on both quality tiers.
      for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
      const player = w.entities.get(1)!;
      Object.assign(player.transform, { x: 3, z: 0 });
      w.spatial.set(1, 3, 0);
      w.physics.playerBody!.setTranslation(player.transform, true);
      followFrustum(w);
      // Announced breaches now outrank future hatches; recurring retreat filler must still reserve all six hatch arrivals.
      state.phase = 'first';
      state.arrivals = { remaining: 0, door: 0, nextAt: 0 };
      for (const entry of state.entries!) {
        entry.warnedAt = 1;
        entry.closedAt = 0;
        delete entry.brokenAt;
        const door = l6Doors[entry.door];
        w.systems.infected!.setInfectedBlocker(
          920_000 + entry.door,
          { x: door.x, y: 1, z: door.z < 15 ? 11.8 : 18.2, halfX: 1.55, halfY: 1, halfZ: 0.18 },
          false,
        );
      }
      const reserved = state.entries!.reduce((sum, entry) => sum + entry.remaining, 0);
      expect(c.spawn(60, [0, 1], 3), 'filler preserves every authored hatch slot').toBe(l6.infected - reserved);
      expect(c.spawn(1, [0, 1], 3)).toBe(0);
      state.phase = 'retreat';
      for (const entry of state.entries!) {
        const door = l6Doors[entry.door];
        Object.assign(player.transform, { x: door.x - 24, z: 15 });
        w.spatial.set(1, player.transform.x, 15);
        w.physics.playerBody!.setTranslation(player.transform, true);
        followFrustum(w);
        expect(c.spawn(entry.remaining, [entry.door], 4), 'dedicated entries retain their slots after a full hold').toBe(entry.remaining);
        entry.remaining = 0;
      }
      for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
      for (const entry of state.entries!) {
        entry.closedAt = w.tick || 1;
        delete entry.brokenAt;
      }
      const available = () =>
        l6SpawnCandidates(
          2,
          3,
          state.entries!.filter(entry => entry.closedAt && !entry.brokenAt).map(entry => entry.door),
        );
      expect(available(), 'all closed service hatches stop tunnel pressure').toEqual([]);
      state.entries!.find(entry => entry.door === 2)!.brokenAt = w.tick || 1;
      const reopened = available();
      expect(reopened, 'pressure resumes through the broken hatch only').toEqual([2]);
      expect(c.spawn(2, reopened, 3), 'the broken hatch admits the next cohort').toBe(2);
    });
    await withWorld('L6', tier, w => {
      const m = w.systems.missions!;
      m.completeObjective('shelter');
      m.completeObjective('stop');
      const s = m.state.l6!;
      delete s.arrivals;
      s.nextWave = Infinity;
      for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
      for (let i = 0; i < 30; i++) w.update();
      s.leaderX = 150;
      s.leaderZ = 15;
      for (const [i, r] of s.survivors.entries())
        w.solids.relocate(w.entities.get(r.id)!, { x: 135 + i * 1.1, z: 15, y: 1.3 }, 'test.l6-column', 1.5);
      const p = w.entities.get(1)!;
      Object.assign(p.transform, { x: 130, z: 15 });
      w.spatial.set(1, 130, 15);
      w.physics.playerBody!.setTranslation(p.transform, true);
      w.physics.playerBody!.setNextKinematicTranslation(p.transform);
      const pair = [s.survivors.find(r => r.injured)!, s.survivors[1]].map(r => w.entities.get(r.id)!);
      // Beside the courier, but outside L6's first-person personal space (fp-polish-2: followers never stand closer than its
      // radius). Placing them inside it made the first tick measure that separation push instead of the evacuees' pace.
      const beside = w.solids.contactGeometry.courierSpace!.radiusM + 0.05;
      pair.forEach((e, i) => w.solids.relocate(e, { x: 130, z: 15 + (i ? beside : -beside), y: 1.3 }, 'test.l6-pace', 1.5));
      const outbreak = w.systems.npcs!.civilians.outbreak!;
      outbreak.turnNow(w.entities.get(outbreak.spawnPedestrian({ x: 132, z: 15 }, { model: 'npc.civilian-man-a.aftermath' }))!);
      const before = pair.map(e => ({ ...e.transform }));
      followFrustum(w);
      w.update();
      pair.forEach((e, i) => {
        expect(
          e.transform.x,
          'threatened injured and healthy evacuees advance with the column instead of fleeing backwards',
        ).toBeGreaterThan(before[i].x);
        expect(Math.hypot(e.transform.x - before[i].x, e.transform.z - before[i].z)).toBeLessThanOrEqual(l6.follow.speed / 60 + 0.005);
      });
    });
    const poses = new Map<number, { x: number; z: number }[]>();
    let authoringPack = 0;
    const placement = l7Internals(LevelSevenEncounters.prototype);
    const clearPoint = placement.clearPoint;
    vi.spyOn(placement, 'clearPoint').mockImplementation(function (this: LevelSevenEncounters, at, radius) {
      const point = clearPoint.call(this, at, radius);
      if (authoringPack) poses.get(authoringPack)!.push({ ...point });
      return point;
    });
    const authored = new Map<number, { runners: number; alphas: number }>();
    const prototype = l7Internals(LevelSevenEncounters.prototype);
    const group = prototype.group;
    vi.spyOn(prototype, 'group').mockImplementation(function (this: LevelSevenEncounters, pack, centre, count, alphas, resident) {
      authored.set(pack, { runners: count, alphas });
      // A pack whose Alphas stand there from the start is called a second time.
      if (!poses.has(pack)) poses.set(pack, []);
      authoringPack = pack;
      try {
        group.call(this, pack, centre, count, alphas, resident);
      } finally {
        authoringPack = 0;
      }
    });
    await withWorld('L7', tier, w => {
      const c = l7EncountersOf(w)!,
        ai = w.systems.infected!,
        low = tier === 'low',
        unseen = followUnseen(w);
      c.start();
      // Drive the authored road thresholds through the mission controller. The opening pack is spawned directly by
      // prepare(), while later packs are queued; c.update() is also the production arrival-ledger observer for both.
      const player = w.entities.get(1)!;
      for (const x of [286, 224, 184, 164, 94, 84, 77, -1]) {
        player.transform.x = x;
        w.spatial.set(player.id, x, player.transform.z);
        w.physics.playerBody!.setTranslation(player.transform, true);
        // Street packs arrive as small groups every 20 ticks (trickles): drive until the last one is requested.
        for (let tick = 0; tick < 900; tick++) {
          followFrustum(w);
          c.update();
          ai.director.update();
          c.update();
          if (!ai.director.queue.length && !c.state.trickles?.some(t => t.remaining > 0)) break;
          // Release an admitted batch so the strict director can admit the next authored ranks.
          for (const e of [...ai.active]) ai.release(e);
          w.tick++;
        }
      }
      const authoredPacks = [l7Encounters.finalGroup, ...l7Encounters.streets.map((_, i) => l7Encounters.firstStreetGroup + i)];
      for (let i = 0; i < authoredPacks.length; i++) {
        const cohort = authoredPacks[i];
        const packs = i === 0 ? [cohort] : [cohort, ...(i === 1 ? [cohort + 4] : []), ...(i > 1 && !low ? [cohort + 10] : [])];
        const expected = packs.reduce((sum, pack) => {
          const quota = authored.get(pack);
          if (!quota) errors.push(`L7/cohort-${cohort}: source did not author expected split pack ${pack}`);
          return sum + (quota?.runners ?? 0) + (quota?.alphas ?? 0);
        }, 0);
        const arrivals = c.state.arrivals.filter(a => packs.includes(a.group)),
          ids = arrivals.map(a => a.id);
        // These groups are authored idle at their destination: verify the admitted poses are in that area.
        // The second final Alpha now guards the eastern flank rather than the horde centre.
        const finalAlphaSpots = [
          { x: -64, z: 50 },
          { x: -43, z: 41.7 },
          { x: -59, z: 41.7 },
          { x: -49, z: 50 },
          { x: -54, z: 45 },
          { x: -47, z: 46 },
        ];
        // PO 12-16: street packs arrive as small groups scattered 20-34 m round their junction (l7ScatterPoint).
        const trickle = (group: number) => c.state.trickles?.find(t => t.group === group);
        const atGoal = arrivals.filter(a => {
          // Whoever asks for a place out of her sight comes round a corner near it; that he then takes part is checked in real runs below.
          const came = unseen.find(u => u.id === a.id && u.pack === a.group);
          if (came) return came.walkM <= cornerWalkM;
          return i === 0 && a.alpha
            ? Math.min(...finalAlphaSpots.map(p => Math.hypot(a.x - p.x, a.z - p.z))) <= 6
            : !a.alpha && trickle(a.group)
              ? Math.hypot(a.x - trickle(a.group)!.x, a.z - trickle(a.group)!.z) <= 40
              : // The rim slots of a full group lie just outside its 20 m circle; its authored poses are the goal area.
                poses.get(a.group)!.some(p => Math.hypot(a.x - p.x, a.z - p.z) <= 20);
        }).length;
        // Ledger entries are the actual admitted director arrivals; not the requested count.
        receipt[`L7/cohort-${cohort}`] = { authored: expected, spawned: ids.length, admitted: ids.length, reached: atGoal };
        if (ids.length !== expected)
          errors.push(`L7/cohort-${cohort} packs ${packs.join('+')}: authored ${expected}, admitted ${ids.length}`);
        if (atGoal !== expected) errors.push(`L7/cohort-${cohort}: authored ${expected}, admitted inside goal area ${atGoal}`);
      }
      expect(
        [...authored.values()].reduce((sum, row) => sum + row.alphas, 0),
        `${tier} L7 authors exactly fourteen Alphas across the route`,
      ).toBe(14);
    });
    await withWorld('L8', tier, w => {
      const c = l8Of(w.systems.missions!)!;
      // This fixture represents the guide-aborted branch: the production calm gate is 60 s there, but waits 120 s
      // while the guide is still unresolved. Keep the breach gate and real outlet admission in the census path.
      c.state.guideDone = 1;
      // The service tunnels no longer emit infected (s.outlets is empty): the four perimeter gates own the breach cohorts.
      const gates = c.state.perimeterOutlets!;
      w.tick = c.state.startedAt + 3600;
      c.update();
      // The K9 released at gate 0 is an extra single arrival, not part of the six/three runner cohort.
      const initial = c.state.arrivals.filter(a => a.id !== c.state.dogId);
      c.state.nextWave = Infinity;
      const routeFrames = 90 * 60;
      const firstMovement = reach(
        w,
        initial.map(a => a.id),
        (id, x, z) => {
          // One runner of the north cohort has its own story target: the escaped animal.
          if (id === c.state.animalInterceptionId) return true;
          const door = gates[initial.find(a => a.id === id)!.outlet];
          return Math.hypot(x - door.x, z - door.z) < 12;
        },
        routeFrames,
      );
      for (let gate = 0; gate < gates.length; gate++) {
        const ids = initial.filter(a => a.outlet === gate).map(a => a.id);
        record(`L8/gate-breach-${gate}`, 6, ids, w, {
          admitted: ids.filter(id => firstMovement.admittedIds.includes(id)).length,
          reached: ids.filter(id => firstMovement.reachedIds.includes(id)).length,
        });
      }
      for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
      // Seal the plaza, then cross every production leg. Entering a leg releases its gate's authored cohort once.
      c.state.sealedAt = w.tick || 1;
      c.state.breachedAt = (w.tick || 1) - 2000;
      c.state.arenas[0]!.phase = 1;
      const regions = [
        { name: 'north', at: { x: 0, z: -70 }, gate: 0, count: 4 },
        { name: 'south', at: { x: 20, z: 30 }, gate: 1, count: 4 },
        { name: 'east', at: { x: 90, z: 0 }, gate: 3, count: 4 },
        // g-l8-uat (PO UAT 4): the two route legs between enclosures (src/levels/L8/data/legWaves.ts).
        // The one with an ambush needs the gates as they are on the way from the pond: tests/levels/L8/unseen-arrivals.test.ts.
        ...l8LegWaves
          .filter(leg => !leg.ambush)
          .map(leg => ({
            name: `leg-${leg.bit}`,
            at: { x: (leg.rect.x0 + leg.rect.x1) / 2, z: (leg.rect.z0 + leg.rect.z1) / 2 },
            rect: leg.rect,
            gate: leg.gate,
            count: leg.count,
          })),
      ];
      for (const region of regions) {
        for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
        const p = w.entities.get(1)!;
        // The mission returns a courier who leaves the arrival early; each region is measured with her standing in it.
        const stand = () => {
          Object.assign(p.transform, region.at);
          w.spatial.set(1, p.transform.x, p.transform.z);
          w.physics.playerBody!.setTranslation(p.transform, true);
          w.physics.playerBody!.setNextKinematicTranslation(p.transform);
        };
        stand();
        // Each region/leg cohort releases once per mission. Measuring this region means its own bit is clear; the route legs
        // are already spent, as they are on the way here. Clearing every bit (as before) re-armed the pond-to-lion leg's
        // ambush (its flamingo arena is cleared by now) inside every region, and its six runners share gate 2 with leg 32.
        const regionBit = region.name.startsWith('leg-') ? Number(region.name.slice(4)) : 0;
        c.state.legWaves = l8LegWaves.reduce((bits, leg) => bits | leg.bit, 0) & ~regionBit;
        c.state.legRetryAt = 0;
        const before = c.state.arrivals.length;
        c.update();
        // From the middle of a leg she may look over all of it, and nobody comes into being in her sight: they come as she walks on.
        if ('rect' in region)
          for (let x = region.rect.x0 + 2; x < region.rect.x1 && !(c.state.legWaves & regionBit); x += 3)
            for (let z = region.rect.z0 + 2; z < region.rect.z1 && !(c.state.legWaves & regionBit); z += 3) {
              if (!w.systems.infected!.nav.clear(x, z, 0.45)) continue;
              region.at = { x, z };
              stand();
              c.state.legRetryAt = 0;
              c.update();
            }
        const cohort = c.state.arrivals
          .slice(before)
          .filter(a => a.outlet === region.gate)
          .map(a => a.id);
        // After the seal the cohort hunts the courier from an out-of-view fence entry in her own cell.
        const movement = reach(w, cohort, (_id, x, z) => Math.hypot(x - region.at.x, z - region.at.z) < 30, routeFrames, stand, true);
        record(`L8/region-${region.name}-gate-${region.gate}`, region.count, cohort, w, {
          admitted: movement.admitted,
          reached: movement.reached,
        });
      }
    });
    await withWorld('L10', tier, w => {
      const m = w.systems.missions!;
      m.loadCheckpoint('cure-disperse-ready');
      const p = w.entities.get(1)!;
      Object.assign(p.transform, { x: 1502, z: -27 });
      w.physics.playerBody!.setTranslation(p.transform, true);
      w.systems.chunks!.update();
      m.setState('charge-active', true);
      w.tick += 10 - (w.tick % 10);
      l10EncountersOf(w)!.update();
      const def = cureEncounters.find(g => g.id === 'dispersal-assault')!;
      // The first three arrivals can all reach the apron before the next
      // flank starts. Require the whole authored roster within the same minute.
      const slots = cureEncounterSlots(def);
      // A late service-door reinforcement cannot substitute for a missing slot.
      const ids = () => slots.map(slot => l10EncountersOf(w)!.state.spawned[`${slot.key}:0`]).filter(id => id !== undefined);
      const movement = reach(w, ids, (_id, x, z) => Math.hypot(x - def.at[0], z - def.at[1]) < 18, 3600, undefined, false, slots.length);
      record('L10/dispersal-assault', slots.length, ids(), w, movement);
    });
    console.log(`[qa:invariants] wave census ${tier}: ${JSON.stringify(receipt)}`);
    expect(errors, `waves invariant ${tier}`).toEqual([]);
  }, 240_000);

// A reachability receipt must follow actual moving infected, not just a spawn event or a valid nav path.
for (const tier of ['high', 'low'] as const)
  test(`5 @nightly L4 alarm ${tier}: every authored identity is admitted and reaches the hold area`, async () => {
    const w = await loadLevel('L4', 1, tier);
    try {
      const m = w.systems.missions!,
        s = m.state.l4!;
      const c = l4Of(m)!;
      const route = l4Route(),
        stations = l4ConvoyStations(route.length);
      for (const [i, id] of s.convoyIds.entries()) Object.assign(w.entities.get(id)!.transform, l4RoutePose(route, stations.end[i]));
      arrive(c);
      const p = w.entities.get(1)!;
      Object.assign(p.transform, { x: -27, z: 4 });
      w.physics.playerBody!.setTranslation(p.transform, true);
      w.physics.playerBody!.setNextKinematicTranslation(p.transform);
      w.systems.combat!.damage.god = true;
      followFrustum(w);
      let ids: number[] = [];
      w.events.on('l4.firstTurn', e => {
        if (e.type === 'l4.firstTurn') ids = [...e.ids];
      });
      turn(c);
      // Q-192 moves the whole alarm cohort from interior tents to distant streets.
      // Isolate its route from unrelated waves and exterior human interceptions,
      // as in war-waves: an immortal arrival must not be pinned by gunfire stagger.
      s.waveAt = s.perimeterAt = Infinity;
      const humans = w.systems.infected!.humanPerception!.humans,
        all = humans.all.bind(humans),
        get = humans.get.bind(humans),
        within = humans.within.bind(humans);
      const inCamp = (id: number) => {
        const t = w.entities.get(id)?.transform,
          r = l4.perimeter;
        return !!t && t.x >= r.x0 && t.x <= r.x1 && t.z >= r.z0 && t.z <= r.z1;
      };
      vi.spyOn(humans, 'all').mockImplementation(() => all().filter(h => inCamp(h.id)));
      vi.spyOn(humans, 'get').mockImplementation(id => (inCamp(id) ? get(id) : undefined));
      vi.spyOn(humans, 'within').mockImplementation((p, r) => within(p, r).filter(h => inCamp(h.id)));
      const apply = w.systems.combat!.damage.apply.bind(w.systems.combat!.damage);
      vi.spyOn(w.systems.combat!.damage, 'apply').mockImplementation(hit => (ids.includes(hit.targetId) ? 0 : apply(hit)));
      // Two walking legs allow the street detour to the first gap; include the
      // announced wall attack and admission margin, rather than the old tent's 60 s.
      const gap = l4BreachSite('west').centre;
      const approach = Math.max(
        ...ids.map(id => {
          const t = w.entities.get(id)!.transform;
          return Math.abs(t.x - gap.x) + Math.abs(t.z - gap.z);
        }),
      );
      const deadline = s.turnAt + Math.ceil((45 + (2 * approach) / 1.6) * 60);
      const reached = new Set<number>(),
        admitted = new Set<number>();
      while (w.tick < deadline && reached.size < ids.length) {
        for (const id of ids) {
          const e = w.entities.get(id);
          if (e) e.health.current = e.health.max = 1_000_000;
        }
        followFrustum(w);
        w.update();
        for (const id of ids) {
          const e = w.entities.get(id);
          if (!e || e.hidden || e.pendingAdmission || e.infected?.hidden) continue;
          admitted.add(id);
          if (e.transform.x > -37 && e.transform.x < -8 && e.transform.z > -19 && e.transform.z < 24) reached.add(id);
        }
      }
      const expected = l4.calm.alarmInfected;
      expect(ids.length, `L4/${tier}: authored alarm count`).toBe(expected);
      expect(admitted.size, `L4/${tier}: visible admitted alarm identities`).toBe(expected);
      expect(
        reached.size,
        `L4/${tier}: alarm identities reaching the military hold area; missing ${JSON.stringify(
          ids
            .filter(id => !reached.has(id))
            .map(id => {
              const e = w.entities.get(id);
              return {
                id,
                at: e?.transform,
                scripted: e?.infected?.scripted,
                vault: e?.infected?.vault,
                mode: e?.infected?.human?.mode,
                goal: e?.infected?.human && [e.infected.human.goalX, e.infected.human.goalZ],
              };
            }),
        )}; phase ${s.phase}`,
      ).toBe(expected);
    } finally {
      vi.restoreAllMocks();
      w.dispose();
    }
  }, 240_000);

test('everybody who comes unseen reaches the area of his pack or is killed on the way, within 30 s or before the fight is over', async () => {
  const errors: string[] = [];
  for (const seed of [1, 2, 3]) {
    let came: UnseenArrival[] | undefined;
    const open = new Set<UnseenArrival>(),
      late: string[] = [],
      tally = { came: 0, reached: 0, killed: 0 };
    let known = 0;
    await runLevel('L7', 'complete', seed, 300, 'auto', undefined, undefined, 0, {
      onTick: w => {
        came ??= followUnseen(w);
        for (; known < came.length; known++) open.add(came[known]);
        for (const one of open) {
          const e = w.entities.get(one.id),
            street = l7Encounters.streets[one.pack - l7Encounters.firstStreetGroup];
          if (!e?.infected) late.push(`${seed}: ${one.id} of ${one.pack} was taken away on the road`);
          else if (e.health.current <= 0) tally.killed++;
          else {
            const near = (p: { x: number; z: number }, m: number) => Math.hypot(e.transform.x - p.x, e.transform.z - p.z) <= m;
            // The areas of the census above.
            if (!(street && !one.alpha ? near(street, 40) : came.some(o => o.pack === one.pack && near(o.asked, 20)))) continue;
            tally.reached++;
          }
          open.delete(one);
        }
      },
    });
    tally.came = came!.length;
    console.log(`[qa:invariants] L7 unseen arrivals, seed ${seed}: ${JSON.stringify(tally)}`);
    expect(tally.came).toBeGreaterThan(400);
    errors.push(...late, ...[...open].map(o => `${seed}: ${o.id} of ${o.pack} never came there`));
  }
  expect(errors).toEqual([]);
}, 400_000);
