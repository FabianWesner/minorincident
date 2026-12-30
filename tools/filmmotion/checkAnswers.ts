import type { Character } from './cast';
import { B } from './core/skeleton';
import { Answers } from './crowd/street/answers';
import { make } from './load';
import type { Figure } from './core/figure';

export function checkAnswers(name: Character, say: (ok: boolean, text: string) => void, frame?: (f: Figure, label: string) => void) {
  const dt = 1 / 60;
  ankle(name, say);
  for (const [kind, force, until] of [['hit', 0, 0], ['swipe', 0.7, 0], ['shove', 1.6, 0], ['seize', 1, 14], ['bite', 1, 24], ['hammer', 2, 0], ['crowd', 1, 0]] as const) {
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      const f = make(name), a = new Answers(), x = Math.sin(yaw), z = -Math.cos(yaw);
      if (f.sheet.unharmed || f.sheet.undead) return;
      for (let t = 0; t < 40; t++) f.tick(dt);
      const point = (n: string) => f.skin.place[f.s.joints.indexOf(n)];
      const head = point('neck').slice(), shoulders = point('armR').slice(), feet = ['footL', 'footR'].map(n => point(n).slice());
      const touch = { by: 2, from: 0, until, kind, body: B.chest, at: point('chest').slice(), way: [x, 0, z], force };
      const hip = point('hip').slice();
      let snap = 0, turn = 0, high = 0, over = 0, step = 0, pain = 0;
      const along = (at: number[], now: number[]) => (now[0] - at[0]) * x + (now[2] - at[2]) * z;
      for (let t = 0; t < 90; t++) {
        if (kind === 'hit' && !t) a.add({ sourceId: 2, tick: t, amount: 10, direction: { x, z } });
        if (kind === 'crowd' && [0, 3, 5].includes(t)) a.add({ sourceId: 3 + t, tick: t, amount: 8, direction: { x, z } });
        a.step(f, t, { touches: { of: () => force && kind !== 'crowd' && t <= until ? [touch] : [] } });
        f.tick(dt);
        if ([0, 6, 12, 24, 45].includes(t)) frame?.(f, kind + ' ' + Math.round(yaw * 57.3) + ' ' + t);
        pain = Math.max(pain, f.feel.pain);
        if (t < 6) {
          const travel = along(hip, point('hip'));
          snap = Math.max(snap, along(head, point('neck')) - travel);
          turn = Math.max(turn, along(shoulders, point('armR')) - travel);
        }
        if (t <= 24) {
          high = Math.max(high, along(head, point('neck')));
          over = Math.max(over, along(shoulders, point('armR')));
          for (let k = 0; k < 2; k++) step = Math.max(step, along(feet[k], point(k ? 'footR' : 'footL')));
        }
      }
      if (kind === 'hit') say(snap > 0.075 && turn > 0.035,
        [name, kind, Math.round(yaw * 57.3), 'first six ticks relative to hip, neck and shoulder cm', ...[snap, turn].map(v => (100 * v).toFixed(1))].join(' '));
      say(f.mode === 'up' && !f.wounds.length && pain > 0 && high > 0.025 && over > 0.01 && step > 0.01 && !f.pressure,
        [name, kind, Math.round(yaw * 57.3), 'head, shoulder, step cm', ...[high, over, step].map(v => (100 * v).toFixed(1))].join(' '));
    }
  }
}

/** A low grab must break the guard's stance, release, and still let
 * the player walk while the reaction runs. */
function ankle(name: Character, say: (ok: boolean, text: string) => void) {
  const f = make(name), a = new Answers(), dt = 1 / 60;
  if (f.sheet.unharmed || f.sheet.undead) return;
  f.guard = 1;
  f.intent.look = [0, 0.6, 1];
  for (let i = 0; i < 60; i++) f.tick(dt);
  const height = f.skin.hip[1], grab = { by: 2, from: 0, until: 8, kind: 'ankle', body: B.shin[0],
    at: f.skin.place[f.s.joints.indexOf('shinL')].slice(), way: [0, 0, -1], force: 0.5 };
  let dip = 0;
  for (let t = 0; t < 48; t++) {
    a.step(f, t, { touches: { of: () => t <= grab.until ? [grab] : [] } });
    if (t >= 8) { f.intent.vx = 0.8; f.intent.x += dt * f.intent.vx; }
    f.tick(dt);
    if (t < 18) dip = Math.max(dip, height - f.skin.hip[1]);
  }
  say(f.mode === 'up' && dip > 0.025 && f.skin.hip[0] > 0.2 && !f.pressure && !f.wounds.length,
    name + ' ankle grab while guarding, hip drop and travel cm ' + [dip, f.skin.hip[0]].map(x => (100 * x).toFixed(1)).join(' '));
}
