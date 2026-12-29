// Does the good leg pull up visibly when the figure crawls without the other one? On the finished file, against today's figure.
//   node --import tsx tools/filmfig/kit/crawl.ts FILE.glb --against=TODAY.glb [--motion=ROOT]      (ROOT: another state of the movement, a folder with tools/filmmotion)
// The bend of the knee says nothing: a leg that lies flat like a frog's bends as far and looks straight from the side, behind the stump of the other one.
// What the eye sees is the knee coming up over the hip. At least 80 % of today's height over the hip joint, on average and at its highest, for every cut, and
// 80 % of the bend; where today's knee is hardly over the hip or under it, a share says nothing and half a centimetre (or degree) is let off. Candidate 4 of resident A has to fail (his knee 6 cm over the hip, today's 9; both bend 102 degrees).
import { fileURLToPath } from 'node:url';

const arg = process.argv.slice(2), opt = (n: string) => arg.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3), root = opt('motion') ?? fileURLToPath(new URL('../../..', import.meta.url)), least = .8;
const load = (p: string) => import(`${root}/tools/filmmotion/${p}`), { sheetOf } = await load('cast.ts'), { Figure } = await load('core/figure.ts'), { Puppet } = await load('core/puppet.ts'), { calm } = await load('core/gait.ts'), { World } = await load('core/world.ts'), { readGlb, skeletonOf } = await load('measure.ts'), { B } = await load('core/skeleton.ts'), { find } = await load('recipes.ts');
const cuts: [string, number[], 'L' | 'R'][] = [['left shin', [B.shin[0]], 'R'], ['right shin', [B.shin[1]], 'L'], ['left leg', [B.leg[0]], 'R'], ['right leg', [B.leg[1]], 'L'], ['left leg and right hand', [B.leg[0], B.fore[1]], 'R']];
/** Knee over the hip joint in cm, mean and 90th percentile, and the mean bend of the knee in degrees; 4 s from the third second on, four runs. */
const measure = (file: string) => {
  const who = file.split('/').pop()!.replace('.glb', ''); try { sheetOf(who); } catch { find(who); }
  const sheet = sheetOf(who), g = readGlb(file), s = skeletonOf(g, sheet.kg), J = (n: string) => s.joints.indexOf(n);
  return cuts.map(([, off, S]) => {
    const bend: number[] = [], high: number[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const f = new Figure(s, sheet, new World(), seed, calm()), p = new Puppet(f); for (let k = 0; k < 60; k++) p.tick(1 / 60);
      for (const b of off) f.cut(b); p.goal = { x: 0, z: 60, run: false };
      for (let k = 0; k < 900 && !(f.mode === 'crawl' && f.since > 7); k++) {
        p.tick(1 / 60); if (f.mode !== 'crawl' || f.since < 3) continue;
        const [a, b, c] = ['leg', 'shin', 'foot'].map(n => f.skin.place[J(n + S)]), u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - b[k]);
        high.push((b[1] - a[1]) * 100); bend.push(Math.acos(Math.max(-1, Math.min(1, u.reduce((n, x, k) => n + x * v[k], 0) / Math.hypot(...u) / Math.hypot(...v)))) * 57.3);
      }
    }
    const mean = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length; if (!bend.length) return [NaN, NaN, NaN]; // never got to crawl
    return [mean(high), high.sort((x, y) => x - y)[Math.floor(.9 * high.length)], mean(bend)];
  });
};
const today = opt('against') ? measure(opt('against')!) : undefined; let bad = 0;
for (const file of arg.filter(a => !a.startsWith('--'))) measure(file).forEach((m, i) => {
  const t = today?.[i], hard = Number.isNaN(m[0]) || (!!t && m.some((v, k) => v < t[k] - Math.max((1 - least) * t[k], .5))); bad += +hard;
  console.log(`${hard ? 'BAD  ' : ''}${file.split('/').pop()!.replace('.glb', '')} without ${cuts[i][0]}: knee ${m[0].toFixed(1)} cm over the hip, ${m[1].toFixed(1)} at its highest, bent ${m[2].toFixed(0)} deg${t ? ` (today ${t[0].toFixed(1)}, ${t[1].toFixed(1)}, ${t[2].toFixed(0)}: ${m.map((v, k) => (100 * v / t[k]).toFixed(0)).join(', ')} %)` : ''}`);
});
console.log(bad ? `${bad} BAD crawls` : 'crawl good'); process.exit(bad ? 1 : 0);
