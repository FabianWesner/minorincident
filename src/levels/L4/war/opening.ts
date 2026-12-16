/**
 * L4 opening flow (PO 2026-12-16): no wall, no hold. After the machine gun the courier runs three legs through the horde: the cellar
 * key at the armoury truck, the town-hall siren, then the escape street to Kessler's cellar. The siren pulls part of the horde to the
 * town hall for a while (a way across the plaza opens); the infected at her heels keep chasing. Functions of the LevelFourWar controller.
 */
import { l4 } from '../data';
import { spawnSetPiece } from '../../../sim/missions/kit/setPiece';
import { dist, ticks } from '../../../core/maths';
import { dCos, dSin } from '../../../core/deterministicMath';
import { phaseOf } from '../../../core/agent';
import { keyed } from '../../../sim/world/AgentKeys';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import type { LevelFourWar } from '../LevelFourWar';
import { setSirenLured, sirenLured } from '../actorState';

/** The armoury truck (the cellar key) and the siren mast on the town-hall steps: solid set pieces placed while loading. */
export function spawnOpening(war: LevelFourWar): void {
  const s = war.s,
    o = l4.opening;
  if (!s.armouryId) s.armouryId = spawnSetPiece(war.world, o.truck.asset, o.truck).id;
  if (!s.sirenMastId) s.sirenMastId = spawnSetPiece(war.world, o.sirenMast.asset, o.sirenMast).id;
}

/** Waypoint 1: the cellar key is taken. The respawn point moves to the truck; the radio points at the siren. */
export function takeKey(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick;
  if (s.keyAt) return;
  s.keyAt = tick;
  war.world.events.emit({ type: 'l4.key', tick });
  war.mission.radio('L4.key');
  if (s.phase === 'war') war.mission.requestCheckpoint('key', war.snap(war.anchor('l4-armoury'), 0.35));
}

/** The army arms the siren once the key is taken and `armedS` have passed since the turn (or line one fell, or the army fell back). */
export function armSiren(war: LevelFourWar): void {
  const s = war.s,
    m = war.mission;
  if (!s.keyAt || m.state.states['siren-armed']) return;
  if (s.phase === 'war' && !s.director.lines[0].brokeAt && war.world.tick < s.turnAt + ticks(l4.opening.armedS)) return;
  m.setState('siren-armed', true);
  m.radio('L4.siren-armed');
}

/** Waypoint 2: the siren sounds. It starts the lure and, if the army still holds, calls "Fall back!". */
export function soundSiren(war: LevelFourWar, fallBack: () => void): void {
  const s = war.s,
    tick = war.world.tick;
  if (s.sirenAt) return;
  s.sirenAt = tick;
  s.sirenUntil = tick + ticks(l4.opening.lure.lureS);
  const lured = sirenLure(war);
  war.world.events.emit({ type: 'l4.siren', tick, at: sirenPoint(war), lured });
  war.mission.radio('L4.siren');
  if (s.phase === 'war') fallBack();
}

/** Where the lure pulls: the siren horns on the town hall. */
function sirenPoint(war: LevelFourWar): Point {
  const a = war.anchor('l4-siren-horn');
  return { x: a.x, z: a.z };
}

/** Is this infected one the siren may take (a deterministic `share` of the horde, by id)? */
function lurable(war: LevelFourWar, e: EntitySnapshot): boolean {
  return phaseOf(keyed(e), 1000) < l4.opening.lure.share * 1000;
}

/**
 * The lure, every `everyS` while it runs: the share of the horde beyond `nearM` of the courier and within `radiusM` of the siren runs to
 * it (a spread spot round the steps) and ignores her; a lured body that comes within `nearM` of her is released to ordinary combat.
 * When it ends every lured body is released (sight and hearing take over). Returns the number running to the siren.
 */
export function sirenLure(war: LevelFourWar): number {
  const s = war.s,
    tick = war.world.tick,
    L = l4.opening.lure,
    player = war.world.entities.get(1)!.transform,
    siren = sirenPoint(war),
    active = !!s.sirenUntil && tick < s.sirenUntil;
  let lured = 0;
  for (const e of war.infected.active) {
    const b = e.infected!;
    const release = () => {
      if (!sirenLured(e)) return;
      setSirenLured(e, false);
      delete b.scripted;
      if (b.human) b.human.ignoreUntil = 0;
    };
    if (!active || e.health.current <= 0 || e.hidden || dist(e.transform, player) <= L.nearM) {
      release();
      continue;
    }
    if (sirenLured(e)) {
      lured++;
      continue;
    }
    if (
      e.emerging ||
      e.archetype === 'infected.alpha' ||
      b.specialAttack ||
      b.state === 'attack' ||
      b.human?.mode === 'bite' ||
      (b.recoverAt ?? -1) >= 0 ||
      dist(e.transform, siren) > L.radiusM ||
      !lurable(war, e)
    )
      continue;
    const k = keyed(e),
      a = (phaseOf(k, 360) / 360) * Math.PI,
      r = 1 + (phaseOf(k, 97) / 97) * L.spreadM;
    b.scripted = war.snap({ x: siren.x + dCos(a) * r, z: siren.z + dSin(a) * r }, 0.45);
    if (b.human) {
      b.human.ignoreId = 1;
      b.human.ignoreUntil = s.sirenUntil!;
      if (b.human.mode === 'chase' && b.human.targetId === 1) b.human.targetId = 0;
    }
    setSirenLured(e, true);
    lured++;
  }
  return lured;
}

/** Runs the lure on its cadence and once more when it ends (the release). */
export function updateSiren(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick;
  if (!s.sirenUntil) return;
  if (tick > s.sirenUntil + ticks(1)) return;
  if (tick % ticks(l4.opening.lure.everyS) === 0 || tick === s.sirenUntil) sirenLure(war);
}
