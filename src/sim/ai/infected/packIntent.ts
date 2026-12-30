import { onBeat } from '../../../core/agent';
import { dAtan2, dCos, dSin } from '../../../core/deterministicMath';
import { actionTraits } from '../../../data/actions/catalog';
import { ordinaryZombie } from '../../../data/infected';
import { characterOf } from '../../character/character';
import { choose, feel, huntScores } from '../../character/decisions';
import { heldAction } from '../../combat/Loadout';
import type { SimWorld } from '../../root/SimWorld';
import { keyed } from '../../world/AgentKeys';
import type { EntitySnapshot } from '../../world/types';
import { flank, prowl } from './pursuit';

const ids: number[] = [];
/** How long each plan is kept, in ticks: long enough to be read. */
export const spells = { wait: 36, 'fall back': 30, call: 78, circle: prowl.ticks, rush: 24, flank: 24 } as const;
/** The beat before the attack falls inside the picture of the usual camera: further out it comes on (m). */
export const beat = { nearM: 3.4, farM: 6.8, callM: 16, againTicks: 420, calledOutM: 2.2 } as const;
/** Who stands for a beat goes on when she is this close; a call is finished. */
export const standM = (intent?: string) => (intent === 'call' ? beat.calledOutM : beat.nearM);
export function freeHunter(e: EntitySnapshot, tick: number) {
  const b = e.infected!;
  return ordinaryZombie(e) && !b.specialAttack && !b.hidden && tick >= (b.spearheadUntil ?? 0) && tick >= (b.human?.focusUntil ?? 0);
}

/** Loss is a stimulus. The next personal beat decides whether to retreat or charge. */
export function mourn(e: EntitySnapshot, tick: number) {
  if (freeHunter(e, tick)) {
    e.mind ??= { intent: 'rush', since: tick - 24, target: 1 };
    e.mind.loss = tick;
  }
}

export function packIntent(world: SimWorld, e: EntitySnapshot, player: EntitySnapshot, distance: number) {
  const tick = world.tick,
    agent = keyed(e);
  if (player.riding != null || !freeHunter(e, tick)) return;
  const old = e.mind;
  if (!onBeat(agent, tick, 12)) return old?.target === 1 ? old.intent : undefined;
  const p = e.transform,
    q = player.transform,
    fx = dCos(q.yaw),
    fz = -dSin(q.yaw);
  let mate: EntitySnapshot | undefined,
    front = false,
    prowling = 0,
    flanking = 0,
    audience = false,
    fire = false;
  world.spatial.query({ ...p, r: beat.callM }, ids, false);
  for (const id of ids) {
    const o = world.entities.get(id);
    if (!o || o === e || o.hidden || Math.abs(o.transform.y - p.y) > 1.5) continue;

    if (o.mind?.intent === 'circle' && o.infected && o.health.current > 0) prowling++;
    if (o.mind?.intent === 'flank' && o.infected && o.health.current > 0) flanking++;
    if (!audience && listens(world, o, p)) audience = true;
    const h = o.hazard;
    if (h?.kind === 'fire' && h.activeUntil > tick) {
      const dx = o.transform.x - p.x,
        dz = o.transform.z - p.z;
      if (dx * dx + dz * dz < (h.radius + 2) * (h.radius + 2)) fire = true;
    }
    if (o.health.current > 0 && o.infected?.human?.targetId === 1) {
      const dx = o.transform.x - p.x,
        dz = o.transform.z - p.z;
      if (dx * dx + dz * dz < 36 && (!mate || id < mate.id)) mate = o;
      if (!front && (o.transform.x - q.x) * fx + (o.transform.z - q.z) * fz > 1) front = true;
    }
  }
  const gun =
    distance < 9 &&
    player.weapons &&
    actionTraits(heldAction(player.weapons))?.category === 'ranged' &&
    (p.x - q.x) * fx + (p.z - q.z) * fz > distance * 0.94;
  const danger = fire || !!gun,
    loss = tick - (old?.loss ?? -100) < 48;
  const { c, f } = feel(e, tick, Number(!!mate), danger ? 1.2 : 0.2, loss);
  // A spell ends early when she comes too near for it, or runs out of it.
  const near = distance < standM(old?.intent) || (old?.intent === 'circle' && (distance > prowl.toM || !front));
  if (old?.target === 1 && tick - old.since < (near ? 24 : spells[old.intent as keyof typeof spells])) return old.intent;
  const inside = distance > beat.nearM && distance < beat.farM;
  // Once when it first gets there; later only when there is somebody new to call.
  const opening = inside && (old?.calledAt === undefined || (audience && tick - old.calledAt > beat.againTicks));
  const pause = tick - (old?.pauseAt ?? -300) > 240 && (danger || loss ? distance > 1.8 && distance < beat.farM : inside);
  const scores = huntScores(c, f, !!mate, opening, danger, loss, pause);
  // Only spend a rear approach when another body holds her front.
  if (!front || !inside || prowling >= prowl.maxAtOnce || tick - (old?.prowlAt ?? -prowl.restTicks) < prowl.restTicks) scores.circle = -1;
  if (flanking >= flank.maxAtOnce) scores.flank = -1;
  // It calls whom it can turn.
  if (!audience) scores.call = -1;
  // The arc ends in a rush.
  const intent = old?.intent === 'circle' && !danger ? 'rush' : choose(agent, scores);
  e.mind = { ...old, intent, target: 1, partner: mate?.id, since: old?.intent === intent ? old.since : tick };
  const m = e.mind;
  if (intent === 'wait' || intent === 'fall back') m.pauseAt = tick;
  if (intent === 'circle') m.prowlAt = tick;
  if (opening) m.calledAt = tick;
  if (intent === 'call' && m.since === tick) {
    for (const id of ids) {
      const o = world.entities.get(id),
        b = o?.infected?.human;
      if (
        !o ||
        !b ||
        !listens(world, o, p)
      )
        continue;
      b.cueYaw = -dAtan2(q.z - o.transform.z, q.x - o.transform.x);
      b.cueUntil = tick + 36;
      b.cueSource = e.id;
      b.looking = true;
      b.lookYaw = b.cueYaw;
    }
  }
  return intent;
}

/** A sociable one that has nothing to do and sees the caller. */
function listens(world: SimWorld, o: EntitySnapshot, p: EntitySnapshot['transform']) {
  const b = o.infected?.human;
  return (
    !!b &&
    b.mode === 'wander' &&
    !b.cueUntil &&
    !o.hidden &&
    o.health.current > 0 &&
    freeHunter(o, world.tick) &&
    characterOf(o).company >= 0.45 &&
    Math.abs(o.transform.y - p.y) <= 1.5 &&
    world.systems.combat!.query.visible(o.transform, p)
  );
}

/** Yield the start of a swing to a neighbour already winding up. Never change a strike or its recovery. */
export function yieldStrike(world: SimWorld, e: EntitySnapshot): boolean {
  if (!e.mind || !freeHunter(e, world.tick)) return false;
  // The active list is small and only another courier windup can block this one.
  for (const other of world.systems.infected!.active) {
    const b = other.infected!;
    if (b.state !== 'attack' || b.human?.targetId !== 1 || !b.strike || world.tick - b.until + b.strike.windup >= 5) continue;
    const dx = other.transform.x - e.transform.x,
      dz = other.transform.z - e.transform.z;
    if (dx * dx + dz * dz <= 25) return true;
  }
  return false;
}
