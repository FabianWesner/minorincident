/**
 * L3 squad: bitten, turned and lost squad members, the squad's update and its gunshots. Functions of the
 * LevelThreeCollapse controller.
 */
import { l3 } from '../data';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import { emitGunfire } from '../../../sim/missions/kit/props';
import { gunfireEventBase } from '../ids';
import type { LevelThreeCollapse } from '../LevelThreeCollapse';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { pullbackSlot } from './finale';

/** A living squad officer who can carry the sergeant's in-person lines, or undefined when the whole squad has fallen. */
export function livingSquadSpeaker(world: SimWorld): number | undefined {
  const s = world.systems.missions?.state.l3;
  if (!s) return undefined;
  for (const id of s.squadIds) {
    const e = world.entities.get(id);
    if (e?.civilian && e.health.current > 0 && !e.infection && !e.infected && e.civilian.state !== 'finished') return id;
  }
  return undefined;
}

/** Bites on squad members are losses (they turn or die); a turned station officer counts for the fallback rule. */
export function bitten(controller: LevelThreeCollapse, id: number): void {
  const s = controller.mission.state.l3;
  if (!s) return;
  if (s.squad.some(m => m.id === id)) lose(controller, id, 'bite');
}

export function turned(controller: LevelThreeCollapse, id: number): void {
  const s = controller.mission.state.l3;
  if (!s || !s.officerIds.includes(id) || s.turnedOfficers.includes(id)) return;
  s.turnedOfficers.push(id);
}

export function lose(controller: LevelThreeCollapse, id: number, cause: 'bite' | 'kill' | 'separated'): void {
  const s = controller.s;
  if (!s.squad.some(m => m.id === id)) return;
  s.squad = s.squad.filter(m => m.id !== id);
  controller.world.systems.infected?.contactDamage.delete(id);
  s.lost.push({ id, cause, tick: controller.world.tick });
  const a = controller.world.entities.get(id)?.civilian?.ally;
  // A bitten or killed officer is already a loss, even before the turn.
  // Leaving follow attached kept him in the live escort and pace census.
  if (a) delete a.follow;
  // A separated officer holds where he is and keeps fighting (no scripted removal, no teleport).
  if (a && cause === 'separated') {
    a.hold = true;
    a.post = { x: controller.world.entities.get(id)!.transform.x, z: controller.world.entities.get(id)!.transform.z };
  }
  controller.world.events.emit({ type: 'l3.squad-lost', tick: controller.world.tick, id, cause });
  if (!s.squad.length) controller.mission.radio('L3.alone');
}

export function squadUpdate(controller: LevelThreeCollapse): void {
  const { world } = controller.mission,
    s = controller.s,
    player = world.entities.get(1)!;
  for (const m of [...s.squad]) {
    const e = world.entities.get(m.id);
    if (!e || e.health.current <= 0 || !e.civilian || e.civilian.state === 'finished') {
      lose(controller, m.id, 'kill');
      continue;
    }
    if (e.infection) continue;
    const a = e.civilian.ally;
    if (!a?.follow) continue;
    if (a.gun) a.gun.hitNear = s.segment < 1 ? l3.officers.squad.s1HitNear : l3.officers.squad.gun.hitNear;
    // The courier moving on is a regroup order. Do not strand a living officer at his last fight.
    if (player.transform.x > l3.finale.passX && e.transform.x < l3.map.zoneX + 1) {
      a.engaged = false;
      // Closure waits for this officer to be inside. Keep regrouping into the compound afterwards too:
      // sending him west of the closed arm reopens it on the next tick and cancels the rendezvous.
      a.run = pullbackSlot(controller, e, a.follow.slot);
      continue;
    }
    const far = dist(e.transform, player.transform) > a.follow.maxM;
    a.engaged = !far;
    // The ally brain owns target/shot cancellation: nearby self-defence still runs while regrouping.
    m.farSince = far && dist(e.transform, player.transform) > l3.officers.squad.separatedM ? m.farSince || world.tick : 0;
    if (m.farSince && world.tick - m.farSince >= ticks(l3.officers.squad.separatedS)) lose(controller, m.id, 'separated');
  }
}

/** Section 5.3: a shot pulls every non-chasing infected within 20 m to the shot position (never to the shooter's live position). */
export function gunshot(controller: LevelThreeCollapse, sourceId: number, at: Point): void {
  const s = controller.mission.state.l3,
    world = controller.world;
  if (!s || !world.systems.infected) return;
  const fired = emitGunfire(world, s.lastShot, sourceId, at, {
    idBase: gunfireEventBase,
    radius: l3.gunfire.radiusM,
    minGapS: l3.gunfire.minGapS,
    holdS: l3.gunfire.holdS,
  });
  if (!fired) return;
  world.events.emit({ type: 'l3.gunfire', tick: world.tick, sourceId, position: { x: at.x, z: at.z } });
  controller.spill(at);
}
