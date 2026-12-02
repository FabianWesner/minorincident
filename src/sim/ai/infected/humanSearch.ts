/**
 * Human brain movement intents without a seen target: lures and rushes, authored presses, distractions,
 * investigation searches, panic flow and wander.
 * Context (`HumanSearchContext`): active, hooks, humanPerception, infectedNav, panicFlow, rules, world; plus
 * what routing.ts needs.
 */
import { infectedTraits } from '../../../data/infected';
import { dSin, dCos, dAtan2, dHypot, dExp } from '../../../core/deterministicMath';
import { campaignTuning } from '../../../data/campaignTuning';
import type { DistractionEvent } from '../../outbreak/types';
import { planSearch, wanderGoal, type HumanBrain } from '../Search';
import type { RandomSource } from '../../../core/Rng';
import { agentOf, agentRng } from '../../world/AgentKeys';
import { draw } from '../../../core/Rng';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { steerHuman, type RoutingContext } from './routing';
import { tryEscape } from '../../steering/Unstick';
import { hearingReactionTicks, hearingTurnRadS } from './constants';
import { ticks } from '../../../core/maths';
import type { InfectedSystem } from './InfectedSystem';

export type HumanSearchContext = Pick<
  InfectedSystem,
  'active' | 'hooks' | 'humanPerception' | 'infectedNav' | 'panicFlow' | 'rules' | 'world'
> &
  RoutingContext;

/**
 * The panic flow: for the first 90 s after the accident exits (`until`), wander follows the densest civilian blocks.
 * `cells` caches civilian density per 20 m block, rebuilt once per second (`tick`).
 */
export class PanicFlow {
  until = -1;
  tick = -1;
  readonly cells = new Map<number, { x: number; z: number; n: number }>();
  constructor(private readonly sys: Pick<InfectedSystem, 'humanPerception'>) {}
  /** Civilians (never the survivor) within 18 m of a point: wander drifts toward populated blocks. */
  readonly crowdAt = (x: number, z: number): number => {
    let count = 0;
    for (const h of this.sys.humanPerception!.humans.within({ x, z }, 18)) if (h.kind === 'civilian') count++;
    return count;
  };
}
/** Keeps a long search busy: one more probe 4-12 m around the origin. */
export function extendSearch(sys: HumanSearchContext, s: HumanBrain['search'], rng: RandomSource): void {
  const [low, high] = campaignTuning.infected.search.probeRadiusM;
  for (let k = 0; k < 6; k++) {
    const n = s.probes.length,
      last = n ? dAtan2(s.probes[n - 1] - s.originZ, s.probes[n - 2] - s.originX) : 0;
    const angle = last + (rng.next() * 2 - 1) * 1.5,
      r = low + rng.next() * (high - low),
      x = s.originX + dCos(angle) * r,
      z = s.originZ + dSin(angle) * r;
    if (sys.infectedNav.clear(x, z, 0.45)) {
      s.probes.push(x, z);
      return;
    }
  }
  s.probes.push(s.originX + 4, s.originZ);
}
export function attractedHuman(sys: HumanSearchContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const s = brain.search,
    tick = sys.world.tick;
  if (tick >= s.until) {
    toWander(sys, e, b, brain);
    return;
  }
  const distance = dHypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z);
  // Finite authored arrivals may need a long street detour. Their own deadline bounds the approach;
  // watchStuck/noRoute still handle blocked movement. Ordinary sound investigations keep their short leg.
  if (distance <= 1 || (!s.completeApproach && ++s.legTicks > 600)) {
    // Arrived at the sound: search around it (same behaviour, centred on the source) until the attraction ends.
    planSearch(s, agentRng(e), sys.infectedNav, tick, { x: s.originX, z: s.originZ }, { x: 0, z: 0 }, s.until - tick, [3, 7]);
    s.next = 0;
    brain.mode = 'search';
    b.state = 'attracted';
    brain.looking = true;
    brain.lookYaw = e.transform.yaw + 1.2;
    brain.pauseUntil = tick + 30;
    return;
  }
  // A directed pursuit must close on retreating soldiers at its normal
  // chase pace; the slower sound-investigation walk let the army kite it.
  const retreat =
    sys.hooks.infected?.pressAtChasePace?.(sys.world) && brain.focusId && brain.focusId !== 1 && tick < (brain.focusUntil ?? 0);
  steerHuman(sys, e, brain, { x: brain.goalX, z: brain.goalZ }, brain.runSpeed * (retreat ? 1 : 0.85));
}
export function searchHuman(sys: HumanSearchContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  const s = brain.search,
    tick = sys.world.tick,
    rng = agentRng(e);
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
  const distance = dHypot(tx - e.transform.x, tz - e.transform.z),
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
export function toWander(sys: HumanSearchContext, e: EntitySnapshot, b: InfectedState, brain: HumanBrain): void {
  brain.mode = 'wander';
  b.state = 'wander';
  brain.hasGoal = false;
  brain.distractionId = 0;
  brain.looking = true;
  const rng = agentRng(e);
  brain.lookYaw = e.transform.yaw + Math.PI * (rng.next() - 0.5);
  brain.pauseUntil = sys.world.tick + 60 + Math.floor(rng.next() * 60);
}
/** Civilian density on a coarse 20 m grid (civilians only, never the survivor), rebuilt once per second. */
export function civilianBlocks(sys: HumanSearchContext): Map<number, { x: number; z: number; n: number }> {
  if (sys.world.tick - sys.panicFlow.tick < 60 && sys.panicFlow.tick >= 0) return sys.panicFlow.cells;
  sys.panicFlow.tick = sys.world.tick;
  sys.panicFlow.cells.clear();
  for (const h of sys.humanPerception!.humans.all()) {
    if (h.kind !== 'civilian') continue;
    const key = Math.floor(h.position.x / 20) * 1000 + Math.floor(h.position.z / 20),
      cell = sys.panicFlow.cells.get(key);
    if (cell) {
      cell.x += h.position.x;
      cell.z += h.position.z;
      cell.n++;
    } else sys.panicFlow.cells.set(key, { x: h.position.x, z: h.position.z, n: 1 });
  }
  return sys.panicFlow.cells;
}
/** Goal up to 18 m along the route toward the most attractive civilian block (count, discounted by distance). */
export function panicGoal(sys: HumanSearchContext, e: EntitySnapshot, brain: HumanBrain): boolean {
  const rng = agentRng(e);
  let best = -Infinity,
    tx = 0,
    tz = 0;
  for (const cell of civilianBlocks(sys).values()) {
    const cx = cell.x / cell.n,
      cz = cell.z / cell.n,
      d = dHypot(cx - e.transform.x, cz - e.transform.z);
    const score = cell.n * dExp(-d / 45) * (0.8 + rng.next() * 0.4);
    if (d > 4 && score > best) {
      best = score;
      tx = cx;
      tz = cz;
    }
  }
  if (best === -Infinity) return wanderGoal(brain, rng, sys.infectedNav, e.transform, sys.panicFlow.crowdAt);
  const d = dHypot(tx - e.transform.x, tz - e.transform.z),
    k = Math.min(1, 18 / d);
  const cell = sys.infectedNav.nearestCell(e.transform.x + (tx - e.transform.x) * k, e.transform.z + (tz - e.transform.z) * k);
  if (cell < 0) return wanderGoal(brain, rng, sys.infectedNav, e.transform, sys.panicFlow.crowdAt);
  brain.goalX = sys.infectedNav.x(cell);
  brain.goalZ = sys.infectedNav.z(cell);
  brain.hasGoal = true;
  return true;
}
export function wanderHuman(sys: HumanSearchContext, e: EntitySnapshot, brain: HumanBrain): void {
  const tick = sys.world.tick,
    rng = agentRng(e);
  if (tick < brain.pauseUntil) {
    look(sys, e, brain);
    return;
  }
  brain.looking = false;
  // Leashed street groups keep to their block; the panic flow pulls only free wanderers.
  const flow = tick < sys.panicFlow.until && !brain.leashM;
  if (!brain.hasGoal) {
    if (!(flow ? panicGoal(sys, e, brain) : wanderGoal(brain, rng, sys.infectedNav, e.transform, sys.panicFlow.crowdAt))) {
      // No open goal in view (standing in a slot narrower than the nav clearance): first walk out to the nearest open cell.
      const out = tryEscape(sys.world, e, sys.infectedNav, 'no-goal', { radius: e.combat!.radius * 0.6 });
      if (!out) {
        brain.pauseUntil = tick + 30;
        return;
      }
      brain.goalX = out.x;
      brain.goalZ = out.z;
      brain.hasGoal = true;
    }
    brain.search.legTicks = 0;
  }
  const distance = dHypot(brain.goalX - e.transform.x, brain.goalZ - e.transform.z);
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
export function look(sys: HumanSearchContext, e: EntitySnapshot, brain: HumanBrain): void {
  const delta = dAtan2(dSin(brain.lookYaw - e.transform.yaw), dCos(brain.lookYaw - e.transform.yaw)),
    step = ((brain.hearingUntil ?? 0) > sys.world.tick ? hearingTurnRadS : 3.2) / 60;
  if (Math.abs(delta) <= step) {
    e.transform.yaw = brain.lookYaw;
    if (brain.mode !== 'chase') brain.lookYaw = e.transform.yaw - Math.sign(delta || 1) * (0.8 + agentRng(e).next() * 0.9);
  } else e.transform.yaw += Math.sign(delta) * step;
}
export function goTo(
  sys: HumanSearchContext,
  id: number,
  point: { x: number; z: number },
  untilTick: number,
  distractionId: number,
): boolean {
  const e = sys.world.entities.get(id),
    brain = e?.infected?.human;
  if (!e || !brain || e.health.current <= 0 || brain.mode === 'chase' || brain.mode === 'bite' || e.infected!.state === 'attack')
    return false;
  // Pushed bodies retain Respawn's existing pause; gunfire and director goals must not immediately walk them back into its cleared ring.
  if (brain.ignoreId === 1 && sys.world.tick < brain.ignoreUntil && sys.world.tick < brain.pauseUntil) return false;
  const rng = agentRng(e),
    radius = campaignTuning.infected.attracted.pointRadiusM;
  brain.goalX = point.x;
  brain.goalZ = point.z;
  for (let k = 0; k < 6; k++) {
    const angle = rng.next() * Math.PI * 2,
      r = Math.sqrt(rng.next()) * radius,
      x = point.x + dCos(angle) * r,
      z = point.z + dSin(angle) * r;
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
  sys: HumanSearchContext,
  id: number,
  point: { x: number; z: number },
  untilTick: number,
  completeApproach = false,
): boolean {
  if (sys.humanPerception && sys.panicFlow.until < 0) sys.panicFlow.until = sys.world.tick + ticks(90); // the first rush = the accident exits
  const sent = goTo(sys, id, point, untilTick, 0);
  if (sent) sys.world.entities.get(id)!.infected!.human!.search.completeApproach = completeApproach;
  return sent;
}
/** Director pressure: direct an arrival at a human, retaining its archetype's movement and attacks. */
export function press(
  sys: HumanSearchContext,
  id: number,
  targetId: number,
  untilTick: number,
  focusBiasM?: number,
  authoredAssault = false,
): boolean {
  const target = sys.world.entities.get(targetId),
    entity = sys.world.entities.get(id),
    state = entity?.infected,
    brain = entity?.infected?.human,
    rules = sys.rules,
    charge = authoredAssault && !!sys.hooks.infected?.assaultCharges?.(sys.world);
  if (!target || !entity || !state || entity.health.current <= 0) return false;
  if (charge) state.pressureTarget = { id: targetId, until: untilTick };
  if (!brain) {
    // The other humanoid archetypes use the native target/chase path rather
    // than the pedestrian search brain. Without a target they wander at distant mouths.
    if (state.state === 'attack' || state.specialAttack || state.grabUntil > sys.world.tick) return false;
    state.heardTargetId = targetId;
    if (rules.pressHoldsTarget || charge) state.pressureTarget = { id: targetId, until: untilTick };
    if (sys.world.hooks.infected?.pressMarksArmyApproach?.(sys.world)) state.armyApproach = targetId !== 1;
    if (charge) {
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
  if (sent && charge) {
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
export function distraction(sys: HumanSearchContext, event: DistractionEvent): void {
  if (sys.rules.alphaAuthoredSight && event.kind === 'gunfire')
    for (const e of sys.active) {
      const b = e.infected!;
      if (
        !!infectedTraits(e.archetype)?.alpha &&
        e.health.current > 0 &&
        !b.specialAttack &&
        ['idle', 'wander', 'attracted'].includes(b.state) &&
        dHypot(e.transform.x - event.position.x, e.transform.z - event.position.z) <= event.radius
      ) {
        b.investigate = { ...event.position };
        b.until = event.until;
        b.state = 'attracted';
      }
    }
  if (!sys.humanPerception) return;
  const [low, high] = campaignTuning.infected.attracted.extraS;
  for (const e of sys.active) {
    const brain = e.infected!.human;
    if (!brain || e.health.current <= 0 || brain.distractionId === event.id) continue;
    // Finite street/metro arrivals keep their destination through distant
    // rifle reports; visible people can still interrupt via perception.
    if (sys.rules.arrivalsKeepDestination && brain.mode === 'attracted' && brain.search.completeApproach) continue;
    if (dHypot(e.transform.x - event.position.x, e.transform.z - event.position.z) > event.radius) continue;
    goTo(sys, e.id, event.position, event.until + ticks(low + draw(agentOf(e)) * (high - low)), event.id);
  }
}
/** Infected currently holding `civilianId` in a bite grab, or 0. Lane D freezes the victim while this is set. */
export function holding(sys: HumanSearchContext, civilianId: number): number {
  for (const e of sys.active)
    if (e.infected!.human?.mode === 'bite' && e.infected!.human.biteTargetId === civilianId && e.health.current > 0) return e.id;
  return 0;
}
