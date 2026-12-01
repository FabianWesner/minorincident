/**
 * Corpse detour (steering): a large corpse is a physical body outside the static route grid, so the grid route can run
 * into it. `corpseDetour` finds a short swept, body-clear local path around such bodies before the ordinary route resumes.
 */
import { dSin, dCos, dHypot, dAtan2 } from '../../core/deterministicMath';
import type { SimWorld } from '../world/SimWorld';
import type { Point } from '../npc/types';
import type { EntitySnapshot } from '../world/types';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';

/** A large corpse is a physical body outside the static route grid. Find a
 * swept, body-clear step around it before asking the ordinary route to resume. */
export function corpseDetour(world: SimWorld, e: EntitySnapshot, goal: Point): Point[] | undefined {
  const dx = goal.x - e.transform.x,
    dz = goal.z - e.transform.z,
    length2 = dx * dx + dz * dz;
  if (length2 < 0.01) return;
  const distance = (a: Point, b: Point) => dHypot(a.x - b.x, a.z - b.z);
  const bodies = [...world.entities.iterate()].filter(
    body => solidLargeCorpse(body) && !body.hidden && Math.abs(body.transform.y - e.transform.y) <= 1.2,
  );
  const clearOfCorpses = (from: Point, to: Point) =>
    bodies.every(body => {
      const x = to.x - from.x,
        z = to.z - from.z,
        length = x * x + z * z;
      const along = length ? Math.max(0, Math.min(1, ((body.transform.x - from.x) * x + (body.transform.z - from.z) * z) / length)) : 0;
      return (
        dHypot(from.x + along * x - body.transform.x, from.z + along * z - body.transform.z) >=
        actorRadius(e) + (e.companion ? 0.4 : 0) + actorRadius(body)
      );
    });
  // A queue head already pressed into a corpse's footprint (the wide corgi beside the elephant)
  // fails every swept leg at its start; accept a leg that only moves away from each body it overlaps.
  const leavesCorpses = (from: Point, to: Point) =>
    bodies.every(body => {
      const need = actorRadius(e) + (e.companion ? 0.4 : 0) + actorRadius(body),
        now = distance(from, body.transform),
        next = distance(to, body.transform);
      return next >= need || next > now + 0.05;
    });
  if (world.rules.followers.corpsePathSearch) {
    // A fallen elephant beside a displaced light prop can trap an otherwise
    // valid nav route. Find a bounded local path with the actual solid sweep,
    // including the full corgi footprint, before resuming the door approach.
    const near = bodies.some(
      body => distance(e.transform, body.transform) < actorRadius(e) + (e.companion ? 0.4 : 0) + actorRadius(body) + 1,
    );
    if (!near || (clearOfCorpses(e.transform, goal) && !bodies.some(body => world.solids.blockingBody(e.id)?.id === body.id))) return;
    type Node = { x: number; z: number; cost: number; score: number; parent?: Node };
    const queue: Node[] = [{ x: 0, z: 0, cost: 0, score: 0 }],
      visited = new Set<string>();
    const point = (node: Node) => ({ x: e.transform.x + node.x * 0.75, z: e.transform.z + node.z * 0.75 });
    for (let visits = 0; queue.length && visits < 512; visits++) {
      queue.sort((a, b) => b.score - a.score);
      const node = queue.pop()!,
        key = `${node.x},${node.z}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const from = point(node),
        probe = { ...e, transform: { ...e.transform, ...from }, contactExempt: e.id };
      const gx = goal.x - from.x,
        gz = goal.z - from.z,
        length = dHypot(gx, gz);
      if (
        node.parent &&
        clearOfCorpses(from, goal) &&
        world.solids.sweep(probe, { x: gx / length, z: gz / length }, length, actorRadius(e), false, false) >= length - 0.001
      ) {
        const path: Point[] = [];
        let step: Node | undefined = node;
        while (step?.parent) {
          path.unshift(point(step));
          step = step.parent;
        }
        return path;
      }
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++) {
          if (!x && !z) continue;
          const next = { x: node.x + x, z: node.z + z, cost: node.cost + dHypot(x, z) * 0.75, score: 0, parent: node };
          if (Math.abs(next.x) > 12 || Math.abs(next.z) > 12 || visited.has(`${next.x},${next.z}`)) continue;
          const at = point(next),
            leg = dHypot(x, z) * 0.75;
          // Living actors are soft here (the evacuation crowd packs the head of
          // the queue and ordinary separation sorts it out); only statics and the
          // large corpses (checked explicitly) can veto a detour cell.
          if (
            !world.infected!.nav.contains(at.x, at.z, actorRadius(e)) ||
            !(clearOfCorpses(from, at) || leavesCorpses(from, at)) ||
            !world.solids.clear({ ...at, y: e.transform.y }, actorRadius(e), e.id, false) ||
            world.solids.sweep(probe, { x: (x * 0.75) / leg, z: (z * 0.75) / leg }, leg, actorRadius(e), false, false) < leg - 0.001
          )
            continue;
          next.score = next.cost + distance(at, goal);
          queue.push(next);
        }
    }
    return;
  }
  for (const body of bodies) {
    const reach = actorRadius(e) + actorRadius(body),
      along = ((body.transform.x - e.transform.x) * dx + (body.transform.z - e.transform.z) * dz) / length2;
    if (
      distance(e.transform, body.transform) > reach + 0.75 ||
      along <= 0 ||
      along >= 1 ||
      dHypot(e.transform.x + along * dx - body.transform.x, e.transform.z + along * dz - body.transform.z) > reach + 0.1
    )
      continue;
    const angle = dAtan2(e.transform.z - body.transform.z, e.transform.x - body.transform.x);
    const candidates: { path: Point[]; length: number }[] = [];
    for (const sign of [-1, 1]) {
      const path: Point[] = [];
      let from: Point = e.transform,
        travelled = 0;
      for (let step = 1; step <= 4; step++) {
        const at = {
          x: body.transform.x + dCos(angle + (sign * step * Math.PI) / 4) * (reach + 1),
          z: body.transform.z + dSin(angle + (sign * step * Math.PI) / 4) * (reach + 1),
        };
        const x = at.x - from.x,
          z = at.z - from.z,
          length = dHypot(x, z);
        // Query a copied footprint at each proposed leg; skip its real body's
        // current reservation, while retaining every other actor and solid.
        const probe = { ...e, transform: { ...e.transform, ...from }, contactExempt: e.id };
        if (
          !world.solids.clear({ ...at, y: e.transform.y }, actorRadius(e), e.id) ||
          !world.infected!.nav.visible(from, at, actorRadius(e)) ||
          world.solids.sweep(probe, { x: x / length, z: z / length }, length) < length - 0.01
        )
          break;
        path.push(at);
        travelled += length;
        if (clearOfCorpses(at, goal)) {
          candidates.push({ path, length: travelled + distance(at, goal) });
          break;
        }
        from = at;
      }
    }
    candidates.sort((a, b) => a.length - b.length);
    if (candidates.length) return candidates[0].path;
  }
}
