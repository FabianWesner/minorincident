/**
 * Where somebody who is to arrive by a door or a street corner comes into being. Nobody sees him do it, whichever
 * way she looks: the nearest walkable ground to that corner, along the streets, that lies behind a house from where she stands.
 */
import { dHypot } from '../../core/deterministicMath';
import type { Point } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import type { NavGrid } from '../nav/NavGrid';

/** How far along the streets one looks for such ground, in steps of so many metres, and how many hidden places are tried for one arrival. */
const reachM = 60,
  stepM = 2,
  radius = 0.45,
  tries = 96,
  mostPlaces = 128;
const sides = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
] as const;

/** The ground round a corner in the order one comes to it on foot, as broad as he is: a yard he cannot squeeze out of is none. */
function groundFrom(nav: NavGrid, { x, z }: Point): Spot[] {
  const steps = new Map([['0,0', 0]]),
    found = [{ i: 0, j: 0, step: 0 }];
  for (const { i, j } of found) {
    const step = steps.get(`${i},${j}`)! + 1;
    if (step * stepM > reachM) continue;
    for (const [di, dj] of sides) {
      const key = `${i + di},${j + dj}`;
      if (steps.has(key)) continue;
      // A fence is thinner than a step.
      let open = true;
      for (let m = 0.5; m <= stepM && open; m += 0.5) open = nav.clear(x + i * stepM + di * m, z + j * stepM + dj * m, radius);
      if (!open) continue;
      steps.set(key, step);
      found.push({ i: i + di, j: j + dj, step });
    }
  }
  return found.slice(1).map(({ i, j, step }) => ({ x: x + i * stepM, z: z + j * stepM, wayM: step * stepM }));
}

interface Spot extends Point {
  /** Metres on foot from the place asked for. */
  wayM: number;
  /** Whether it is hidden from the metre she stands on; undefined: not asked yet. */
  hidden?: boolean;
}
/** The hidden ground round every corner asked for. Keeps nothing but what follows from the streets and the metre she stands on. */
class HiddenWays {
  private readonly ways = new Map<string, Spot[]>();
  /** The corners that had no place left for anybody in this tick. */
  private readonly full = new Set<string>();
  private tick = -1;
  private revision = -1;
  private eye = { x: NaN, y: NaN, z: NaN };
  constructor(private readonly world: SimWorld) {}

  near(at: Point, clearM: number, ground?: (p: Point) => boolean, farM = Infinity, withinM = reachM): Point | undefined {
    const ai = this.world.systems.infected!,
      { director, nav } = ai,
      districts = this.world.systems.districts,
      her = this.world.entities.get(1)!.transform;
    const allowed = (p: Point) => dHypot(p.x - her.x, p.z - her.z) >= clearM && (!ground || ground(p));
    const takes = (p: Point) =>
      allowed(p) &&
      nav.clear(p.x, p.z, radius) &&
      !ai.active.some(e => e.health.current > 0 && dHypot(e.transform.x - p.x, e.transform.z - p.z) < 2 * radius) &&
      director.unwatched(p, districts?.groundHeight(p.x, p.z) ?? 0, 1.9, Number.isFinite(farM) ? farM : undefined);
    const key = `${at.x},${at.z}`,
      asked = `${key},${clearM},${ground?.name},${farM},${withinM}`;
    if (this.tick !== this.world.tick) this.full.clear();
    this.tick = this.world.tick;
    if (this.full.has(asked)) return;
    if (takes(at)) return at;
    if (!districts) return;
    this.refresh(nav, her);
    let spots = this.ways.get(key),
      tried = 0;
    if (!spots) {
      // Places asked for round somebody who walks on are never asked for again.
      if (this.ways.size >= mostPlaces) this.ways.clear();
      this.ways.set(key, (spots = groundFrom(nav, at)));
    }
    for (const p of spots) {
      if (p.wayM > withinM) break;
      if (!allowed(p)) continue;
      p.hidden ??= director.hiddenFrom(this.eye, p, 1.9, districts.groundHeight(p.x, p.z), 1);
      if (!p.hidden && dHypot(p.x - her.x, p.z - her.z) < farM) continue;
      if (takes(p)) return { x: p.x, z: p.z };
      if (++tried >= tries) break;
    }
    this.full.add(asked);
    return;
  }
  private refresh(nav: NavGrid, her: { x: number; y: number; z: number }): void {
    if (this.revision !== nav.revision) this.ways.clear();
    this.revision = nav.revision;
    // Rather a little too high: over a low wall one sees the more.
    const eye = { x: Math.round(her.x), y: Math.ceil(her.y * 4) / 4, z: Math.round(her.z) };
    if (eye.x === this.eye.x && eye.y === this.eye.y && eye.z === this.eye.z) return;
    this.eye = eye;
    for (const spots of this.ways.values()) for (const p of spots) delete p.hidden;
  }
}

const ofWorld = new WeakMap<SimWorld, HiddenWays>();
/**
 * The nearest place to `at` for somebody to come into being unseen, at least `clearM` from her, where nobody stands. Undefined:
 * there is none just now, he waits. `ground`: a named function that says where he may stand at all.
 * `farM`: from so far on a place she does not look at will do, hidden or not. `withinM`: no farther than that on foot.
 */
export function hiddenNear(
  world: SimWorld,
  at: Point,
  clearM: number,
  ground?: (p: Point) => boolean,
  farM?: number,
  withinM?: number,
): Point | undefined {
  let ways = ofWorld.get(world);
  if (!ways) ofWorld.set(world, (ways = new HiddenWays(world)));
  return ways.near(at, clearM, ground, farM, withinM);
}
