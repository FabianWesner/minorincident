import type { SimWorld } from './SimWorld';
import type { EntitySnapshot } from './types';
import type { NavGrid } from './NavGrid';

/** Largest climb between two adjacent nav cells that still counts as walkable (kerbs, ramp lips); any drop is a one-way fall. */
export const stepUpM = 0.7;
/** Cells from which one of the goals can be reached on foot, with falls as one-way edges (backward flood from the goals). */
export function goalReach(
  nav: NavGrid,
  height: (x: number, z: number) => number,
  goals: { x: number; z: number }[],
  heights?: Float32Array,
): Uint8Array {
  return new GoalFlood(nav, height, goals, heights).finish();
}
/** The goalReach backward flood as a resumable job: `run(budget)` expands that many queued cells; the reach set is the same however it is sliced. */
export class GoalFlood {
  readonly can: Uint8Array;
  private readonly w: number;
  private readonly n: number;
  private readonly h: Float32Array;
  private readonly queue: Int32Array;
  private write = 0;
  private read = 0;
  constructor(
    private readonly nav: NavGrid,
    height: (x: number, z: number) => number,
    goals: { x: number; z: number }[],
    heights?: Float32Array,
  ) {
    const w = (this.w = nav.width),
      n = (this.n = nav.cells.length),
      h = (this.h = heights ?? new Float32Array(n));
    if (h.length !== n) throw new RangeError('Ground samples must match the nav grid');
    if (!heights)
      for (let i = 0; i < n; i++)
        if (nav.cells[i]) h[i] = height(nav.min[0] + ((i % w) + 0.5) * nav.cellSize, nav.min[1] + (Math.floor(i / w) + 0.5) * nav.cellSize);
    this.can = new Uint8Array(n);
    this.queue = new Int32Array(n);
    for (const g of goals) {
      const i = nav.index(g.x, g.z);
      if (i >= 0 && nav.cells[i] && !this.can[i]) {
        this.can[i] = 1;
        this.queue[this.write++] = i;
      }
    }
  }
  get done(): boolean {
    return this.read >= this.write;
  }
  finish(): Uint8Array {
    this.run(Infinity);
    return this.can;
  }
  run(budget: number): boolean {
    const { nav, w, n, h, can, queue } = this;
    let write = this.write,
      r = this.read;
    for (const end = budget === Infinity ? Infinity : r + budget; r < write && r < end; r++) {
      const i = queue[r],
        x = i % w;
      let flat = true;
      for (let direction = 0; direction < 4; direction++) {
        const j = direction === 0 ? (x > 0 ? i - 1 : -1) : direction === 1 ? (x < w - 1 ? i + 1 : -1) : direction === 2 ? i - w : i + w;
        if (j < 0 || j >= n || !nav.cells[j]) continue;
        if (h[j] !== h[i]) flat = false;
        if (!can[j] && h[i] - h[j] <= stepUpM) {
          can[j] = 1;
          queue[write++] = j;
        }
      }
      // On a flat neighbourhood every allowed diagonal is also a two-step
      // cardinal route. Only height transitions need the extra directed edges.
      if (!flat)
        for (let dz = -1; dz <= 1; dz += 2)
          for (let dx = -1; dx <= 1; dx += 2) {
            const j = i + dz * w + dx;
            if (x + dx < 0 || x + dx >= w || j < 0 || j >= n || !nav.cells[j] || can[j] || !nav.cells[i + dx] || !nav.cells[i + dz * w])
              continue;
            if (h[i] - h[j] <= stepUpM) {
              can[j] = 1;
              queue[write++] = j;
            }
          }
    }
    this.write = write;
    this.read = r;
    return r >= write;
  }
}

/**
 * Safety net for trap pockets (PO 10-12: the L3 bridge slot dropped the whole group onto an enclosed lower road). When the player stands
 * on foot in a nav area from which no objective anchor can be reached for `waitTicks`, the screen fades (`fading`, read by the UI) and the
 * player, companion and escorts move to the nearest cell that can reach the objective. Deterministic; runs on the fixed tick.
 */
export class TrapRescue {
  static readonly waitTicks = 180;
  static readonly fadeTicks = 14;
  /** True while the UI should cover the screen; `rescues` counts completed relocations. */
  fading = false;
  rescues = 0;
  private readonly flood: GoalFlood | null;
  private static readonly none = new Uint8Array(0);
  /** Reach set; reading it completes the flood at once (pickup placement). Idle ticks finish it in slices, so level load never pays for it. */
  private get can(): Uint8Array {
    const f = this.flood;
    if (!f) return TrapRescue.none;
    f.finish();
    return f.can;
  }
  private stuck = 0;
  private fade = 0;
  constructor(
    private readonly world: SimWorld,
    goals: { x: number; z: number }[],
  ) {
    const d = world.districts;
    this.flood = d && goals.length ? new GoalFlood(d.nav, (x, z) => d.groundHeight(x, z), goals, d.groundHeights()) : null;
  }
  /** True when (x, z) is an open nav cell from which an objective can be reached on foot (never rescued from there). */
  reachable(x: number, z: number): boolean {
    const d = this.world.districts;
    if (!d || !this.can.length) return true;
    const i = d.nav.index(x, z);
    return i >= 0 && !!d.nav.cells[i] && !!this.can[i];
  }
  /** The nearest open nav cell centre (within `radius`, 0.5 m steps) from which the objective is reachable; `at` itself when none is. Pickups use it so none lies on a pocket the route never visits. */
  nearestReachable(at: { x: number; z: number }, radius = 8, clearance = 0.3): { x: number; z: number } {
    const d = this.world.districts;
    if (!d || !this.can.length) return at;
    for (let r = 0; r <= radius; r += 0.5)
      for (let k = 0; k < (r ? 16 : 1); k++) {
        const x = at.x + Math.cos((k * Math.PI) / 8) * r,
          z = at.z + Math.sin((k * Math.PI) / 8) * r;
        if (this.world.infected!.nav.clear(x, z, clearance) && this.reachable(x, z)) return { x, z };
      }
    return at;
  }
  update(): void {
    const world = this.world,
      d = world.districts,
      player = world.entities.get(1);
    if (!d || !player || !this.flood || world.vehicles?.active != null || player.health.current <= 0) {
      this.stuck = 0;
      return;
    }
    // Background flood (about 40 ticks): no rescue can be due this early, the stuck count starts when the reach set is complete.
    if (!this.flood.done) {
      this.flood.run(Math.ceil(d.nav.cells.length / 40));
      this.stuck = 0;
      return;
    }
    const can = this.flood.can;
    if (this.fade > 0) {
      if (--this.fade === 0) {
        this.relocate(player);
        this.fading = false;
        this.rescues++;
      }
      return;
    }
    const i = d.nav.index(player.transform.x, player.transform.z);
    // Cells off the nav grid (mid-step on a ledge, inside a doorway) are not judged.
    if (i < 0 || !d.nav.cells[i] || can[i]) {
      this.stuck = 0;
      return;
    }
    if (++this.stuck >= TrapRescue.waitTicks) {
      this.stuck = 0;
      this.fade = TrapRescue.fadeTicks;
      this.fading = true;
    }
  }
  private relocate(player: EntitySnapshot): void {
    const world = this.world,
      nav = world.districts!.nav,
      w = nav.width,
      px = player.transform.x,
      pz = player.transform.z;
    let best = -1,
      bestD = Infinity;
    for (let i = 0; i < this.can.length; i++) {
      if (!this.can[i]) continue;
      const x = nav.min[0] + ((i % w) + 0.5) * nav.cellSize,
        z = nav.min[1] + (Math.floor(i / w) + 0.5) * nav.cellSize,
        dist = (x - px) ** 2 + (z - pz) ** 2;
      if (
        dist < bestD &&
        nav.walkable([x, z]) &&
        nav.walkable([x + 0.6, z]) &&
        nav.walkable([x - 0.6, z]) &&
        nav.walkable([x, z + 0.6]) &&
        nav.walkable([x, z - 0.6])
      ) {
        bestD = dist;
        best = i;
      }
    }
    if (best < 0) return;
    const x = nav.min[0] + ((best % w) + 0.5) * nav.cellSize,
      z = nav.min[1] + (Math.floor(best / w) + 0.5) * nav.cellSize;
    const squad = world.missions?.state.l3?.squadIds ?? [];
    const group: EntitySnapshot[] = [];
    for (const e of world.entities.iterate())
      if (e.id !== 1 && !e.infected && !e.corpse && (e.companion || e.escort || squad.includes(e.id))) group.push(e);
    const place = (e: EntitySnapshot, ox: number, oz: number, id: number) => {
      const px2 = nav.walkable([x + ox, z + oz]) ? x + ox : x,
        pz2 = nav.walkable([x + ox, z + oz]) ? z + oz : z;
      const feet = world.districts!.groundHeight(px2, pz2);
      Object.assign(e.transform, { x: px2, z: pz2, y: feet + (id === 1 ? 0.72 : e.companion || e.civilian?.pet ? 0.3 : 0.7) });
      world.spatial.set(e.id, px2, pz2);
    };
    place(player, 0, 0, 1);
    world.previousPlayer = { ...player.transform };
    world.physics.playerBody!.setTranslation(player.transform, true);
    group.forEach((e, k) => {
      const a = k * 2.4;
      place(e, Math.cos(a) * 1.4, Math.sin(a) * 1.4, e.id);
    });
  }
}
