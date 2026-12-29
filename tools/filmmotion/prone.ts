// Who crawls from the start (`prone` in the sheet): node --import tsx tools/filmmotion/prone.ts crawler [--w 230] [--az 0.9]
import { pixar } from '../filmlab/root';
import { sheetOf } from './cast';
import { Puppet } from './core/puppet';
import { World } from './core/world';
import { calm } from './core/gait';
import { Figure } from './core/figure';
import type { Limb } from './core/limbs';
import { load } from './load';
import { shotOf, strip, type Shot } from './preview';
const a = process.argv.slice(2), opt = (n: string, d: string) => { const i = a.indexOf('--' + n); return i < 0 ? d : a.splice(i, 2)[1]; };
const w = Number(opt('w', '230')), az = Number(opt('az', '0.9'));
for (const who of a) {
  const { glb, s } = load(who), sheet = { ...sheetOf(who), prone: true, lost: opt('lost', '').split(',').filter(Boolean) as Limb[] }, shots: Shot[] = [], moments: [number, string][] = [[0, 'first moment'], [0.5, ''], [1.5, 'crawls'], [2, ''], [2.5, ''], [3, ''], [4.2, 'pushed'], [4.6, ''], [6.5, 'crawls on'], [7.5, ''], [8.7, 'dies'], [11, 'lies']];
  let jump = 0, when = 0, up = 0, way = 0, low = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const f = new Figure(s, sheet, new World(), seed, calm()), p = new Puppet(f); let was: number[][] | undefined;
    p.goal = { x: 0, z: 30, run: false };
    for (let k = 0; k <= 11 * 60; k++) {
      const t = k / 60;
      if (k === 240) f.fall(0.5, -0.7); if (k === 510) f.die();
      p.tick(1 / 60);
      const at = f.skin.place.map(x => x.slice());
      if (was && t < 4) for (const [j, x] of at.entries()) { const d = Math.hypot(...x.map((n, c) => n - was![j][c])); if (d > jump) (jump = d), (when = t); }
      was = at; if (k < 240) up = Math.max(up, at[s.joints.indexOf('hip')][1]);
      if (k === 239) way += f.skin.hip[2] / 4;
      const h = f.mode === 'up' || f.mode === 'rise'; if (h) low++;
      const m = moments[shots.length]; if (seed === 1 && m && t + 1e-6 >= m[0]) shots.push(shotOf(f.skin, m[1]));
    }
  }
  console.log(`${who}: goes ${way.toFixed(2)} m in 4 s, hip never higher than ${(up * 100).toFixed(0)} cm, on its feet in ${low} ticks, no joint moves more than ${(jump * 100).toFixed(1)} cm in a step (at ${when.toFixed(2)} s)`);
  strip(`${pixar}/step4/carried/prone-${who}.jpg`, [{ glb, shots }], new World(), { azimuth: az, tall: s.height * 0.95, w, h: Math.round(w * 0.8), columns: 6 });
}
