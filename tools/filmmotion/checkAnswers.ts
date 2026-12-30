import type { Character } from './cast';
import { B } from './core/skeleton';
import { Answers } from './crowd/street/answers';
import { make } from './load';
import type { Figure } from './core/figure';

export function checkAnswers(name: Character, say: (ok: boolean, text: string) => void, frame?: (f: Figure, label: string) => void) {
  const dt = 1 / 60;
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
