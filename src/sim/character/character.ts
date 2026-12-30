/**
 * Who somebody is, and what they feel now (PO 2026-12-30: "give each figure (incl. zombies) a character and feeling
 * parameters that change their acting and emotions, so zombies don't all act the same. Also let them coordinate. Same for
 * peds: some are brave, others scared; some attack a zombie together if chances are good").
 *
 * Character is never stored: it follows from the look a person keeps for life, so whoever turns stays recognisable, and a
 * retry gives the same people. Feelings are plain state on the entity (`feelings`), so saves and checkpoints carry them.
 * Character and feelings choose WHAT somebody does and WHEN. They never change health, damage, reach or top speed, and
 * they do not know levels or picture quality.
 */
import { mix32, personalHash } from '../../core/agent';
import { lookOf } from '../world/AgentKeys';
import type { EntitySnapshot } from '../world/types';

/** Each 0 to 1, most people near the middle. */
export interface Character {
  /** Stands and helps instead of running; as an infected: comes on alone. */
  courage: number;
  /** Comes at once and stays angry; low: waits, circles, comes from the side. */
  temper: number;
  /** Seeks others and does what they do; low: goes its own way. */
  company: number;
  /** Notices early and reacts fast; low: slow to understand. */
  wits: number;
  /** Shows what is felt with face and body; low: hardly a sign. */
  expression: number;
}

/** What is felt now, each 0 to 1. Absent on an entity: calm. Only systems of the simulation write it. */
export interface Feelings {
  fear: number;
  anger: number;
  /** Made bold by others at the side; sinks when they fall. */
  resolve: number;
  /** The tick these values belong to. */
  at: number;
}

const salts: Record<keyof Character, number> = { courage: 1201, temper: 1202, company: 1203, wits: 1204, expression: 1205 };

/** The character of `e`: pure, cheap, the same before and after turning. */
export const characterOf = (e: EntitySnapshot): Character => characterOfLook(lookOf(e));

function characterOfLook(look: number): Character {
  const // The mean of two draws: extremes are rare, so they stand out.
    of = (salt: number) => (personalHash(look, salt) + personalHash(look, salt + 50)) / 2;
  return {
    courage: of(salts.courage),
    temper: of(salts.temper),
    company: of(salts.company),
    wits: of(salts.wits),
    expression: of(salts.expression),
  };
}

/** Whom a level casts for a place in the street. */
export type Nature = 'bold' | 'sociable' | 'timid';
const natures: Record<Nature, (c: Character) => boolean> = {
  bold: c => c.courage > 0.62 && c.company > 0.55,
  sociable: c => c.courage > 0.42 && c.courage < 0.6 && c.company > 0.62,
  timid: c => c.courage < 0.38 && c.wits < 0.35,
};
/** The first look after `look` that belongs to somebody of this nature. */
export function lookOfNature(look: number, nature: Nature): number {
  let l = look;
  for (let i = 0; i < 4096 && !natures[nature](characterOfLook(l)); i++) l = mix32(l + 1) >>> 8;
  return l;
}

const calm: Readonly<Feelings> = { fear: 0, anger: 0, resolve: 0, at: -1 };
export function feelingsOf(e: EntitySnapshot): Readonly<Feelings> {
  return e.feelings ?? calm;
}
