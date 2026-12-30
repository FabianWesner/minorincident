// node --import tsx tools/filmmotion/life/silhouettes.ts [infected|residents]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { pixar } from '../../filmlab/root';
import { load } from '../load';
import { find } from '../recipes';
import { poseOf, Portrait } from './portrait';
import { register, Scene } from './scene';

const dir = pixar + '/step5/acting2', tmp = dir + '/tmp';
mkdirSync(tmp, { recursive: true });
const w = 88, h = 84, width = w * 10 + 84;
const speeds = [0, 1, 2.8], stages = ['Stand', 'Walk', 'Chase'];
function render(ill: boolean) {
  const title = ill ? 'infected' : 'residents';
  const labels = ill ? ['Rage', 'Lurk', 'Timid', 'Dull', 'Follow'] : ['Brave', 'Curious', 'Scared', 'Frozen', 'Angry'];
  const keys = ill ? [38,39,12,26,18,207,3,28,54,67] : [20,42,12,26,17,25,21,43,95,97];
  const canvas = Buffer.alloc(width * (6 * h + 40) * 3, 244);
  const draw: string[] = [];
  function label(x: number, y: number, text: string) { draw.push('-annotate', '+' + x + '+' + y, text); }
  for (let k = 0; k < 6; k++) label(10, 40 + h * k + 32, stages[k % 3]);
  for (const [j, recipe] of ['clerk', 'sam'].entries()) {
    const name = recipe + (ill ? '-infected' : '');
    register(name);
    const height = load(name).s.height, portrait = new Portrait(find(name).file, tmp);
    for (let col = j; col < 10; col += 2) {
      const o = new Scene(name), look = keys[col], x = 84 + w * col;
      label(x + 10, 4, labels[col >> 1]);
      label(x + 10, 20, recipe + ' ' + look);
      o.me.agent = { key: 40, rng: 123, look };
      o.me.feelings = { fear: 0.32, anger: 0.24, resolve: 0.18, at: 0 };
      if (ill) Object.assign(o.me.infected!, { state: 'chase' });
      const foe = ill ? o.list.get(1)! : o.add(100, 'infected', 0, 3.2, { infected: { state: 'chase' } });
      const mate = o.add(41, ill ? 'infected' : 'civilian', 1.5, 0.4, ill ? { infected: { state: 'chase' } } : { civilian: { state: 'calm' } });
      mate.transform.yaw += 0.86;
      const { figure: f, shown: { life } } = o.body, feet = f.gait.feet.map(foot => ({ ...foot }));
      for (const [row, speed] of speeds.entries()) {
        for (let tick = 0; tick < 90; tick++) {
          const z = o.me.transform.z += speed / 60;
          foe.transform.z = z + 3.2;
          mate.transform.z = z + 0.4;
          o.tick({}, 540);
          f.gait.feet.forEach((foot, i) => {
            const prev = feet[i];
            if (!prev.swing && !foot.swing) assert(Math.hypot(prev.x - foot.x, prev.z - foot.z) < 1e-6);
            Object.assign(prev, foot);
          });
        }
        const pose = poseOf(f, life);
        const point = (joint: string) => pose.place[f.s.joints.indexOf(joint)];
        const vec = (a: string, b: string) => point(a).map((v,i) => (v - point(b)[i]) / height);
        const pitch = (v: number[]) => Math.round(Math.atan2(v[2], v[1]) * 180 / Math.PI);
        console.log(name, look, stages[row], 'steps/s', speed ? (2 / f.gait.cycle).toFixed(2) : 0, 'trunk', pitch(vec('neck','hip')), 'head', pose.turn[f.s.joints.indexOf('head')].map(v=>+v.toFixed(3)), 'hand', vec('handL','hip').map(v=>+v.toFixed(3)));
        const img = portrait.draw(pose, { azimuth: 0.6, elevation: 0.72, tall: height * h / 78, w, h, center: [0, height * 0.49, o.me.transform.z] });
        for (let i = 0; i < w * h; i++) {
          if (img[3*i] === 105 && img[3*i+1] === 105 && img[3*i+2] === 105) continue;
          const at = ((40 + row*h + Math.floor(i/w))*width + x + i%w)*3;
          canvas.fill(0, at, at+3);
          canvas.set(img.subarray(i*3,i*3+3), at + 3*h*width*3);
        }
      }
    }
  }
  execFileSync('magick', ['-size', width+'x'+(6*h+40), '-depth','8','rgb:-','-font','/System/Library/Fonts/Supplemental/Arial.ttf','-gravity','northwest','-pointsize','12', ...draw,dir+'/'+title+'.png'], { input: canvas });
}
for (const ill of [true,false]) if (!process.argv[2] || process.argv[2] === (ill ? 'infected' : 'residents')) render(ill);
