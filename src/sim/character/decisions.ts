import { personal, type AgentIdentity } from '../../core/agent';
import { characterOf, feelingsOf, type Character, type Feelings } from './character';
import type { EntitySnapshot } from '../world/types';

export type Hunt = 'rush' | 'wait' | 'flank' | 'circle' | 'fall back' | 'call';
export type Response = 'flee' | 'hide' | 'freeze' | 'help' | 'attack together' | 'fetch' | 'cheer';
export interface Mind {
  intent: Hunt | Response;
  since: number;
  target: number;
  partner?: number;
  loss?: number;
  pauseAt?: number;
  nextAttack?: number;
  swingAt?: number;
  strikeAt?: number;
  strikeTarget?: number;
  /** An infected: its call, its last prowl. */
  calledAt?: number;
  prowlAt?: number;
  /** How far a deed with others has come (outbreak/neighbours.ts), and since when. */
  stage?: 'look' | 'go' | 'back';
  stageAt?: number;
  blows?: number;
  /** The end of the last such deed: nobody starts the next one at once. */
  doneAt?: number;
  /** Nobody is rooted to the spot twice in a row. */
  frozeAt?: number;
}

const unit = (v: number) => Math.min(1, Math.max(0, v));

/** One sample per personal beat. Old feelings fade even across a long spell off duty. */
export function feel(e: EntitySnapshot, tick: number, support: number, danger: number, loss: boolean) {
  const c = characterOf(e),
    old = feelingsOf(e);
  const memory = unit(1 - (tick - old.at) * 0.012);
  const fear = unit(Math.max(old.fear * memory, (danger + Number(loss)) * (1 - c.courage)));
  const anger = unit(Math.max(old.anger * memory, c.temper * (0.4 + Number(loss) + danger * 0.35)));
  const resolve = unit(c.courage * 0.7 + support * c.company * 0.3 + anger * 0.3 - fear * 0.5);
  const f = (e.feelings = { fear, anger, resolve, at: tick });
  return { c, f };
}

export function choose<T extends string>(agent: AgentIdentity, scores: Record<T, number>): T {
  let best = -Infinity,
    choice!: T;
  for (const name in scores) {
    const score = scores[name];
    if (score > best || (score === best && personal(agent, name.length + 1291) > 0.5)) {
      best = score;
      choice = name;
    }
  }
  return choice;
}

export function huntScores(
  c: Character,
  f: Feelings,
  pack: boolean,
  opening: boolean,
  danger: boolean,
  loss: boolean,
  pause: boolean,
): Record<Hunt, number> {
  return {
    rush: 0.65 + c.temper * 0.6 + f.anger + f.resolve * 0.35,
    // One beat short of her, where she can see it: it calls, or hangs back until others are there.
    wait: pause && (danger || (opening && !pack)) ? c.company + f.fear + Number(danger) * 0.6 + 0.35 : -1,
    flank: pack ? 0.65 + c.wits + c.company * 0.4 : -1,
    circle: pack ? 1.15 + c.wits - c.temper * 0.8 : -1,
    'fall back': pause && loss ? f.fear * 2.8 : -1,
    call: opening ? c.company + c.wits * 0.6 + 0.35 : -1,
  };
}

export function responseScores(
  c: Character,
  f: Feelings,
  opening: boolean,
  rescue: boolean,
  pair: boolean,
  frozen = false,
): Record<Exclude<Response, 'cheer'>, number> {
  return {
    flee: 0.75 + f.fear * 0.6 + c.wits * 0.25,
    hide: 0.5 + f.fear + (1 - c.company) * 0.28,
    freeze: opening ? 0.32 + f.fear + (1 - c.wits) * 0.55 : -1,
    help: rescue ? 0.65 + c.courage + f.resolve : -1,
    'attack together': pair ? 0.55 + f.resolve + c.company * 0.6 + f.anger * 0.4 : -1,
    fetch: frozen ? 0.9 + c.company * 0.6 + c.courage * 0.4 : -1,
  };
}
