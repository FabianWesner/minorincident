import { breachLeg, flankTarget, setBreachLeg } from '../actorState';
/**
 * L4 perimeter: the plaza wall segments and their breaches, the funnel of infected through open breaches, the gate
 * (walls, nav, open/close) and the perimeter barks. Functions of the LevelFourWar controller.
 */
import { l4PerimeterSegments, l4WallSlots, l4BreachOf, l4Breaches, l4BreachSite } from '../perimeter';
import { l4, l4InfectedArchetypes, l4Emergence, l4ConvoyGate } from '../data';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import type { CoverWall } from '../../../sim/combat/HitQuery';
import { dist, ticks } from '../../../core/maths';
import { type LevelFourWar, NAV_GATE } from '../LevelFourWar';

/**
 * The military wall (PO 10-13 solid perimeter; PO 10-23 "make them destructable, so Zombies or alphas can tear them down"): every
 * segment is an E26 slot (physics, nav and its HP), plus the full-height wire as a body barrier. No vaulting: the horde piles up at
 * the wire and claws at it until an Alpha tears a breach open (`l4Breaches`).
 */
export function perimeter(war: LevelFourWar, on: boolean): void {
  const physics = war.world.physics,
    barricades = war.world.systems.barricades;
  if (war.fenceWorld !== physics.world) {
    war.fence = [];
    war.fenceWorld = physics.world;
  }
  const t = war.world.entities.get(1)!.transform,
    r = l4.perimeter;
  const inside = t.x >= r.x0 + 0.6 && t.x <= r.x1 - 0.6 && t.z >= r.z0 + 0.6 && t.z <= r.z1 - 0.6;
  war.infected.nav.setPlayerBounds(on && inside ? { x0: r.x0 + 0.2, x1: r.x1 - 0.2, z0: r.z0 + 0.2, z1: r.z1 - 0.2 } : null);
  if (!on) {
    // "Fall back!": the army opens the camp; the remaining wall stops blocking anyone (no break event: nothing was destroyed).
    for (const [i, slot] of l4WallSlots.entries()) {
      war.world.solids.setBarrier(slot.id, null);
      const e = wallSegment(war, i);
      if (!e?.barricade?.intact) continue;
      e.barricade.intact = false;
      e.kind = 'device';
      war.world.systems.interactables!.unblock(e.id);
      war.world.spatial.delete(e.id);
    }
    war.fence = [];
    return;
  }
  if (war.fence.length || !physics.playerBody || !barricades) return;
  for (const [i, slot] of l4WallSlots.entries()) {
    let e = wallSegment(war, i);
    if (!e && !war.s.lineBreakAt) {
      e = war.world.entities.get(barricades.spawn(slot))!;
      e.archetype = 'l4.wire-wall';
      e.faction = 'military-wall';
      if (e.interactable) e.interactable.enabled = false;
    }
    if (!e?.barricade?.intact) continue;
    const seg = l4PerimeterSegments[i],
      alongX = seg.yaw === 0;
    war.world.solids.setBarrier(slot.id, {
      x: seg.x,
      z: seg.z,
      y: 0.56,
      halfY: 0.56,
      halfX: alongX ? seg.length / 2 + 0.01 : 0.2,
      halfZ: alongX ? 0.2 : seg.length / 2 + 0.01,
    });
  }
  war.fence = [1];
}

/** The wall segment's E26 entity (cached by slot index; checkpoint loads keep entity ids). */
export function wallSegment(war: LevelFourWar, i: number): EntitySnapshot | undefined {
  const cached = war.world.entities.get(war.wallIds[i]);
  if (cached?.barricade?.slot.id === l4WallSlots[i].id) return cached;
  const e = war.world.entities.values().find(x => x.barricade?.slot.id === l4WallSlots[i].id);
  if (e) war.wallIds[i] = e.id;
  return e;
}

/** A breach segment fell: the wire goes with it, and the first fall at a site is the beat (radio, camera, objective ring at the gap). */
export function wallBroken(war: LevelFourWar, slotId: string): void {
  const i = l4WallSlots.findIndex(x => x.id === slotId);
  if (i < 0) return;
  war.world.solids.setBarrier(slotId, null);
  const side = l4BreachOf(i),
    s = war.s;
  if (!side || s.phase !== 'war') return;
  const breaches = (s.breaches ??= {}),
    b = (breaches[side] ??= { announcedAt: 0, openAt: 0 });
  if (b.openAt) return;
  b.openAt = war.world.tick;
  b.arrivals = 0;
  b.mouth = war.breachMouth(side);
  s.perimeterAt = war.world.tick;
  // The perimeter opening admits the horde. The defense line falls on the
  // director's separate casualty/deadline beat, 50–62 seconds after the turn.
  war.mission.radio(`L4.breach-${side}`);
  war.mission.setMarker(`l4-breach-${side}`);
}

/** Cohorts stage at the walkable mouth of the nearest open breach, then cross inside toward their target (following the hold). */
export function funnelThroughBreaches(
  war: LevelFourWar,
  open: readonly ('west' | 'north' | 'south')[],
  released: Set<number>,
  inside: (p: Point) => boolean,
): void {
  const r = l4.perimeter;
  const sites = open.map(side => {
    const { centre } = l4BreachSite(side),
      o = l4Breaches[side].out,
      mouth = war.s.breaches?.[side]?.mouth;
    // LOW ends the outside leg at the site's actually walkable crossing, so the
    // inside leg is a clear straight step instead of a budgeted route search.
    // One gameplay for both tiers (PO 2026-11-30): every breach cohort stages through the site's walkable mouth (the former LOW
    // routing; the old HIGH per-body crossing left bodies standing at the west wire, l4-contact perimeter clause).
    return { outer: mouth ? mouth.outer : war.snap({ x: centre.x + o.x * 1.6, z: centre.z + o.z * 1.6 }, 0.45), mouth };
  });
  const player = war.world.entities.get(1)!.transform;
  for (const e of war.infected.active) {
    const b = e.infected!;
    if (released.has(e.id) || e.health.current <= 0 || e.hidden || e.archetype === 'infected.alpha' || b.specialAttack || b.vault) continue;
    if (breachLeg(e) === 'wire') {
      b.scripted = sites.slice().sort((p, q) => dist(p.outer, e.transform) - dist(q.outer, e.transform))[0].outer;
      setBreachLeg(e, 'outside');
    }
    if (breachLeg(e) === 'outside' && b.scripted && !inside(e.transform)) {
      // Later breaches can shorten an exterior detour substantially. Keeping
      // the first west waypoint sends north/south arrivals around the camp
      // even after the adjacent rail opens. Keep a margin to avoid oscillation.
      const nearest = sites.reduce((best, site) => (dist(site.outer, e.transform) < dist(best.outer, e.transform) ? site : best));
      if (dist(nearest.outer, e.transform) + 3 < dist(b.scripted, e.transform)) {
        b.scripted = nearest.outer;
        b.path.length = 0;
        b.goal = -1;
      }
    }
    if (breachLeg(e) && b.scripted) {
      const target = war.world.entities.get(flankTarget(e) ?? b.human?.focusId ?? 1)?.transform ?? player;
      const followsHold =
        war.s.phase === 'war' && war.s.origin[e.id] >= l4Emergence.length && !flankTarget(e) && (!b.human?.focusId || b.human.focusId === 1);
      const flip = breachLeg(e) === 'outside' && (inside(e.transform) || dist(e.transform, b.scripted) < 1.4);
      // Follow a moving hold position while crossing the plaza. A cached
      // inside waypoint otherwise strands a slow cohort at the previous post.
      if (flip || (followsHold && breachLeg(e) === 'inside' && inside(e.transform) && dist(b.scripted, target) > 10)) {
        // LOW stages the crossing through the walkable mouth: the flip happens
        // at the gap itself, so the inside leg steers straight in without a
        // per-body route the full horde can starve. HIGH keeps the direct hold
        // waypoint; its shipped behaviour must not change.
        const mouth =
          flip && !inside(e.transform)
            ? sites.reduce((best, site) => (dist(site.outer, e.transform) < dist(best.outer, e.transform) ? site : best)).mouth
            : undefined;
        b.scripted = mouth ? { x: mouth.inner.x, z: mouth.inner.z } : { x: target.x, z: target.z };
        setBreachLeg(e, 'inside');
      } else if (
        breachLeg(e) === 'inside' &&
        (dist(e.transform, b.scripted) < 1.4 || (dist(e.transform, target) < 3 && war.infected.hearing.notices(e, target)))
      ) {
        delete b.scripted;
        setBreachLeg(e, undefined);
      }
      continue;
    }
    if (inside(e.transform)) continue;
    if (b.scripted) continue;
    const t = e.transform,
      wire = Math.min(Math.abs(t.x - r.x0), Math.abs(t.x - r.x1), Math.abs(t.z - r.z0), Math.abs(t.z - r.z1));
    // Native archetypes have no pedestrian complete-approach search. Once a
    // gap opens, route their authored street arrivals all the way from the mouth.
    const streetArrival = !b.human && war.s.origin[e.id] !== undefined;
    if (!streetArrival && (wire > 4 || t.x < r.x0 - 4 || t.x > r.x1 + 4 || t.z < r.z0 - 4 || t.z > r.z1 + 4)) continue;
    b.scripted = sites.sort((p, q) => dist(p.outer, t) - dist(q.outer, t))[0].outer;
    setBreachLeg(e, 'outside');
  }
}

export function funnel(war: LevelFourWar): void {
  const open = (['west', 'north', 'south'] as const).filter(side => war.breachOpen(side));
  const r = l4.perimeter,
    inside = (p: Point) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
  const intactWalls = l4WallSlots.map((_, i) => wallSegment(war, i)).filter(w => w?.barricade?.intact);
  const released = new Set<number>();
  // An attracted infected outside whose goal lies in the camp has no route while the wall stands: its goal becomes the wire in
  // front of it (the pile at the fence), where the E26 rule makes it claw at the segment in its way.
  for (const e of war.infected.active) {
    const b = e.infected!,
      l1 = b.human,
      nativeArrival = !l1 && war.s.origin[e.id] !== undefined;
    const assigned = war.world.entities.get(flankTarget(e) ?? b.pressureTarget?.id ?? l1?.focusId ?? 1);
    if (war.s.phase === 'collapse' && assigned && !inside(assigned.transform)) {
      released.add(e.id);
      if (breachLeg(e)) {
        delete b.scripted;
        setBreachLeg(e, undefined);
        if (e.health.current > 0) war.infected.press(e.id, assigned.id, war.world.tick + ticks(30));
      }
      continue;
    }
    if (e.health.current > 0 && !b.vault && inside(e.transform)) {
      const targetId = b.pressureTarget?.id ?? l1?.focusId ?? flankTarget(e) ?? 1;
      const target = war.world.entities.get(targetId)?.transform ?? war.world.entities.get(1)!.transform;
      // Crossing the wire completes the exterior leg even before an Alpha
      // breaks it. Keeping its outside goal sends a climber back into the rail.
      if (breachLeg(e) === 'wire' || breachLeg(e) === 'vault') {
        b.scripted = { x: target.x, z: target.z };
        setBreachLeg(e, 'inside');
      }
      if (l1?.mode === 'attracted' && l1.hasGoal && !inside({ x: l1.goalX, z: l1.goalZ })) {
        l1.goalX = target.x;
        l1.goalZ = target.z;
        l1.search.originX = target.x;
        l1.search.originZ = target.z;
      }
    }
    // Fast arrivals climb the authored low wire while the heavy horde waits
    // for the Alpha's breach. Scripted wire goals otherwise bypass the normal
    // barricade chase branch that starts a vault.
    // An actor already crossing an open breach must keep that route; trying
    // an adjacent intact rail can repeatedly fail against the physical wall.
    if (
      e.health.current > 0 &&
      !e.hidden &&
      !inside(e.transform) &&
      !(open.length && breachLeg(e) === 'inside') &&
      e.archetype !== 'infected.crawler' &&
      (l4InfectedArchetypes as readonly string[]).includes(e.archetype)
    ) {
      const wall = intactWalls.find(w => {
        const inward = w!.barricade!.slot.inward!;
        // At a corner the first vault can leave the other rail ahead. Do
        // not vault back outward across the rail just crossed.
        return (
          (e.transform.x - w!.transform.x) * inward.x + (e.transform.z - w!.transform.z) * inward.z < 0 &&
          war.world.systems.barricades!.withinReach(e, w!)
        );
      });
      if (wall && war.world.systems.barricades!.vault(e, wall)) continue;
      // l4-contact LOW perimeter clause (from the parked l4-door-killzone lane): a body that reached its vault approach but cannot
      // vault there (the landing is clear for the slot sampler's clearance but not for its own radius) picks another one, else drops it;
      // before, it stood at the rail for good.
      const stuck = breachLeg(e) === 'vault' && !!b.scripted && dist(e.transform, b.scripted) < 0.8;
      if (wall && (breachLeg(e) !== 'vault' || stuck)) war.vaultApproach(e, wall, intactWalls, stuck);
    }
    if (
      (!nativeArrival && (!l1 || l1.mode !== 'attracted' || !l1.hasGoal || !inside({ x: l1.goalX, z: l1.goalZ }))) ||
      b.scripted ||
      e.health.current <= 0 ||
      inside(e.transform)
    )
      continue;
    // Native seeking stops at its attack clearance (~0.7 m), so its goal is
    // closer to the wire than a pedestrian search goal. Both bodies stop outside it.
    const margin = nativeArrival ? 0.6 : 1.2;
    const t = e.transform,
      x = Math.max(r.x0 - margin, Math.min(r.x1 + margin, t.x)),
      z = Math.max(r.z0 - margin, Math.min(r.z1 + margin, t.z));
    const wire = x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 ? { x: t.x < r.x0 ? r.x0 - margin : r.x1 + margin, z } : { x, z };
    if (nativeArrival) {
      b.scripted = wire;
      setBreachLeg(e, 'wire');
    } else {
      l1!.goalX = wire.x;
      l1!.goalZ = wire.z;
    }
  }
  if (!open.length) return;
  funnelThroughBreaches(war, open, released, inside);
}

export function gateWalls(war: LevelFourWar): CoverWall[] {
  return war.s.gateIds
    .map(id => war.world.entities.get(id))
    .filter((e): e is EntitySnapshot => !!e)
    .map(e => ({ x: e.transform.x, y: 0.5, z: e.transform.z, halfX: 0.4, halfY: 0.5, halfZ: 1.5 }));
}

/**
 * "The gate closes behind the convoy": jersey barriers close the gap the column turned in through, from the last bus inside to the south
 * (a navigation blocker for everyone, removed at the line break so the escape street opens), and the courier's perimeter goes up.
 */
export function closeGate(war: LevelFourWar): void {
  const { world } = war,
    s = war.s,
    p = l4.perimeter;
  if (!s.gateIds.length)
    for (const z of l4ConvoyGate.z) s.gateIds.push(spawnSetPiece(world, p.barrier, { x: l4ConvoyGate.x, z, yaw: Math.PI / 2 }).id);
  gateNav(war, true);
}

export function gateNav(war: LevelFourWar, blocked: boolean): void {
  for (const [k, wall] of gateWalls(war).entries())
    war.world.events.emit({ type: 'world.blocker.changed', tick: war.world.tick, id: NAV_GATE + k, blocked, wall });
}

/** "Fall back!": the soldiers open the gate (the barriers go) and the courier may leave. */
export function openGate(war: LevelFourWar): void {
  perimeter(war, false);
  gateNav(war, false);
  for (const id of war.s.gateIds) {
    const e = war.world.entities.get(id);
    if (e) e.hidden = true;
  }
  perimeter(war, false);
}

/** A soldier calls her back when she leans on the perimeter (at most every `barkEveryS`). */
export function perimeterBark(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick,
    p = l4.perimeter,
    t = war.world.entities.get(1)!.transform;
  if (!war.fence.length || t.x < p.x0 - 1 || t.x > p.x1 + 1 || t.z < p.z0 - 1 || t.z > p.z1 + 1) return;
  if (Math.min(t.x - p.x0, p.x1 - t.x, t.z - p.z0, p.z1 - t.z) > p.barkM && !war.clearance.overlaps(t, 1.35)) return;
  const input = war.world.inputFrame.move;
  const pushing =
    (t.x - p.x0 < p.barkM && input.x < -0.05) ||
    (p.x1 - t.x < p.barkM && input.x > 0.05) ||
    (t.z - p.z0 < p.barkM && input.z < -0.05) ||
    (p.z1 - t.z < p.barkM && input.z > 0.05);
  if (!pushing && !(war.world.controls.blockedMove && war.world.controls.blockedMove.until > tick)) return;
  if (pushing) war.world.controls.boundaryFeedback(war.infected.nav.clampPlayerTarget(t, 0.5));
  if (tick >= s.barkAt) {
    s.barkAt = tick + ticks(p.barkEveryS);
    war.mission.radio('L4.perimeter');
  }
}
