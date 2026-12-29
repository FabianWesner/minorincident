// Does every shoe stand on the ground? The lowest point of each foot at rest, on the finished file, may lie 5 mm above or below it.
//   node --import tsx tools/filmfig/kit/floor.ts FILE.glb ..
import { readGlb } from '../../filmmotion/measure';

const most = 0.5; // cm
let bad = 0;
for (const file of process.argv.slice(2)) {
  const g = readGlb(file), who = file.split('/').pop()!.replace('.glb', ''), low: Record<string, number> = {};
  for (const m of g.meshes) for (let i = 0; i < m.position.length / 3; i++) for (let k = 0; k < 4; k++) {
    const S = /^(foot|toe).*([LR])$/.exec(g.joints[m.joint[i * 4 + k]])?.[2];
    if (S && m.weight[i * 4 + k] > .5) low[S] = Math.min(low[S] ?? 9, m.position[i * 3 + 1]);
  }
  for (const S of ['L', 'R']) {
    const cm = low[S] === undefined ? NaN : low[S] * 100, good = Math.abs(cm) <= most; bad += +!good;
    if (!good) console.log(`BAD  ${who} foot ${S}: ${Number.isNaN(cm) ? 'not found' : `lowest point ${Math.abs(cm).toFixed(1)} cm ${cm < 0 ? 'in' : 'above'} the ground`}`);
  }
}
console.log(bad ? `${bad} BAD on the ground` : 'ground good');
process.exit(bad ? 1 : 0);
