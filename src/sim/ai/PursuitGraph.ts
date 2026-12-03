/** Authored Mega pursuit graph planning, link costs and introduction placement, preserving insertion-order ties. */
import type { MegaPursuit } from './MegaPursuit';
import { megaAlpha } from '../../data/megaAlpha';
import { findClear } from '../../core/findClear';
import { dist } from '../../core/maths';
import { dCos, dSin } from '../../core/deterministicMath';
export interface PursuitNode {
  id: string;
  x: number;
  z: number;
  region?: string;
}
export const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const BLOCKED_COST = 1e6;
export class PursuitGraph {
  constructor(
    private readonly pursuit: MegaPursuit,
    private readonly nodes: Map<string, PursuitNode>,
    private readonly adjacency: Map<string, string[]>,
  ) {}
  /** Keep an idle courier's introduction outside the frame on resident, body-clear ground. */
  offscreenEntry(spot: { x: number; z: number }, resident: (x: number, z: number) => boolean): { x: number; z: number } {
    const pursuit = this.pursuit,
      world = pursuit.world,
      player = world.entities.get(1)!.transform;
    return (
      findClear(
        player,
        {
          from: world.rules.mega.profile.entryBehindM,
          to: world.rules.mega.profile.entryBehindM,
          step: 1,
          startAngle: player.yaw + Math.PI,
        },
        c => resident(c.x, c.z) && pursuit.grid.clear(c.x, c.z, pursuit.radius) && !world.systems.infected!.director.inFrame(c, 1, true),
      ) ?? spot
    );
  }
  /** 2 Hz: sample the player position and re-plan the authored node route towards it. */
  refresh(): void {
    const s = this.pursuit.state,
      player = this.pursuit.world.entities.get(1)!.transform,
      tick = this.pursuit.world.tick;
    s.target.x = player.x;
    s.target.z = player.z;
    s.routeAt = tick;
    for (const [link, until] of Object.entries(s.blocked)) if (until >= 0 && tick >= until) delete s.blocked[link];
    if (!this.nodes.size) {
      s.route.length = 0;
      return;
    }
    const goal = this.nearestNode(s.target),
      costs = this.costs(goal.id);
    // It stays on authored links: mid-leg it either finishes the leg or turns back to the node it passed (a straight line to any
    // other node would cut across buildings and blocked links); off the graph it joins at the nearest node.
    let best: PursuitNode | null = null,
      score = Infinity;
    const leg = s.passed && s.route.length && s.route[0] !== s.passed ? s.route[0] : null;
    // A detailed chase can leave its last graph leg far behind. Rejoin the
    // nearest authored node instead of sending the nonresident boss back
    // hundreds of metres to the stale passed node after the courier escapes.
    const stale = s.passed && dist(s, this.nodes.get(s.passed)!) > 100 && (!leg || dist(s, this.nodes.get(leg)!) > 100);
    const candidates = s.passed && !stale ? [s.passed, ...(leg ? [leg] : [])] : [this.nearestNode(s).id];
    if (stale) s.passed = null;
    for (const id of candidates) {
      const node = this.nodes.get(id)!,
        c = dist(s, node) + (costs.get(id) ?? Infinity) + (id === leg && key(s.passed!, leg) in s.blocked ? BLOCKED_COST : 0);
      if (c < score) {
        score = c;
        best = node;
      }
    }
    s.route.length = 0;
    // Past the goal node on the final leg: straight on to the player, never back to the node.
    if (s.passed === goal.id && (best as PursuitNode | null)?.id === goal.id) return;
    for (let node = (best as PursuitNode | null)?.id; node !== undefined; node = this.parent.get(node)) {
      s.route.push(node);
      if (node === goal.id) break;
    }
    // Standing on the node it passed: the next leg starts here (and may be a blocked link to breach).
    if (s.route.length > 1 && s.route[0] === s.passed) {
      const from = this.nodes.get(s.passed)!,
        next = this.nodes.get(s.route[1])!,
        dx = next.x - from.x,
        dz = next.z - from.z;
      const along = (s.x - from.x) * dx + (s.z - from.z) * dz;
      if (dist(s, from) <= megaAlpha.nodeReachM || (s.mode === 'coarse' && dist(s, from) <= 100 && along > 0)) s.route.shift();
    }
  }
  private readonly parent = new Map<string, string>();
  /** Dijkstra from the goal node over the authored graph (tens of nodes); blocked links cost a breach, never infinity. */
  private costs(goal: string): Map<string, number> {
    const cost = new Map<string, number>([[goal, 0]]),
      open = new Set([goal]);
    this.parent.clear();
    while (open.size) {
      let current = '';
      let low = Infinity;
      for (const id of open) {
        const c = cost.get(id)!;
        if (c < low) {
          low = c;
          current = id;
        }
      }
      open.delete(current);
      const from = this.nodes.get(current)!;
      for (const next of this.adjacency.get(current)!) {
        const c = low + dist(from, this.nodes.get(next)!) + (key(current, next) in this.pursuit.state.blocked ? BLOCKED_COST : 0);
        if (c < (cost.get(next) ?? Infinity)) {
          cost.set(next, c);
          this.parent.set(next, current);
          open.add(next);
        }
      }
    }
    return cost;
  }
  nearestNode(p: { x: number; z: number }): PursuitNode {
    let best: PursuitNode | null = null,
      d = Infinity;
    for (const node of this.nodes.values()) {
      const nd = dist(p, node);
      if (nd < d) {
        d = nd;
        best = node;
      }
    }
    return best!;
  }
  nearestOther(id: string): string | null {
    let best: string | null = null,
      d = Infinity;
    for (const other of this.adjacency.get(id) ?? []) {
      const nd = dist(this.pursuit.state, this.nodes.get(other)!);
      if (nd < d) {
        d = nd;
        best = other;
      }
    }
    return best;
  }
  /** Introduction point: the route node closest to `startBehindM` route-metres from the player's node; else straight behind her. */
  behind(): { x: number; z: number } {
    const player = this.pursuit.world.entities.get(1)!.transform,
      trail = !!this.pursuit.world.rules.mega.profile.trail,
      want = trail ? megaAlpha.walkStartBehindM : megaAlpha.startBehindM;
    if (this.nodes.size) {
      if (trail) {
        // Sample the ordered eastbound trail behind the courier. Choosing an
        // arbitrary graph node at least60m away could select a future node ahead.
        const trail = [...this.nodes.values()];
        let segment = 0,
          progress = 0,
          nearest = Infinity;
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1],
            b = trail[i],
            dx = b.x - a.x,
            dz = b.z - a.z,
            length2 = dx * dx + dz * dz;
          if (!length2) continue;
          const t = Math.max(0, Math.min(1, ((player.x - a.x) * dx + (player.z - a.z) * dz) / length2));
          const distance2 = (player.x - a.x - dx * t) ** 2 + (player.z - a.z - dz * t) ** 2;
          if (distance2 < nearest) {
            nearest = distance2;
            segment = i;
            progress = t * Math.sqrt(length2);
          }
        }
        let remaining = want;
        for (let i = segment; i > 0; i--) {
          const a = trail[i - 1],
            b = trail[i],
            length = dist(a, b),
            along = i === segment ? progress : length;
          if (length && along >= remaining) {
            const t = (along - remaining) / length;
            return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
          }
          remaining -= along;
        }
        return { x: trail[0].x, z: trail[0].z };
      }
      const costs = this.costs(this.nearestNode(player).id);
      let best: PursuitNode | null = null,
        score = Infinity;
      for (const node of this.nodes.values()) {
        const c = costs.get(node.id) ?? Infinity;
        if (c >= want && c - want < score) {
          score = c - want;
          best = node;
        }
      }
      if (best) return { x: best.x, z: best.z };
    }
    const yaw = player.yaw;
    return { x: player.x - dCos(yaw) * want, z: player.z + dSin(yaw) * want };
  }
}
