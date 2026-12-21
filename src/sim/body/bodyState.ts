/**
 * Per-entity body state (PO 2026-12-19 "zombies change their shape"): missing parts, wounds, a lodged item and the
 * charred flag. It lives on the entity (`EntitySnapshot.body`), so it travels through death, rise, recovery, settling
 * into a corpse, checkpoints and saves with the entity itself. Queries here are the gameplay effects of lost limbs.
 */
import {
  lostLimbGameplay,
  maxWoundEntries,
  partChildren,
  type BodyPart,
  type HitZone,
  type WoundType,
} from '../../data/bodyDamage';
import { infectedTraits } from '../../data/infected';
import type { EntitySnapshot } from '../world/types';
export type { BodyPart, HitZone, WoundType } from '../../data/bodyDamage';

export interface Wound {
  zone: HitZone;
  type: WoundType;
  /** Landed hits merged into this entry. */
  count: number;
  /** Sim tick of the latest hit. */
  tick: number;
  /** Metres above the feet of the latest hit. */
  heightM: number;
}
export interface BodyState {
  /** Schema version of this record (1). */
  v: 1;
  /** Cut roots in cut order; a root implies its descendants (`partChildren`). */
  missing: BodyPart[];
  /** One entry per (zone, type), latest hit wins the stamp. */
  wounds: Wound[];
  /** An item that stays in the body (nails). Presentation shows it until the body is disposed. */
  lodged?: {
    actionId: string;
    zone: HitZone;
    tick: number;
    /** One embedded nail per struck zone, including after a later pin expires. */
    sites?: { zone: HitZone; heightM: number }[];
    pin?: { x: number; y: number; z: number; zone: HitZone; wall: boolean; until: number; dx?: number; dz?: number };
  };
  /** Lethal fire: a charred corpse (replaces the former ash crumble). */
  charred?: { at: number };
  /** Last fall (fallModel): on its back or face down, and its tick. */
  lying?: { supine: boolean; at: number; zone?: HitZone };
}
/** The rebase descriptor of `BodyState` (entityTicks). */
export const bodyTicks = {
  wounds: { each: { obj: { tick: 'tick' } } },
  lodged: { obj: { tick: 'tick', pin: { obj: { until: 'tick' } } } },
  charred: { obj: { at: 'tick' } },
  lying: { obj: { at: 'tick' } },
} as const;

export const bodyOf = (e: EntitySnapshot): BodyState => (e.body ??= { v: 1, missing: [], wounds: [] });

/** True when `part` is gone: it, or a part that contains it, was cut. */
export function isMissing(body: BodyState | undefined, part: BodyPart): boolean {
  if (!body?.missing.length) return false;
  for (const root of body.missing) if (root === part || partChildren[root].includes(part)) return true;
  return false;
}
/** The parts a new cut at `root` removes (empty when it is already gone). */
export function piece(body: BodyState | undefined, root: BodyPart): BodyPart[] {
  if (isMissing(body, root)) return [];
  return [root, ...partChildren[root]].filter(part => !isMissing(body, part));
}
/** Records the cut; earlier cuts it contains fold into it. Returns the removed parts. */
export function cut(e: EntitySnapshot, root: BodyPart): BodyPart[] {
  const body = bodyOf(e),
    removed = piece(body, root);
  if (!removed.length) return removed;
  body.missing = body.missing.filter(part => !partChildren[root].includes(part));
  body.missing.push(root);
  return removed;
}
export function wound(e: EntitySnapshot, zone: HitZone, type: WoundType, tick: number, heightM: number): void {
  const body = bodyOf(e),
    existing = body.wounds.find(w => w.zone === zone && w.type === type);
  if (existing) {
    existing.count++;
    existing.tick = tick;
    existing.heightM = heightM;
  } else if (body.wounds.length < maxWoundEntries) body.wounds.push({ zone, type, count: 1, tick, heightM });
}

const armGone = (body: BodyState | undefined, side: 'L' | 'R') => isMissing(body, side === 'L' ? 'handL' : 'handR');
const legGone = (body: BodyState | undefined, side: 'L' | 'R') => isMissing(body, side === 'L' ? 'shinL' : 'shinR');
/** Usable arms (a hand, forearm or whole-arm cut takes that side's hand). */
export function armsLeft(e: EntitySnapshot): number {
  return (armGone(e.body, 'L') ? 0 : 1) + (armGone(e.body, 'R') ? 0 : 1);
}
export function legsLeft(e: EntitySnapshot): number {
  return (legGone(e.body, 'L') ? 0 : 1) + (legGone(e.body, 'R') ? 0 : 1);
}
/** Both legs gone: the body crawls (slow pull gait, no vaulting); its bites still reach the ankles. */
export const crawling = (e: EntitySnapshot): boolean => !!e.body && legsLeft(e) === 0;
/**
 * Alphas lift or pin their victim with both arms. Ordinary infected can still
 * hold on with one hand. Without hands either body can only bite.
 */
export const canGrab = (e: EntitySnapshot): boolean => !e.body || armsLeft(e) >= (infectedTraits(e.archetype)?.alpha ? 2 : 1);
/** One arm: a single one-handed swipe, no combo chain. */
export const oneHanded = (e: EntitySnapshot): boolean => !!e.body && armsLeft(e) < 2;
/** Locomotion multiplier of the remaining legs (1, limp, crawl). */
export function gait(e: EntitySnapshot): number {
  if (!e.body?.missing.length) return 1;
  const legs = legsLeft(e);
  return legs === 2 ? 1 : legs === 1 ? lostLimbGameplay.limpSpeed : lostLimbGameplay.crawlSpeed;
}
/** A distinct infected that replaces a person (Civilians' newborn) inherits the person's body once. */
export function transferBody(from: EntitySnapshot, to: EntitySnapshot): void {
  if (from.body && !to.body) to.body = structuredClone(from.body);
}
