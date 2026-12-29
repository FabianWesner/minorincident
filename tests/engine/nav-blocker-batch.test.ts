import { afterEach, expect, test } from 'vitest';
import { NavGrid, type Wall } from '../../src/sim/nav/NavGrid';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadLevel } from '../../tools/sim-runner/load';

// g-l8-restore: an exact blocker batch (src/sim/nav/BlockerBatch.ts) must leave every grid byte-identical to the plain
// sequential setBlocker calls: cells, revision, blocker and bucket order, nearest caches and the per-revision change log.

const worlds: SimWorld[] = [];
afterEach(() => {
  NavGrid.exactBatch = true;
  NavGrid.fastReannounce = true;
  for (const w of worlds) w.dispose();
  worlds.length = 0;
});

type Internals = Record<string, unknown> & {
  revisions: { changedCells: Map<number, number[]>; historyFloor: number };
  playerRoutes: NavGrid | null;
};
const nested = (m: Map<number, Map<number, Map<number, Wall>>>) =>
  [...m].map(([x, col]) => [x, [...col].map(([z, bucket]) => [z, [...bucket].map(([id, w]) => [id, JSON.stringify(w)])])]);
/** Every piece of grid state a later query or search can read, in Map insertion order. */
function gridState(grid: NavGrid): unknown {
  const g = grid as unknown as Internals;
  return {
    blocked: Buffer.from(grid.blocked).toString('base64'),
    revision: grid.revision,
    target: grid.target,
    blockers: [...(g.blockers as Map<number, Wall>)].map(([id, w]) => [id, JSON.stringify(w)]),
    buckets: nested(g.blockerBuckets as Map<number, Map<number, Map<number, Wall>>>),
    nearestBlockers: [...(g.nearestBlockers as Map<number, unknown>)],
    geometry: [...(g.blockerGeometry as Map<number, string>)],
    nearestMemo: g.nearestMemo,
    nearestNext: g.nearestNext,
    changed: [...g.revisions.changedCells],
    historyFloor: g.revisions.historyFloor,
    player: g.playerRoutes ? gridState(g.playerRoutes) : null,
  };
}

/** Small deterministic PRNG (test data only). */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

type Op = { id: number; wall: Wall; blocked: boolean };
function ops(seed: number, count: number): Op[] {
  const r = random(seed),
    live = new Map<number, Wall>(),
    out: Op[] = [];
  for (let i = 0; i < count; i++) {
    const id = 1 + Math.floor(r() * 30),
      prev = live.get(id),
      roll = r();
    let wall: Wall;
    if (prev && roll < 0.3) {
      // withdraw (restore's first half)
      out.push({ id, wall: prev, blocked: false });
      live.delete(id);
      continue;
    } else if (prev && roll < 0.55) wall = { ...prev, navFootprint: prev.navFootprint && { ...prev.navFootprint } };
    else {
      const x = (r() - 0.5) * 34,
        z = (r() - 0.5) * 34,
        halfX = 0.2 + r() * 1.5,
        halfZ = 0.2 + r() * 1.5;
      wall = { x, z, y: 0.5, halfX, halfY: 0.5, halfZ };
      if (r() < 0.35) {
        const yaw = (r() - 0.5) * 2;
        wall.navFootprint = { x, z, halfX: halfX * 0.7, halfZ: halfZ * 0.7, yaw };
      }
      if (r() < 0.2) Object.assign(wall, { playerHalfX: halfX * 0.8, playerHalfZ: halfZ * 0.8 });
    }
    out.push({ id, wall, blocked: true });
    live.set(id, wall);
  }
  return out;
}

function makeGrid(bare = false): NavGrid {
  const walls: Wall[] = bare
    ? []
    : [
        { x: 3, z: 2, y: 1, halfX: 0.6, halfZ: 4, halfY: 1 },
        { x: -8, z: -6, y: 1, halfX: 3, halfZ: 0.4, halfY: 1, navFootprint: { x: -8, z: -6, halfX: 3, halfZ: 0.4, yaw: 0.3 } },
        { x: 10, z: 10, y: 3, halfX: 1, halfZ: 1, halfY: 0.2 },
      ];
  const grid = new NavGrid({ width: 40, depth: 40 }, walls, 0.65, { x: 1.5, z: -0.5 }, bare ? null : (x, z) => x * x + z * z < 18 * 18);
  grid.forPlayer(0.35); // a player route grid follows every blocker change
  for (const [x, z] of [
    [0, 0],
    [5, 5],
    [-7, 3],
    [12, -9],
  ])
    grid.nearestCell(x, z);
  return grid;
}

function run(seed: number, batched: boolean, fast: boolean, bare = false): unknown {
  NavGrid.fastReannounce = fast;
  const grid = makeGrid(bare),
    all = ops(seed, 260);
  // Live edits, then one restore-shaped batch (withdraw everything, re-announce), then more live edits.
  const apply = (from: number, to: number) => all.slice(from, to).forEach(op => grid.setBlocker(op.id, op.wall, op.blocked));
  const batch = (fn: () => void) => (batched ? grid.batchBlockers(fn) : fn());
  apply(0, 80);
  batch(() => {
    apply(80, 140);
    // A streamed recentre (rebake) inside the batch: the cache is dropped and rebuilt from the re-baked cells.
    grid.recenter({ x: 2, z: -0.5 });
    apply(140, 200);
    batch(() => apply(200, 230)); // nested open (a grid reached twice)
    apply(230, 245);
  });
  apply(245, 260);
  grid.nearestCell(1, 1);
  return gridState(grid);
}

/** The same withdraw-everything batch on a grid without static walls (`clear`'s wall-free shortcut flips mid-batch). */
function runBare(seed: number, batched: boolean): unknown {
  const grid = makeGrid(true),
    live = new Map<number, Wall>();
  for (const op of ops(seed, 40)) {
    grid.setBlocker(op.id, op.wall, op.blocked);
    if (op.blocked) live.set(op.id, op.wall);
    else live.delete(op.id);
  }
  const restore = () => {
    for (const [id, wall] of live) grid.setBlocker(id, wall, false);
    for (const [id, wall] of [...live].reverse()) grid.setBlocker(id, { ...wall, x: wall.x + 0.3 }, true);
  };
  if (batched) grid.batchBlockers(restore);
  else restore();
  return gridState(grid);
}

test('an exact blocker batch leaves the grid, its player routes and the change log identical to sequential calls', () => {
  for (const fast of [true, false])
    for (let seed = 1; seed <= 12; seed++) {
      expect(run(seed, true, fast), `seed ${seed} fast ${fast}`).toEqual(run(seed, false, fast));
      expect(run(seed, true, fast, true), `bare seed ${seed} fast ${fast}`).toEqual(run(seed, false, fast, true));
    }
  for (let seed = 1; seed <= 6; seed++) expect(runBare(seed, true), `wall-free seed ${seed}`).toEqual(runBare(seed, false));
});

test('a batch that throws closes on the way out: later edits run unbatched and match the plain path', () => {
  const edits = (batched: boolean) => {
    const grid = makeGrid(),
      all = ops(5, 120);
    all.slice(0, 40).forEach(op => grid.setBlocker(op.id, op.wall, op.blocked));
    const step = () => {
      all.slice(40, 60).forEach(op => grid.setBlocker(op.id, op.wall, op.blocked));
      throw new Error('mid-batch failure');
    };
    expect(() => (batched ? grid.batchBlockers(step) : step())).toThrow('mid-batch failure');
    expect((grid as unknown as { batchDepth: number; batch: unknown }).batchDepth).toBe(0);
    expect((grid as unknown as { batch: unknown }).batch).toBeNull();
    all.slice(60).forEach(op => grid.setBlocker(op.id, op.wall, op.blocked));
    return gridState(grid);
  };
  expect(edits(true)).toEqual(edits(false));
});

test('withClearance and player route grids replay their blockers in a batch, identical to the plain replay', () => {
  const derived = (exact: boolean) => {
    NavGrid.exactBatch = exact;
    const grid = makeGrid();
    for (const op of ops(7, 120)) grid.setBlocker(op.id, op.wall, op.blocked);
    const wide = grid.withClearance(0.4),
      player = grid.forPlayer(0.3);
    return [gridState(wide), gridState(player)];
  };
  expect(derived(true)).toEqual(derived(false));
});

test('a batch that withdraws and re-announces unchanged walls records the same changed cells as the plain path', () => {
  const restore = (batched: boolean) => {
    const grid = makeGrid(),
      walls = ops(99, 60).filter(o => o.blocked);
    const live = new Map<number, Wall>();
    for (const op of walls) {
      grid.setBlocker(op.id, op.wall, true);
      live.set(op.id, op.wall);
    }
    const reannounce = () => {
      for (const [id, wall] of live) grid.setBlocker(id, wall, false);
      for (const [id, wall] of live) grid.setBlocker(id, { ...wall }, true);
    };
    if (batched) grid.batchBlockers(reannounce);
    else reannounce();
    return gridState(grid);
  };
  const plain = restore(false) as { changed: [number, number[]][] };
  expect(plain.changed.some(([, cells]) => cells.length > 0)).toBe(true);
  expect(restore(true)).toEqual(plain);
  NavGrid.exactBatch = false;
  expect(restore(true)).toEqual(plain);
});

test('L8 checkpoint restore: the batched prop re-announce leaves every AI grid identical to the plain path', async () => {
  const states: unknown[] = [];
  for (const exact of [false, true]) {
    NavGrid.exactBatch = exact;
    const world = await loadLevel('L8', 1);
    worlds.push(world);
    const mission = world.systems.missions!,
      props = world.systems.props!,
      checkpoint = mission.def.checkpoints[0];
    mission.checkpoint(checkpoint);
    // Knock some furniture off its pose so the restore moves walls as well as re-announcing unchanged ones.
    for (const item of props.items.filter(p => !p.fixed).slice(0, 25)) {
      const t = item.body.translation();
      item.body.setTranslation({ x: t.x + 1.3, y: t.y, z: t.z - 0.7 }, false);
    }
    props.updateNavigation();
    let restores = 0;
    const restore = props.restore.bind(props);
    props.restore = saved => void (restores++, restore(saved));
    mission.restore(checkpoint);
    expect(restores, 'props restored').toBe(1);
    const ai = world.systems.infected!,
      grids: Record<string, NavGrid> = { nav: ai.nav, admission: ai.infectedNav };
    ai.navigation.districts.forEach((d, i) => (grids[`district${i}`] = d.grid));
    if (ai.grids.wide) grids.wide = ai.grids.wide;
    states.push(Object.fromEntries(Object.entries(grids).map(([k, g]) => [k, gridState(g)])));
    expect(props.navWalls.size).toBeGreaterThan(500);
  }
  expect(states[1]).toEqual(states[0]);
}, 240_000);
