import { dAtan2, dAngleDelta, dHypot } from '../../core/deterministicMath';
import { formationBack, formationSlot } from './formations';
import { idleEligible, looseSlotOffset, swayOffset } from '../group/groupNature';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { Point } from '../npc/types';
import { dist, ticks } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import { bandCatchUpMs, courierPace, escortCatchUp, followerInCombat } from './pace';
import type { BandPlan, FollowResult } from './types';
import { personalSpace, roomStep } from './personalSpace';

/**
 * The shared survivor band, the default FollowPlan of levels without their own plan (section 5.4 escort rules): follow
 * the courier at 2-5 m, each in its own slot behind and to her side (through a narrow passage the grid route makes them
 * single file), run at 3.8 m/s, call "Wait!" when more than 10 m behind, and briefly crouch before regrouping when an
 * infected is within 8 m. A calm moving courier's slot is tracked at her eased pace (`trackMovingSlot`).
 */

/** Rows of the moving band: `rowM` between rows, the rear row's outer places `rearSideM` off the centre line. People keep
 * about a metre of their own (nearest neighbour 1.1 m; at 0.7 m and 0.6 m it was 0.9 m and the band walked as a clump),
 * and two rows still fit the 2-5 m band with room for turning and braking (2.7 m and 3.7 m back).
 * PO 2026-12-19 ("natural group movement"): the band is 2-7 m. Rows are `rowM` 1.6 m apart, the front row's places
 * `frontSideM` 1.6 m apart, the rear row in its gaps: nearest neighbour 1.6 m, rows 2.7 m and 4.3 m back. */
export const bandRows = { rowM: 1.6, frontSideM: 1.6, rearSideM: 0.8 } as const;
/** Per-second correction toward the moving formation slot (1/s). */
const slotGain = 1.5;

const ids: number[] = [];
const near: Point[] = [];
/** One tick of a band follower: calm reset, scripted ingress, the cover reaction, then its slot. */
export function runBand(world: SimWorld, e: EntitySnapshot, f: BandPlan): FollowResult {
  const c = e.civilian!,
    s = c.survivor!,
    tick = world.tick,
    me = e.transform;
  // Ordinary formation resumes only after the shared defence/release reaction has finished.
  if (c.state !== 'calm') {
    c.state = 'calm';
    c.entered = tick;
    c.until = tick;
    world.events.emit({ type: 'civilian.state', tick, id: e.id, state: 'calm', until: tick });
  }
  c.supportFeet = !!f.ingress;
  if (f.ingress) {
    s.cover = false;
    if (c.story?.clip === 'npc-cower' || c.story?.clip === 'shoot' || c.story?.clip === 'swing') c.story = null;
    if (dist(me, f.ingress) > 0.15) world.followers.move(e, f.ingress, f.runMs, c, 0.1);
    world.spatial.set(e.id, me.x, me.z);
    return 'walked';
  }
  // A threat causes one brief cower, then the survivor regroups behind the protector.
  // Keep the reaction latched until the threat leaves so proximity cannot restart it every tick.
  let threat: EntitySnapshot | undefined;
  for (const o of world.systems.infected!.active)
    if (isLiveInfected(o) && dist(o.transform, me) <= f.coverM && world.systems.infected!.nav.visible(me, o.transform, 0)) {
      if (!threat || dist(o.transform, me) < dist(threat.transform, me)) threat = o;
    }
  if (!threat) delete s.fearUntil;
  else s.fearUntil ??= tick + ticks(f.reactS);
  // The crouch is for a courier who holds her ground; one who moves on is followed at once (PO 12-17: "the slow walking
  // survivors makes it very hard to protect them": L5 survivors crouched ~10 % of the fight ticks she was on the move).
  const courierV = world.entities.get(1)!.survivor?.velocity;
  s.cover = !!threat && tick < s.fearUntil! && (!courierV || dHypot(courierV.x, courierV.z) <= 0.8);
  if (s.cover) {
    if (c.story?.clip !== 'npc-cower') c.story = { clip: 'npc-cower', start: tick - ((e.id * 11) % 30) };
    world.spatial.set(e.id, me.x, me.z);
    return 'held';
  }
  if (c.story?.clip === 'npc-cower') c.story = null;
  if (dist(me, world.entities.get(1)!.transform) > f.waitCallM && tick >= s.waitAt) {
    s.waitAt = tick + ticks(f.waitEveryS);
    world.events.emit({ type: 'survivor.wait', tick, id: e.id });
  }
  const result = bandSlot(world, e, f, threat);
  world.spatial.set(e.id, me.x, me.z);
  return result;
}

/** Slot: three columns behind a moving courier, within 2-5 m of a resting courier; walks there or faces her. */
function bandSlot(world: SimWorld, e: EntitySnapshot, f: BandPlan, threat: EntitySnapshot | undefined): FollowResult {
  const c = e.civilian!,
    s = c.survivor!,
    tick = world.tick,
    player = world.entities.get(1)!,
    me = e.transform,
    p = player.transform,
    d = dist(me, p);
  const v = player.survivor?.velocity ?? { x: 0, z: 0 },
    speed = dHypot(v.x, v.z),
    slot = Math.max(0, s.slot);
  const behind = speed > 0.2 ? -((me.x - p.x) * v.x + (me.z - p.z) * v.z) / speed : 0;
  const inCombat = followerInCombat(world, e);
  const stop = formationBack(slot);
  // A follower behind its slot closes at 1.05x, more when far behind. Waiting
  // until it is past the 5 m band edge let the column hover on that edge at the
  // courier's own speed (equal pace never closes a gap). In combat too (PO 12-17:
  // "the slow walking survivors makes it very hard to protect them"): the band
  // never runs slower than the courier it shelters behind.
  const catchingUp = speed > 0.2 && behind > stop + 0.8;
  const pace = courierPace(s, v, tick),
    paceSpeed = dHypot(pace.x, pace.z);
  if (!inCombat && paceSpeed > 0.8 && trackMovingSlot(world, e, f, pace, paceSpeed, behind)) return 'walked';
  let goal: Point = p,
    reach = stop;
  if (speed > 0.8 || threat) {
    const toward = threat ? { x: threat.transform.x - p.x, z: threat.transform.z - p.z } : v;
    const length = dHypot(toward.x, toward.z) || 1;
    // Three columns reuse the later campaign formation. The old last slot
    // sat 1.9 m off the route and repeatedly braked/slid against street cover.
    const target = formationSlot(p, { x: toward.x / length, z: toward.z / length }, slot);
    const nav = world.systems.infected!.nav;
    // Match allied followers: a clear slot beyond a wreck is not a reachable
    // formation slot. Follow the courier's line until both segments are clear.
    // A turning leader can swing one slot behind its follower. Keep travelling
    // toward the leader until the formation slot is ahead again.
    const ahead = speed <= 0.8 || (target.x - me.x) * v.x + (target.z - me.z) * v.z >= 0;
    if (ahead && nav.clear(target.x, target.z, 0.35) && nav.visible(me, target, 0.35) && nav.visible(target, p, 0.35)) {
      goal = target;
      reach = 0.5;
    }
  }
  if (goal === p ? d > stop + 0.8 : dist(me, goal) > reach + 0.4) {
    // Only the last 1.5 m to a resting courier is walked; a survivor just found a few metres off runs to her at once
    // (PO 12-17: "they always walk extremely slow until they reach me").
    const toGoal = dist(me, goal),
      normalSpeed = speed > 0.8 || d > f.maxM || toGoal > 1.5 ? f.runMs : f.walkMs;
    const speedMs = catchingUp
      ? Math.max(normalSpeed, speed * escortCatchUp(behind))
      : speed > 0.2
        ? Math.max(normalSpeed, speed)
        : normalSpeed;
    // A running follower starts with the brisk follower response (full pace within ~0.4 s), not a civilian's stroll-up.
    if (speedMs >= f.runMs) s.briskAt = tick;
    // The shared resolved-motion limiter applies the outside-combat catch-up
    // cap. Keep navigation's requested speed at the authored run pace so the
    // extra catch-up speed does not distort path steering or threat reachability.
    world.followers.move(e, goal, speedMs, c, goal === p ? reach : 0);
    return 'walked';
  }
  // At rest: make room for a groupmate standing shoulder to shoulder (personalSpace.ts).
  if (!threat && speed <= 0.2) {
    near.length = 0;
    world.spatial.query({ x: me.x, z: me.z, r: personalSpace.nearM }, ids, true);
    for (const id of ids) {
      const o = id === e.id ? undefined : world.entities.get(id);
      if (o?.civilian?.survivor?.mode === 'follow' && !o.hidden && o.health.current > 0) near.push(o.transform);
    }
    const room = near.length ? roomStep(me, near, p) : null;
    if (room && world.systems.infected!.nav.clear(room.x, room.z, 0.35) && world.followers.move(e, room, personalSpace.stepMs, c, 0.05))
      return 'walked';
  }
  if (s.restAt === undefined || tick - s.restAt < 20 || !idleEligible(e)) {
    // Settled followers look around on their own (groupNature.idleLookYaw); until then face the courier.
    const yaw = -dAtan2(p.z - me.z, p.x - me.x),
      delta = dAngleDelta(me.yaw, yaw);
    me.yaw += Math.max(-0.1, Math.min(0.1, delta));
  }
  return 'held';
}

/** Calm escort travel on a moving courier: the moving formation slot tracked at her (eased) pace; true = walked. */
function trackMovingSlot(world: SimWorld, e: EntitySnapshot, f: BandPlan, pace: Point, paceSpeed: number, behind: number): boolean {
  const c = e.civilian!,
    s = c.survivor!,
    tick = world.tick,
    me = e.transform,
    p = world.entities.get(1)!.transform,
    slot = Math.max(0, s.slot);
  // Calm escort travel tracks the moving formation slot: walk with the
  // courier's velocity plus a correction toward the slot. A follower ahead
  // of its slot eases off instead of standing until it is passed, and one
  // behind it closes at no more than 1.05x the courier's speed, so
  // the group does not lag a full braking distance after every start. In
  // combat the authored 3.8 m/s run and defensive slot below apply. The
  // perceived pace rides through a courier's momentary stops, and beside a
  // wall the side slot falls back to single file on the courier's line.
  const heading = { x: pace.x / paceSpeed, z: pace.z / paceSpeed },
    nav = world.systems.infected!.nav;
  // Keep both moving rows inside the 2-5 m band with room on each side for
  // the resolved body's turning and braking error (2.7 m and 3.4 m back; the
  // shared slots sit 2.3 m back, 0.3 m from the band's near edge). The rear
  // row staggers into the front row's gaps so the rows can sit close.
  // Solve slot wander before the bounded velocity, so lateral intent shares the 1.05x headroom.
  const row = Math.floor(slot / 3),
    back = 2.7 + row * bandRows.rowM,
    side =
      (row ? [-bandRows.rearSideM, bandRows.rearSideM, 0][slot % 3] : ((slot % 3) - 1) * bandRows.frontSideM) +
      looseSlotOffset(slot).side * 0.4 +
      swayOffset(e.id, tick, 0.12);
  const target = [
    { x: p.x - heading.x * back - heading.z * side, z: p.z - heading.z * back + heading.x * side },
    { x: p.x - heading.x * back, z: p.z - heading.z * back },
  ].find(t => nav.clear(t.x, t.z, 0.35) && nav.visible(t, p, 0.35));
  if (target) {
    // Closing the gap along the route has priority over sliding sideways
    // into the column, so a capped catch-up never loses ground to steering.
    const ex = target.x - me.x,
      ez = target.z - me.z,
      // The catch-up bands count from the follower's own row: the rear row's place is not "behind".
      cap = bandCatchUpMs(paceSpeed, behind - row * bandRows.rowM, f.runMs);
    // A follower left in front of a courier who turned back towards it steps
    // out of her lane on its own side at once; easing towards a slot across
    // her line kept it pinned in front of her body for over a second.
    const ownBehind = (p.x - me.x) * heading.x + (p.z - me.z) * heading.z,
      ownSide = (me.z - p.z) * heading.x - (me.x - p.x) * heading.z;
    const inLane = ownBehind < 1.2 && Math.abs(ownSide) < 0.9;
    // A follower ahead of its slot (left beside her at a stop) drops back twice as briskly,
    // but only near her (within 2.2 m) or in her lane: inside the band it keeps at least
    // 0.95x her pace, so a small slot error never reads as a slow follower.
    const ahead = ex * heading.x + ez * heading.z;
    const along = Math.max(
      ahead < 0 && ownBehind > 2.2 && !inLane ? paceSpeed * 0.95 : 0,
      Math.min(cap, paceSpeed + ahead * (ahead < 0 ? 2 * slotGain : slotGain)),
    );
    const sideRoom = Math.sqrt(Math.max(0, cap * cap - along * along));
    const across = inLane
      ? (ownSide || side) < 0
        ? -sideRoom
        : sideRoom
      : Math.max(-sideRoom, Math.min(sideRoom, (ez * heading.x - ex * heading.z) * slotGain));
    const vx = heading.x * along - heading.z * across,
      vz = heading.z * along + heading.x * across;
    const step = dHypot(vx, vz),
      aim = { x: me.x + vx * 0.5, z: me.z + vz * 0.5 };
    // With a wall between the follower and its heading, route to where the
    // slot will be in half a second, so the route does not brake on arrival.
    const lead = { x: target.x + pace.x * 0.5, z: target.z + pace.z * 0.5 };
    // A short clear stride can still lead into a frontage pocket while the
    // courier is around its corner. Keep the global slot route until it is visible.
    const goal =
      nav.visible(me, target, 0.35) && nav.visible(me, aim, 0.35)
        ? aim
        : nav.clear(lead.x, lead.z, 0.35) && nav.visible(target, lead, 0.35)
          ? lead
          : target;
    // Track her already smooth pace without the crowd response lag: a
    // critically damped 6/s response trails a starting courier by 1-1.5 m,
    // which a 1.05x catch-up then needs seconds to win back.
    s.briskAt = tick;
    if (step > 0.3 && world.followers.move(e, goal, step, c, 0)) {
      world.spatial.set(e.id, me.x, me.z);
      return true;
    }
  }
  return false;
}
