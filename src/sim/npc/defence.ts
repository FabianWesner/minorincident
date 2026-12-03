import { defensiveCivilianStates } from '../../core/civilianStates';
import { dropPath } from '../steering/route';
import { civicAllies } from '../../data/allyRoster';
import { survivorFollow } from '../../data/survivorRoster';
import { leaveSeat } from './MorningRoutines';
import { storyProtected } from '../targeting/storyProtection';
import type { FollowerDefence } from '../level/level';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { combatHeightReachable } from '../targeting/height';
import { dHypot } from '../../core/deterministicMath';
import { npcStep } from '../locomotion/walk';

/** A defending survivor's run pace (m/s): the level's column pace, a limp when injured, else the survivors' run. */
export function defencePace(column: boolean, injured: boolean): number {
  return column ? survivorFollow.columnMs : injured ? survivorFollow.limpMs : survivorFollow.runMs;
}
const distance = (a: EntitySnapshot, b: EntitySnapshot) => dHypot(a.transform.x - b.transform.x, a.transform.z - b.transform.z);

/** Direct attacks and rescues interrupt routines and follower cover. The bite clock remains owned by the outbreak. */
export function alarmVictim(world: SimWorld, e: EntitySnapshot, source: EntitySnapshot): void {
  const c = e.civilian;
  if (!c?.adult || c.pet || c.enclosureAnimal || e.infection || e.health.current <= 0 || !defensiveCivilianStates.has(c.state)) return;
  Object.assign(c.threat, source.transform);
  c.dangerUntil = world.tick + 120;
  leaveSeat(e);
  if (!c.ally || !c.ally.engaged) {
    c.story = null;
    dropPath(c, 'path');
    c.goal = -1;
  }
  if (c.ally) {
    const fresh = !c.ally.engaged;
    c.ally.engaged = true;
    if (fresh || !c.ally.targetId) c.ally.targetId = source.id;
    if (fresh) c.ally.nextAttack = Math.min(c.ally.nextAttack, world.tick + 15);
  } else world.systems.npcs!.civilians.state(e, 'flee');
}

/** Self defence runs before level-specific formation/routine handlers, on every campaign level. */
export function defendHuman(world: SimWorld, e: EntitySnapshot): boolean {
  const c = e.civilian!;
  if (
    !c.adult ||
    c.pet ||
    c.enclosureAnimal ||
    e.hidden ||
    e.passengerOf !== undefined ||
    e.infection ||
    e.health.current <= 0 ||
    !defensiveCivilianStates.has(c.state) ||
    world.tick < c.knockedUntil
  )
    return false;
  const survivor = c.survivor?.mode === 'follow',
    a = c.ally;
  if (!survivor && !(world.tick < (c.dangerUntil ?? 0))) return false;
  let threat = nearestThreat(world, e, a);
  // An escort follower fights inside the shared escort combat state. A distant target alone must not take over its
  // movement: holding fire position there left it standing until 5 m behind, then chasing at the 3.8 m/s combat pace
  // while the formation counted it calm.
  const escort = world.rules.followers.escortCombat;
  if (threat && survivor && a && escort && !world.followers.inCombat(e)) threat = undefined;

  const record: FollowerDefence | undefined = world.hooks.followers?.defence?.(world, e);
  const column = !!record?.column;
  const injured = record?.injured ?? c.survivor?.injured ?? false;
  const group = record?.group ?? world.entities.get(1)!.transform;
  // A level whose plan owns this follower's travel (a subway column, an escape route) keeps it: generic panic flight
  // can carry a threatened follower beyond the courier's covering fire.
  if (survivor && record?.planned) {
    c.dangerUntil = 0;
    if (a && record.planned === 'disengage') {
      a.targetId = 0;
      a.strikeAt = 0;
      a.step = undefined;
      a.run = null;
      a.engaged = false;
    }
    return world.followers.follow(e);
  }
  if (a && threat) {
    a.engaged = true;
    if (survivor) {
      // A carried guard's old station post must not leash it underground forever.
      a.post = null;
      a.hold = true;
      delete a.follow;
      a.run = dHypot(e.transform.x - group.x, e.transform.z - group.z) > 5 ? { x: group.x, z: group.z } : null;
      if (column && a.run) a.step = undefined;
      a.runSpeed = defencePace(column, injured);
    }
    return world.followers.step('ally', e, { sees: (from, to) => world.systems.infected!.nav.visible(from, to, 0) });
  }
  if (survivor && a) {
    a.targetId = 0;
    a.strikeAt = 0;
    a.step = undefined;
    a.run = null;
    if (c.story?.clip === 'shoot' || c.story?.clip === 'swing') c.story = null;
  }
  if (threat) {
    Object.assign(c.threat, threat.transform);
    c.dangerUntil = world.tick + 120;
  }
  // An escort follower stops fleeing once the shared escort combat state
  // ends (attacker dead or gone): the formation then regroups behind her.
  else if (survivor && escort && !world.followers.inCombat(e)) c.dangerUntil = 0;
  if (!(world.tick < (c.dangerUntil ?? 0))) return false;
  c.story = null;
  if (c.survivor) c.survivor.cover = false;
  if (c.state !== 'flee') world.systems.npcs!.civilians.state(e, 'flee');
  const p = e.transform,
    player = group;
  let dx = p.x - c.threat.x,
    dz = p.z - c.threat.z;
  const d = dHypot(dx, dz);
  if (d < 0.01) {
    dx = player.x - p.x || 1;
    dz = player.z - p.z;
  }
  const length = dHypot(dx, dz) || 1,
    awayX = dx / length,
    awayZ = dz / length;
  const toPlayerX = player.x - p.x,
    toPlayerZ = player.z - p.z,
    toPlayer = dHypot(toPlayerX, toPlayerZ) || 1;
  // Add a safe component toward the protector without ever running toward the attacker.
  const toward = (toPlayerX * awayX + toPlayerZ * awayZ) / toPlayer;
  const back = Math.min(0, toward);
  const x = awayX + toPlayerX / toPlayer - back * awayX,
    z = awayZ + toPlayerZ / toPlayer - back * awayZ,
    n = dHypot(x, z);
  // An injured straggler the story protects cannot be bitten, so fleeing from its biters only pinned it against a wall
  // for good while the group held. It limps to its protector instead (the group, or the courier once collected).
  const shielded = !!record?.straggler && storyProtected(world, e) && toPlayer > 1;
  const goal = shielded
    ? { x: p.x + (toPlayerX / toPlayer) * 4, z: p.z + (toPlayerZ / toPlayer) * 4 }
    : { x: p.x + (x / n) * 4, z: p.z + (z / n) * 4 };
  const speed = injured && !column ? survivorFollow.limpMs : (c.panic?.fleeSpeed ?? survivorFollow.runMs);
  const stepX = shielded ? toPlayerX / toPlayer : awayX,
    stepZ = shielded ? toPlayerZ / toPlayer : awayZ;
  const fled = world.followers.run(e, { mode: 'scripted', slot: { ...goal, reachM: 0.1 }, pace: { baseMs: speed } });
  if (fled === 'no-route') npcStep(world, e, (stepX * speed) / 60, (stepZ * speed) / 60);
  world.spatial.set(e.id, p.x, p.z);
  return true;
}

/** The nearest visible, reachable live infected within the defender's weapon range (staggered ones only for armed allies). */
function nearestThreat(world: SimWorld, e: EntitySnapshot, a: NonNullable<EntitySnapshot['civilian']>['ally']): EntitySnapshot | undefined {
  const range =
    a?.gun?.rangeM ??
    a?.melee?.reachM ??
    (a ? (a.role === 'firefighter' || a.role === 'civilian' ? civicAllies.firefighter.reachM : civicAllies.officer.rangeM + 4) : 3);
  let threat: EntitySnapshot | undefined,
    best = range;
  for (const o of world.systems.infected!.active) {
    const d = distance(e, o);
    if (!a && (o.combat?.staggerUntil ?? 0) > world.tick) continue;
    if (
      o.health.current <= 0 ||
      o.hidden ||
      o.infected?.hidden ||
      o.infectionRise ||
      !combatHeightReachable(e, o) ||
      d > best ||
      !world.systems.infected!.nav.visible(e.transform, o.transform, 0)
    )
      continue;
    threat = o;
    best = d;
  }
  return threat;
}
