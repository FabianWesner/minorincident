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
import { armySoldier } from './population';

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
  war.mission.requestCheckpoint('key', war.snap(war.anchor('l4-armoury'), 0.35));
}

/** The army arms the siren once the key is taken and `armedS` have passed since the turn (or line one fell, or the army fell back). */
export function armSiren(war: LevelFourWar): void {
  const s = war.s,
    m = war.mission;
  if (!s.turnAt || m.state.states['siren-armed']) return;
  // PO 2026-12-17 "The situation gets worse": the radio says so during the free fight, before the siren is armed.
  if (!s.postAt && s.phase === 'war' && war.world.tick >= s.turnAt + ticks(l4.opening.worseS)) {
    s.postAt = war.world.tick;
    m.radio('L4.worse');
  }
  if (s.phase === 'war' && !s.director.lines[0].brokeAt && war.world.tick < s.turnAt + ticks(l4.opening.armedS)) return;
  m.setState('siren-armed', true);
  m.radio('L4.siren-armed');
  // The respawn point moves to the camp side of the siren control: dying on the run must not send her 30 m back through the horde.
  war.campCheckpoint(m.state.checkpoint && m.state.checkpoint !== 'arrival' ? m.state.checkpoint : 'turn', 0);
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
  s.squadAt = tick + ticks(l4.opening.squad.delayS);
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

/**
 * The siren control stays free of standing bodies (QA 2026-12-18: ~45 infected buried the ring, 40 s for 3 m): while it is armed and
 * unrung and the courier is near, every half second the idle infected inside `ringClearM` of it are sent walking (their own scripted walk, normal speed, no teleport) to just outside the ring. Bodies that
 * are biting, downed, emerging or Alphas stay, so a fight at the ring is still a fight.
 */
export function clearSirenRing(war: LevelFourWar): void {
  const s = war.s,
    w = war.world;
  if (s.sirenAt || !war.mission.state.states['siren-armed'] || w.tick % 30 !== 0) return;
  const O = l4.opening,
    ring = war.anchor('l4-siren'),
    p = w.entities.get(1)!.transform;
  if (dist(p, ring) > O.ringNearM) return;
  const ai = w.systems.infected!;
  for (const e of ai.active) {
    const b = e.infected;
    if (!b || e.hidden || e.corpse || e.emerging || e.health.current <= 0 || (b.recoverAt ?? -1) >= 0 || e.archetype === 'infected.alpha') continue;
    if (b.specialAttack || b.state === 'attack' || b.human?.mode === 'bite' || e.combat?.attacking) continue;
    const d = dist(e.transform, ring);
    if (d >= O.ringClearM) continue;
    const r = e.combat?.radius ?? 0.45,
      k = d > 0.1 ? 1 / d : 0,
      away = phaseOf(keyed(e), 360) / 360 * Math.PI * 2;
    const dx = k ? (e.transform.x - ring.x) * k : dCos(away),
      dz = k ? (e.transform.z - ring.z) * k : dSin(away);
    // Already walking off to a point outside the ring: leave it alone.
    if (b.scripted && dist(b.scripted, ring) >= O.ringClearM) continue;
    for (let n = 0; n < 12; n++) {
      const a = ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 6,
        c = dCos(a),
        sn = dSin(a);
      let to: { x: number; z: number } | null = null;
      for (let m = O.ringClearM + 0.8; m <= O.ringClearM + 3.4; m += 0.8) {
        const t = { x: ring.x + (dx * c - dz * sn) * m, z: ring.z + (dx * sn + dz * c) * m };
        if (ai.nav.clear(t.x, t.z, r) && w.solids.clear({ ...t, y: e.transform.y }, r, e.id)) {
          to = t;
          break;
        }
      }
      if (to) {
        b.scripted = to;
        break;
      }
    }
  }
}

/** Runs the lure on its cadence and once more when it ends (the release). */
export function updateSiren(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick;
  if (!s.sirenUntil) return;
  if (tick > s.sirenUntil + ticks(1)) return;
  if (tick % ticks(l4.opening.lure.everyS) === 0 || tick === s.sirenUntil) sirenLure(war);
}

/**
 * Squad Bravo (PO 2026-12-17: the siren "ideally also calls new soldiers"): `delayS` after the siren four riflemen come in on foot from
 * the west end of Harbor Street and run (shooting on the move) to posts short of Kessler's cellar, where they hold and fight with the
 * shared ally AI. Radio and HUD announce the call and the report in position. Not part of the army's lines: the collapse director and
 * the retreat never move them.
 */
export function updateSquad(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick,
    Q = l4.opening.squad;
  if (!s.squadAt || tick < s.squadAt || s.phase === 'cellar' || s.phase === 'done') return;
  if (!s.squadIds) {
    const o = war.outbreak(),
      face = { x: Q.face[0], z: Q.face[1] };
    s.squadIds = Q.posts.map(([x, z], k) => {
      const at = war.snap({ x: Q.from[0] + (k % 2) * 1.1, z: Q.from[1] + (k - 1.5) * 1.1 }, 0.35),
        post = war.snap({ x, z }, 0.35),
        id = armySoldier(war, o, at, post, face);
      const a = war.world.entities.get(id)!.civilian!.ally!;
      a.engaged = true;
      a.run = { ...post };
      return id;
    });
    war.world.events.emit({ type: 'l4.squad', tick, phase: 'called', ids: [...s.squadIds] });
    war.mission.radio('L4.squad');
    return;
  }
  if (s.squadInAt) return;
  const live = s.squadIds.map(id => war.world.entities.get(id)).filter(e => war.human(e));
  // In position = each live man has finished his run to the post (the ally AI clears `run` on arrival).
  const placed = live.every(e => !e!.civilian!.ally!.run);
  if (!placed && tick < s.squadAt + ticks(Q.reportS)) return;
  s.squadInAt = tick;
  war.world.events.emit({ type: 'l4.squad', tick, phase: 'arrived', ids: live.map(e => e!.id) });
  war.mission.radio(live.length ? 'L4.squad-in' : 'L4.squad-lost');
}
