/**
 * Resolved hits and body damage (motion-studio concept sections 6, 8, 9). Damage calls `contact` once a hit has dealt
 * its health (zone, wounds, cuts) and `resolve` after the reaction and kill bookkeeping, which emits the read-only
 * `combat.resolved` record and one `body.severed` per loose part. Loose parts are persistent plain records (owner,
 * part, transform and velocity at the cut) kept for the whole level and captured by the `bodies` checkpoint seam.
 * Presentation reads; it never writes back.
 */
import { lodgingActions, maxLooseParts, type BodyPart } from '../../data/bodyDamage';
import { dCos, dSin } from '../../core/deterministicMath';
import type { SnapshotSeam } from '../level/level';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { DamageEvent } from './Damage';
import { bodyOf, cut, crawling, wound, type WoundType } from './bodyState';
import { hitZone, type ZoneResult } from './hitZone';
import { severClass, severFor } from './severRules';

/** A cut-off part. Units: metres, metres per second, radians, sim ticks (60 Hz). */
export interface LoosePart {
  /** Level-unique, allocation order. */
  id: number;
  /** Entity the part came from. */
  owner: number;
  /** Cut root and every part the piece contains (the root first). */
  part: BodyPart;
  includes: BodyPart[];
  tick: number;
  attackId: number;
  actionId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Owner's yaw at the cut. */
  yaw: number;
}
export type HitOutcome = 'blocked' | 'hurt' | 'stagger' | 'downed' | 'killed' | 'permanent';
export type HitStrength = 'light' | 'medium' | 'heavy' | 'massive';
/** One per landed hit, after the reaction policy (README: docs/reports/combat-body). */
export interface ResolvedHit extends Omit<ZoneResult, 'prone'> {
  type: 'combat.resolved';
  tick: number;
  attackId: number;
  sourceId: number;
  targetId: number;
  actionId: string;
  damageType: DamageEvent['type'];
  /** Held model of an allied fighter whose action id is generic (`weapon.fists`, `weapon.pistol`). */
  held?: string;
  prone: boolean;
  /** Hit on a body that was already down (0 HP). */
  ground: boolean;
  blocked: boolean;
  glancing: boolean;
  amount: number;
  /** Damage before the health cap / max health. */
  fraction: number;
  strength: HitStrength;
  outcome: HitOutcome;
  /** Downed infected: the tick it gets up. */
  recoverAt?: number;
  /** Reaction window the sim granted (absent when no reaction). */
  reaction?: { started: number; until: number; heavy: boolean };
  /** Allowed displacement (metres, planar) and where the body ends up once a multi-tick shove is done. */
  displacement: { x: number; z: number };
  landing: { x: number; y: number; z: number; yaw: number };
  /** Loose part ids this hit cut off (records in `body.severed` events / `world.systems.combat.body.parts`). */
  severed?: number[];
  headLost?: boolean;
  charred?: boolean;
}
export type BodySeveredEvent = { type: 'body.severed'; tick: number } & LoosePart;
export type BodyEvent = ResolvedHit | BodySeveredEvent;

/** What `contact` learned, handed to `resolve`. */
export interface BodyContact {
  hit: DamageEvent;
  zone: ZoneResult;
  from: { x: number; z: number };
  fraction: number;
  amount: number;
  ground: boolean;
  cuts: BodyPart[];
  pieces: number[];
}

const woundType = (hit: DamageEvent): WoundType =>
  hit.fire || hit.type === 'status' ? 'burn' : hit.type === 'bullet' || hit.type === 'projectile' ? 'bullet' : severClass(hit) && hit.type === 'melee' ? 'cut' : 'blunt';
const carriesBody = (e: EntitySnapshot) => (!!e.infected || !!e.civilian) && e.id !== 1 && !e.companion;
/** Part centre in metres above the feet and as a fraction of the capsule radius sideways. */
const partAnchor: Record<string, [number, number]> = { head: [1.62, 0], hand: [0.85, 1.1], foreArm: [1.05, 1.1], arm: [1.3, 1], shin: [0.3, 0.45], leg: [0.55, 0.45] };
const pieceSpeed: Record<string, [number, number]> = { chopper: [3, 2], blade: [2.5, 1.5], edge: [2, 1.5], shotgun: [5, 2.5], rifle: [3, 1.5], blast: [8, 5] };

export class BodyDamage {
  parts: LoosePart[] = [];
  private nextId = 1;
  constructor(private readonly world: SimWorld) {}

  /** Zone, wound and cuts of a hit that dealt `amount` (raw: before the health cap). Mutates the body state only. */
  contact(hit: DamageEvent, target: EntitySnapshot, source: EntitySnapshot | undefined, raw: number, amount: number, ground = false): BodyContact {
    const tick = this.world.tick,
      zone = hitZone(this.world.seed, tick, hit, target, source),
      fraction = target.health.max > 0 ? raw / target.health.max : 0;
    const contact: BodyContact = { hit, zone, from: { x: target.transform.x, z: target.transform.z }, fraction, amount, ground, cuts: [], pieces: [] };
    if (!carriesBody(target) || raw <= 0) return contact;
    wound(target, zone.zone, woundType(hit), tick, zone.heightM);
    if (lodgingActions.has(hit.actionId)) bodyOf(target).lodged = { actionId: hit.actionId, zone: zone.zone, tick };
    contact.cuts = severFor(this.world.seed, tick, hit, target, zone, fraction, target.health.current <= 0);
    for (const root of contact.cuts) {
      const includes = cut(target, root);
      if (includes.length) contact.pieces.push(this.shed(target, root, includes, hit, zone).id);
    }
    if (contact.cuts.length && target.infected) target.infected.legLost = crawling(target);
    return contact;
  }
  /** Head loss means the body never gets up again. */
  headLost(contact: BodyContact | undefined): boolean {
    return !!contact?.cuts.includes('head');
  }
  /** Lethal fire leaves a charred corpse (persistent like every corpse). */
  char(target: EntitySnapshot): void {
    const body = bodyOf(target);
    body.charred ??= { at: this.world.tick };
    wound(target, 'torso', 'burn', this.world.tick, 1);
  }
  /** Emits the resolved hit record (after reaction, knockdown/kill and recovery are known) and the loose parts. */
  resolve(contact: BodyContact, target: EntitySnapshot, source: EntitySnapshot | undefined, blocked: boolean, glancing: boolean): void {
    const tick = this.world.tick,
      hit = contact.hit,
      t = target.transform,
      slide = target.knockbackSlide;
    const reaction = target.combat?.reaction?.started === tick ? target.combat.reaction : undefined;
    const ally = source?.civilian?.ally;
    const landing = { x: t.x + (slide?.x ?? 0), y: t.y, z: t.z + (slide?.z ?? 0), yaw: t.yaw };
    const record: ResolvedHit = {
      type: 'combat.resolved',
      tick,
      attackId: hit.attackId,
      sourceId: hit.sourceId,
      targetId: hit.targetId,
      actionId: hit.actionId,
      damageType: hit.type,
      ...(ally ? { held: ally.actionId ?? (ally.weapon ? `ally.${ally.weapon}` : 'ally.unarmed') } : {}),
      ...contact.zone,
      ground: contact.ground,
      blocked,
      glancing,
      amount: contact.amount,
      fraction: contact.fraction,
      strength: strength(contact, hit),
      outcome: outcome(target, contact, blocked, tick),
      ...(target.infected && target.infected.recoverAt >= 0 && target.health.current <= 0 ? { recoverAt: target.infected.recoverAt } : {}),
      ...(reaction ? { reaction: { started: reaction.started, until: reaction.until, heavy: reaction.heavy } } : {}),
      displacement: { x: landing.x - contact.from.x, z: landing.z - contact.from.z },
      landing,
      ...(contact.pieces.length ? { severed: [...contact.pieces] } : {}),
      ...(contact.cuts.includes('head') ? { headLost: true } : {}),
      ...(target.body?.charred?.at === tick ? { charred: true } : {}),
    };
    this.world.events.emit(record);
    for (const id of contact.pieces) {
      const part = this.parts.find(p => p.id === id);
      if (part) this.world.events.emit({ type: 'body.severed', ...part, includes: [...part.includes] });
    }
  }
  private shed(owner: EntitySnapshot, root: BodyPart, includes: BodyPart[], hit: DamageEvent, zone: ZoneResult): LoosePart {
    const t = owner.transform,
      feet = t.y - 0.7,
      radius = owner.combat?.radius ?? 0.35,
      key = root.replace(/[LR]$/, ''),
      sign = root.endsWith('L') ? -1 : root.endsWith('R') ? 1 : 0,
      [height, side] = partAnchor[key] ?? [1, 0],
      [speed, up] = pieceSpeed[severClass(hit) ?? 'blade'],
      rx = dSin(t.yaw),
      rz = dCos(t.yaw),
      prone = zone.prone ? 0.25 : 1;
    const part: LoosePart = {
      id: this.nextId++,
      owner: owner.id,
      part: root,
      includes,
      tick: this.world.tick,
      attackId: hit.attackId,
      actionId: hit.actionId,
      x: t.x + rx * sign * side * radius,
      y: feet + height * prone,
      z: t.z + rz * sign * side * radius,
      vx: zone.direction.x * speed + rx * sign * 0.6,
      vy: up,
      vz: zone.direction.z * speed + rz * sign * 0.6,
      yaw: t.yaw,
    };
    this.parts.push(part);
    // Records are plain data; the cap only bounds a pathological level (presentation owns its draw budgets).
    if (this.parts.length > maxLooseParts) this.parts.splice(0, this.parts.length - maxLooseParts);
    return part;
  }
  /** Checkpoint seam: loose parts of the timeline being saved (entity body states travel with the entities). */
  seam(): SnapshotSeam {
    return {
      snapshot: () => ({ v: 1, nextId: this.nextId, parts: this.parts }),
      restore: snapshot => {
        const s = snapshot as { nextId: number; parts: LoosePart[] };
        this.parts = s.parts;
        this.nextId = s.nextId;
      },
      ticks: { parts: { each: { obj: { tick: 'tick' } } } },
      migrate: snapshot => {
        const s = snapshot as { v?: number; nextId?: number; parts?: LoosePart[] } | undefined;
        return s?.v === 1 ? s : { v: 1, nextId: 1, parts: [] };
      },
    };
  }
}

function strength(contact: BodyContact, hit: DamageEvent): HitStrength {
  if (hit.type === 'explosive' || hit.knockdown || hit.knockdownTicks || contact.fraction >= 1) return 'massive';
  return contact.fraction >= 0.4 ? 'heavy' : contact.fraction >= 0.15 ? 'medium' : 'light';
}
function outcome(target: EntitySnapshot, contact: BodyContact, blocked: boolean, tick: number): HitOutcome {
  if (blocked && contact.amount <= 0) return 'blocked';
  if (target.health.current > 0) return (target.combat?.staggerUntil ?? 0) > tick || target.combat?.reaction?.started === tick ? 'stagger' : 'hurt';
  if (!target.infected) return 'killed';
  return target.infected.recoverAt >= 0 ? 'downed' : 'permanent';
}
