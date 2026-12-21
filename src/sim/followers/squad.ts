import { dAtan2, dCos, dHypot, dSin } from '../../core/deterministicMath';
import { dist } from '../../core/maths';
import type { Point } from '../npc/types';
import { npcStep } from '../locomotion/walk';
import { rampPullback } from '../outbreak/AllyTactics';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/**
 * Squad follow: an ally following a leader (the courier or the companion) keeps its own slot 3-8 m from the leader,
 * clears her band when she stops or turns, settles on resting-deck spots and regroups when she moves on. It is the
 * follower controller's 'squad' plan (FollowPlan.squad), which the ally tick (outbreak/Allies) runs through
 * `Followers.run` whenever its follower regroups.
 */

/** Squad: stay 3-8 m from the player on an own slot around it; regroup when the player moves on (E21 §5.4). Never teleports. */
export function squadRegroup(world: SimWorld, e: EntitySnapshot, p: Point, unthreatened: boolean): boolean {
  const a = e.civilian!.ally!,
    f = a.follow!,
    d = dist(e.transform, p);
  const leader = world.entities.get(f.targetId)!;
  const spread = rampPullback(world, leader);
  const pace = world.rules.allies.squadPace;
  const calm = !a.targetId && !a.strikeAt;
  // Intent remains nonzero against a wall; the swept step is the pace the
  // formation can actually follow this tick, including sliding and stopping.
  const tracking = unthreatened && calm && f.targetId === 1 && !!world.systems.player && leader.locomotion?.updatedAt === world.tick;
  const velocity = tracking
    ? { x: world.systems.player!.locomotion.displacement.x * 60, z: world.systems.player!.locomotion.displacement.z * 60 }
    : leader.survivor?.velocity;
  const moving = dHypot(velocity?.x ?? 0, velocity?.z ?? 0) > 0.5;
  // A resting officer can be ahead of a newly moving courier. Going straight
  // to the trailing slot cuts through her 3 m band. Travel with her while
  // circling into the slot, preserving radial room during that crossing.
  if (
    tracking &&
    !spread &&
    velocity &&
    d < f.minM + 0.8 &&
    (!moving || (e.transform.x - p.x) * velocity.x + (e.transform.z - p.z) * velocity.z > 0)
  ) {
    const speed = dHypot(velocity.x, velocity.z) || 1,
      nx = (e.transform.x - p.x) / (d || 1),
      nz = (e.transform.z - p.z) / (d || 1);
    const side = f.slot % 2 ? 1.8 : -1.8;
    const tx = (-velocity.x / speed) * 3.8 - (velocity.z / speed) * side,
      tz = (-velocity.z / speed) * 3.8 + (velocity.x / speed) * side;
    const angle = dAtan2(nx * tz - nz * tx, nx * tx + nz * tz);
    const across = moving && d < f.minM + 0.8 ? Math.max(-4, Math.min(4, angle * 4)) : 0;
    const outward = d < f.minM + 0.5 ? (f.minM + 0.5 - d) * 4 : 0;
    const vx = velocity.x + nx * outward - nz * across,
      vz = velocity.z + nz * outward + nx * across;
    f.spacingAt = world.tick;
    const cap = Math.min(1, f.moveMs / (dHypot(vx, vz) || 1));
    npcStep(world, e, (vx * cap) / 60, (vz * cap) / 60);
    return true;
  }
  // A stop or a tight turn can leave a follower inside the band. Step into nearby clear space, never onto the courier.
  if (d < f.minM && !spread) {
    const nav = world.systems.infected!.nav,
      angle = dAtan2(e.transform.z - p.z, e.transform.x - p.x);
    for (let i = 0; i < 16; i++) {
      const a = angle + (i * Math.PI) / 8,
        goal = { x: p.x + dCos(a) * (f.minM + 1), z: p.z + dSin(a) * (f.minM + 1) };
      if (!nav.clear(goal.x, goal.z, 0.4) || !nav.visible(e.transform, goal, 0.4)) continue;
      // A moving escort squad clears the courier's lane at its normal pace;
      // a 60% sidestep stranded whichever officer began inside the band.
      world.followers.move(e, goal, moving ? f.moveMs * pace.sidestepScale : f.moveMs * 0.6, e.civilian!, 0.15);
      break;
    }
    return true;
  }
  // E08 corgi/escort band: keep walking while the leader walks, avoiding repeated stop/start response delays.
  if (d > f.maxM || (moving && d > f.minM) || spread) {
    // E08 shared NPC movement uses the same obstacle routing/steering as corgi and survivor escorts.
    // Slots trail the courier's facing, leaving her walking line clear even when she changes avenue.
    // Armed retreat can aim behind while walking forward. Keep its
    // formation behind the travel direction instead of swinging every slot
    // across the courier whenever she switches targets.
    const forward =
      moving && dHypot(velocity?.x ?? 0, velocity?.z ?? 0) > world.rules.allies.leaderRunFromMs && velocity
        ? -dAtan2(velocity.z, velocity.x)
        : leader.transform.yaw;
    // The closer rest slots fix the 3–6 m calm-follow band. During a fight
    // retain the prior depth so officers do not move into the infected line.
    // The calm second row takes its depth and lane from the level's squad pace (a level can walk it in the first row's gaps).
    const row = Math.floor((f.slot % 6) / 2),
      secondRow = calm && row === 1,
      tier = Math.floor(f.slot / 6),
      // Escort lanes (slots 12+): keep at most one lane step out (3.6 m, clear of the survivor column whose edges are
      // +-0.8 m) and stack the extra tier back instead, so no slot sits five or seven metres off the walked corridor.
      wide = f.slot >= 12,
      behind = (secondRow ? pace.calmSecondRow.behindM : calm ? 3.8 + row * 0.6 : 4 + row) + (wide ? (tier - 2) * 1.4 : 0),
      lane = secondRow ? pace.calmSecondRow.laneM : 1.8;
    const side = (f.slot % 2 ? 1 : -1) * (lane + (wide ? 1.8 : tier * 1.8));
    const at = (b: number, s: number): Point => ({
      x: p.x - dCos(forward) * b + dSin(forward) * s,
      z: p.z + dSin(forward) * b + dCos(forward) * s,
    });
    const nav = world.systems.infected!.nav;
    const usable = (q: Point) => d <= 10 && nav.clear(q.x, q.z, 0.4) && nav.visible(e.transform, q, 0.4) && nav.visible(q, p, 0.4);
    // Settle into individual spots even after the courier stops. Sending every
    // blocked slot to her feet left the pull-back squad packed over the van.
    // A slot beside a kerb car or frontage is blocked on most street samples. Falling back to the
    // courier herself (stop at minM, speed capped to hers) froze rear officers ~6.45 m back; try the same row centred,
    // the mirrored side and a short row before that.
    let goal: Point = [at(behind, side), at(behind, 0), at(behind, -side), at(f.minM + 0.7, side), at(f.minM + 0.7, 0)].find(usable) ?? p;
    // A calm officer walking to a moving slot settles where the arrival ramp ((distance - stop) * 4) matches
    // her pace, i.e. stop + pace / 4 behind it (1.2 m at the street pace). Aim that far ahead of the slot so the officer
    // stands on it; Npcs.move grants the matching catch-up headroom. Fights keep the old movement.
    if (calm && moving && velocity && goal !== p) {
      // A large lead shortens the actual courier-to-officer distance to about
      // 2.8 m at walking pace, crossing the squad's 3 m minimum while the
      // follower closes the old slot. Preserve room for the moving formation.
      const v = dHypot(velocity.x, velocity.z),
        lead = Math.min(pace.leadMaxM, pace.leadBaseM + v / pace.leadDivisor);
      const ahead = { x: goal.x + (velocity.x / v) * lead, z: goal.z + (velocity.z / v) * lead };
      if (nav.clear(ahead.x, ahead.z, 0.4) && nav.visible(e.transform, ahead, 0.4)) goal = ahead;
    }
    if (spread) {
      // The van divides the deck: a clear resting spot need not have a
      // straight sight line to the courier. Shared navigation routes around it;
      // destinations stay on the level deck and clear of the van and rails.
      const spots = world.rules.allies.restingDeck!.spots.filter(
        ({ x, z }) => nav.clear(x, z, 0.4) && world.solids.clear({ x, z, y: e.transform.y }, 0.4, e.id, false),
      );
      const squad = [...world.entities.iterate()]
        .filter(other => other.health.current > 0 && other.civilian?.ally?.follow?.targetId === f.targetId)
        .sort((a, b) => a.civilian!.ally!.follow!.slot - b.civilian!.ally!.follow!.slot || a.id - b.id);
      const index = squad.findIndex(other => other.id === e.id);
      goal = spots[index] ?? e.transform;
    }
    if (
      !world.followers.move(
        e,
        goal,
        f.moveMs * (d > f.maxM + 2 ? 1 : moving ? pace.regroupScale : 0.9) * (calm && d > f.maxM - 0.5 ? pace.catchUpScale : 1),
        e.civilian!,
        goal === p ? f.minM : spread ? 0.15 : 0.5,
      ) &&
      !spread
    )
      world.followers.move(e, p, f.moveMs, e.civilian!, f.minM);
  }
  return true;
}
