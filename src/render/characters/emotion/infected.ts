import type { EntitySnapshot } from '../../../sim/world/types';
import { appearanceSample } from '../../../data/crowdAppearance';
import { infectedTraits } from '../../../data/infected';
import { getUpS, infectedStrikes } from '../../../data/motionTimings';
import { ease } from '../motion/pose';

export const expression = {
  drift: 1,
  notice: 2,
  hunt: 3,
  strike: 4,
  wince: 5,
  fire: 6,
  slack: 7,
  rise: 8,
  howl: 9,
  shriek: 10,
} as const;

// 15 exact float32 bits above the nine portrait bits. Zero is the budget's
// resting surface. The signed turn doubles as the pull of a wounded cheek.
function pack(pose: number, jaw: number, lids: number, turn = 0) {
  const quantize = (x: number, n: number) => Math.round(Math.max(0, Math.min(1, x)) * n);
  return 512 * (quantize(jaw, 15) + 16 * quantize(lids, 7) + 128 * pose + 2048 * (7 + Math.round(7 * Math.max(-1, Math.min(1, turn)))));
}

export const slackFace = pack(expression.slack, 0.32, 0);
/** Ticks in which the eyes of every infected, person or animal, go out after its death. */
const eyesOutTicks = 30;
/** What is left of the light in infected eyes so many ticks after death or beheading: 1 at first, then 0. */
export const fadingLight = (ticks: number) => Math.min(1, Math.max(0, 1 - ticks / eyesOutTicks));
export const lastLight = (e: EntitySnapshot, tick: number) => fadingLight(tick - (e.infected?.deadAt ?? -Infinity));
/** The slack face, its lids closing as the light goes. Balls without lids dim by the same channel (`eyeLight`). */
export const dyingFace = (e: EntitySnapshot, tick: number) => pack(expression.slack, 0.32, lastLight(e, tick));
/** Figures whose lids close over a bare eye ball (CrowdMaterials `hideLids`): their dead must keep the slack face at
 * every distance and in the frozen corpse pages, or the ball would glow on. */
export const bareEyed = (e: { archetype: string }) => !!infectedTraits(e.archetype)?.view?.bareEyes || e.archetype === 'animal.elephant';

/** The healthy elephant blinks every few seconds, each at its own moment, and shuts its eyes when it dies. */
export function calmLids(e: EntitySnapshot, tick: number): number {
  if (!bareEyed(e)) return 0;
  if (e.health.current <= 0) return slackFace;
  const t = (((tick + e.id * 67) % 200) + 200) % 200;
  // Down and up again within a quarter of a second.
  return t < 14 ? pack(expression.drift, 0, Math.min(1, Math.max(0, Math.abs(t - 7) - 2) / 5)) : 0;
}

function memory(e: EntitySnapshot, tick: number) {
  const key = e.agent?.key ?? e.id;
  const sample = (channel: number) => (appearanceSample(key, channel) % 1000) / 999;
  return {
    temper: sample(49),
    phase: sample(50) * 2 * Math.PI,
    twitch: tick + Math.round(95 * sample(51)),
    tick,
    health: e.health.current,
    state: e.infected!.state,
    notice: -Infinity,
    hit: -Infinity,
    side: 0,
    contact: -Infinity,
    revived: -Infinity,
  };
}
type Memory = ReturnType<typeof memory>;

function hitSide(e: EntitySnapshot, tick: number) {
  // Entries can be re-stamped in place. Array order is not hit order.
  let at = tick - 8,
    side = 0;
  for (const w of e.body?.wounds ?? []) {
    if (w.tick < at) continue;
    at = w.tick;
    side = w.zone.endsWith('L') ? -1 : w.zone.endsWith('R') ? 1 : 0;
  }
  const d = e.combat?.reaction?.direction,
    yaw = e.transform.yaw;
  return side || (d && -Math.sign(d.x * Math.sin(yaw) + d.z * Math.cos(yaw))) || (e.id % 2 ? 1 : -1);
}

function attack(e: EntitySnapshot, tick: number, m: Memory) {
  const b = e.infected!,
    special = b.specialAttack,
    bite = b.state === 'bite';
  const strike = bite || special ? undefined : b.strike;
  const voice = special?.move === 'alpha.roar' || strike?.move === 'howl' || strike?.move === 'shriek';
  if (b.state === 'attack' || bite || special) {
    const until = special?.activeTick ?? (bite ? b.grabUntil : b.until);
    const duration = special
      ? until - special.startTick
      : bite
        ? 24
        : (strike?.windup ?? 60 * (infectedTraits(e.archetype)?.windup ?? 0.4));
    const progress = 1 - (until - tick) / Math.max(1, duration);
    const open = ease(0, 0.72 - 0.19 * m.temper, progress);
    m.contact = until;
    if (voice && (!special || tick < until)) return cry(strike?.move === 'shriek', open, tick, m);
    // Lunges can travel past the nominal active key. Hold the gape until
    // resolution, including a crawler still closing the last few centimetres.
    if (tick < until || (!special && !bite && b.activeUntil > tick)) return pack(expression.strike, 0.12 + 0.88 * open, 0.5 + 0.25 * open);
  }
  const ended = Math.max(strike?.endedAt ?? -Infinity, m.contact <= tick ? m.contact : -Infinity);
  const age = tick - ended;
  if (age < 0 || age > 22) return;
  if (voice) return cry(strike?.move === 'shriek', ease(22, 8, age), tick, m);
  const release = ease(6, strike ? infectedStrikes[strike.move].recovery * 0.6 : 20, age);
  // A heavy's roar face lets go over a few frames instead of snapping into the glare.
  const hold = special ? ease(7, 0, age) : 0;
  return pack(expression.strike, release * 0.15 * (1 - hold) + hold, (0.18 + 0.23 * release) * (1 - hold) + 0.75 * hold);
}

function cry(shriek: boolean, weight: number, tick: number, m: Memory) {
  const tremor = Math.sin(tick * (shriek ? 0.75 : 0.37) + m.phase);
  return pack(shriek ? expression.shriek : expression.howl, 0.12 + weight * (0.8 + 0.08 * tremor), shriek ? 0.23 : 0.88, tremor * 0.15);
}

function pursuing(state: string) {
  return state === 'chase' || state === 'alerted' || state === 'attack' || state === 'bite';
}

/** Fixed-tick presentation only. Sample the actor's actual deadlines even
 * after a skipped budget frame, never advance a local animation clock. */
export class InfectedMoods {
  private readonly book = new Map<number, Memory>();
  private last = -1;

  code(e: EntitySnapshot, tick: number, target?: { x: number; z: number }): number {
    const b = e.infected;
    if (!b) return 0;
    if (tick < this.last || tick > this.last + 600) this.book.clear();
    this.last = tick;
    let m = this.book.get(e.id);
    if (!m || tick - m.tick > 600) this.book.set(e.id, (m = memory(e, tick)));
    const hunt = pursuing(b.state);
    if (hunt && !pursuing(m.state) && m.state !== 'stagger' && m.state !== 'dead') m.notice = tick;
    if (m.state === 'dead' && b.state !== 'dead') m.revived = tick;
    if (m.state === 'attack' && b.state !== 'attack') m.contact = b.strike?.endedAt ?? tick;
    if (m.state === 'bite' && b.state !== 'bite') m.contact = Math.min(tick, m.contact);
    const reaction = e.combat?.reaction;
    const impact = e.health.current < m.health ? tick : reaction?.started;
    if (impact !== undefined && impact > m.hit && tick - impact < 18) {
      m.hit = impact;
      m.side = hitSide(e, tick);
    }
    m.tick = tick;
    m.state = b.state;
    m.health = e.health.current;
    if (b.state === 'dead' || m.health <= 0) {
      m.hit = m.notice = m.contact = -Infinity;
      return dyingFace(e, tick);
    }
    const time = tick / 60,
      phase = m.phase + time * (1.3 + 0.9 * m.temper);
    if ((reaction?.heavy && tick < reaction.until && tick - m.hit >= 18) || e.infectionRise || tick - m.revived < 45) {
      const wake = e.infectionRise
        ? ease(e.infectionRise.started, e.infectionRise.until, tick)
        : reaction?.heavy
          ? ease(reaction.until - getUpS * 60, reaction.until, tick)
          : ease(m.revived, m.revived + 45, tick);
      return pack(expression.rise, 0.32 + wake * 0.26, wake * 0.85, Math.sin(phase) * (1 - wake));
    }
    if (e.combat?.statuses?.some(s => s.kind === 'burning' && tick < s.expires))
      return pack(expression.fire, 0.91 + 0.09 * Math.sin(phase * 5), 1, Math.cos(phase * 4));
    const pain = ease(19, 6, tick - m.hit);
    if (pain) return pack(expression.wince, 0.15 + pain * 0.44, 0.45 * (1 - pain), m.side * pain);
    const action = attack(e, tick, m);
    if (action) return action;
    if (b.state === 'alerted' || (hunt && tick - m.notice < 23)) {
      const age = tick - m.notice;
      const yaw = target ? Math.atan2(e.transform.z - target.z, target.x - e.transform.x) - e.transform.yaw : 0;
      const turn = Math.sin(yaw) * 3 + Math.sin(phase) * 0.32;
      return pack(expression.notice, 0.46 + 0.38 * ease(0, 7, age), 1, turn * ease(23, 9, age));
    }
    if (tick > m.twitch + 12) {
      const gap = appearanceSample(e.id + m.twitch, 52) % 145;
      m.twitch = tick + 25 + Math.round(gap * (hunt ? 0.42 : 1));
    }
    // The lids stay shut for about a tenth of a second.
    const lid = Math.min(1, Math.max(0, Math.abs(tick - m.twitch - 6) - 3) / 3);
    if (hunt) return pack(expression.hunt, 0.12 + 0.06 * Math.sin(phase * 3), lid * (0.48 - 0.13 * m.temper), 0.22 * Math.sin(phase));
    const chew = Math.sin(phase * 1.53 + 0.48 * Math.sin(phase));
    return pack(expression.drift, 0.46 + 0.24 * chew, lid * (0.46 + 0.09 * Math.cos(phase)), Math.sin(phase * 0.73));
  }

  forget(id: number) {
    this.book.delete(id);
  }
}
