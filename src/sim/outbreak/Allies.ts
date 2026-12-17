import { Rng } from '../../core/Rng';
import { strandedByGrab } from '../npc/grabGrace';
import { civicAllies } from '../../data/allyRoster';
import { armedCivilians } from '../../data/allyRoster';
import { policeTargetInView, policeShotRangeM } from '../../data/cameraFraming';
import { infectedTraits } from '../../data/infected';
import { allyOffscreenDefenceM, spearheadSelfDefenceM, allyTactics } from '../../data/allyCombat';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { AllyGun, AllyState, Civilian, Point } from '../npc/types';
import { combatHeightReachable } from '../targeting/height';
import { dist, ticks } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import { withinUninfectedHearing } from '../targeting/hearing';
import { dCos, dHypot, dSin, dAtan2 } from '../../core/deterministicMath';
import { callout, cadence, clearLine, rampPullback, tacticFor, tactics, allyOnScreen, playerSees } from './AllyTactics';
import { ordinalOf } from '../world/AgentKeys';

const civ = armedCivilians;
/** The police tactics every officer uses (allyTactics.officer adds only its own stillS). */
const pt = allyTactics.officer;
const half = dCos(((civicAllies.coneDeg / 2) * Math.PI) / 180);
/** A level handover keeps the gun but starts a new clock and discards the previous fight's orders/targets. */
export function readyCarriedAlly(e: EntitySnapshot, tick: number): void {
  const c = e.civilian!,
    a = c.ally;
  delete c.dangerUntil;
  if (!a) return;
  a.nextAttack = tick;
  a.targetId = 0;
  a.strikeAt = 0;
  a.forceUntil = 0;
  a.post = null;
  a.run = null;
  a.hold = false;
  a.mag = 0;
  a.burstN = 0;
  a.lastHp = e.health.current;
  for (const key of [
    'follow',
    'cover',
    'strikeTarget',
    'step',
    'stepAfter',
    'still',
    'reloadUntil',
    'flinchUntil',
    'panicUntil',
    'blockedAt',
    'aimMoveAt',
    'aimMoveRestUntil',
    'calloutAt',
  ] as const)
    delete a[key];
}
/** v2 hit chance: flat to `nearM`, then linear down to `hitFar` at the gun's range. */
function gunHitChance(gun: AllyGun, distance: number): number {
  if (distance <= gun.nearM) return gun.hitNear;
  return gun.hitNear + (gun.hitFar - gun.hitNear) * Math.min(1, (distance - gun.nearM) / Math.max(1e-6, gun.rangeM - gun.nearM));
}
// Run orders use immediate A*: keep each slice bounded so several squad actors cannot monopolize one tick.
const runBudget = 800;

/** The ally follows its squad leader at `leader`: the follower controller's squad plan (followers/squad.ts). Run orders
 * (`a.run`), firing-position steps and combat moves are orders, not follow moves; they walk through `Followers.move`. */
function regroup(world: SimWorld, e: EntitySnapshot, leader: Point, unthreatened = false): boolean {
  world.followers.run(e, { mode: 'squad', squad: { leader, unthreatened } });
  return true;
}

/**
 * One tick of an allied fighter (firefighter, officer or soldier), called by the outbreak layer for live civilians with
 * `ally`. Sight model of civilians (140 degree cone, 16 m, line of sight; gunmen scan all around) to acquire infected; an
 * infected that is biting a human is preferred (the rescue window is the 1.0 s grab, as for the player). Firefighters close
 * to melee reach; officers and soldiers hold their post (or follow the player as a squad, E21 §5.4) and shoot. A v2 shot
 * hits one target with a distance-dependent chance (deterministic per shooter and shot). Returns false when the ordinary
 * calm routine should run instead.
 */
export function updateAlly(
  world: SimWorld,
  e: EntitySnapshot,
  sees: (a: { x: number; z: number }, b: { x: number; z: number }, id: number) => boolean,
  hatch = false,
): boolean {
  if (e.passengerOf !== undefined && !hatch) return true;
  const base = allyTickStart(world, e);
  if (typeof base === 'boolean') return base;
  const t = allyFilters(base, sees);
  const calm = allyStaysCalm(t);
  if (calm !== undefined) return calm;
  const f = allyFollowState(t);
  if (typeof f === 'boolean') return f;
  if (t.a.engaged || f.closeThreat) {
    const fought = allyFight(t, f);
    if (fought !== undefined) return fought;
  }
  return allyOrders(t, f);
}

/** The per-tick working state of one ally (`updateAlly`): its components and the squad rules of the level. */
interface AllyBase {
  world: SimWorld;
  e: EntitySnapshot;
  c: Civilian;
  a: AllyState;
  tick: number;
  ai: NonNullable<SimWorld['systems']['infected']>;
  shooter: boolean;
  level: SimWorld['hooks']['allies'];
  travelFacing: boolean;
  retreatRun: boolean;
}
/** `AllyBase` plus the target filters (sight, camera, police and self-defence rules) of this tick. */
interface AllyTick extends AllyBase {
  player: EntitySnapshot | undefined;
  visible: (from: EntitySnapshot['transform'], to: EntitySnapshot['transform'], id: number) => boolean;
  finishable: (target: EntitySnapshot) => boolean;
  heard: (target: EntitySnapshot) => boolean;
  defence: (target: EntitySnapshot) => boolean;
  inView: (target: EntitySnapshot) => boolean;
  policeCanEngage: (target: EntitySnapshot) => boolean;
  audibleThreat: boolean;
}
/** The follow-squad state of this tick (leader, breakout, close threat and a forced target). */
interface AllyFollow {
  leader: EntitySnapshot | undefined;
  follower: boolean;
  leaderMoving: boolean;
  squadRun: boolean;
  breakout: boolean;
  closeThreat: boolean;
  forced: EntitySnapshot | undefined;
}
type AllyMelee = Pick<typeof civicAllies.firefighter, 'engageM' | 'windupS'> & { damage: number; reachM: number; swingS: number };

/** Knock-down, travel facing, the subway column step and the hit flinch; true/false ends the tick. */
function allyTickStart(world: SimWorld, e: EntitySnapshot): AllyBase | boolean {
  const c = e.civilian!,
    a = c.ally!,
    tick = world.tick,
    ai = world.systems.infected!;
  if (e.health.current <= 0 || tick < c.knockedUntil) {
    a.strikeAt = 0;
    return true;
  }
  const shooter = a.role !== 'firefighter' && !(a.role === 'civilian' && !a.gun);
  const level = world.hooks.allies;
  const facingOwned = world.systems.npcs?.prepareAllyFacing(e.id, tick) ?? false;
  const travelFacing =
    shooter &&
    !facingOwned &&
    c.state !== 'grabbed' &&
    tick < (a.aimMoveRestUntil ?? 0) &&
    dHypot(e.locomotion?.vx ?? 0, e.locomotion?.vz ?? 0) > 0.12;
  if (travelFacing) {
    a.strikeAt = 0;
    if (c.story?.clip === 'shoot') c.story = null;
  }
  // A formation owns a following guard's movement when it supplies a plan. Without one, the ordinary run order remains active.
  const retreatPlan = a.run && c.survivor?.mode === 'follow' ? world.followers.plan(e) : undefined;
  const retreatRun = !!retreatPlan;
  if (retreatPlan && c.state !== 'grabbed') world.followers.run(e, retreatPlan);
  // Hit flinch: any health lost since the last tick plays the hurt clip and holds fire for a quarter second.
  if (a.lastHp !== undefined && e.health.current < a.lastHp - 0.5 && c.state !== 'grabbed') {
    a.flinchUntil = tick + 16;
    a.nextAttack = Math.max(a.nextAttack, tick + 16);
    a.strikeAt = 0;
    a.step = undefined;
    c.story = { clip: 'hurt', start: tick };
  }
  a.lastHp = e.health.current;
  if (c.story?.clip === 'hurt' && tick >= (a.flinchUntil ?? 0)) c.story = null;
  if (tick < (a.flinchUntil ?? 0)) return true;
  return { world, e, c, a, tick, ai, shooter, level, travelFacing, retreatRun };
}

/** The target filters of this tick; also runs the pull-back regroup and the covered-retreat move in their original order. */
function allyFilters(b: AllyBase, sees: (a: { x: number; z: number }, b: { x: number; z: number }, id: number) => boolean): AllyTick {
  const { world, e, c, a, tick, ai, shooter } = b;
  const visible = (from: EntitySnapshot['transform'], to: EntitySnapshot['transform'], id: number) => {
    const exclusions = world.systems.npcs?.civilians.fireExclusions.get(e.id);
    if (exclusions?.some(area => to.x >= area.x0 && to.x <= area.x1 && to.z >= area.z0 && to.z <= area.z1)) return false;
    return shooter ? (from.y > 2.5 || sees(from, to, id)) && world.systems.combat!.query.shotVisible(from, to, id) : sees(from, to, id);
  };
  const player = world.entities.get(1);
  // Keep the local pull-back formation moving while officers cover the courier;
  // repeated self-defence shots must not pin all of them beside the van.
  if (a.follow && player && dist(e.transform, player.transform) <= 12 && rampPullback(world, player) && c.state !== 'grabbed')
    regroup(world, e, player.transform);
  const finishable = (target: EntitySnapshot) => finishableAlpha(world, e, target);
  if (a.follow && a.run && player && c.state !== 'grabbed') {
    const window = world.systems.npcs?.civilians.coveredRuns.find(
      area => player.transform.x > area.leaderAfterX && e.transform.x < area.actorBeforeX,
    );
    if (window) world.followers.move(e, a.run, a.follow.moveMs, c, window.stopM);
  }
  const heard = (target: EntitySnapshot) => ai.hearing.hears(e, target.transform);
  const defence = (target: EntitySnapshot) => a.role === 'officer' && dist(target.transform, e.transform) <= pt.defendM;
  const policeRule = (target: EntitySnapshot) =>
    a.role !== 'officer' ||
    defence(target) ||
    (!!player &&
      policeTargetInView(target.transform.x - player.transform.x, target.transform.z - player.transform.z) &&
      dist(target.transform, e.transform) <= policeShotRangeM);
  // Armed civilians may protect only their own patch or the real shelter they use;
  // they do not leave the camp to hunt a distant street wave.
  const civilianDefence = (target: EntitySnapshot) => {
    if (a.role !== 'civilian') return true;
    const radius = world.rules.allies.civilianGuardM;
    const haven = c.panic?.haven;
    return (
      dist(target.transform, e.transform) <= radius ||
      (!!haven && dHypot(target.transform.x - haven.x, target.transform.z - haven.z) <= radius)
    );
  };
  // PO 2026-10-13: a gun only fires at what the player can see (the sim camera frame, at most 22 m from the courier); an infected
  // at arm's length still takes the shove or rifle butt, wherever it is.
  // Police keep the strict rule everywhere (PO 10-12: "Ideally the Zombies will win against police") and only shove off screen.
  // Orchestrator 2026-10-13 (option 3): the rule binds allies the player can see (in the frame, at most 22 m from the courier); they
  // shoot only what is in view, plus self-defence within 6 m. Allies away from the player fight their own war as before.
  const onScreen = a.role === 'officer' || allyOnScreen(world, e.transform);
  const inView = (target: EntitySnapshot) =>
    !onScreen ||
    playerSees(world, target.transform) ||
    (allyOffscreenDefenceM > 0 && a.role !== 'officer' && dist(target.transform, e.transform) <= allyOffscreenDefenceM);
  // Shelter residents cover people caught by infected; they leave the approaching
  // breach to the courier, while retaining the ordinary Marcus guard behavior.
  const residentRescue = (target: EntitySnapshot) => {
    const residents = world.systems.npcs?.civilians.residentCoverage ?? [];
    if (a.role !== 'civilian' || !residents.includes(e.id)) return true;
    const victim = target.infected?.human?.biteTargetId;
    return target.infected?.human?.mode === 'bite' && victim !== undefined && residents.includes(victim);
  };
  const policeCanEngage = (target: EntitySnapshot) =>
    !target.emerging &&
    residentRescue(target) &&
    policeRule(target) &&
    civilianDefence(target) &&
    (!shooter || dist(target.transform, e.transform) <= pt.batonReachM * 1.15 || inView(target));
  // Hearing only controls civilian panic and forced work. An ordinary soldier
  // already fighting has no use for this extra line-of-sight scan.
  // perf: an uninfected listener hears only within 2 m; the shared range rule of Perception.hears runs first.
  const audibleThreat =
    (a.role === 'civilian' || a.forceUntil > tick) &&
    ai.active.some(o => (e.infected || withinUninfectedHearing(e, o.transform)) && isLiveInfected(o, { notEmerging: true }) && heard(o));
  return { ...b, player, visible, finishable, heard, defence, inView, policeCanEngage, audibleThreat };
}

/** Armed-civilian panic, the calm reset, clip expiry and door forcing; a boolean ends the tick. */
function allyStaysCalm(t: AllyTick): boolean | undefined {
  const { world, e, c, a, tick, ai, audibleThreat } = t;
  // E22 §5.4: an armed civilian fights, but flees (the ordinary pedestrian flight) when 3 infected are within 4 m.
  if (
    !c.survivor &&
    tick >= (c.dangerUntil ?? 0) &&
    a.role === 'civilian' &&
    c.state === 'flee' &&
    tick < (a.panicUntil ?? 0) &&
    !audibleThreat
  )
    return false;
  if (
    !c.survivor &&
    tick >= (c.dangerUntil ?? 0) &&
    a.role === 'civilian' &&
    a.engaged &&
    !audibleThreat &&
    (tick + ordinalOf(e)) % 6 === 0
  ) {
    let close = 0;
    for (const o of ai.active)
      if (
        o.health.current > 0 &&
        !o.hidden &&
        !o.infectionRise &&
        !o.emerging &&
        dist(o.transform, e.transform) <= civ.panicRadiusM &&
        ++close >= civ.panicInfected
      )
        break;
    if (close >= civ.panicInfected) {
      a.panicUntil = tick + ticks(civ.panicS);
      a.targetId = 0;
      a.strikeAt = 0;
      c.story = null;
      c.state = 'flee';
      c.entered = tick;
      c.until = tick;
      if (c.panic) c.panic.repickAt = tick;
      world.events.emit({ type: 'civilian.state', tick, id: e.id, state: 'flee', until: tick });
      return false;
    }
  }
  // A rescued or startled ally does not run for a refuge: it is a fighter (state stays a live human state).
  if (c.state !== 'calm' && c.state !== 'grabbed') {
    c.state = 'calm';
    c.entered = tick;
    c.until = tick;
    world.events.emit({ type: 'civilian.state', tick, id: e.id, state: 'calm', until: tick });
  }
  if (c.story && c.story.clip === 'swing' && tick - c.story.start > 30 && tick >= a.forceUntil) c.story = null;
  // Police aim: the two-handed stance is held while a target is in the sights, then the gun goes back down (idle, lowered ready).
  if (c.story && c.story.clip === 'shoot' && (tick - c.story.start > ticks(pt.aimHoldS) || (!a.targetId && tick - c.story.start > 20)))
    c.story = null;
  // Forcing the doors: a looping halligan heave (or the directing gesture), seeded per person so the crew never moves in sync.
  const forcing = a.forceClip ?? 'ff-pry';
  if (c.story && c.story.clip === forcing && tick >= a.forceUntil) c.story = null;
  if (a.forceUntil > tick && !audibleThreat) {
    if (c.story?.clip !== forcing) c.story = { clip: forcing, start: tick - ((ordinalOf(e) * 17) % 40) };
    return true;
  }
  return undefined;
}

/** The squad follow state; regroups (ending the tick with a boolean) when the fighter falls behind its leader. */
function allyFollowState(t: AllyTick): AllyFollow | boolean {
  const { world, e, c, a, tick, ai, finishable, defence, heard, visible, policeCanEngage } = t;
  const leader = a.follow ? world.entities.get(a.follow.targetId) : undefined,
    follower = !!a.follow && !!leader && leader.health.current > 0;
  const leaderSpeed = dHypot(leader?.survivor?.velocity.x ?? 0, leader?.survivor?.velocity.z ?? 0);
  const leaderMoving = follower && leaderSpeed > 0.5;
  const squadRun = follower && leaderSpeed > world.rules.allies.leaderRunFromMs;
  // Visible threats within the escort's engagement range interrupt regrouping.
  let forced: EntitySnapshot | undefined;
  // Breakout (the first seconds after the fallback call): the squad gets out with the player instead of holding the yard.
  // Moving beyond the follow leash ends even an existing fight: the squad catches up through shared E08 navigation.
  const breakout = follower && (a.follow!.breakoutUntil ?? 0) > tick;
  // A fighter stranded by a grab spends the grace catching up; near the leader the fight goes on.
  if (follower && tick < (c.panic?.graceUntil ?? 0) && strandedByGrab(world, e)) {
    a.targetId = 0;
    a.strikeAt = 0;
    a.baton = false;
    return regroup(world, e, leader!.transform);
  }
  // Engaged fighters already scan their targets below; only idle fighters and
  // followers considering regrouping consume the separate close-threat result.
  const closeThreat =
    (!a.engaged || follower) &&
    ai.active.some(
      o =>
        isLiveInfected(o, { notEmerging: true, downed: finishable }) &&
        combatHeightReachable(e, o) &&
        (!follower || (dist(o.transform, e.transform) <= a.follow!.engageM && policeCanEngage(o))) &&
        (defence(o) || heard(o)) &&
        visible(e.transform, o.transform, o.id),
    );
  // Regroup past remote fights while keeping legal shots and contact shoves:
  // following the courier must not suppress the escort's own defence.
  // A badly hurt squad member out of the fight patches up at a nearby safe medkit (Pickups.seekSurvivorMedkit).
  if (follower && !closeThreat && !a.strikeAt && world.systems.pickups?.seekSurvivorMedkit(e)) return true;
  if (
    follower &&
    !closeThreat &&
    dist(e.transform, leader!.transform) > a.follow!.maxM + world.rules.allies.regroupBeyondMaxM &&
    leaderMoving
  ) {
    a.targetId = 0;
    a.strikeAt = 0;
    a.baton = false;
    return regroup(world, e, leader!.transform, !closeThreat);
  }
  if (!a.engaged && !closeThreat) {
    a.targetId = 0;
    a.strikeAt = 0;
    a.baton = false;
  }
  if (follower && a.engaged && !closeThreat && !a.strikeAt && (breakout || dist(e.transform, leader!.transform) > a.follow!.leashM)) {
    forced =
      dist(e.transform, leader!.transform) <= a.follow!.leashM
        ? ai.active.find(
            o =>
              o.health.current > 0 &&
              !o.hidden &&
              !o.infectionRise &&
              !o.emerging &&
              combatHeightReachable(e, o) &&
              policeCanEngage(o) &&
              dist(o.transform, e.transform) < 3.5 &&
              visible(e.transform, o.transform, o.id),
          )
        : undefined;
    if (!forced) {
      a.targetId = 0;
      return regroup(world, e, leader!.transform, !closeThreat);
    }
    a.targetId = forced.id;
  }
  return { leader, follower, leaderMoving, squadRun, breakout, closeThreat, forced };
}

/** The fight: target choice, a pending strike landing, and engaging the target. Undefined continues with the orders. */
function allyFight(t: AllyTick, f: AllyFollow): boolean | undefined {
  const { world, e, c, a, tick, finishable, policeCanEngage } = t;
  const { leader, squadRun, closeThreat, forced } = f;
  const gun = a.gun,
    shooter = a.role !== 'firefighter' && !(a.role === 'civilian' && !gun),
    post = a.post ?? e.transform;
  // Improvised melee (bat, pipe, crowbar) is the firefighter swing with the weapon's own numbers.
  const ff = a.melee
    ? { ...civicAllies.firefighter, damage: a.melee.damage, reachM: a.melee.reachM, swingS: a.melee.swingS }
    : civicAllies.firefighter;
  const reachM = gun
    ? a.follow
      ? Math.min(gun.rangeM, a.follow.engageM)
      : gun.rangeM
    : shooter
      ? civicAllies.officer.rangeM + 4
      : ff.engageM;
  let target = c.state === 'grabbed' ? world.entities.get(c.attacker) : a.targetId ? world.entities.get(a.targetId) : undefined;
  // A fresh breach cohort runs for the courier. Allies fire on it
  // only in close self-defence until it has made its first windup.
  const spared = (o: EntitySnapshot) => (o.infected?.spearheadUntil ?? -1) > tick && dist(o.transform, e.transform) > spearheadSelfDefenceM;
  // Recheck the camera/self-defence rule on cached targets as well as new scans.
  if (target && c.state !== 'grabbed' && spared(target)) {
    target = undefined;
    a.targetId = 0;
  }
  if (target && (!combatHeightReachable(e, target) || !policeCanEngage(target) || (target.health.current <= 0 && !finishable(target)))) {
    target = undefined;
    a.targetId = 0;
  }
  if (
    c.state !== 'grabbed' &&
    !forced &&
    (!target ||
      target.health.current <= 0 ||
      !target.infected ||
      target.hidden ||
      (tick + ordinalOf(e)) % (a.role === 'soldier' ? 15 : 6) === 0)
  ) {
    target = allyRescan(t, reachM, post, gun);
  }
  // A pending strike retains its own victim through a target rescan.
  // A swing in progress lands after its windup on whatever is still in reach (no tracking, it can whiff).
  if (a.strikeAt && tick >= a.strikeAt) {
    allyStrike(t, gun, shooter, ff);
  }
  if (a.strikeAt) {
    // A pending gunshot must keep following; contact baton windups still plant.
    if (squadRun && c.state !== 'grabbed' && !a.baton) regroup(world, e, leader!.transform, !closeThreat);
    return true;
  }
  if (c.state === 'grabbed' && target) a.targetId = target.id;
  if (target) {
    return allyEngage(t, f, target, reachM, gun, ff);
  }
  return undefined;
}

/** Finishing a recovering Alpha is ordinary soldier fire constrained by authored areas and reach. */
function finishableAlpha(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot): boolean {
  const a = ally.civilian?.ally;
  return (
    a?.role === 'soldier' &&
    !!a.gun &&
    !!infectedTraits(target.archetype)?.alpha &&
    target.health.current <= 0 &&
    (target.infected?.recoverAt ?? -1) >= world.tick &&
    !target.corpse &&
    world.rules.allies.finishAreas.some(
      area =>
        target.transform.x > area.x0 &&
        target.transform.x < area.x1 &&
        target.transform.z > area.z0 &&
        target.transform.z < area.z1 &&
        dist(target.transform, ally.transform) <= area.reachM,
    )
  );
}

/** Rescans the visible infected for the best target (Alpha/rescue priority, then distance score) and keeps it. */
function allyRescan(t: AllyTick, reachM: number, post: Point, gun: AllyGun | undefined): EntitySnapshot | undefined {
  const { world, e, a, tick, ai, shooter, visible, finishable, heard, defence, policeCanEngage } = t;
  const spared = (o: EntitySnapshot) => (o.infected?.spearheadUntil ?? -1) > tick && dist(o.transform, e.transform) > spearheadSelfDefenceM;
  // Soldiers concentrate on visible Alphas within their firing range; other allies keep the rescue priority.
  let best: EntitySnapshot | undefined,
    score = Infinity,
    bestAlpha = 0;
  const fx = dCos(e.transform.yaw),
    fz = -dSin(e.transform.yaw);
  for (const o of ai.active) {
    // perf: bodies beyond the widest reach (the 0.5 m hysteresis) and outside officer defence are skipped first; every
    // test below is a pure read, so the same candidates remain in the same order.
    const far = dHypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z);
    if (far > reachM + 0.5 && !(a.role === 'officer' && far <= pt.defendM)) continue;
    if (
      (o.health.current <= 0 && !finishable(o)) ||
      o.hidden ||
      o.infected?.hidden ||
      o.infectionRise ||
      spared(o) ||
      !combatHeightReachable(e, o)
    )
      continue;
    const dx = o.transform.x - e.transform.x,
      dz = o.transform.z - e.transform.z,
      d = dHypot(dx, dz);
    const defending = a.role === 'officer' && d <= pt.defendM;
    // Half a metre of hysteresis: a fighter stepping between firing positions keeps a target at the edge of its range.
    if (d > reachM + (o.id === a.targetId ? 0.5 : 0) && !defending) continue;
    if (!defending && a.cover && dist(o.transform, a.cover) > (a.range ?? reachM)) continue;
    else if (
      !defending &&
      !a.cover &&
      shooter &&
      !gun &&
      dHypot(o.transform.x - post.x, o.transform.z - post.z) > (a.range ?? civicAllies.officer.rangeM)
    )
      continue;
    else if (
      !defending &&
      !a.cover &&
      gun &&
      a.hold &&
      a.range !== undefined &&
      dHypot(o.transform.x - post.x, o.transform.z - post.z) > a.range
    )
      continue;
    // Out-of-range candidates cannot be acquired, regardless of camera policy.
    if (!policeCanEngage(o)) continue;
    const current = o.id === a.targetId;
    if (!current && d > 1.2 && (dx * fx + dz * fz) / d < half && !shooter && !heard(o)) continue;
    const baseScore = d - (o.infected?.human?.mode === 'bite' ? 8 : 0) - (current ? 1.5 : 0);
    const baseOrder = { rank: allyAlphaPriority(t, o), score: baseScore };
    const order = world.hooks.allies?.tactics?.orderTarget?.(world, e, o, baseOrder) ?? baseOrder;
    const s = order.score;
    const alpha = order.rank;
    // A candidate that cannot outrank the current visible choice needs no
    // cover rays. Keep the exact Alpha/rescue/current-target score and ties.
    if ((alpha > bestAlpha || (alpha === bestAlpha && s < score)) && visible(e.transform, o.transform, o.id)) {
      score = s;
      bestAlpha = alpha;
      best = o;
    }
  }
  if (best && best.id !== a.targetId && (defence(best) || heard(best))) a.nextAttack = Math.min(a.nextAttack, tick + 15);
  if (best && best.id !== a.targetId && a.role === 'soldier' && dist(best.transform, e.transform) < 5) callout(world, e, "They're inside!");
  a.targetId = best?.id ?? 0;
  return best;
}

/** Default priority: 4 rescue, 3 finishable Alpha, 2 close threat, 1 Alpha, 0 other. Authored ordering may promote it. */
function allyAlphaPriority(t: AllyTick, candidate: EntitySnapshot | undefined): number {
  const { world, a, finishable } = t;
  // A committed strike on the party needs rescue fire before distant target priority.
  const victimId = candidate?.infected?.targetId || candidate?.infected?.human?.targetId;
  const victim = victimId ? world.entities.get(victimId) : undefined;
  if (
    candidate?.infected?.state === 'attack' &&
    victim &&
    victim.health.current > 0 &&
    (victim.id === 1 || victim.civilian?.ally || victim.escort || victim.companion)
  )
    return 4;
  const heldId = candidate?.infected?.human?.mode === 'bite' ? candidate.infected.human.biteTargetId : undefined;
  const held = heldId ? world.entities.get(heldId) : undefined;
  if (a.role === 'officer' && held && held.health.current > 0 && (held.id === 1 || held.civilian?.ally || held.escort || held.companion))
    return 4;
  if (a.role !== 'soldier') return 0;
  if (!candidate) return 0;
  const rank = !infectedTraits(candidate.archetype)?.alpha ? 0 : finishable(candidate) ? 3 : 1;
  return rank;
}

/** A pending strike lands on its own victim when the shot or swing is still allowed. */
function allyStrike(t: AllyTick, gun: AllyGun | undefined, shooter: boolean, ff: AllyMelee): void {
  const { world, e, a, tick, finishable, visible, policeCanEngage, inView } = t;
  const victim = world.entities.get(a.strikeTarget ?? 0);
  a.strikeAt = 0;
  const allowed =
    !!victim &&
    combatHeightReachable(e, victim) &&
    policeCanEngage(victim) &&
    !victim.hidden &&
    !victim.infected?.hidden &&
    !victim.infectionRise &&
    visible(e.transform, victim.transform, victim.id) &&
    (!shooter || a.baton || (world.systems.combat!.query.alliedShotClear(e, victim, tick) && inView(victim)));
  if (!allowed) a.baton = false;
  if (
    allowed &&
    victim?.infected &&
    (victim.health.current > 0 || (finishable(victim) && dist(e.transform, victim.transform) <= 2.4)) &&
    world.systems.combat
  ) {
    allyStrikeHit(t, victim, gun, shooter, ff);
  }
}

/** Applies a landed strike: the police shove, a v2 gunshot roll, or the officer/firefighter default hit. */
function allyStrikeHit(t: AllyTick, victim: EntitySnapshot, gun: AllyGun | undefined, shooter: boolean, ff: AllyMelee): void {
  const { world, e, a, tick, level, finishable } = t;
  const dx = victim.transform.x - e.transform.x,
    dz = victim.transform.z - e.transform.z,
    d = dHypot(dx, dz);
  if (a.baton && !finishable(victim)) {
    // Police shove/baton at arm's length: heavy stagger and knockback, little damage.
    a.baton = false;
    if (d <= pt.batonReachM * 1.15)
      world.systems.combat!.damage.apply({
        attackId: 0,
        actionId: 'weapon.fists',
        sourceId: e.id,
        targetId: victim.id,
        origin: { x: e.transform.x, z: e.transform.z },
        direction: { x: dx / (d || 1), z: dz / (d || 1) },
        base: pt.batonDamage,
        multiplier: 1,
        type: 'melee',
        knockback: infectedTraits(victim.archetype)?.alpha ? 0 : 0.6,
        stagger: infectedTraits(victim.archetype)?.alpha ? 0 : 0.5,
      });
    world.events.emit({ type: 'ally.attack', tick, sourceId: e.id, targetId: victim.id, role: a.role });
  } else if (gun) {
    // v2 shot: one target, a seeded roll per shooter and shot, no pierce and no ammunition.
    const hit = d <= gun.rangeM + 0.5 && new Rng(world.seed, `ally-shot:${ordinalOf(e)}:${a.hits}`).next() < gunHitChance(gun, d);
    world.events.emit({
      type: 'ally.attack',
      tick,
      sourceId: e.id,
      targetId: victim.id,
      role: a.role,
      ...(a.weapon ? { weapon: a.weapon } : {}),
      hit,
      from: { x: e.transform.x, z: e.transform.z },
      to: { x: victim.transform.x, z: victim.transform.z },
    });
    // An Alpha (E07 heavy) shrugs off allied rifle stagger; damage is unchanged (l4-collapse: crowds of soldiers otherwise pin it forever).
    if (hit)
      world.systems.combat!.damage.apply({
        attackId: 0,
        actionId: a.actionId ?? 'weapon.pistol',
        sourceId: e.id,
        targetId: victim.id,
        origin: { x: e.transform.x, z: e.transform.z },
        direction: { x: dx / (d || 1), z: dz / (d || 1) },
        base: gun.damage,
        multiplier: 1,
        type: 'bullet',
        permanent: finishable(victim),
        knockback: 0,
        stagger: infectedTraits(victim.archetype)?.alpha ? 0 : (level?.stagger?.(world, victim) ?? 0.25),
      });
  } else {
    const def = shooter ? civicAllies.officer : ff,
      reach = shooter ? (a.range ?? civicAllies.officer.rangeM) + 4 : ff.reachM * 1.1;
    if (d <= reach)
      world.systems.combat!.damage.apply({
        attackId: 0,
        actionId: shooter ? 'weapon.pistol' : 'weapon.fire-axe',
        sourceId: e.id,
        targetId: victim.id,
        origin: { x: e.transform.x, z: e.transform.z },
        direction: { x: dx / (d || 1), z: dz / (d || 1) },
        base: def.damage,
        multiplier: 1,
        type: shooter ? 'bullet' : 'melee',
        knockback: shooter ? 0 : 0.3,
        stagger: shooter ? 0.25 : 0.1,
      });
    if (shooter && d <= reach)
      world.events.emit({
        type: 'ally.attack',
        tick,
        sourceId: e.id,
        targetId: victim.id,
        role: a.role,
        hit: true,
        from: { x: e.transform.x, z: e.transform.z },
        to: { x: victim.transform.x, z: victim.transform.z },
      });
  }
}

/** Engages the current target: finish move, retreat-aware movement, facing, tactics, line-of-fire hold and the next attack. */
function allyEngage(t: AllyTick, f: AllyFollow, target: EntitySnapshot, reachM: number, gun: AllyGun | undefined, ff: AllyMelee): boolean {
  const { world, e, c, a, tick, shooter, retreatRun, travelFacing, visible, finishable, defence } = t;
  const { follower, leader, breakout, squadRun, closeThreat } = f;
  if (!visible(e.transform, target.transform, target.id)) {
    a.targetId = 0;
    return true;
  }
  const finishing = finishable(target);
  if (finishing && dist(e.transform, target.transform) > 2.2) {
    c.story = null;
    a.step = undefined;
    world.followers.move(e, target.transform, a.runSpeed, c, 2.1);
    return true;
  }
  // Completing a fallback while firing must release the run order,
  // otherwise it suppresses firing-position movement forever at the post.
  world.systems.npcs?.events.emit({ type: 'ally.travel.ready', tick: world.tick, actorId: e.id });
  // Defend while obeying retreat orders and catching up; only a contact shove plants the officer. Nobody shoves a body the
  // level protects from hit reactions (L8 arena animals, PO 2026-12-17 "they do not try to protect themselves"): the
  // fighter keeps its move order (the level's stand-off spot) instead of planting a rifle butt on a lion.
  const noShove = !!world.hooks.actorCombat?.(world, target)?.protectHit;
  if (!finishing && c.state !== 'grabbed' && (noShove || dist(e.transform, target.transform) > pt.batonReachM)) {
    if (a.run && !retreatRun) world.followers.move(e, a.run, a.runSpeed, c, 0.25, runBudget);
    else if (follower && (breakout || squadRun || dist(e.transform, leader!.transform) > a.follow!.leashM))
      regroup(world, e, leader!.transform, !closeThreat);
  }
  const dx = target.transform.x - e.transform.x,
    dz = target.transform.z - e.transform.z,
    d = dHypot(dx, dz);
  const reach = defence(target) ? Math.max(reachM, pt.defendM) : gun ? reachM : shooter ? civicAllies.officer.rangeM + 4 : ff.reachM;
  if (d > reach * 0.9 && !a.hold && !a.follow && !a.run) {
    world.followers.move(e, target.transform, a.runSpeed, c, reach * 0.8);
    return true;
  }
  // The travel-facing interval lowers the gun while the fighter keeps its retreat order.
  if (travelFacing && !finishing) return true;
  e.transform.yaw = -dAtan2(dz, dx);
  const reloading = tick < (a.reloadUntil ?? 0);
  if (shooter && c.state !== 'grabbed' && c.story?.clip !== 'shoot' && !reloading) c.story = { clip: 'shoot', start: tick };
  // Every shooter fights on the move (PO 2026-10-13); scripted runs and the raised army deck keep their own movement.
  // A subway guard catching the column keeps shooting, but a firing-position
  // backstep must not override its retreat movement. Contact shoves still run.
  const columnRun = a.run && t.retreatRun;
  if (
    !finishing &&
    shooter &&
    !a.strikeAt &&
    (a.role === 'officer' || !a.run) &&
    (!columnRun || (d <= pt.batonReachM && !noShove)) &&
    (!squadRun || (d <= pt.batonReachM && !noShove)) &&
    e.transform.y < 2.5 &&
    tactics(world, e, a, target, d, dx, dz)
  )
    return true;
  if (d <= reach + (shooter ? 0.5 : 0) && tick >= a.nextAttack && world.systems.combat) {
    // A person in the line of fire holds the shot (never a friendly-fire roll).
    // After a second of waiting the shooter sidesteps to clear it (nobody stands for long behind someone).
    if (shooter && !world.systems.combat.query.alliedShotClear(e, target, tick)) {
      a.blockedAt ??= tick;
      if (tick - a.blockedAt >= 60 && e.transform.y < 2.5 && !a.run && !squadRun)
        clearLine(world, e, a, target, dx / (d || 1), dz / (d || 1));
      return true;
    }
    a.blockedAt = undefined;
    a.nextAttack = tick + (shooter ? cadence(world, e, a, gun ? gun.shotS : civicAllies.officer.shotS) : ticks(ff.swingS));
    a.hits++;
    a.strikeAt = tick + Math.max(1, ticks(shooter ? 0 : ff.windupS));
    a.strikeTarget = target.id;
    // Shooters raise the gun (recoil replays on every shot), melee fighters swing the halligan (strike frame = windup).
    c.story = shooter
      ? gun || a.role === 'officer'
        ? { clip: 'shoot', start: tick }
        : { clip: 'npc-gesture', start: tick }
      : { clip: 'swing', start: tick, prop: 'crowbar' };
    if (!gun && !shooter) world.events.emit({ type: 'ally.attack', tick, sourceId: e.id, targetId: target.id, role: a.role });
  }
  return true;
}

/** Without a fight: finish a firing-position step, run orders, follow the squad, or keep the post. */
function allyOrders(t: AllyTick, f: AllyFollow): boolean {
  const { world, e, c, a, shooter, retreatRun } = t;
  const { follower, leader, breakout, leaderMoving, closeThreat } = f;
  // Losing a target must not cancel a move to cover halfway through the step.
  // A walking leader takes priority over the old firing position, including inside
  // the follow band. Finish a stationary formation's step without delaying regrouping.
  const inFormation =
    !follower ||
    (!breakout &&
      !leaderMoving &&
      dist(e.transform, leader!.transform) >= a.follow!.minM &&
      dist(e.transform, leader!.transform) <= a.follow!.maxM);
  if (world.systems.npcs?.observeAllyOrders(e.id, inFormation, shooter)) return true;
  const stepMs = a.role === 'officer' && world.systems.missions ? 0 : tacticFor(a).stepMs;
  if (continueAllyStep(world, e, stepMs, inFormation, shooter)) return true;
  if (a.run) {
    if (dHypot(a.run.x - e.transform.x, a.run.z - e.transform.z) <= 0.35) {
      a.run = null;
      return true;
    }
    if (!retreatRun) world.followers.move(e, a.run, a.runSpeed, c, 0.25, runBudget);
    return true;
  }
  if (follower) return regroup(world, e, leader!.transform, !closeThreat);
  // Disengaged fighters follow their routine; a held post (officers) is kept regardless.
  if (!a.engaged && !a.hold) return false;
  const post = a.post;
  if (post && dHypot(post.x - e.transform.x, post.z - e.transform.z) > (a.hold ? 0.4 : civicAllies.regroupM))
    world.followers.move(e, post, a.hold ? 2 : a.runSpeed * 0.8, c, a.hold ? 0.3 : civicAllies.regroupM * 0.5);
  return true;
}
/** Complete an unopposed firing-position step using the supplied pace and formation eligibility. */
export function continueAllyStep(world: SimWorld, e: EntitySnapshot, speedMs: number, inFormation: boolean, shooter: boolean): boolean {
  const c = e.civilian!,
    a = c.ally!;
  if (shooter && speedMs > 0 && a.step && !a.run && inFormation && c.state !== 'grabbed') {
    if (world.tick >= a.step.until || dist(e.transform, a.step) <= 0.15) a.step = undefined;
    else {
      world.followers.move(e, a.step, speedMs, c, 0.1);
      return true;
    }
  }
  return false;
}
