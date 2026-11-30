import type { SimWorld } from '../world/SimWorld';
import { l3 } from '../../data/l3';

/**
 * The one respawn path of every level (PO 2026-10-13: "After dying at the house where I got the baseball stick, I re-spawn at a totally
 * different place. Let's respawn at the last checkpoint as a general rule for all levels. Checkpoints for re-spawn.").
 * Death puts the courier exactly on the last reached checkpoint (the level start counts); we never search for another spot. Only the
 * threat around the anchor is made safe: infected inside `clearM` are pushed out to that radius, pursuers lose her for `delayS`,
 * and she is invulnerable for `graceS`.
 */
export const respawnRule = { snapM: 1.5, clearM: 9, pursueM: 30, delayS: 4, graceS: 2 } as const;
const TICKS = 60,
  ticks = (s: number) => Math.round(s * TICKS);
type Spot = { x: number; z: number };
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** The anchor itself when the player fits there, else the nearest clear spot within `snapM` (never farther). */
function snap(world: SimWorld, anchor: Spot): (Spot & { y: number }) | null {
  const player = world.entities.get(1)!;
  return world.solids.find({ ...anchor, y: player.survivor?.checkpoint.y ?? player.transform.y }, 0.35, 1, respawnRule.snapM);
}

/** Companion and escorts come back beside the courier (the companion has its own settle logic; escorts stand up and follow). */
function gatherAllies(world: SimWorld, at: Spot, escorts: boolean): void {
  world.npcs?.companion.respawnNear();
  if (!escorts) return;
  let n = 0;
  for (const e of world.entities.iterate()) {
    const c = e.escort;
    if (!c || e.passengerOf !== undefined || c.state === 'dead' || e.corpse) continue;
    const a = 2.4 * n++ + 1;
    world.solids.relocate(e, { x: at.x + Math.cos(a) * 1.6, z: at.z + Math.sin(a) * 1.6, y: e.transform.y }, 'checkpoint.ally', 1.5);
    c.path.length = 0;
    c.goal = -1;
    c.pathIndex = 0;
    if (e.motion) {
      e.motion.velocity.x = e.motion.velocity.z = 0;
      e.motion.speed = 0;
      e.motion.moving = false;
    }
  }
}

/** Clear the area around the anchor of infected and make pursuers lose the courier for a few seconds. */
export function clearThreat(world: SimWorld, at: Spot, mercy?: { clearM: number; pursueM: number; delayS: number }): void {
  const ai = world.infected,
    r = respawnRule,
    tick = world.tick;
  if (!ai) return;
  // Returning L3 crowds need time to stand without immediately reacquiring the just-respawned courier.
  const clearM = mercy?.clearM ?? r.clearM,
    pursueM = mercy?.pursueM ?? r.pursueM;
  const delay = ticks(world.scenario === 'L3' ? l3.mercy.respawnDelayS : (mercy?.delayS ?? r.delayS));
  for (const e of ai.active) {
    const d = dist(e.transform, at);
    // E32 Mega Alpha: never pushed or blinded here; its pursuit seam already restored it ≥ respawnGapM away.
    if (!e.infected || (e.health.current <= 0 && e.infected.recoverAt < 0) || e.corpse || e.infected.pursuit || d > pursueM) continue;
    // Downed infected that will recover are threats too: leaving their bodies inside the ring revived them beside the courier.
    const pushed = d < clearM;
    if (pushed) {
      if (world.missions?.l9 && e.attachedTo !== undefined) {
        const vehicle = world.entities.get(e.attachedTo)?.vehicle;
        if (vehicle) {
          vehicle.attached = vehicle.attached.filter(id => id !== e.id);
          if (vehicle.apcBoarders) delete vehicle.apcBoarders[e.id];
          delete e.attachedTo;
          e.transform.y = (world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.7;
        }
      }
      const k = d > 0.1 ? 1 / d : 0,
        dx = k ? (e.transform.x - at.x) * k : Math.cos(e.id),
        dz = k ? (e.transform.z - at.z) * k : Math.sin(e.id);
      // Keep the outward direction when possible; beside walls or parked vehicles that entire ray can be blocked.
      // Try neighboring bearings too so cover never leaves a live or recovering body inside the clear ring.
      let moved = false;
      for (let n = 0; n < 16 && !moved; n++) {
        const angle = ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 8,
          c = Math.cos(angle),
          s = Math.sin(angle);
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
    const brain = e.infected.l1;
    if (brain) {
      if (brain.mode === 'chase' && brain.targetId === 1) {
        brain.mode = 'wander';
        brain.targetId = 0;
        if (e.health.current > 0) e.infected.state = 'wander';
      }
      brain.ignoreId = 1;
      brain.ignoreUntil = tick + delay;
      // L4 alarm pressure ends with the death. L6's finite arrival assignment
      // survives the delay so a retry does not redirect the breach into the column.
      if (brain.focusId === 1 && world.scenario !== 'L6') {
        brain.focusId = 0;
        brain.focusUntil = 0;
      }
      // A pushed body (or one whose goal is the respawn spot) forgets its walk goal: it kept walking to the old goal straight back across
      // the anchor (gate 10-13: four infected within 2-7 m of the bat pickup 3 s after the respawn). Free wanderers take the anchor as
      // home, so their next goals lead away from it; leashed street groups keep their block.
      if (pushed || (brain.hasGoal && Math.hypot(brain.goalX - at.x, brain.goalZ - at.z) < clearM)) {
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
      // Levels without the L1 brain: drop the target and path, and hold attacks for the same delay.
      if (e.infected.targetId === 1 || e.infected.heardTargetId === 1) {
        e.infected.targetId = 0;
        e.infected.heardTargetId = 0;
        if (e.health.current > 0) e.infected.state = 'idle';
      }
      e.infected.path.length = 0;
      e.infected.goal = -1;
      e.infected.cooldown = Math.max(e.infected.cooldown, tick + delay);
    }
  }
}

/** Put the courier on the checkpoint anchor and make it safe. `anchor` is read before any level-specific restore touched the world. */
/** `worldKept`: the level keeps its world on death (L1), so escorts are brought back; elsewhere the checkpoint snapshot restored them in formation. */
export function respawnAtCheckpoint(world: SimWorld, anchor: Spot, worldKept = true): void {
  const player = world.entities.get(1)!;
  const checkpoint = world.missions?.state.checkpoint;
  const l10RetryMercy =
    world.scenario === 'L10' && ['l10-quarantine-gate', 'l10-convoy-7', 'cure-complex', 'cure-disperse-ready'].includes(checkpoint ?? '')
      ? { clearM: 150, pursueM: 160, delayS: 15 }
      : undefined;
  clearThreat(world, anchor, l10RetryMercy);
  // L10 death-retry survivors are re-admitted after this clear; they must respect the same ring and delay.
  world.l10Encounters?.holdCarried(
    anchor,
    l10RetryMercy?.pursueM ?? respawnRule.pursueM,
    ticks(l10RetryMercy?.delayS ?? respawnRule.delayS),
  );
  if (player.survivor) player.survivor.invulnerableUntil = world.tick + ticks(respawnRule.graceS);
  if (world.missions?.l9?.state.phase === 'driving' && world.vehicles?.active != null) {
    // The checkpoint restored the occupied APC. An on-foot admission at the
    // same anchor is inside its hull and would suppress all driving input.
    world.missions.l9.driving.safeBridgeStart(true);
    world.missions.l9.driving.poseHatch();
    world.physics.playerCollider!.setEnabled(false);
    return;
  }
  const at = snap(world, anchor);
  if (!at) {
    Object.assign(player.transform, anchor, { y: player.survivor?.checkpoint.y ?? player.transform.y });
    world.solids.admit(player, 'checkpoint.respawn', respawnRule.snapM);
    if (player.pendingAdmission) player.pendingAdmission.graceTicks = ticks(respawnRule.graceS);
    gatherAllies(world, anchor, worldKept);
    world.solids.reservePlayerStart();
    return;
  }
  Object.assign(player.transform, at);
  world.solids.relocate(player, at, 'checkpoint.respawn', 0, false);
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.previousPlayer = { ...player.transform };
  world.spatial.set(1, at.x, at.z);
  if (player.survivor) player.survivor.invulnerableUntil = world.tick + ticks(respawnRule.graceS);
  // E32 ready is an exact pre-assault snapshot; keep its captured defenders and cooldowns.
  gatherAllies(world, at, worldKept);
  world.solids.reservePlayerStart();
  world.solids.remember(player, 'checkpoint.respawn');
}

/** PO 2026-10-13 run-out after the final objective when action is still going on (see Mission.runOut). */
export const runOutRule = { seconds: 5, engagedM: 25, actionS: 2 } as const;
