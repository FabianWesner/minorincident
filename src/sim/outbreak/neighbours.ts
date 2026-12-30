/**
 * What residents do for one another (PO 2026-12-30: "some attack a zombie together if chances are good"). residentIntent.ts
 * chooses; here a deed runs its course, in stages long enough to be seen: they look at each other and one calls, they go in
 * from two sides, strike a few times, step back, and cheer or run. Somebody frozen is fetched. One rule for every level.
 * Their blows weaken and push. Children, story people and those under orders never take part.
 */
import { dAtan2 } from '../../core/deterministicMath';
import { isLiveInfected } from '../../core/liveInfected';
import { dist } from '../../core/maths';
import { action } from '../../data/actions/catalog';
import { ordinaryZombie } from '../../data/infected';
import { characterOf } from '../character/character';
import type { Mind } from '../character/decisions';
import { npcStep } from '../locomotion/walk';
import { dropPath } from '../steering/route';
import type { CivilianProp } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import { storyProtected } from '../targeting/storyProtection';
import { vulnerable } from '../targeting/vulnerable';
import type { EntitySnapshot } from '../world/types';
import { beginSwing } from './swing';

export const neighbourly = {
  /** They take on whom they see this near, with somebody this near. */
  seeM: 10,
  partnerM: 9,
  helpM: 9,
  /** Every infected this close to the chosen one, or to oneself, counts against the odds. */
  crowdM: 4.5,
  /** The courier fights: within this range of her people are bolder by `backing`. */
  backedM: 14,
  backing: 0.2,
  /** The courier, and everybody armed, this near the foe counts as one more on their side. */
  sideM: 8,
  /** Whoever hides holds out while she is this near, and dares to come out once she is right there. */
  holdOutM: 28,
  comeOutM: 8,
  /** An infected this near finds them, and drives them out. */
  foundM: 3.5,
  /** A look at each other before they go; none when the foe is on them. */
  lookTicks: 42,
  lookM: 3.2,
  /** The one who called waits this long for the other. */
  answerTicks: 30,
  calledOn: 0.5,
  blows: 3,
  goTicks: 240,
  backTicks: 36,
  cheerTicks: 60,
  /** Rest after a deed; one that came to nothing is soon tried again. */
  restTicks: 300,
  triedTicks: 48,
  lingerTicks: 60,
  frozenTicks: 240,
  fetchM: 6,
  fetchTicks: 150,
  pullTicks: 24,
  /** A blow of a resident holds an infected up at least so much: until the next one comes. */
  push: { knockback: 0.7, stagger: 0.75 },
  /** They reach back while still this far out of reach, sooner when it comes for them, and hold the blow for so many ticks (m). */
  leadM: 0.25,
  comingM: 0.95,
  heldTicks: 10,
  /** No fighters: they reach back first, and take their time between two blows (s). */
  windup: 0.16,
  cooldown: 0.75,
} as const;

/** Civilian props with matching melee actions in the catalogue. */
const meleeWeapons: ReadonlySet<string> = new Set<CivilianProp>(['bat', 'crowbar']);

export function meleeProp(prop: string | null | undefined): prop is CivilianProp {
  return prop != null && meleeWeapons.has(prop);
}

/** Crouched in a hiding place of their own choice: they still see what happens, and may come out for somebody. */
export function sheltering(e: EntitySnapshot) {
  const c = e.civilian!;
  return !!c.panic?.haven?.cower && (c.state === 'calm' || c.state === 'flee' || c.state === 'alarmed');
}
/** The courier is in sight: whoever hides holds out. */
export function helpNear(w: SimWorld, e: EntitySnapshot) {
  const her = w.entities.get(1)!;
  return her.health.current > 0 && dist(her.transform, e.transform) < neighbourly.holdOutM;
}
/** Out of the hiding place, for a deed. */
export function comeOut(w: SimWorld, e: EntitySnapshot) {
  const c = e.civilian!,
    panic = c.panic!;
  delete panic.haven;
  delete panic.doorAt;
  Object.assign(panic, { target: null, repickAt: w.tick });
  Object.assign(c, { state: 'flee', entered: w.tick, story: null, goal: -1 });
  dropPath(c, 'path');
}

export function available(w: SimWorld, e: EntitySnapshot) {
  const c = e.civilian;
  return (
    !!c?.panic &&
    c.panic.noticed >= 0 &&
    !vulnerable(e) &&
    !c.pet &&
    !c.enclosureAnimal &&
    !c.survivor &&
    !c.ally &&
    (!c.panic.haven || sheltering(e)) &&
    !c.walkOut &&
    !c.ordered &&
    e.contactExempt === undefined &&
    !e.escort &&
    !e.hidden &&
    !e.infection &&
    e.passengerOf === undefined &&
    !c.vehicleYield &&
    !c.startled &&
    !c.schedule?.[c.scheduleStep ?? 0]?.seat &&
    (!c.story || (sheltering(e) && c.story.clip === 'npc-cower') || (c.story.clip === 'swing' && c.story.start === e.mind?.swingAt)) &&
    e.health.current > 0 &&
    w.tick >= c.knockedUntil &&
    (c.state === 'alarmed' || c.state === 'flee' || sheltering(e)) &&
    !storyProtected(w, e)
  );
}

export function willing(w: SimWorld, e: EntitySnapshot) {
  const { courage, company, temper } = characterOf(e),
    her = w.entities.get(1)!;
  // Bolder beside somebody who fights, and with a shut door behind them.
  const { doorAt, corneredUntil = 0 } = e.civilian!.panic!;
  const bold =
    doorAt !== undefined || corneredUntil > w.tick || (her.health.current > 0 && dist(her.transform, e.transform) < neighbourly.backedM)
      ? neighbourly.backing
      : 0;
  return e.health.current > 0.55 * e.health.max && courage >= 0.48 - bold / 2 && courage + company * 0.55 + temper * 0.2 > 0.97 - bold;
}

/** Goes along when somebody bold calls: less nerve of one's own, but fond of company. */
export function follows(w: SimWorld, e: EntitySnapshot) {
  const { courage, company } = characterOf(e);
  return willing(w, e) || (e.health.current > 0.55 * e.health.max && courage > 0.36 && company > 0.42);
}

export const deed = (intent: string) => intent === 'help' || intent === 'attack together' || intent === 'fetch' || intent === 'cheer';

function turnTo(e: EntitySnapshot, to: { x: number; z: number }) {
  e.transform.yaw = -dAtan2(to.z - e.transform.z, to.x - e.transform.x);
}
function call(w: SimWorld, e: EntitySnapshot) {
  const { x, z } = e.transform;
  w.events.emit({ type: 'civilian.bark', tick: w.tick, id: e.id, text: 'Hey!', position: { x, z } });
}
/** It is over: now they run like the others. */
function done(w: SimWorld, e: EntitySnapshot, m: Mind, partner?: number) {
  const did = !!m.blows || m.intent === 'cheer' || partner !== undefined;
  const doneAt = did ? w.tick : w.tick - neighbourly.restTicks + neighbourly.triedTicks;
  e.mind = { intent: 'flee', target: m.target, partner, since: w.tick, doneAt, frozeAt: m.frozeAt, nextAttack: m.nextAttack, swingAt: m.swingAt };
  e.civilian!.until = Math.min(e.civilian!.until, w.tick);
  return false;
}
function stage(m: Mind, name: NonNullable<Mind['stage']>, tick: number) {
  m.stage = name;
  m.stageAt = tick;
}

/** To somebody who stands rooted, a pull at the arm, and away together. */
function fetchStep(w: SimWorld, e: EntitySnapshot, m: Mind) {
  const { tick } = w,
    other = w.entities.get(m.partner ?? 0),
    o = other?.mind;
  if (!other || !available(w, other) || o?.intent !== 'freeze' || o.partner !== e.id || tick - m.since > neighbourly.fetchTicks) return done(w, e, m);
  if (!m.stage) {
    stage(m, 'go', tick);
    call(w, e);
  }
  if (m.stage === 'go') {
    if (dist(e.transform, other.transform) > 1.05) {
      w.followers.move(e, other.transform, e.civilian!.panic!.fleeSpeed, e.civilian!, 0.9);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      return true;
    }
    stage(m, 'look', tick);
  }
  turnTo(e, other.transform);
  turnTo(other, e.transform);
  if (tick - m.stageAt! < neighbourly.pullTicks) return true;
  done(w, other, o, e.id);
  return done(w, e, m, other.id);
}

function strike(w: SimWorld, e: EntitySnapshot, target: EntitySnapshot, m: Mind, d: number) {
  const p = e.transform,
    q = target.transform,
    hit = attackOf(e).hit;
  if (m.strikeTarget !== target.id || d > hit.range) {
    // Into the air: the next one follows as soon as it is near.
    delete m.strikeAt;
    m.nextAttack = w.tick + 6;
    return;
  }
  if (w.tick <= m.strikeAt! + neighbourly.heldTicks)
    w.systems.combat!.damage.apply({
      attackId: 0,
      actionId: hit.id,
      sourceId: e.id,
      targetId: target.id,
      origin: p,
      direction: { x: (q.x - p.x) / d, z: (q.z - p.z) / d },
      base: hit.damage,
      multiplier: 1,
      type: 'melee',
      knockback: Math.max(hit.knockback, neighbourly.push.knockback),
      stagger: Math.max(hit.stagger, neighbourly.push.stagger),
    });
  delete m.strikeAt;
  m.blows = (m.blows ?? 0) + 1;
  if (m.blows >= neighbourly.blows) stage(m, 'back', w.tick);
}
function attackOf(e: EntitySnapshot) {
  const prop = e.appearance?.handProp,
    weapon = meleeProp(prop) ? prop : undefined;
  return { weapon, hit: action(weapon ? 'weapon.' + weapon : 'weapon.fists') };
}

/** Whether the other one still stands by it: about to answer, at it, or just through with it. */
function together(w: SimWorld, m: Mind, other: EntitySnapshot | undefined) {
  const o = other?.mind;
  return !!other && available(w, other) && follows(w, other) && o?.target === m.target && (o.intent === 'attack together' || o.intent === 'help' || o.intent === 'cheer');
}

function approach(w: SimWorld, e: EntitySnapshot, target: EntitySnapshot, m: Mind, d: number, other?: EntitySnapshot) {
  const { weapon, hit } = attackOf(e),
    p = e.transform,
    q = target.transform,
    c = e.civilian!;
  const reach = hit.range * 0.92 + (comesFor(target, e) ? neighbourly.comingM : neighbourly.leadM);
  if (d > reach) {
    const side = other && d > reach + 0.4 ? (e.id < other.id ? 1 : -1) * 1.1 : 0,
      dx = (q.x - p.x) / d,
      dz = (q.z - p.z) / d;
    w.followers.move(e, { x: q.x - dz * side, z: q.z + dx * side }, c.panic!.fleeSpeed, c, 0.2);
    w.spatial.set(e.id, p.x, p.z);
  } else if (w.tick >= (m.nextAttack ?? 0)) {
    m.swingAt = w.tick;
    beginSwing(w, e, target, m, Math.max(hit.windup, neighbourly.windup), Math.max(hit.cooldown, neighbourly.cooldown), weapon);
  }
}

const comesFor = (target: EntitySnapshot, e: EntitySnapshot) => target.infected!.state !== 'bite' && target.infected!.human?.targetId === e.id;
/** Into the blow, without slowing down in front of the foe. */
function stepIn(w: SimWorld, e: EntitySnapshot, q: { x: number; z: number }, d: number) {
  const p = e.transform,
    step = e.civilian!.panic!.fleeSpeed / 60 / d;
  npcStep(w, e, (q.x - p.x) * step, (q.z - p.z) * step);
  w.spatial.set(e.id, p.x, p.z);
}

function fightStep(w: SimWorld, e: EntitySnapshot, m: Mind): boolean {
  const { tick } = w,
    target = w.entities.get(m.target),
    p = e.transform;
  if (!target?.infected || !ordinaryZombie(target)) return done(w, e, m);
  if (!isLiveInfected(target)) {
    // She was faster: they were on their way, and cheer her.
    const hers = m.stage === 'go' && helpNear(w, e) && dist(w.entities.get(1)!.transform, p) < neighbourly.backedM;
    if (!m.blows && !hers) return done(w, e, m);
    Object.assign(m, { intent: 'cheer', since: tick, stage: undefined, strikeAt: undefined });
    return true;
  }
  const pair = m.intent === 'attack together',
    other = pair ? w.entities.get(m.partner ?? 0) : undefined,
    d = dist(p, target.transform) || 0.001;
  if (e.health.current <= e.health.max * (pair ? 0.55 : 0.4)) return done(w, e, m);
  if (pair && !together(w, m, other)) {
    // Called, and nobody has answered yet.
    if (!m.stage && other && available(w, other) && follows(w, other) && tick - m.since < neighbourly.answerTicks) {
      if (tick === m.since) call(w, e);
      turnTo(e, other.transform);
      return true;
    }
    // The one at his side is caught: he does not leave him.
    if (other?.civilian?.state === 'grabbed' && other.civilian.attacker === target.id) m.intent = 'help';
    else if (!m.blows || m.stage !== 'back') return done(w, e, m);
  }
  if (!m.stage) {
    stage(m, 'look', tick);
    if (!pair) call(w, e);
  }
  if (m.stage === 'look') {
    const saves = target.infected.state === 'bite';
    const nearest = other ? Math.min(d, dist(other.transform, target.transform)) : d;
    if (nearest > neighbourly.lookM && !saves && tick - m.stageAt! < neighbourly.lookTicks) {
      turnTo(e, other && tick - m.stageAt! < neighbourly.lookTicks / 2 ? other.transform : target.transform);
      return true;
    }
    stage(m, 'go', tick);
  }
  turnTo(e, target.transform);
  if (m.stage === 'back') {
    if (tick - m.stageAt! >= neighbourly.backTicks) return done(w, e, m, m.partner);
    const { x, z } = target.transform;
    npcStep(w, e, ((p.x - x) / d) * 0.03, ((p.z - z) / d) * 0.03);
    w.spatial.set(e.id, p.x, p.z);
    turnTo(e, target.transform);
    return true;
  }
  if (tick - m.stageAt! > neighbourly.goTicks || d > neighbourly.seeM + 2) return done(w, e, m);
  if (m.strikeAt) {
    const { range } = attackOf(e).hit;
    if (tick >= m.strikeAt && (d <= range || tick >= m.strikeAt + neighbourly.heldTicks)) strike(w, e, target, m, d);
    else if (d > range * 0.8 && !comesFor(target, e)) stepIn(w, e, target.transform, d);
    return true;
  }
  approach(w, e, target, m, d, other);
  return true;
}

/** One tick of a deed; false when it is over and the ordinary flight takes over. */
export function neighbourStep(w: SimWorld, e: EntitySnapshot, m: Mind): boolean {
  if (m.intent === 'fetch') return fetchStep(w, e, m);
  if (m.intent !== 'cheer') return fightStep(w, e, m);
  const other = w.entities.get(m.partner ?? 0);
  if (!m.blows) turnTo(e, w.entities.get(1)!.transform);
  else if (other) turnTo(e, other.transform);
  return w.tick - m.since < neighbourly.cheerTicks || done(w, e, m, m.partner);
}
