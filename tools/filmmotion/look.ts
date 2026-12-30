// Movement only, without cloth and hair in motion: knees come through a skirt here, not on the page.
// Quick strips: node --import tsx tools/filmmotion/look.ts walk,run [heroine] [--n 12] [--az 1.1] [--from 0 --to 1] [--tall 1.9]
import { pixar } from '../filmlab/root';
import { cases } from './cases';
import { load, make } from './load';
import { tools } from './core/actions';
import type { Figure } from './core/figure';
import { qrot } from './core/math';
import type { Character } from './cast';
import { World } from './core/world';
import { shotOf, strip, type Shot } from './preview';

const a = process.argv.slice(2), opt = (n: string, d: string) => {
  const i = a.indexOf('--' + n);
  return i < 0 ? d : a.splice(i, 2)[1];
};
const n = Number(opt('n', '12')), az = Number(opt('az', '1.1')), from = opt('from', ''), to = opt('to', ''), tall = Number(opt('tall', '0')), tag = opt('tag', ''), cols = opt('columns', '6'), w = Number(opt('w', '340'));
/** The weapon in the hand and the place it should meet. */
const props = (f: Figure) => {
  const j = f.s.joints.indexOf('weaponSocketR'), p = f.skin.place[j], h = f.drawn.subarray(36, 40), t = f.actor.tool, gun = t === tools.pistol, at = (v: number[]) => (qrot([0, 0, 0], h, v) as number[]).map((x, k) => x + p[k]);
  return { mark: f.actor.target, prop: t === tools.none ? [] : gun ? [{ from: at([0, 0.03, 0.1]), to: at([0, -0.2, 0.1]), r: 0.018 }, { from: at([0, 0, -0.03]), to: at([0, 0, 0.1]), r: 0.016 }] : [{ from: at([0, 0, -0.16]), to: at([0, 0, 0.74]), r: 0.032 }] };
};
for (const name of a[0].split(',')) {
  const c = cases[name], who = (a[1] ?? c.who ?? 'heroine') as Character, world = c.world?.() ?? new World(), f = make(who, world), { glb, s } = load(who), shots: Shot[] = [];
  if (s.joints.some(j => /^(skirt|sash)/.test(j))) console.warn(`${who}: the skirt hangs still in these strips, knees may show through it. In the page and the street the cloth gives way.`);
  const t0 = from ? Number(from) : (c.at?.[0] ?? 0), t1 = to ? Number(to) : (c.at?.[1] ?? c.seconds), dt = 1 / 60;
  let next = 0;
  for (let k = 0; k <= Math.round(t1 * 60) && shots.length < n; k++) {
    const t = k * dt;
    c.act(f, t, dt);
    f.tick(dt);
    if (t + 1e-6 >= t0 + (next * (t1 - t0)) / Math.max(1, n - 1)) { shots.push(shotOf(f.skin, `${name} ${t.toFixed(2)}`, props(f))); next++; }
  }
  strip(`${pixar}/motion/quick/${who}-${name}${tag}.jpg`, [{ glb, shots }], world, { azimuth: az, tall: tall || s.height * 1.22, w, h: Math.round(w * 1.15), columns: Number(cols), ...(c.view ?? {}) });
}
