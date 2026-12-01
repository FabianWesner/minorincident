/**
 * Human brain movement intents without a seen target: lures and rushes, authored presses, distractions,
 * investigation searches, panic flow and wander.
 */
import { deterministicSin, deterministicCos } from '../../../core/deterministicMath';
import { campaignTuning } from '../../../data/campaignTuning';
import type { DistractionEvent } from '../../outbreak/types';
import { planSearch, wanderGoal, type L1Brain } from '../Search';
import { Rng } from '../../../core/Rng';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { steerHuman } from './routing';
import { hearingReactionTicks, hearingTurnRadS } from './constants';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';

export function startSearch(
  sys: InfectedSystem,
  b: InfectedState,
  brain: L1Brain,
  origin: { x: number; z: number },
  heading: { x: number; z: number },
): void {
  const [low, high] = campaignTuning.infected.search.durationS,
    rng = sys.l1Rng!;
  planSearch(brain.search, rng, sys.infectedNav, sys.world.tick, origin, heading, ticks(low + rng.next() * (high - low)));
  brain.mode = 'search';
  b.state = 'search';
  brain.targetId = 0;
  brain.looking = false;
  brain.pauseUntil = 0;
  brain.episodes++;
}
/** Keeps a long search busy: one more probe 4-12 m around the origin. */
export function extendSearch(sys: InfectedSystem, s: L1Brain['search'], rng: Rng): void {
  const [low, high] = campaignTuning.infected.search.probeRadiusM;
  for (let k = 0; k < 6; k++) {
    const n = s.probes.length,
      last = n ? Math.atan2(s.probes[n - 1] - s.originZ, s.probes[n - 2] - s.originX) : 0;
    const angle = last + (rng.next() * 2 - 1) * 1.5,
      r = low + rng.next() * (high - low),
      x = s.originX + Math.cos(angle) * r,
      z = s.originZ + Math.sin(angle) * r;
    if (sys.infectedNav.clear(x, z, 0.45)) {
      s.probes.push(x, z);
      return;
    }
  }
  s.probes.push(s.originX + 4, s.originZ);
}
export function attractedHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const s = brain.search,
    tick = sys.world.tick;
  if (tick >= s.until) {
    toWander(sys, e, b, brain);
    return;
  }
  const distance = Math.hypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z);
  // Finite authored arrivals may need a long street detour. Their own deadline bounds the approach;
  // watchStuck/noRoute still handle blocked movement. Ordinary sound investigations keep their short leg.
  if (distance <= 1 || (!s.completeApproach && ++s.legTicks > 600)) {
    // Arrived at the sound: search around it (same behaviour, centred on the source) until the attraction ends.
    planSearch(s, sys.l1Rng!, sys.infectedNav, tick, { x: s.originX, z: s.originZ }, { x: 0, z: 0 }, s.until - tick, [3, 7]);
    s.next = 0;
    brain.mode = 'search';
    b.state = 'attracted';
    brain.looking = true;
    brain.lookYaw = e.transform.yaw + 1.2;
    brain.pauseUntil = tick + 30;
    return;
  }
  // A directed L4 pursuit must close on retreating soldiers at its normal
  // chase pace; the slower sound-investigation walk let the army kite it.
  const retreat =
    sys.world.missions?.state.l4?.director.lines[2].brokeAt && brain.focusId && brain.focusId !== 1 && tick < (brain.focusUntil ?? 0);
  steerHuman(sys, e, brain, { x: brain.goalX, z: brain.goalZ }, brain.runSpeed * (retreat ? 1 : 0.85));
}
export function searchHuman(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  const s = brain.search,
    tick = sys.world.tick,
    rng = sys.l1Rng!;
  if (tick >= s.until) {
    toWander(sys, e, b, brain);
    return;
  }
  if (tick < brain.pauseUntil) {
    look(sys, e, brain);
    return;
  }
  brain.looking = false;
  if (s.next >= 0 && s.next * 2 >= s.probes.length) extendSearch(sys, s, rng);
  const tx = s.next < 0 ? s.originX : s.probes[s.next * 2],
    tz = s.next < 0 ? s.originZ : s.probes[s.next * 2 + 1];
  const distance = Math.hypot(tx - e.transform.x, tz - e.transform.z),
    arrived = distance <= 1.2;
  if (arrived || ++s.legTicks > 180) {
    if (arrived && s.next >= 0) {
      if (s.next === s.doubleBackAt) s.doubledBack = true;
      else s.visited++;
    }
    s.next++;
    s.legTicks = 0;
    // Look around before moving on: sweep away from the arrival direction, then back (lane G plays the head sweep).
    brain.looking = true;
    brain.lookYaw = e.transform.yaw + (rng.next() < 0.5 ? -1 : 1) * (0.9 + rng.next() * 1.0);
    brain.pauseUntil = tick + 18 + Math.floor(rng.next() * 30);
    return;
  }
  steerHuman(sys, e, brain, { x: tx, z: tz }, s.next < 0 ? brain.runSpeed : brain.runSpeed * 0.7);
}
export function toWander(sys: InfectedSystem, e: EntitySnapshot, b: InfectedState, brain: L1Brain): void {
  brain.mode = 'wander';
  b.state = 'wander';
  brain.hasGoal = false;
  brain.distractionId = 0;
  brain.looking = true;
  brain.lookYaw = e.transform.yaw + Math.PI * (sys.l1Rng!.next() - 0.5);
  brain.pauseUntil = sys.world.tick + 60 + Math.floor(sys.l1Rng!.next() * 60);
}
/** Civilian density on a coarse 20 m grid (civilians only, never the survivor), rebuilt once per second. */
export function civilianBlocks(sys: InfectedSystem): Map<number, { x: number; z: number; n: number }> {
  if (sys.world.tick - sys.flowTick < 60 && sys.flowTick >= 0) return sys.flowCells;
  sys.flowTick = sys.world.tick;
  sys.flowCells.clear();
  for (const h of sys.l1!.humans.all()) {
    if (h.kind !== 'civilian') continue;
    const key = Math.floor(h.position.x / 20) * 1000 + Math.floor(h.position.z / 20),
      cell = sys.flowCells.get(key);
    if (cell) {
      cell.x += h.position.x;
      cell.z += h.position.z;
      cell.n++;
    } else sys.flowCells.set(key, { x: h.position.x, z: h.position.z, n: 1 });
  }
  return sys.flowCells;
}
/** Goal up to 18 m along the route toward the most attractive civilian block (count, discounted by distance). */
export function panicGoal(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): boolean {
  let best = -Infinity,
    tx = 0,
    tz = 0;
  for (const cell of civilianBlocks(sys).values()) {
    const cx = cell.x / cell.n,
      cz = cell.z / cell.n,
      d = Math.hypot(cx - e.transform.x, cz - e.transform.z);
    const score = cell.n * Math.exp(-d / 45) * (0.8 + sys.l1Rng!.next() * 0.4);
    if (d > 4 && score > best) {
      best = score;
      tx = cx;
      tz = cz;
    }
  }
  if (best === -Infinity) return wanderGoal(brain, sys.l1Rng!, sys.infectedNav, e.transform, sys.crowdAt);
  const d = Math.hypot(tx - e.transform.x, tz - e.transform.z),
    k = Math.min(1, 18 / d);
  const cell = sys.infectedNav.nearestCell(e.transform.x + (tx - e.transform.x) * k, e.transform.z + (tz - e.transform.z) * k);
  if (cell < 0) return wanderGoal(brain, sys.l1Rng!, sys.infectedNav, e.transform, sys.crowdAt);
  brain.goalX = sys.infectedNav.x(cell);
  brain.goalZ = sys.infectedNav.z(cell);
  brain.hasGoal = true;
  return true;
}
export function wanderHuman(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): void {
  const tick = sys.world.tick,
    rng = sys.l1Rng!;
  if (tick < brain.pauseUntil) {
    look(sys, e, brain);
    return;
  }
  brain.looking = false;
  // Leashed street groups keep to their block; the panic flow pulls only free wanderers.
  const flow = tick < sys.flowUntil && !brain.leashM;
  if (!brain.hasGoal) {
    if (!(flow ? panicGoal(sys, e, brain) : wanderGoal(brain, rng, sys.infectedNav, e.transform, sys.crowdAt))) {
      // No open goal in view (standing in a slot narrower than the nav clearance): first walk out to the nearest open cell.
      const cell = sys.infectedNav.escapeCell(e.transform, e.combat!.radius * 0.6, 8, false, 2.5);
      if (cell < 0) {
        brain.pauseUntil = tick + 30;
        return;
      }
      brain.goalX = sys.infectedNav.x(cell);
      brain.goalZ = sys.infectedNav.z(cell);
      brain.hasGoal = true;
    }
    brain.search.legTicks = 0;
  }
  const distance = Math.hypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z);
  if (distance <= (flow ? 1.5 : 0.8) || ++brain.search.legTicks > (flow ? 420 : 900)) {
    brain.hasGoal = false;
    brain.looking = true;
    brain.lookYaw = e.transform.yaw + (rng.next() - 0.5) * 2.6;
    brain.pauseUntil = tick + (flow ? 12 + Math.floor(rng.next() * 24) : 60 + Math.floor(rng.next() * 150));
    return;
  }
  // Panic flow: drawn along the streets after the commotion, a brisk prowl instead of a drift.
  steerHuman(sys, e, brain, { x: brain.goalX, z: brain.goalZ }, flow ? brain.wanderSpeed * 1.5 : brain.wanderSpeed);
}
/** Standing look-around: turn the body toward `lookYaw` at a bounded rate, then sweep back the other way. */
export function look(sys: InfectedSystem, e: EntitySnapshot, brain: L1Brain): void {
  const delta = Math.atan2(Math.sin(brain.lookYaw - e.transform.yaw), Math.cos(brain.lookYaw - e.transform.yaw)),
    step = ((brain.hearingUntil ?? 0) > sys.world.tick ? hearingTurnRadS : 3.2) / 60;
  if (Math.abs(delta) <= step) {
    e.transform.yaw = brain.lookYaw;
    if (brain.mode !== 'chase') brain.lookYaw = e.transform.yaw - Math.sign(delta || 1) * (0.8 + sys.l1Rng!.next() * 0.9);
  } else e.transform.yaw += Math.sign(delta) * step;
}
export function goTo(sys: InfectedSystem, id: number, point: { x: number; z: number }, untilTick: number, distractionId: number): boolean {
  const e = sys.world.entities.get(id),
    brain = e?.infected?.l1;
  if (!e || !brain || e.health.current <= 0 || brain.mode === 'chase' || brain.mode === 'bite' || e.infected!.state === 'attack')
    return false;
  // Pushed bodies retain Respawn's existing pause; gunfire and director goals must not immediately walk them back into its cleared ring.
  if (brain.ignoreId === 1 && sys.world.tick < brain.ignoreUntil && sys.world.tick < brain.pauseUntil) return false;
  const rng = sys.l1Rng!,
    radius = campaignTuning.infected.attracted.pointRadiusM;
  brain.goalX = point.x;
  brain.goalZ = point.z;
  for (let k = 0; k < 6; k++) {
    const angle = rng.next() * Math.PI * 2,
      r = Math.sqrt(rng.next()) * radius,
      x = point.x + deterministicCos(angle) * r,
      z = point.z + deterministicSin(angle) * r;
    if (sys.infectedNav.clear(x, z, e.combat!.radius)) {
      brain.goalX = x;
      brain.goalZ = z;
      break;
    }
  }
  brain.mode = 'attracted';
  e.infected!.state = 'attracted';
  brain.hasGoal = true;
  brain.looking = false;
  brain.pauseUntil = 0;
  brain.distractionId = distractionId;
  brain.search.completeApproach = false;
  brain.search.until = untilTick;
  brain.search.originX = point.x;
  brain.search.originZ = point.z;
  brain.search.legTicks = 0;
  return true;
}
/**
 * Sends a human infected running to a point, then searching around it until `untilTick` (distractions, accident exits,
 * director steering). Ignored while it chases or bites. `completeApproach` retains a finite authored entrance
 * through long street detours and herd headings; visible humans still take priority.
 */
export function rush(
  sys: InfectedSystem,
  id: number,
  point: { x: number; z: number },
  untilTick: number,
  completeApproach = false,
): boolean {
  if (sys.l1 && sys.flowUntil < 0) sys.flowUntil = sys.world.tick + ticks(90); // the first rush = the accident exits
  const sent = goTo(sys, id, point, untilTick, 0);
  if (sent) sys.world.entities.get(id)!.infected!.l1!.search.completeApproach = completeApproach;
  return sent;
}
/** Director pressure: direct an arrival at a human, retaining its archetype's movement and attacks. */
export function press(
  sys: InfectedSystem,
  id: number,
  targetId: number,
  untilTick: number,
  focusBiasM?: number,
  authoredAssault = false,
): boolean {
  const target = sys.world.entities.get(targetId),
    entity = sys.world.entities.get(id),
    state = entity?.infected,
    brain = state?.l1;
  if (!target || !entity || !state || entity.health.current <= 0) return false;
  if (sys.world.scenario === 'L10' && authoredAssault) state.pressureTarget = { id: targetId, until: untilTick };
  if (!brain) {
    // The other humanoid archetypes use the native target/chase path rather
    // than the pedestrian search brain. Without a target they wander at distant mouths.
    if (state.state === 'attack' || state.specialAttack || state.grabUntil > sys.world.tick) return false;
    state.heardTargetId = targetId;
    if (
      sys.world.scenario === 'L3' ||
      sys.world.scenario === 'L4' ||
      sys.world.scenario === 'L6' ||
      sys.world.scenario === 'L8' ||
      (sys.world.scenario === 'L10' && authoredAssault)
    )
      state.pressureTarget = { id: targetId, until: untilTick };
    if (sys.world.scenario === 'L4') state.l4ArmyApproach = targetId !== 1;
    if (sys.world.scenario === 'L10' && authoredAssault) {
      state.state = 'chase';
      state.until = 0;
    } else if (state.state === 'idle' || state.state === 'wander' || state.state === 'attracted') {
      state.state = 'alerted';
      state.until = sys.world.tick + hearingReactionTicks;
    }
    return true;
  }
  // An emerging resident may already have seen a defender on this tick.
  // Keep the pressure preference even when its live chase owns movement.
  brain.focusId = targetId;
  brain.focusUntil = untilTick;
  if (focusBiasM !== undefined) brain.focusBiasM = focusBiasM;
  else delete brain.focusBiasM;
  const sent = rush(sys, id, target.transform, untilTick);
  if (sent && sys.world.scenario === 'L10' && authoredAssault) {
    // Finale arrivals are admitted out of frame specifically to run in;
    // don't spend their entrance distance in the ordinary hearing windup.
    brain.mode = 'chase';
    brain.targetId = targetId;
    brain.pauseUntil = 0;
    brain.looking = false;
    brain.hasGoal = false;
    state.state = 'chase';
    state.heardTargetId = targetId;
  }
  return sent;
}
export function distraction(sys: InfectedSystem, event: DistractionEvent): void {
  if ((sys.world.scenario === 'L4' || sys.world.scenario === 'L5') && event.kind === 'gunfire')
    for (const e of sys.active) {
      const b = e.infected!;
      if (
        e.archetype === 'infected.alpha' &&
        e.health.current > 0 &&
        !b.specialAttack &&
        ['idle', 'wander', 'attracted'].includes(b.state) &&
        Math.hypot(e.transform.x - event.position.x, e.transform.z - event.position.z) <= event.radius
      ) {
        b.investigate = { ...event.position };
        b.until = event.until;
        b.state = 'attracted';
      }
    }
  if (!sys.l1) return;
  const [low, high] = campaignTuning.infected.attracted.extraS,
    rng = sys.l1Rng!;
  for (const e of sys.active) {
    const brain = e.infected!.l1;
    if (!brain || e.health.current <= 0 || brain.distractionId === event.id) continue;
    // Finite street/metro arrivals keep their destination through distant
    // rifle reports; visible people can still interrupt via perception.
    if (
      (sys.world.scenario === 'L3' || sys.world.scenario === 'L4' || sys.world.scenario === 'L6') &&
      brain.mode === 'attracted' &&
      brain.search.completeApproach
    )
      continue;
    if (Math.hypot(e.transform.x - event.position.x, e.transform.z - event.position.z) > event.radius) continue;
    goTo(sys, e.id, event.position, event.until + ticks(low + rng.next() * (high - low)), event.id);
  }
}
/** Infected currently holding `civilianId` in a bite grab, or 0. Lane D freezes the victim while this is set. */
export function holding(sys: InfectedSystem, civilianId: number): number {
  for (const e of sys.active)
    if (e.infected!.l1?.mode === 'bite' && e.infected!.l1.biteTargetId === civilianId && e.health.current > 0) return e.id;
  return 0;
}
