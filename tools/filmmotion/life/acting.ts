// The street owns the history of the situation. Only the copy handed to the actor is personal.
import { characterOf, feelingsOf } from '../../../src/sim/character/character';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { neutral, responses } from '../core/bearing';
import { clamp, ease } from '../core/math';
import type { Mood } from './moods';

const unit = (v: number) => clamp(v, 0, 1);
/** What somebody has made up his mind to do (src/sim/character/decisions.ts) as the posture it is told by. The nature only colours it, or from the game's view nobody knows who does what. */
const plans: Record<string, typeof responses[number]> = {
  rush: 'advance', flank: 'study', circle: 'still', wait: 'still', 'fall back': 'shrink', call: 'react',
  flee: 'shrink', hide: 'shrink', freeze: 'still', help: 'advance', 'attack together': 'advance', fetch: 'react', cheer: 'advance',
};
/** That mind, as long as it counts: a while after the last look at the danger it is only a memory. */
function planOf(e: EntitySnapshot, tick: number) {
  const m = e.mind;
  return m && tick - (e.feelings?.at ?? -99) < 45 && !(e.civilian && e.civilian.state === 'calm' && m.intent !== 'hide') ? m.intent : undefined;
}
export function interpret(e: EntitySnapshot, scene: Mood, out: Mood, tick: number) {
  const c = characterOf(e), f = feelingsOf(e), show = 0.18 + 0.98 * c.expression;
  const quick = ease(0.16, 0.62, c.wits), hot = ease(0.32, 0.83, c.temper), brave = ease(0.2, 0.8, c.courage);
  const m = Object.assign(out, scene);
  m.anger = 0;
  m.slow = (1 - quick) * (1 - hot * 0.65);
  m.lurk = 0;
  m.focus = 0;
  m.hides = 0;
  m.gesture = 0;
  const plan = planOf(e, tick);
  if (e.infected) {
    const hunt = Math.max(scene.hunger, f.resolve, f.anger);
    bearing(e, m, c, f, plan);
    m.lurk = m.bearing!.study;
    m.focus = +(m.lurk > 0.25 || hunt > 0.45);
    m.hunger = unit(hunt * (0.4 + show * 0.6) * (1 - 0.55 * m.slow));
    m.anger = unit(show * (hot * hunt + f.anger * 0.68) * (1 - 0.55 * f.fear));
    m.rage = Math.max(m.anger, scene.rage * (0.35 + hot * 0.65));
    m.cower = m.bearing!.shrink * 0.8;
    m.slow = m.bearing!.still;
    if (plan === 'rush') m.rage = Math.max(m.rage, 0.75 * scene.hunger);
    return m;
  }

  // Competing impulses. Even with identical danger, a hot temper can beat fear, or nerve can steady both.
  const alarm = scene.fear, danger = Math.max(alarm, f.fear, f.anger, f.resolve);
  const fear = Math.max(f.fear, alarm * (1.15 - brave)) * (1 - 0.48 * m.slow);
  const anger = Math.max(f.anger, alarm * hot * (0.5 + 0.55 * brave));
  const resolve = Math.max(f.resolve, alarm * brave * (1 - 0.65 * hot));
  const compete = (v: number, rival: number) => unit(show * v * unit(0.78 + 2 * (v - rival)));
  m.guard = Math.max(scene.guard, danger);
  m.resolve = Math.max(scene.resolve, compete(resolve, Math.max(fear, anger)));
  m.anger = compete(anger, Math.max(fear, resolve));
  m.fear = compete(fear, Math.max(anger, resolve)) * (1 - m.anger);
  // A hot temper checks the impulse to shrink away even with fear still in the eyes.
  m.cower = m.fear * (1 - m.resolve) * (0.92 - 0.36 * hot);
  m.focus = +(brave > 0.65 || m.resolve > 0.25 || m.anger > 0.25);
  // Who has decided shows it, also one who shows little else.
  if (plan === 'help' || plan === 'attack together' || plan === 'fetch') { m.resolve = Math.max(m.resolve, 0.8); m.anger = Math.max(m.anger, 0.45); m.fear *= 0.2; m.cower *= 0.2; }
  else if (plan === 'cheer') { m.relief = Math.max(m.relief, 0.5); m.resolve = 0.6; m.anger = m.fear = m.cower = 0; }
  else if (plan) { m.fear = Math.max(m.fear, plan === 'flee' ? 0.7 : 0.9); m.resolve *= 0.3; m.anger *= 0.3; m.cower = Math.max(m.cower, plan === 'freeze' ? 0.3 : 0.62); }
  m.hides = +(plan === 'hide');
  // One of the two calls; the other one makes ready.
  const mind = e.mind;
  if (plan === 'cheer') m.gesture = 2;
  else if (plan === 'fetch') m.gesture = 1;
  else if ((plan === 'help' || plan === 'attack together') && (!mind!.stage || mind!.stage === 'look') && e.id < (mind!.partner ?? Infinity)) m.gesture = 1;
  m.focus = +(m.focus || plan === 'freeze');
  bearing(e, m, c, f, plan);
  // A brief glance to either side between looks at the danger.
  const beat = (tick + Math.floor(c.wits * 154 + c.company * 91)) % 154;
  if (m.watch && m.cower > 0.38 && beat < 21) {
    const a = e.transform.yaw + Math.PI / 2 + (c.company < 0.5 ? -1 : 1) * 0.92;
    m.watch = [e.transform.x + 3 * Math.sin(a), m.watch[1], e.transform.z + 3 * Math.cos(a)];
    m.focus = 1;
  }
  return m;
}

/** Emphasise the leading impulse, with a continuous transition where two are close. */
function bearing(e: EntitySnapshot, m: Mood, c: ReturnType<typeof characterOf>, f: ReturnType<typeof feelingsOf>, plan?: string) {
  const { courage, temper, wits, expression, company } = c, ill = !!e.infected;
  const b = m.bearing ??= neutral();
  b.advance = (ill ? temper + 0.22 * courage : courage + 0.15 * temper) + 0.22 * (ill ? f.anger : f.resolve);
  b.study = wits + (ill ? 0.25 : 0.14) * (1 - temper);
  b.shrink = 1 - courage + 0.15 * expression + 0.25 * f.fear;
  b.still = 1 - wits + 0.15 * (1 - (ill ? temper : expression));
  b.react = ill ? company + 0.1 : temper + 0.24 * f.anger;
  const peak = Math.max(b.advance, b.study, b.shrink, b.still, b.react);
  let sum = 0;
  for (const key of responses) sum += b[key] = Math.max(0, 1 + (b[key] - peak) * 2.8) ** 2;
  const intensity = (0.84 + 0.16 * expression) * (ill ? 1 : Math.max(m.watch ? m.guard : 0.35 * m.guard, m.fear, m.resolve, f.fear, f.anger, f.resolve));
  const lead = plan && plans[plan], led = lead ? 0.72 : 0;
  for (const key of responses) b[key] *= ((1 - led) * intensity) / sum;
  if (lead) b[lead] += led * (0.9 + 0.1 * expression);
}
