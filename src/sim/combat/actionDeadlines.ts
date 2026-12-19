/**
 * Read-only action deadlines for presenters (motion-studio concept section 6, request 2): every actor's committed
 * action clock in sim ticks (60 Hz). Pure reads of existing sim state; nothing here changes a timing, reach or damage.
 * All values are absolute sim ticks unless named otherwise; absent fields mean "not running".
 */
import { actionTicks } from '../../data/actions/schema';
import { catalog } from '../../data/actions/catalog';
import { ticksCeil } from '../../core/maths';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

export interface ActionClock {
  actionId: string;
  attackId?: number;
  side?: 'LEFT' | 'RIGHT';
  combo?: number;
  started: number;
  /** First active tick (contact / discharge / release). */
  activeAt: number;
  /** First recovery tick. */
  recoveryAt?: number;
  /** Exclusive end. */
  endsAt?: number;
  /** Shotgun pump: the tick the next shell racks (activeAt + the authored pump delay). */
  pumpAt?: number;
}
export interface ThrowClock {
  attackId: number;
  actionId: string;
  /** Release tick and launch origin (m). */
  releaseAt: number;
  origin: { x: number; y: number; z: number };
  /** Throwables: planar landing point and its tick; rockets: their destination. */
  landing?: { x: number; y?: number; z: number };
  landsAt?: number;
  flightTicks?: number;
  /** Throwables: the tick it goes off (landed and fuse spent). */
  fuseAt?: number;
}
export interface ActionDeadlines {
  id: number;
  /** Courier / survivor / NPC swings and shots in progress. */
  actions: ActionClock[];
  /** Courier gun raise: preparing `actionId` until `until`. */
  raise?: { actionId: string; side: 'LEFT' | 'RIGHT'; until: number };
  /** Reloads in progress per side (courier), or the ally's reload end. */
  reloads: { side?: 'LEFT' | 'RIGHT'; actionId?: string; until: number }[];
  /** Ally swing/shot landing tick and its next attack tick. */
  ally?: { strikeAt?: number; nextAttack?: number; flinchUntil?: number };
  /** Infected windup (telegraph -> strike) and special move stages. */
  infected?: { attackId: number; special: string; windupEndsAt: number; activeUntil: number };
  special?: {
    move: string;
    attackId: number;
    stage: string;
    startTick: number;
    activeTick: number;
    recoveryUntil: number;
    cooldownExpiry: number;
    /** An infected throw in flight (prop, corpse, rock): launch tick, origin, heading, range (m) and speed (m/s). */
    projectile?: { objectId: number; started: number; x: number; z: number; dx: number; dz: number; range: number; speed: number; lob: boolean };
  };
  /** Projectiles of this actor in flight. */
  throws: ThrowClock[];
}

export function actionDeadlines(world: SimWorld, id: number): ActionDeadlines | undefined {
  const e = world.entities.get(id);
  if (!e) return undefined;
  const out: ActionDeadlines = { id, actions: [], reloads: [], throws: [] };
  const combat = world.systems.combat;
  if (id === 1 && combat) courier(world, out);
  const attack = e.survivor?.attack;
  if (attack && id !== 1) out.actions.push({ ...attack });
  ally(e, out);
  infected(e, out);
  for (const p of combat?.projectiles ?? [])
    if (p.attack.sourceId === id)
      out.throws.push({
        attackId: p.attack.id,
        actionId: p.attack.def.id,
        releaseAt: p.attack.activeAt,
        origin: { x: p.from.x, y: p.landing ? 0.7 : p.y, z: p.from.z },
        ...(p.landing ? { landing: { ...p.landing }, landsAt: p.attack.activeAt + p.flightTicks, flightTicks: p.flightTicks } : {}),
        ...(p.destination ? { landing: { ...p.destination } } : {}),
        ...(p.landing ? { fuseAt: p.attack.activeAt + Math.max(p.flightTicks, actionTicks(p.attack.def.fuse)) } : {}),
      });
  return out;
}

function courier(world: SimWorld, out: ActionDeadlines): void {
  const runner = world.systems.combat!.runner;
  for (const a of Object.values(runner.running)) {
    if (!a) continue;
    const pump = catalog[a.def.id]?.sound?.pumpAfterS;
    out.actions.push({
      actionId: a.def.id,
      attackId: a.id,
      side: a.side,
      combo: a.combo,
      started: a.started,
      activeAt: a.activeAt,
      recoveryAt: a.recoveryAt,
      endsAt: a.endsAt,
      ...(pump !== undefined ? { pumpAt: a.activeAt + ticksCeil(pump) } : {}),
    });
  }
  if (runner.gunReady.until >= world.tick) out.raise = { actionId: runner.gunReady.id, side: runner.gunReady.side, until: runner.gunReady.until };
  const weapons = world.entities.get(1)?.weapons;
  for (const side of ['LEFT', 'RIGHT'] as const) {
    const s = weapons?.[side],
      slot = s?.rack[s.index];
    if (slot?.reloadUntil) out.reloads.push({ side, actionId: slot.id, until: slot.reloadUntil });
  }
}
function ally(e: EntitySnapshot, out: ActionDeadlines): void {
  const a = e.civilian?.ally;
  if (!a) return;
  out.ally = { strikeAt: a.strikeAt, nextAttack: a.nextAttack, flinchUntil: a.flinchUntil };
  if (a.reloadUntil) out.reloads.push({ ...(a.actionId ? { actionId: a.actionId } : {}), until: a.reloadUntil });
}
function infected(e: EntitySnapshot, out: ActionDeadlines): void {
  const b = e.infected;
  if (!b) return;
  if (b.state === 'attack')
    out.infected = { attackId: b.attackId, special: b.special, windupEndsAt: b.until, activeUntil: b.activeUntil };
  const s = b.specialAttack;
  if (s)
    out.special = {
      move: String(s.move),
      attackId: s.attackId,
      stage: s.stage,
      startTick: s.startTick,
      activeTick: s.activeTick,
      recoveryUntil: s.recoveryUntil,
      cooldownExpiry: s.cooldownExpiry,
      ...(s.projectile
        ? {
            projectile: {
              objectId: s.projectile.objectId,
              started: s.projectile.started,
              x: s.projectile.x,
              z: s.projectile.z,
              dx: s.projectile.dx,
              dz: s.projectile.dz,
              range: s.projectile.range,
              speed: s.projectile.speed ?? 12,
              lob: !!s.projectile.lob,
            },
          }
        : {}),
    };
}
