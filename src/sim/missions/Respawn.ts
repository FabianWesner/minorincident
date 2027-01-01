import { detachApcBoarder } from '../vehicles/ApcContacts';
import type { SimWorld } from '../root/SimWorld';
import { dist, ticks } from '../../core/maths';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
import { goldenAngle } from '../../core/agent';
import { keyed } from '../world/AgentKeys';
import type { AnyMissionDef, MissionState } from './types';
import { dropPath } from '../steering/route';

/**
 * The one respawn path of every level (PO 2026-10-13: "After dying at the house where I got the baseball stick, I re-spawn at a totally
 * different place. Let's respawn at the last checkpoint as a general rule for all levels. Checkpoints for re-spawn.").
 * Death puts the courier exactly on the last reached checkpoint (the level start counts); we never search for another spot. Only the
 * threat around the anchor is made safe: infected inside `clearM` are pushed out to that radius, pursuers lose her for `delayS`,
 * and she is invulnerable for `graceS`.
 */
export const respawnRule = { snapM: 1.5, clearM: 9, pursueM: 30, delayS: 4, graceS: 2 } as const;
type Spot = { x: number; z: number };

/** A restored mission goes on. What the level opens with has been said: a retry does not tell it again. */
export function playOn(state: MissionState, def: AnyMissionDef, retry: boolean): void {
  state.phase = 'playing';
  state.cinematic = null;
  state.result = null;
  const line = retry ? state.subtitle : null;
  if (line && def.onStart.some(a => a.kind === 'radio' && a.id === line.id)) state.subtitle = null;
}

/** The anchor itself when the player fits there, else the nearest clear spot within `snapM` (never farther). */
function snap(world: SimWorld, anchor: Spot): (Spot & { y: number }) | null {
  const player = world.entities.get(1)!;
  return world.solids.find({ ...anchor, y: player.survivor?.checkpoint.y ?? player.transform.y }, 0.35, 1, respawnRule.snapM);
}

/** Companion and escorts come back beside the courier (the companion has its own settle logic; escorts stand up and follow). */
function gatherAllies(world: SimWorld, at: Spot, escorts: boolean): void {
  world.systems.npcs?.companion.respawnNear();
  if (!escorts) return;
  let n = 0;
  for (const e of world.entities.iterate()) {
    const c = e.escort;
    if (!c || e.passengerOf !== undefined || c.state === 'dead' || e.corpse) continue;
    const a = 2.4 * n++ + 1;
    world.solids.relocate(e, { x: at.x + dCos(a) * 1.6, z: at.z + dSin(a) * 1.6, y: e.transform.y }, 'checkpoint.ally', 1.5);
    dropPath(c);
    if (e.motion) {
      e.motion.velocity.x = e.motion.velocity.z = 0;
      e.motion.speed = 0;
      e.motion.moving = false;
    }
  }
}

/** Clear the area around the anchor of infected and make pursuers lose the courier for a few seconds. */
export function clearThreat(world: SimWorld, at: Spot, mercy?: { clearM: number; pursueM: number; delayS: number }): void {
  const ai = world.systems.infected,
    r = respawnRule,
    tick = world.tick;
  if (!ai) return;
  // Returning crowds need time to stand without immediately reacquiring the just-respawned courier.
  const clearM = mercy?.clearM ?? r.clearM,
    pursueM = mercy?.pursueM ?? r.pursueM;
  const delay = ticks(world.rules.respawn.threatDelayS ?? mercy?.delayS ?? r.delayS);
  for (const e of ai.active) {
    const d = dist(e.transform, at);
    // E32 Mega Alpha: never pushed or blinded here; its pursuit seam already restored it ≥ respawnGapM away.
    if (!e.infected || (e.health.current <= 0 && e.infected.recoverAt < 0) || e.corpse || ai.respawnThreatHeld(e.id) || d > pursueM) continue;
    // Downed infected that will recover are threats too: leaving their bodies inside the ring revived them beside the courier.
    const pushed = d < clearM;
    if (pushed) {
      detachApcBoarder(world, e);
      const k = d > 0.1 ? 1 / d : 0,
        away = goldenAngle(keyed(e)),
        dx = k ? (e.transform.x - at.x) * k : dCos(away),
        dz = k ? (e.transform.z - at.z) * k : dSin(away);
      // Keep the outward direction when possible; beside walls or parked vehicles that entire ray can be blocked.
      // Try neighboring bearings too so cover never leaves a live or recovering body inside the clear ring.
      let moved = false;
      for (let n = 0; n < 16 && !moved; n++) {
        const angle = ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 8,
          c = dCos(angle),
          s = dSin(angle);
        for (let m = clearM; m <= clearM + 6; m += 1) {
          const to = { x: at.x + (dx * c - dz * s) * m, z: at.z + (dx * s + dz * c) * m };
          if (
            !ai.nav.clear(to.x, to.z, e.combat?.radius ?? 0.45) ||
            !world.solids.clear({ ...to, y: e.transform.y }, e.combat?.radius ?? 0.45, e.id)
          )
            continue;
          Object.assign(e.transform, to);
          world.solids.remember(e, 'checkpoint.threat.clear');
          world.spatial.set(e.id, to.x, to.z);
          if (e.locomotion) e.locomotion.vx = e.locomotion.vz = 0;
          moved = true;
          break;
        }
      }
    }
    if (e.combat) e.combat.attacking = false;
    if (e.infected.pressureTarget?.id === 1) delete e.infected.pressureTarget;
    const brain = e.infected.human;
    if (brain) {
      if ((brain.mode === 'chase' || (brain.mode === 'attack' && brain.attackReturnMode === 'chase')) && brain.targetId === 1) {
        brain.mode = 'wander';
        delete brain.attackReturnMode;
        brain.targetId = 0;
        if (e.health.current > 0) e.infected.state = 'wander';
      }
      brain.ignoreId = 1;
      brain.ignoreUntil = tick + delay;
      // Alarm pressure ends with the death; the shared focus policy decides whether the directed arrival survives.
      if (brain.focusId === 1) {
        const focus = { id: brain.focusId, ...(Object.hasOwn(brain, 'focusUntil') ? { until: brain.focusUntil } : {}) };
        brain.focusId = 0;
        brain.focusUntil = 0;
        world.systems.infected?.restoreReleasedFocus(e.id, focus);
      }
      // A pushed body (or one whose goal is the respawn spot) forgets its walk goal: it kept walking to the old goal straight back across
      // the anchor (gate 10-13: four infected within 2-7 m of the bat pickup 3 s after the respawn). Free wanderers take the anchor as
      // home, so their next goals lead away from it; leashed street groups keep their block.
      if (pushed || (brain.hasGoal && dHypot(brain.goalX - at.x, brain.goalZ - at.z) < clearM)) {
        brain.hasGoal = false;
        if (brain.mode === 'attracted' || brain.mode === 'search') {
          brain.mode = 'wander';
          if (e.health.current > 0) e.infected.state = 'wander';
        }
        if (!brain.leashM) {
          brain.homeX = at.x;
          brain.homeZ = at.z;
        }
      }
      // Nearby pursuers stand and look while they lose her. Bodies just outside
      // the cleared ring can otherwise chase another human straight through it,
      // and forecourt diversion can replace the four-second respawn delay.
      brain.pauseUntil = Math.max(brain.pauseUntil, tick + delay);
      brain.looking = true;
    } else {
      // Levels without the brain: drop the target and path, and hold attacks for the same delay.
      if (e.infected.targetId === 1 || e.infected.heardTargetId === 1) {
        e.infected.targetId = 0;
        e.infected.heardTargetId = 0;
        if (e.health.current > 0) e.infected.state = 'idle';
      }
      dropPath(e.infected, 'path');
      e.infected.goal = -1;
      e.infected.cooldown = Math.max(e.infected.cooldown, tick + delay);
    }
  }
}

/** The live respawn ring (cleared radius and pursuit delay of the last respawn), or null once its delay has ended. */
export function respawnHold(world: SimWorld): NonNullable<SimWorld['respawnRing']> | null {
  return world.respawnRing && world.tick < world.respawnRing.until ? world.respawnRing : null;
}

/** Put the courier on the checkpoint anchor and make it safe. `anchor` is read before any level-specific restore touched the world. */
/** `worldKept`: the level keeps its world on death, so escorts are brought back; elsewhere the checkpoint snapshot restored them in formation. */
export function respawnAtCheckpoint(world: SimWorld, anchor: Spot, worldKept = true): void {
  const player = world.entities.get(1)!;
  const mercyRule = world.rules.respawn.mercy[world.systems.missions?.state.checkpoint ?? ''];
  const retryMercy = mercyRule ? { clearM: mercyRule.clearM, pursueM: mercyRule.pursueM, delayS: mercyRule.delayS } : undefined,
    graceS = mercyRule?.graceS ?? respawnRule.graceS;
  clearThreat(world, anchor, retryMercy);
  // Admission owners can read the same live ring and delay that protect this respawn.
  world.respawnRing = {
    x: anchor.x,
    z: anchor.z,
    radius: retryMercy?.pursueM ?? respawnRule.pursueM,
    until: world.tick + ticks(world.rules.respawn.threatDelayS ?? retryMercy?.delayS ?? respawnRule.delayS),
  };
  if (player.survivor) player.survivor.invulnerableUntil = world.tick + ticks(graceS);
  if (world.systems.player?.prepareRespawn(world.tick)) return;
  const at = snap(world, anchor);
  if (!at) {
    Object.assign(player.transform, anchor, { y: player.survivor?.checkpoint.y ?? player.transform.y });
    world.solids.admit(player, 'checkpoint.respawn', respawnRule.snapM);
    if (player.pendingAdmission) player.pendingAdmission.graceTicks = ticks(graceS);
    gatherAllies(world, anchor, worldKept);
    world.solids.reservePlayerStart();
    return;
  }
  Object.assign(player.transform, at);
  world.solids.relocate(player, at, 'checkpoint.respawn', 0, false);
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  if (player.survivor) player.survivor.invulnerableUntil = world.tick + ticks(graceS);
  // E32 ready is an exact pre-assault snapshot; keep its captured defenders and cooldowns.
  gatherAllies(world, at, worldKept);
  world.solids.reservePlayerStart();
  world.solids.remember(player, 'checkpoint.respawn');
}

/** PO 2026-10-13 run-out after the final objective when action is still going on (see Mission.runOut). */
export const runOutRule = { seconds: 5, engagedM: 25, actionS: 2 } as const;
