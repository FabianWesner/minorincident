import { Rng } from '../../core/Rng';
import { civicAllies } from '../../data/allyRoster';
import { armedCivilians } from '../../data/allyRoster';
import { policeTargetInView, policeShotRangeM } from '../../data/cameraFraming';
import { infectedTraits } from '../../data/infected';
import {
  allyCadence,
  allyCallout,
  allyOffscreenDefenceM,
  allyTactics,
  allyViewM,
  spearheadSelfDefenceM,
  type AllyTactic,
} from '../../data/allyCombat';
import type { SimWorld } from '../world/SimWorld';
import type { SpawnDirector } from '../ai/SpawnDirector';
import type { EntitySnapshot } from '../world/types';
import type { AllyGun, AllyState, Civilian, Point } from '../npc/types';
import { combatHeightReachable } from '../combat/height';
import { dist, ticks } from '../../core/maths';
import { isLiveInfected } from '../../core/liveInfected';
import { dCos, dHypot, dSin, dAtan2 } from '../../core/deterministicMath';
import { npcStep } from '../npc/walk';

const civ = armedCivilians;
/** The police tactics every officer uses (allyTactics.officer adds only its own stillS). */
const pt = allyTactics.officer;
const half = dCos(((civicAllies.coneDeg / 2) * Math.PI) / 180);
/** Fresh allied-fighter component (E20 §5.2): no immunity, no survival flag; it is an ordinary live human otherwise. */
export function allyState(role: AllyState['role'], post: { x: number; z: number } | null = null, hold = false): AllyState {
  return {
    role,
    engaged: false,
    run: null,
    runSpeed: civicAllies.firefighter.moveMs,
    post: post ? { ...post } : null,
    hold,
    targetId: 0,
    nextAttack: 0,
    hits: 0,
    forceUntil: 0,
  };
}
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
// A retreat order (`a.run`) can cross a whole district: the straggler route from the station to the relocated army
// boom needs ~32k A* nodes, far beyond the 1600-node per-tick NPC budget. The route is cached once found.
const runBudget = 48_000;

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
  ai: NonNullable<SimWorld['infected']>;
  shooter: boolean;
  squadRules: SimWorld['rules']['allies'];
  level: SimWorld['hooks']['allies'];
  travelFacing: boolean;
  subwayRun: boolean;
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
    ai = world.infected!;
  if (e.health.current <= 0 || tick < c.knockedUntil) {
    a.strikeAt = 0;
    return true;
  }
  const shooter = a.role !== 'firefighter' && !(a.role === 'civilian' && !a.gun);
  const squadRules = world.rules.allies,
    level = world.hooks.allies;
  const travelFacing =
    shooter &&
    !(squadRules.escortSquad && a.follow) &&
    c.state !== 'grabbed' &&
    tick < (a.aimMoveRestUntil ?? 0) &&
    dHypot(e.locomotion?.vx ?? 0, e.locomotion?.vz ?? 0) > 0.12;
  if (travelFacing) {
    a.strikeAt = 0;
    if (c.story?.clip === 'shoot') c.story = null;
  }
  // The subway's walking formation owns a retreating guard's one movement
  // intent, including its mouth/side-floor recovery. Pending shots and contact
  // shoves keep their timing without repeatedly planting it behind the column.
  const subwayRun = !!a.run && c.survivor?.mode === 'follow' && squadRules.column;
  if (subwayRun && c.state !== 'grabbed') world.hooks.followers?.columnStep?.(world, e);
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
  return { world, e, c, a, tick, ai, shooter, squadRules, level, travelFacing, subwayRun };
}

/** The target filters of this tick; also runs the pull-back regroup and the covered-retreat move in their original order. */
function allyFilters(b: AllyBase, sees: (a: { x: number; z: number }, b: { x: number; z: number }, id: number) => boolean): AllyTick {
  const { world, e, c, a, tick, ai, shooter, squadRules, level } = b;
  const visible = (from: EntitySnapshot['transform'], to: EntitySnapshot['transform'], id: number) => {
    if (a.arenaWait && level?.holdsFireAt?.(world, to)) return false;
    return shooter ? (from.y > 2.5 || sees(from, to, id)) && world.combat!.query.shotVisible(from, to, id) : sees(from, to, id);
  };
  const player = world.entities.get(1);
  // Keep the local pull-back formation moving while officers cover the courier;
  // repeated self-defence shots must not pin all of them beside the van.
  if (a.follow && player && dist(e.transform, player.transform) <= 12 && rampPullback(world, player) && c.state !== 'grabbed')
    regroup(world, e, a, player.transform);
  // A breached heavy inside the level's perimeter can be finished only by a nearby soldier. The shared
  // down/recovery rule remains intact for the player and every other level.
  const finishable = (target: EntitySnapshot) => {
    const p = target.transform,
      wall = squadRules.perimeter;
    return (
      !!wall &&
      a.role === 'soldier' &&
      !!a.gun &&
      !!infectedTraits(target.archetype)?.alpha &&
      target.health.current <= 0 &&
      (target.infected?.recoverAt ?? -1) >= tick &&
      !target.corpse &&
      p.x > wall.x0 &&
      p.x < wall.x1 &&
      p.z > wall.z0 &&
      p.z < wall.z1 &&
      dist(p, e.transform) <= 6
    );
  };
  // The army covers the retreat. Continue the ordinary self-defence shot while moving through the open checkpoint.
  if (a.follow && a.run && player && level?.coversRetreat?.(world, e, player) && c.state !== 'grabbed') {
    world.followers.move(e, a.run, a.follow.moveMs, c, 0.5);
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
    if (a.role !== 'civilian' || !squadRules.civiliansGuardHaven) return true;
    const haven = c.panic?.haven;
    return dist(target.transform, e.transform) <= 8 || (!!haven && dHypot(target.transform.x - haven.x, target.transform.z - haven.z) <= 8);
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
  const subwayRescue = (target: EntitySnapshot) => {
    const resident = world.hooks.civilians?.shelterResident;
    if (!resident || a.role !== 'civilian' || !resident(world, e.id)) return true;
    const victim = target.infected?.human?.biteTargetId;
    return target.infected?.human?.mode === 'bite' && victim !== undefined && resident(world, victim);
  };
  const policeCanEngage = (target: EntitySnapshot) =>
    !target.emerging &&
    subwayRescue(target) &&
    policeRule(target) &&
    civilianDefence(target) &&
    (!shooter || dist(target.transform, e.transform) <= pt.batonReachM * 1.15 || inView(target));
  // Hearing only controls civilian panic and forced work. An ordinary soldier
  // already fighting has no use for this extra line-of-sight scan.
  const audibleThreat =
    (a.role === 'civilian' || a.forceUntil > tick) && ai.active.some(o => isLiveInfected(o, { notEmerging: true }) && heard(o));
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
  if (!c.survivor && tick >= (c.dangerUntil ?? 0) && a.role === 'civilian' && a.engaged && !audibleThreat && (tick + e.id) % 6 === 0) {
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
    if (c.story?.clip !== forcing) c.story = { clip: forcing, start: tick - ((e.id * 17) % 40) };
    return true;
  }
  return undefined;
}

/** The squad follow state; regroups (ending the tick with a boolean) when the fighter falls behind its leader. */
function allyFollowState(t: AllyTick): AllyFollow | boolean {
  const { world, e, a, tick, ai, squadRules, finishable, defence, heard, visible, policeCanEngage } = t;
  const leader = a.follow ? world.entities.get(a.follow.targetId) : undefined,
    follower = !!a.follow && !!leader && leader.health.current > 0;
  const leaderMoving = follower && dHypot(leader!.survivor?.velocity.x ?? 0, leader!.survivor?.velocity.z ?? 0) > 0.5;
  const squadRun = follower && (squadRules.escortSquad || world.rules.allies.runsWithLeader) && leaderMoving;
  // Visible threats within the escort's engagement range interrupt regrouping.
  let forced: EntitySnapshot | undefined;
  // Breakout (the first seconds after the fallback call): the squad gets out with the player instead of holding the yard.
  // Moving beyond the follow leash ends even an existing fight: the squad catches up through shared E08 navigation.
  const breakout = follower && (a.follow!.breakoutUntil ?? 0) > tick;
  // Engaged fighters already scan their targets below; only idle fighters and
  // followers considering regrouping consume the separate close-threat result.
  const closeThreat =
    (!a.engaged || follower) &&
    ai.active.some(
      o =>
        isLiveInfected(o, { notEmerging: true, downed: finishable }) &&
        combatHeightReachable(e, o) &&
        (!follower || !squadRules.escortSquad || (dist(o.transform, e.transform) <= a.follow!.engageM && policeCanEngage(o))) &&
        (defence(o) || heard(o)) &&
        visible(e.transform, o.transform, o.id),
    );
  // Regroup past remote fights while keeping legal shots and contact shoves:
  // following the courier must not suppress the escort's own defence.
  // A badly hurt squad member out of the fight patches up at a nearby safe medkit (Pickups.seekSurvivorMedkit).
  if (follower && !closeThreat && !a.strikeAt && world.pickups?.seekSurvivorMedkit(e)) return true;
  if (follower && squadRules.escortSquad && !closeThreat && dist(e.transform, leader!.transform) > a.follow!.maxM && leaderMoving) {
    a.targetId = 0;
    a.strikeAt = 0;
    a.baton = false;
    return regroup(world, e, a, leader!.transform, !closeThreat);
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
      return regroup(world, e, a, leader!.transform, !closeThreat);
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
    (!target || target.health.current <= 0 || !target.infected || target.hidden || (tick + e.id) % (a.role === 'soldier' ? 15 : 6) === 0)
  ) {
    target = allyRescan(t, f, reachM, post, gun);
  }
  // A pending strike retains its own victim through a target rescan.
  // A swing in progress lands after its windup on whatever is still in reach (no tracking, it can whiff).
  if (a.strikeAt && tick >= a.strikeAt) {
    allyStrike(t, gun, shooter, ff);
  }
  if (a.strikeAt) {
    // A pending gunshot must keep following; contact baton windups still plant.
    if (squadRun && c.state !== 'grabbed' && !a.baton) regroup(world, e, a, leader!.transform, !closeThreat);
    return true;
  }
  if (c.state === 'grabbed' && target) a.targetId = target.id;
  if (target) {
    return allyEngage(t, f, target, reachM, gun, ff);
  }
  return undefined;
}

/** Rescans the visible infected for the best target (Alpha/rescue priority, then distance score) and keeps it. */
function allyRescan(t: AllyTick, f: AllyFollow, reachM: number, post: Point, gun: AllyGun | undefined): EntitySnapshot | undefined {
  const { world, e, a, tick, ai, shooter, squadRules, visible, finishable, heard, defence, policeCanEngage } = t;
  const { follower, leader } = f;
  const spared = (o: EntitySnapshot) => (o.infected?.spearheadUntil ?? -1) > tick && dist(o.transform, e.transform) > spearheadSelfDefenceM;
  // Soldiers concentrate on visible Alphas within their firing range; other allies keep the rescue priority.
  let best: EntitySnapshot | undefined,
    score = Infinity;
  const fx = dCos(e.transform.yaw),
    fz = -dSin(e.transform.yaw);
  const compound = a.role === 'soldier' ? squadRules.compound : null;
  const alphaPriority = (candidate: EntitySnapshot | undefined) => allyAlphaPriority(t, candidate);
  for (const o of ai.active) {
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
    // The line protects the resting compound: a breach or a body getting up inside takes precedence over the
    // next outside pursuer. Visibility, cover, range and friendly-fire clearance still apply.
    const breach = !!compound && o.transform.x >= compound.minX;
    const courierThreat =
      a.role === 'officer' && follower && squadRules.escortSquad ? Math.max(0, 10 - dist(o.transform, leader!.transform)) * 3 : 0;
    const s = d - (o.infected?.human?.mode === 'bite' ? 8 : 0) - (current ? 1.5 : 0) - (breach ? compound.coverM : 0) - courierThreat;
    const alpha = alphaPriority(o),
      bestAlpha = alphaPriority(best);
    // A candidate that cannot outrank the current visible choice needs no
    // cover rays. Keep the exact Alpha/rescue/current-target score and ties.
    if ((alpha > bestAlpha || (alpha === bestAlpha && s < score)) && visible(e.transform, o.transform, o.id)) {
      score = s;
      best = o;
    }
  }
  if (best && best.id !== a.targetId && (defence(best) || heard(best))) a.nextAttack = Math.min(a.nextAttack, tick + 15);
  if (best && best.id !== a.targetId && a.role === 'soldier' && dist(best.transform, e.transform) < 5) callout(world, e, "They're inside!");
  a.targetId = best?.id ?? 0;
  return best;
}

/** Target priority of a candidate: 4 rescue, 3 finishable Alpha, 2 close threat or Alpha inside the perimeter, 1 Alpha, 0 other. */
function allyAlphaPriority(t: AllyTick, candidate: EntitySnapshot | undefined): number {
  const { world, e, a, player, squadRules, finishable } = t;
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
  // The evacuation detail rescues an active grab before returning to its Alpha target.
  if (candidate?.infected?.human?.mode === 'bite' && world.hooks.allies?.rescueFirst?.(world, candidate.infected.human.biteTargetId))
    return 4;
  if (
    world.rules.allies.closeThreatPriority &&
    candidate &&
    candidate.health.current > 0 &&
    (dist(candidate.transform, e.transform) <= 2.5 || (player && dist(candidate.transform, player.transform) <= 4))
  )
    return 2;
  if (!candidate || !infectedTraits(candidate.archetype)?.alpha) return 0;
  if (finishable(candidate)) return 3;
  const p = candidate.transform,
    wall = squadRules.perimeter;
  return wall && p.x > wall.x0 && p.x < wall.x1 && p.z > wall.z0 && p.z < wall.z1 ? 2 : 1;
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
    (!shooter || a.baton || (world.combat!.query.alliedShotClear(e, victim, tick) && inView(victim)));
  if (!allowed) a.baton = false;
  if (
    allowed &&
    victim?.infected &&
    (victim.health.current > 0 || (finishable(victim) && dist(e.transform, victim.transform) <= 2.4)) &&
    world.combat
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
      world.combat!.damage.apply({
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
    const hit = d <= gun.rangeM + 0.5 && new Rng(world.seed, `ally-shot:${e.id}:${a.hits}`).next() < gunHitChance(gun, d);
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
      world.combat!.damage.apply({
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
      world.combat!.damage.apply({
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
  const { world, e, c, a, tick, shooter, squadRules, subwayRun, travelFacing, visible, finishable, defence } = t;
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
  if (squadRules.releasesRunAtPost && a.run && dist(e.transform, a.run) <= 0.35) a.run = null;
  // Defend while obeying retreat orders and catching up; only a contact shove plants the officer.
  if (!finishing && c.state !== 'grabbed' && dist(e.transform, target.transform) > pt.batonReachM) {
    if (a.run && !subwayRun) world.followers.move(e, a.run, a.runSpeed, c, 0.25, runBudget);
    else if (follower && (breakout || squadRun || dist(e.transform, leader!.transform) > a.follow!.leashM))
      regroup(world, e, a, leader!.transform, !closeThreat);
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
  const columnRun = a.run && c.survivor?.mode === 'follow' && squadRules.column;
  if (
    !finishing &&
    shooter &&
    !a.strikeAt &&
    (a.role === 'officer' || !a.run) &&
    (!columnRun || d <= pt.batonReachM) &&
    (!squadRun || d <= pt.batonReachM) &&
    e.transform.y < 2.5 &&
    tactics(world, e, a, target, d, dx, dz)
  )
    return true;
  if (d <= reach + (shooter ? 0.5 : 0) && tick >= a.nextAttack && world.combat) {
    // A person in the line of fire holds the shot (never a friendly-fire roll).
    // After a second of waiting the shooter sidesteps to clear it (nobody stands for long behind someone).
    if (shooter && !world.combat.query.alliedShotClear(e, target, tick)) {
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
  const { world, e, c, a, tick, shooter, level, subwayRun } = t;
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
  // Once the retreat reaches the streets, targetless officers regroup rather
  // than finishing the station's old firing position. Other levels keep their orders.
  const stationFight = !world.missions || !!level?.officersHoldSteps?.(world);
  if (shooter && (a.role !== 'officer' || stationFight) && a.step && !a.run && inFormation && c.state !== 'grabbed') {
    if (tick >= a.step.until || dist(e.transform, a.step) <= 0.15) a.step = undefined;
    else {
      world.followers.move(e, a.step, tacticFor(a).stepMs, c, 0.1);
      return true;
    }
  }
  if (a.run) {
    if (dHypot(a.run.x - e.transform.x, a.run.z - e.transform.z) <= 0.35) {
      a.run = null;
      return true;
    }
    if (!subwayRun) world.followers.move(e, a.run, a.runSpeed, c, 0.25, runBudget);
    return true;
  }
  if (follower) return regroup(world, e, a, leader!.transform, !closeThreat);
  // Disengaged fighters follow their routine; a held post (officers) is kept regardless.
  if (!a.engaged && !a.hold) return false;
  const post = a.post;
  if (post && dHypot(post.x - e.transform.x, post.z - e.transform.z) > (a.hold ? 0.4 : civicAllies.regroupM))
    world.followers.move(e, post, a.hold ? 2 : a.runSpeed * 0.8, c, a.hold ? 0.3 : civicAllies.regroupM * 0.5);
  return true;
}
/** Squad: stay 3-8 m from the player on an own slot around it; regroup when the player moves on (E21 §5.4). Never teleports. */
function rampPullback(world: SimWorld, leader: EntitySnapshot): boolean {
  // The level's narrow resting deck; ordinary street pursuit keeps its existing band.
  const deck = world.rules.allies.restingDeck;
  return (
    !!deck &&
    leader.transform.x >= deck.x0 &&
    leader.transform.x <= deck.x1 &&
    dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0) <= 0.5
  );
}
function regroup(world: SimWorld, e: EntitySnapshot, a: AllyState, p: Point, unthreatened = false): boolean {
  const f = a.follow!,
    d = dist(e.transform, p);
  const leader = world.entities.get(f.targetId)!;
  const spread = rampPullback(world, leader);
  const calm = !a.targetId && !a.strikeAt;
  // Intent remains nonzero against a wall; the swept step is the pace the
  // formation can actually follow this tick, including sliding and stopping.
  const tracking =
    world.rules.allies.tracksCourierStep &&
    unthreatened &&
    calm &&
    f.targetId === 1 &&
    !!world.player &&
    leader.locomotion?.updatedAt === world.tick;
  const velocity = tracking
    ? { x: world.player!.locomotion.displacement.x * 60, z: world.player!.locomotion.displacement.z * 60 }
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
    const nav = world.infected!.nav,
      angle = dAtan2(e.transform.z - p.z, e.transform.x - p.x);
    for (let i = 0; i < 16; i++) {
      const a = angle + (i * Math.PI) / 8,
        goal = { x: p.x + dCos(a) * (f.minM + 1), z: p.z + dSin(a) * (f.minM + 1) };
      if (!nav.clear(goal.x, goal.z, 0.4) || !nav.visible(e.transform, goal, 0.4)) continue;
      // A moving escort squad clears the courier's lane at its normal pace;
      // a 60% sidestep stranded whichever officer began inside the band.
      world.followers.move(e, goal, moving && world.rules.allies.escortSquad ? f.moveMs : f.moveMs * 0.6, e.civilian!, 0.15);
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
      moving && (world.rules.allies.escortSquad || world.rules.allies.runsWithLeader) && velocity
        ? -dAtan2(velocity.z, velocity.x)
        : leader.transform.yaw;
    // The closer rest slots fix the 3–6 m calm-follow band. During a fight
    // retain the prior depth so officers do not move into the infected line.
    const behind = calm ? 3.8 + Math.floor((f.slot % 6) / 2) * 0.6 : 4 + Math.floor((f.slot % 6) / 2);
    const side = (f.slot % 2 ? 1 : -1) * (1.8 + Math.floor(f.slot / 6) * 1.8);
    const at = (b: number, s: number): Point => ({
      x: p.x - dCos(forward) * b + dSin(forward) * s,
      z: p.z + dSin(forward) * b + dCos(forward) * s,
    });
    const nav = world.infected!.nav;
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
    if (calm && moving && world.rules.allies.escortSquad && velocity && goal !== p) {
      // A large lead shortens the actual courier-to-officer distance to about
      // 2.8 m at walking pace, crossing the squad's 3 m minimum while the
      // follower closes the old slot. Preserve room for the moving formation.
      const v = dHypot(velocity.x, velocity.z),
        lead = Math.min(0.6, 0.15 + v / 12);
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
        d > f.maxM + 2 || (moving && world.rules.allies.escortSquad) ? f.moveMs : f.moveMs * 0.9,
        e.civilian!,
        goal === p ? f.minM : spread ? 0.15 : 0.5,
      ) &&
      !spread
    )
      world.followers.move(e, p, f.moveMs, e.civilian!, f.minM);
  }
  return true;
}

/** Ticks until the next shot: bursts, then a reload pause after a magazine; the burst pause pays for the reload (average rate = `shotS`). */
function cadence(world: SimWorld, e: EntitySnapshot, a: AllyState, shotS: number): number {
  const c = allyCadence[(a.weapon === 'shotgun' ? 'hunting-rifle' : a.weapon) ?? (a.role === 'soldier' ? 'rifle' : 'pistol')],
    tick = world.tick;
  a.mag = (a.mag ?? 0) + 1;
  a.burstN = (a.burstN ?? 0) + 1;
  if (a.mag >= c.mag) {
    a.mag = 0;
    a.burstN = 0;
    a.reloadUntil = tick + ticks(c.reloadS);
    a.still = undefined;
    callout(world, e, 'Reloading!');
    return ticks(c.reloadS);
  }
  if (a.burstN < c.burst) return Math.max(1, ticks(c.gapS));
  a.burstN = 0;
  const pause = c.burst * shotS - (c.burst - 1) * c.gapS - (c.reloadS * c.burst) / c.mag;
  return Math.max(1, ticks(Math.max(pause, c.burst > 1 ? 0.25 : shotS * 0.5)));
}
/** The player's view rule (SpawnDirector.inPlayerView); bare test worlds without a spawn director see everything. */
function playerSees(world: SimWorld, p: { x: number; z: number; y?: number }, inset?: number): boolean {
  const director = world.infected?.director as SpawnDirector | undefined;
  return director ? director.inPlayerView(p, allyViewM, inset) : true;
}
/** An ally the view rule binds: inside the player's sim-camera frame and within `allyViewM` of the courier. (A plain 22 m circle bound
 * nearly the whole camp around the quartermaster: 3 of 20 soldiers left 50 s after the turn; the frame keeps 17 at 84 s.) Without a
 * camera volume (bare sim worlds) nobody is bound. */
export function allyOnScreen(world: SimWorld, p: { x: number; z: number; y?: number }): boolean {
  const player = world.entities.get(1)?.transform;
  if (player && dHypot(p.x - player.x, p.z - player.z) > allyViewM) return false;
  return (world.infected?.director as SpawnDirector | undefined)?.inFrame(p) ?? false;
}
const lastCallout = new WeakMap<SimWorld, number>();
const lastLine = new WeakMap<SimWorld, Map<string, number>>();
/** A short shout (speech bubble + bark) from a fighter the player can see; one at a time, each fighter rarely. */
function callout(world: SimWorld, e: EntitySnapshot, text: 'Reloading!' | "They're inside!" | 'Behind us!'): void {
  const a = e.civilian!.ally!,
    tick = world.tick;
  if (tick - (a.calloutAt ?? -1e9) < ticks(allyCallout.perAllyS) || tick - (lastCallout.get(world) ?? -1e9) < ticks(allyCallout.globalS))
    return;
  let lines = lastLine.get(world);
  if (!lines) {
    lines = new Map();
    lastLine.set(world, lines);
  }
  // A level load restarts the clock: a stamp from the previous world tick range is not a recent line.
  const said = lines.get(text) ?? -1e9;
  if (said <= tick && tick - said < ticks(allyCallout.sameLineS)) return;
  if (!playerSees(world, e.transform, 0.85)) return;
  a.calloutAt = tick;
  lastCallout.set(world, tick);
  lines.set(text, tick);
  world.events.emit({ type: 'ally.callout', tick, id: e.id, text, position: { x: e.transform.x, z: e.transform.z } });
}
function tacticFor(a: AllyState): AllyTactic {
  return a.role === 'officer' ? allyTactics.officer : a.role === 'soldier' ? allyTactics.soldier : allyTactics.civilian;
}

/**
 * Fighting on the move for every shooting ally (police PO 2026-10-09: "they need to move like real policemen would do, not standing
 * still"; all allies PO 2026-10-13: "Everyone is just standing around and shooting"): a shove or rifle butt at arm's length, a backstep
 * (always facing the threat) when an infected closes in or a crowd presses, stepping away from a grabbed teammate, a sidestep to clear
 * the line of fire past a teammate or the courier, spreading out from a neighbour, a short reposition every few shots, and a new firing
 * position (low cover first, pairs flank to the same side) whenever the fighter has stood on one spot for `stillS`. Steps are short,
 * kept within `leashM` of the post, and the fighter keeps firing while stepping. Returns true while busy.
 */
function tactics(world: SimWorld, e: EntitySnapshot, a: AllyState, target: EntitySnapshot, d: number, dx: number, dz: number): boolean {
  const tick = world.tick,
    c = e.civilian!,
    nx = dx / (d || 1),
    nz = dz / (d || 1),
    nav = world.infected!.nav,
    pt = tacticFor(a);
  const face = () => {
    e.transform.yaw = -dAtan2(dz, dx);
  };
  const here = e.transform;
  if (!a.still || dHypot(a.still.x - here.x, a.still.z - here.z) > 0.3) a.still = { x: here.x, z: here.z, tick };
  if (a.step) {
    if (tick >= a.step.until || dHypot(a.step.x - e.transform.x, a.step.z - e.transform.z) <= 0.15) a.step = undefined;
    else {
      world.followers.move(e, a.step, pt.stepMs, c, 0.1);
      face();
      return false;
    }
  }
  // Shove: an infected at arm's length takes a baton strike (officers) or a rifle butt instead of a point-blank shot.
  if (d <= pt.batonReachM) {
    if (tick < a.nextAttack) {
      face();
      return true;
    }
    a.nextAttack = tick + ticks(pt.batonS);
    a.baton = true;
    a.strikeAt = tick + ticks(pt.batonWindupS);
    a.strikeTarget = target.id;
    a.hits++;
    c.story = { clip: 'swing', start: tick };
    return true;
  }
  if (tick < (a.stepAfter ?? 0)) return false;
  const post = a.post ?? e.transform;
  const go = (gx: number, gz: number, far = 1): boolean => {
    if (
      dHypot(gx - post.x, gz - post.z) > (a.follow ? 99 : pt.leashM) ||
      !nav.clear(gx, gz, 0.4) ||
      !nav.visible(here, { x: gx, z: gz }, 0.35)
    )
      return false;
    a.step = { x: gx, z: gz, until: tick + ticks(pt.stepS * far) };
    a.stepAfter = tick + ticks(pt.stepEveryS);
    return true;
  };
  // Pairs (consecutive ids) shift to the same side, so two fighters flank together.
  const side = Math.floor(e.id / 2) % 2 ? 1 : -1;
  // Backstep (backpedal while aiming): keep distance from what closes in.
  if (
    c.state !== 'grabbed' &&
    d < pt.backstepM &&
    (go(here.x - nx * pt.stepM, here.z - nz * pt.stepM) || go(here.x - nz * side * pt.stepM, here.z + nx * side * pt.stepM))
  )
    return false;
  if ((tick + e.id) % 6 === 0 && tacticsSpacing(world, e, a, target, d, nx, nz, go)) return false;
  // Reposition after a few shots: a short lateral step, alternating sides.
  if (a.hits > 0 && a.hits % pt.repositionShots === 0 && a.repoHits !== a.hits) {
    a.repoHits = a.hits;
    if (
      go(here.x - nz * side * pt.stepM, here.z + nx * side * pt.stepM) ||
      go(here.x + nz * side * pt.stepM, here.z - nx * side * pt.stepM)
    )
      return true;
  }
  // Nobody stands on one spot for long: the next firing position, behind low cover when one is near.
  if (tick - a.still.tick > ticks(pt.stillS)) {
    const spot = firingSpot(world, e, target, d, nx, nz, side, pt);
    if (spot && go(spot.x, spot.z)) return false;
    a.still.tick = tick - ticks(pt.stillS) + 20; // nowhere to go: try again in a third of a second
  }
  return false;
}

/** Every sixth tick: clear the line of fire past a teammate, spread from a neighbour, step away from a grabber or a pressing crowd. True when a step was taken. */
function tacticsSpacing(
  world: SimWorld,
  e: EntitySnapshot,
  a: AllyState,
  target: EntitySnapshot,
  d: number,
  nx: number,
  nz: number,
  go: (gx: number, gz: number, far?: number) => boolean,
): boolean {
  const here = e.transform,
    pt = tacticFor(a);
  // Line of fire: a teammate or the courier near the line to the target.
  for (const id of world.spatial.query({ x: here.x + (nx * d) / 2, z: here.z + (nz * d) / 2, r: d / 2 + 0.5 })) {
    if (id === e.id || id === target.id) continue;
    const o = world.entities.get(id);
    if (!o || o.health.current <= 0 || !(o.id === 1 || o.civilian?.ally)) continue;
    const ox = o.transform.x - here.x,
      oz = o.transform.z - here.z,
      along = ox * nx + oz * nz,
      across = -ox * nz + oz * nx;
    if (along > 0.4 && along < d - 0.4 && Math.abs(across) < pt.clearM) {
      const s = across >= 0 ? -1 : 1;
      if (go(here.x - nz * s * pt.stepM, here.z + nx * s * pt.stepM) || go(here.x + nz * s * pt.stepM, here.z - nx * s * pt.stepM))
        return true;
    }
  }
  // Spread out from a neighbour; back off from a crowd (3+ infected within 3 m) or from a teammate's grabber.
  let press = 0,
    px = 0,
    pz = 0;
  for (const id of world.spatial.query({ x: here.x, z: here.z, r: 4 })) {
    if (id === e.id) continue;
    const o = world.entities.get(id);
    if (!o || o.health.current <= 0) continue;
    const ox = here.x - o.transform.x,
      oz = here.z - o.transform.z,
      od = dHypot(ox, oz) || 1;
    if (o.infected && !o.hidden && od < 3) {
      press++;
      px += ox / od;
      pz += oz / od;
      continue;
    }
    if (!o.civilian?.ally || (o.civilian.state === 'grabbed' && a.role === 'officer')) continue;
    if (o.civilian.state === 'grabbed') {
      const g = world.entities.get(o.civilian.attacker);
      if (
        g &&
        go(
          here.x + ((here.x - g.transform.x) / (dist(here, g.transform) || 1)) * pt.stepM,
          here.z + ((here.z - g.transform.z) / (dist(here, g.transform) || 1)) * pt.stepM,
        )
      )
        return true;
      continue;
    }
    if (od < pt.spreadM && go(here.x + (ox / od) * pt.stepM, here.z + (oz / od) * pt.stepM)) return true;
  }
  // Police keep the PO 10-12 balance (they hold and get overwhelmed); soldiers and civilians back off from a crowd.
  if (press >= 3 && a.role !== 'officer') {
    const pd = dHypot(px, pz) || 1;
    if (go(here.x + (px / pd) * pt.stepM * 1.8, here.z + (pz / pd) * pt.stepM * 1.8, 1.6)) return true;
  }
  return false;
}
/** Sidestep when a human blocks the shot: to the side (1 or 2 steps) from which the line is clear, else the pair's side. */
function clearLine(world: SimWorld, e: EntitySnapshot, a: AllyState, target: EntitySnapshot, nx: number, nz: number): void {
  const tick = world.tick,
    pt = tacticFor(a),
    nav = world.infected!.nav,
    here = e.transform,
    post = a.post ?? here,
    hx = here.x,
    hz = here.z;
  if (a.step || tick < (a.stepAfter ?? 0) - ticks(pt.stepEveryS / 2)) return;
  const side = Math.floor(e.id / 2) % 2 ? 1 : -1;
  let pick: { x: number; z: number } | null = null;
  for (const k of [1, 2])
    for (const s of [side, -side]) {
      const x = hx - nz * s * pt.stepM * k,
        z = hz + nx * s * pt.stepM * k;
      if (!(a.follow || dHypot(x - post.x, z - post.z) <= pt.leashM) || !nav.clear(x, z, 0.4) || !nav.visible(here, { x, z }, 0.35))
        continue;
      here.x = x;
      here.z = z;
      const clear = world.combat!.query.alliedShotClear(e, target, tick);
      here.x = hx;
      here.z = hz;
      if (clear) {
        a.step = { x, z, until: tick + ticks(pt.stepS * k) };
        a.stepAfter = tick + ticks(pt.stepEveryS);
        return;
      }
      pick ??= { x, z };
    }
  if (pick) {
    a.step = { ...pick, until: tick + ticks(pt.stepS) };
    a.stepAfter = tick + ticks(pt.stepEveryS);
  }
}
/** Candidate firing positions one step away (forward-diagonal when far, back-diagonal when close, else lateral first); the target
 * must stay in the line of fire, and a spot with low cover (a sandbag, crate or car at knee height toward the target) wins. */
function firingSpot(
  world: SimWorld,
  e: EntitySnapshot,
  target: EntitySnapshot,
  d: number,
  nx: number,
  nz: number,
  side: number,
  pt: AllyTactic,
): { x: number; z: number } | null {
  const q = world.combat!.query,
    nav = world.infected!.nav,
    here = e.transform,
    base = dAtan2(nz, nx),
    r = pt.stepM;
  const angles = d < 6 ? [140, -140, 100, -100] : d > 12 ? [45, -45, 90, -90] : [90, -90, 135, -135, 45, -45];
  let best: { x: number; z: number } | null = null;
  for (const deg of angles) {
    const t = base + (side * deg * Math.PI) / 180,
      x = here.x + dCos(t) * r,
      z = here.z + dSin(t) * r;
    if (dHypot(x - (e.civilian!.ally!.post ?? here).x, z - (e.civilian!.ally!.post ?? here).z) > pt.leashM && !e.civilian!.ally!.follow)
      continue;
    if (!nav.clear(x, z, 0.4)) continue;
    const at = { x, y: here.y, z };
    if (!q.shotVisible(at, target.transform, target.id)) continue;
    const tx = target.transform.x - x,
      tz = target.transform.z - z,
      td = dHypot(tx, tz) || 1;
    if (q.clearDistance({ x, y: here.y - 0.35, z }, { x: tx / td, y: 0, z: tz / td }, Math.min(2, td)) < Math.min(1.9, td - 0.5))
      return { x, z };
    best ??= { x, z };
  }
  return best;
}
