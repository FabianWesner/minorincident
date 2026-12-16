// g-sim-speed-2: behaviour-preserving shortcuts must answer exactly like the code they replace.
import { expect, test } from 'vitest';
import { infectedTraits } from '../../src/data/infected';
import { solidLargeCorpse } from '../../src/sim/world/actorContact';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { PathSearch, restorePathSearch, snapshotPathSearch } from '../../src/sim/nav/SearchState';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { CellTable } from '../../src/sim/spatial/CellTable';
import { CellSlots } from '../../src/sim/nav/CellSlots';

/** The pre-change `solidLargeCorpse` (reference). */
function referenceSolidLargeCorpse(e: EntitySnapshot, world?: SimWorld): boolean {
  if (infectedTraits(e.archetype)?.smallCorpse) return false;
  const authored = world?.systems.infected?.prepareCorpseSolidity(e);
  if (authored !== undefined) return authored;
  return e.health.current <= 0 && (!!e.civilian?.enclosureAnimal || !!infectedTraits(e.archetype)?.solidCorpse);
}

test('solidLargeCorpse: the living-body shortcut answers like the full checks, with and without a lifecycle hook', () => {
  const asked: number[] = [];
  const worldWith = (lifecycle: boolean, answer?: boolean) =>
    ({
      systems: {
        infected: {
          prepareCorpseSolidity: (e: EntitySnapshot) => {
            asked.push(e.id);
            return lifecycle ? answer : undefined;
          },
        },
      },
      hooks: lifecycle ? { lifecycle: () => undefined } : {},
    }) as unknown as SimWorld;
  const worlds: (SimWorld | undefined)[] = [
    undefined,
    { systems: {}, hooks: {} } as unknown as SimWorld,
    worldWith(false),
    worldWith(true, true),
    worldWith(true, false),
    worldWith(true, undefined),
  ];
  let id = 0;
  for (const archetype of [undefined, 'walker', 'alpha', 'flamingo', 'zebra'])
    for (const hp of [50, 0.001, 0, -5, Number.NaN])
      for (const enclosureAnimal of [false, true])
        for (const world of worlds) {
          const e = {
            id: ++id,
            archetype,
            health: { current: hp, max: 50 },
            ...(enclosureAnimal ? { civilian: { enclosureAnimal: true } } : {}),
          } as unknown as EntitySnapshot;
          asked.length = 0;
          const expected = referenceSolidLargeCorpse(e, world);
          const referenceAsked = [...asked];
          asked.length = 0;
          expect(solidLargeCorpse(e, world), `${archetype} hp ${hp}`).toBe(expected);
          // A lifecycle hook is still asked exactly as before (it may claim an answer).
          if (world && (world.hooks as { lifecycle?: unknown }).lifecycle) expect(asked).toEqual(referenceAsked);
        }
});

// ---- NavGrid lazy frontier rehydration: interleaved searches park exactly what solo searches park.

const mazeWalls = [
  { x: 0, y: 0.7, z: -4, halfX: 0.3, halfY: 1, halfZ: 12 },
  { x: 6, y: 0.7, z: 6, halfX: 8, halfY: 1, halfZ: 0.3 },
  { x: -7, y: 0.7, z: 3, halfX: 0.3, halfY: 1, halfZ: 6 },
  { x: -10, y: 0.7, z: -9, halfX: 6, halfY: 1, halfZ: 0.3 },
];
const mazeGrid = () => new NavGrid({ width: 40, depth: 40 }, mazeWalls, 0.4);
/** Deterministic pseudo-random sequence for the interleaving schedule. */
const lcg = (seed: number) => () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;

test('NavGrid: lazily rehydrated frontiers park, checkpoint and route exactly like solo searches', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const shared = mazeGrid(),
      rand = lcg(seed);
    const cell = (g: NavGrid, x: number, z: number) => g.nearestCell(x, z, 0.4);
    const ends = [
      [-15, -15, 15, 15],
      [15, -15, -15, 15],
      [-15, 15, 15, -12],
      [12, 12, -14, -3],
      [-3, -14, 4, 14],
    ];
    // Each job also runs alone on its own grid with the same budgets and the same blocker edits: the reference.
    const jobs = ends.map(([ax, az, bx, bz]) => {
      const solo = mazeGrid();
      return {
        from: cell(shared, ax, az),
        to: cell(shared, bx, bz),
        s: new PathSearch(),
        path: [] as number[],
        state: 'idle',
        solo,
        soloS: new PathSearch(),
        soloPath: [] as number[],
      };
    });
    const grids = [shared, ...jobs.map(j => j.solo)];
    for (let round = 0; round < 20000 && jobs.some(j => j.state !== 'found' && j.state !== 'failed'); round++) {
      const job = jobs[Math.floor(rand() * jobs.length)]!;
      if (job.state === 'found' || job.state === 'failed') continue;
      const budget = 1 + Math.floor(rand() * 12);
      job.state = shared.search(job.s, job.from, job.to, budget, job.path);
      const soloState = job.solo.search(job.soloS, job.from, job.to, budget, job.soloPath);
      expect(job.state).toBe(soloState);
      expect(job.path).toEqual(job.soloPath);
      const roll = rand();
      if (roll < 0.15) {
        // A checkpoint copy (route snapshot) of the resident search, restored as a fresh object later.
        const copy = snapshotPathSearch(shared.checkpointSearch(job.s));
        expect(copy).toEqual(snapshotPathSearch(job.solo.checkpointSearch(job.soloS)));
        if (rand() < 0.5 && job.state === 'partial') {
          job.s = restorePathSearch(copy);
          job.soloS = restorePathSearch(snapshotPathSearch(job.solo.checkpointSearch(job.soloS)));
        }
      } else if (roll < 0.25)
        shared.path(jobs[0]!.from, jobs[1]!.to, [], 3); // another use evicts the resident
      else if (roll < 0.3) {
        // A live blocker edit away from (or across) the routes, on every grid alike.
        const id = 900 + Math.floor(rand() * 3),
          wall = { x: -18 + rand() * 36, y: 0.7, z: -18 + rand() * 36, halfX: 0.5, halfY: 1, halfZ: 0.5 },
          blocked = rand() < 0.7;
        for (const g of grids) g.setBlocker(id, wall, blocked);
      } else if (roll < 0.33) shared.escapeCell({ x: 0.5, z: 0.5 }, 0.4, 3, job.s);
      // Every parked frontier equals its solo twin once evicted.
      if (roll < 0.33)
        for (const j of jobs)
          if (j.state === 'partial' || j.state === 'failed') {
            shared.path(j.from, j.from, [], 1);
            j.solo.path(j.from, j.from, [], 1);
            expect(snapshotPathSearch(j.s)).toEqual(snapshotPathSearch(j.soloS));
          }
    }
    expect(jobs.every(j => j.state === 'found' || j.state === 'failed')).toBe(true);
  }
});

test('CellTable answers like a Map for spatial cell keys (negative, -0, huge, non-finite), across growth and clear', () => {
  const table = new CellTable<{ v: number }>(),
    map = new Map<number, { v: number }>(),
    rand = lcg(7);
  const special = [0, -0, NaN, Infinity, -Infinity, 2 ** 40, -(2 ** 40), 65536, -65536, 4294967296, -4294967297];
  const keyOf = () => {
    const r = rand();
    if (r < 0.1) return special[Math.floor(rand() * special.length)]!;
    const cx = Math.floor((rand() - 0.5) * 400),
      cz = Math.floor((rand() - 0.5) * 400);
    return cx * 65536 + cz;
  };
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 5000; i++) {
      const key = keyOf();
      if (rand() < 0.5) {
        const value = { v: i };
        table.set(key, value);
        map.set(key, value);
      }
      expect(table.get(key)).toBe(map.get(key));
      const probe = keyOf();
      expect(table.get(probe)).toBe(map.get(probe));
    }
    for (const [key, value] of map) expect(table.get(key)).toBe(value);
    table.clear();
    map.clear();
    expect(table.get(0)).toBeUndefined();
    expect(table.get(NaN)).toBeUndefined();
  }
});

test('CellSlots answers like a Map for grid cells across growth and clear', () => {
  const slots = new CellSlots(),
    map = new Map<number, number>(),
    rand = lcg(11);
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 20000; i++) {
      const cell = rand() < 0.05 ? Math.floor(rand() * 4) : Math.floor(rand() * 2_000_000);
      if (rand() < 0.6) {
        slots.set(cell, i);
        map.set(cell, i);
      }
      expect(slots.get(cell)).toBe(map.get(cell) ?? -1);
      const probe = Math.floor(rand() * 2_000_000);
      expect(slots.has(probe)).toBe(map.has(probe));
    }
    for (const [cell, i] of map) expect(slots.get(cell)).toBe(i);
    slots.clear();
    map.clear();
    expect(slots.get(0)).toBe(-1);
  }
});

test('corpseDetour candidates: every solid large corpse of the store, in store order, through deaths, settles and spawns', async () => {
  const { SimWorld } = await import('../../src/sim/root/SimWorld');
  const { corpseCandidates } = await import('../../src/sim/steering/corpseDetour');
  const w = new SimWorld();
  await w.init();
  try {
    w.loadScenario('horde-arena', 1);
    const ai = w.systems.infected!;
    const solid = (list: Iterable<EntitySnapshot>) => [...list].filter(b => solidLargeCorpse(b, w));
    const check = () => expect(solid(corpseCandidates(w))).toEqual(solid(w.entities.iterate()));
    check();
    const alpha = w.entities.get(ai.spawn('infected.alpha', { x: 2.6, z: 1 }, { state: 'idle' }))!;
    const walkers = [0, 1, 2].map(i => w.entities.get(ai.spawn('infected.runner', { x: -4 + i, z: 4 }, { state: 'idle' }))!);
    check();
    // Deaths change no membership: the candidate list still holds them.
    alpha.health.current = 0;
    walkers[0]!.health.current = 0;
    check();
    Object.assign(alpha.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
    ai.settle(alpha);
    check();
    ai.release(walkers[1]!);
    const late = w.entities.get(ai.spawn('infected.zebra', { x: 6, z: -2 }, { state: 'idle' }))!;
    late.health.current = 0;
    check();
    for (let i = 0; i < 30; i++) w.update();
    check();
  } finally {
    w.dispose();
  }
});

test('Pickups: the cached weapon-pickup list equals a store scan through spawns, collections and item pickups', async () => {
  const { SimWorld } = await import('../../src/sim/root/SimWorld');
  const w = new SimWorld();
  await w.init();
  try {
    w.loadScenario('horde-arena', 1);
    const pickups = w.systems.combat!.pickups;
    const cached = () => (pickups as unknown as { weaponPickups(): EntitySnapshot[] }).weaponPickups();
    const scan = () => [...w.entities.iterate()].filter(e => e.pickup && 'actionId' in e.pickup);
    expect(cached()).toEqual(scan());
    const ids = [0, 1, 2].map(i => pickups.spawn('weapon.hunting-rifle', { x: 3 + i, z: 3 }, false, { retain: true }));
    w.systems.pickups?.spawn('soda', { x: -3, z: -3 });
    expect(cached()).toEqual(scan());
    w.entities.remove(ids[1]!);
    expect(cached()).toEqual(scan());
    for (let i = 0; i < 30; i++) w.update();
    expect(cached()).toEqual(scan());
  } finally {
    w.dispose();
  }
});

test('Destruction rayBox: the tracked entry axis gives the old distance and normal', async () => {
  const { rayBox } = await import('../../src/sim/destruction/Destruction');
  /** The pre-change rayBox (reference). */
  const reference = (at: number[], way: number[], box: { min: number[]; max: number[] }, range: number) => {
    let near = 0,
      far = range;
    const normal: [number, number, number] = [0, 1, 0];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(way[i]!) < 1e-9) {
        if (at[i]! < box.min[i]! || at[i]! > box.max[i]!) return null;
        continue;
      }
      const a = (box.min[i]! - at[i]!) / way[i]!,
        b = (box.max[i]! - at[i]!) / way[i]!,
        entry = Math.min(a, b);
      if (entry > near) {
        near = entry;
        normal.fill(0);
        normal[i] = way[i]! > 0 ? -1 : 1;
      }
      far = Math.min(far, Math.max(a, b));
      if (near > far) return null;
    }
    return { distance: near, normal };
  };
  const rand = lcg(23);
  const pick = () => (rand() < 0.15 ? [0, -0, 1e-12, -1][Math.floor(rand() * 4)]! : (rand() - 0.5) * 8);
  let hits = 0;
  for (let i = 0; i < 20000; i++) {
    const lo = [pick(), pick(), pick()].map(v => v - 1),
      box = { min: lo, max: lo.map(v => v + 0.2 + rand() * 3) },
      at = [pick(), pick(), pick()],
      way = [pick(), pick(), pick()],
      range = rand() < 0.1 ? Infinity : rand() * 20;
    const expected = reference(at, way, box, range);
    if (expected) hits++;
    expect(rayBox(at, way, box as never, range)).toEqual(expected);
  }
  expect(hits).toBeGreaterThan(1000);
});

test('Destruction.trace: the reach cull returns the same hit as tracing every object (L3, 176 destructibles)', async () => {
  const { HeadlessGame } = await import('../../tools/headless/session');
  const { rotate, rayBox } = await import('../../src/sim/destruction/Destruction');
  const game = new HeadlessGame();
  await game.load({ level: 'L3' as never });
  const d = game.world!.systems.destruction!;
  type P = { x: number; y: number; z: number };
  /** The pre-change trace (reference). */
  const reference = (origin: P, direction: P, range: number) => {
    let nearest: { object: unknown; part: number; distance: number; local: number[]; normal: number[] } | null = null;
    for (const object of d.objects) {
      if (!object.present || (object.protected && !(d as unknown as { propLinks: Map<string, unknown> }).propLinks.has(object.id)))
        continue;
      const pose = d.pose(object),
        q = pose.q,
        inverse = [-q[0], -q[1], -q[2], q[3]],
        scale = object.placement.scale;
      const at = rotate([origin.x - pose.p[0], origin.y - pose.p[1], origin.z - pose.p[2]], inverse).map((v, i) => v / scale[i]!);
      const way = rotate([direction.x, direction.y, direction.z], inverse).map((v, i) => v / scale[i]!);
      for (const { part, box } of object.query) {
        if (object.state.hp[part]! <= 0) continue;
        const hit = rayBox(at, way, box, nearest?.distance ?? range);
        if (!hit) continue;
        if (nearest && hit.distance >= nearest.distance - 1e-5) continue;
        nearest = { object, part, distance: hit.distance, local: at.map((v, i) => v + way[i]! * hit.distance), normal: hit.normal };
      }
    }
    return nearest;
  };
  const rand = lcg(31);
  let hits = 0;
  for (let i = 0; i < 3000; i++) {
    const target = d.objects[Math.floor(rand() * d.objects.length)]!.home.p;
    const origin = { x: target[0]! + (rand() - 0.5) * 30, y: 0.2 + rand() * 2.5, z: target[2]! + (rand() - 0.5) * 30 };
    const aim = {
      x: target[0]! + (rand() - 0.5) * 4 - origin.x,
      y: target[1]! + rand() * 2 - origin.y,
      z: target[2]! + (rand() - 0.5) * 4 - origin.z,
    };
    const length = Math.hypot(aim.x, aim.y, aim.z) || 1,
      direction = rand() < 0.5 ? { x: aim.x / length, y: aim.y / length, z: aim.z / length } : aim;
    const range = [5, 20, 60, Infinity][Math.floor(rand() * 4)]!;
    const expected = reference(origin, direction, range);
    if (expected) hits++;
    expect(d.trace(origin, direction, range)).toEqual(expected);
  }
  expect(hits).toBeGreaterThan(300);
  game.dispose();
}, 60_000);

test('StaticSolids.sweepSolids: reading the route walls along the sweep gives the full-square distance (L8 zoo fences)', async () => {
  const { HeadlessGame } = await import('../../tools/headless/session');
  const { bandHeight } = await import('../../src/sim/world/StaticSolids');
  const { boxContact } = await import('../../src/sim/world/SolidGeometry');
  const { dCos, dSin } = await import('../../src/core/deterministicMath');
  const game = new HeadlessGame();
  await game.load({ level: 'L8' as never });
  const w = game.world!;
  type Scenery = import('../../src/sim/world/StaticSolids').StaticSolids;
  const scenery = (w.solids as unknown as { scenery: Scenery }).scenery;
  const q = w.systems.combat!.query;
  const contact = { depth: 0, nx: 0, nz: 0, inside: false };
  /** The pre-change sweep: every solid within the square of `radius + distance` (reference). */
  const reference = (
    p: { x: number; y: number; z: number },
    radius: number,
    e: EntitySnapshot | undefined,
    direction: { x: number; z: number },
    distance: number,
  ) => {
    scenery.solids(p, radius + distance, e, box => {
      const c0 = boxContact(box, p.x, p.z, radius, contact);
      if (c0.nx * direction.x + c0.nz * direction.z >= 0) return;
      const c = dCos(box.yaw ?? 0),
        s = dSin(box.yaw ?? 0),
        dx = p.x - box.x,
        dz = p.z - box.z;
      distance = Math.min(
        distance,
        q.wallDistance(
          { x: 0, z: 0, y: box.y, halfX: box.halfX, halfZ: box.halfZ, halfY: box.halfY },
          { x: dx * c - dz * s, z: dx * s + dz * c, y: bandHeight(box, p.y) },
          { x: direction.x * c - direction.z * s, z: direction.x * s + direction.z * c },
          distance,
          radius,
        ),
      );
    });
    return distance;
  };
  const bodies = [undefined, w.entities.get(1)!, ...[...w.entities.iterate()].filter(e => e.civilian?.survivor).slice(0, 3)];
  const rand = lcg(47);
  let blocked = 0;
  for (let i = 0; i < 4000; i++) {
    const e = bodies[i % bodies.length];
    const p = { x: -110 + rand() * 230, y: 0.7 + (rand() < 0.2 ? rand() * 3 : 0), z: -60 + rand() * 140 };
    const angle = rand() * Math.PI * 2,
      direction = { x: Math.cos(angle), z: Math.sin(angle) },
      distance = [0.75, 3, 12, 40][i % 4]!,
      radius = [0.3, 0.35, 0.45, 1.2][Math.floor(rand() * 4)]!;
    const expected = reference(p, radius, e, direction, distance);
    if (expected < distance) blocked++;
    expect(scenery.sweepSolids(p, radius, e, direction, distance)).toBe(expected);
  }
  expect(blocked).toBeGreaterThan(800);
  game.dispose();
}, 60_000);
