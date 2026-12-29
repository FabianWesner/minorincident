/**
 * Corpse detour (steering): a large corpse is a physical body outside the static route grid, so the grid route can run
 * into it. `corpseDetour` finds a short swept, body-clear local path around such bodies before the ordinary route resumes.
 */
import { dist } from '../../core/maths';
import { dHypot } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { Point } from '../npc/types';
import type { EntitySnapshot } from '../world/types';
import { actorRadius, solidLargeCorpse } from '../world/SolidRegistry';
import { infectedTraits } from '../../data/infected';

const candidates = new WeakMap<object, { revision: number; bodies: EntitySnapshot[] }>();
/**
 * perf: the entities that can be a solid large corpse, in store order. Without a lifecycle hook only an enclosure animal
 * or a `solidCorpse` archetype can be one (`solidLargeCorpse`); both are fixed while a record is in the store (a turn
 * or a pool spawn changes the archetype together with a membership change), so the list is re-read whenever the
 * store's membership revision changes. With a hook every entity stays a candidate.
 * Invariant (checked 2026-12-13): `enclosureAnimal` and a `solidCorpse` archetype only change together with a store
 * membership change: a pool spawn adopts the record (`pool.spawn`), a release deletes it, a turn deletes the pooled id
 * (`InfectionLifecycle`); level code that re-archetypes resident entities (L4 walls, L6 gates, L10 cured people) never
 * makes a solid corpse, and L10 runs a lifecycle hook (no cache). Any new writer that does must bump `store.revision`.
 * Proof: tests/engine/sim-speed-equivalence.test.ts ("corpseDetour candidates ...").
 */
export function corpseCandidates(world: SimWorld): Iterable<EntitySnapshot> {
  const store = world.entities;
  if (world.systems.infected && world.hooks.lifecycle) return store.iterate();
  let cached = candidates.get(store);
  if (!cached || cached.revision !== store.revision) {
    const bodies: EntitySnapshot[] = [];
    for (const body of store.iterate())
      if (body.civilian?.enclosureAnimal || infectedTraits(body.archetype)?.solidCorpse) bodies.push(body);
    candidates.set(store, (cached = { revision: store.revision, bodies }));
  }
  return cached.bodies;
}

/** A large corpse is a physical body outside the static route grid. Find a
 * swept, body-clear step around it before asking the ordinary route to resume. undefined: no detour needed; null: the
 * bounded search ran and found none. */
export function corpseDetour(world: SimWorld, e: EntitySnapshot, goal: Point): Point[] | null | undefined {
  if ((goal.x - e.transform.x) ** 2 + (goal.z - e.transform.z) ** 2 < 0.01) return;
  const bodies: EntitySnapshot[] = [];
  for (const body of corpseCandidates(world))
    if (solidLargeCorpse(body, world) && !body.hidden && Math.abs(body.transform.y - e.transform.y) <= 1.2) bodies.push(body);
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
        now = dist(from, body.transform),
        next = dist(to, body.transform);
      return next >= need || next > now + 0.05;
    });
  // A bounded local A* over 0.75 m steps with the actual solid sweep (including the full corgi footprint): a fallen large
  // body beside a displaced prop can trap an otherwise valid nav route.
  const near = bodies.some(
    body => dist(e.transform, body.transform) < actorRadius(e) + (e.companion ? 0.4 : 0) + actorRadius(body) + 1,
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
          !world.systems.infected!.nav.contains(at.x, at.z, actorRadius(e)) ||
          !(clearOfCorpses(from, at) || leavesCorpses(from, at)) ||
          !world.solids.clear({ ...at, y: e.transform.y }, actorRadius(e), e.id, false) ||
          world.solids.sweep(probe, { x: (x * 0.75) / leg, z: (z * 0.75) / leg }, leg, actorRadius(e), false, false) < leg - 0.001
        )
          continue;
        next.score = next.cost + dist(at, goal);
        queue.push(next);
      }
  }
  return null;
}
