// Measures every case on every figure: node --import tsx tools/filmmotion/test.ts [case,case] [figure]
//   slide  how far the contact point of a standing foot moves per frame, mm (skin points of the shoe that touch the ground)
//   sink   deepest skin point below ground or in a wall, mm     over  angle beyond a joint's limit, degrees
//   jerk   fastest change of a joint's turning speed in one tick, rad/s per tick, 99.9th percentile and largest
//   gain   energy a falling or lying body wins out of nothing (more than its lowest so far), joule per kg; muscles may win a little
//   hip    distance of the hip from the game's place while standing, cm     gap  worst joint gap, mm
import { cases } from './cases';
import { load, make } from './load';
import type { Character } from './cast';
import { qrot } from './core/math';
import { limits, N } from './core/skeleton';
import { World } from './core/world';

const part = ['hip', 'torso', 'chest', 'neck', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const [only, who] = process.argv.slice(2), log = console.warn, bad: string[] = [];
const rows: Record<string, unknown>[] = [];
for (const [name, c] of Object.entries(cases)) {
  if (only && only !== 'all' && !only.split(',').includes(name)) continue;
  for (const figure of who ? [who as Character] : ([c.who ?? 'heroine'] as Character[])) {
    const world = c.world?.() ?? new World(), f = make(figure, world), { glb } = load(figure), dt = 1 / 60;
    const shoe: Record<string, { m: number; i: number }[]> = { footL: [], footR: [] };
    glb.meshes.forEach((m, k) => {
      for (let i = 0; i < m.position.length / 3; i++) {
        const j = glb.joints[m.joint[i * 4]];
        for (const side of ['L', 'R']) if ((j === 'foot' + side || j === 'toe' + side) && m.position[i * 3 + 1] < 0.03) shoe['foot' + side].push({ m: k, i });
      }
    });
    const vertex = (m: number, i: number) => {
      const g = glb.meshes[m], o = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const w = g.weight[i * 4 + k], j = g.joint[i * 4 + k];
        if (!w) continue;
        const p = qrot([0, 0, 0], f.skin.world[j], [0, 1, 2].map(a => g.position[i * 3 + a] - glb.bind[j][a]));
        for (let a = 0; a < 3; a++) o[a] += w * (p[a] + f.skin.place[j][a]);
      }
      return o;
    };
    const slide: number[] = [], jerk: number[] = [], last = new Float64Array(N * 3), lastW = new Float64Array(N * 3), touched: Record<string, Map<number, number[]>> = { footL: new Map(), footR: new Map() };
    let sink = 0, over = 0, hip = 0, gap = 0, where = '', spent = 0, tip = '';
    const n = [0, 0, 0], gone = new Set<number>();
    let lowest = Infinity, gain = 0;
    let miss: number | string = '';
    for (let k = 0; k < c.seconds * 60; k++) {
      c.act(f, k * dt, dt);
      const t0 = performance.now();
      f.tick(dt);
      spent += performance.now() - t0;
      const ac = f.actor;
      if (ac.name && ac.target && ac.hitAt > 0 && Math.abs(ac.t - ac.hitAt) < 1e-6 && miss === '') {
        // The drawn body at the tick of the blow against the place it should meet.
        const from = { Q: Array.from({ length: N }, (_, b) => [...f.drawn.subarray(b * 4, b * 4 + 4)]), at: Array.from({ length: N }, (_, b) => f.skin.place[f.s.joints.indexOf(part[b])]) };
        const tip = ac.tip(from as never, [0, 0, 0]);
        if (ac.name === 'aim') {
          // Aiming has no contact: the angle between the barrel and the line from the wrist to the target instead.
          const h = from.at[9], d = ac.target.map((x, a) => x - h[a]), r = qrot([0, 0, 0], from.Q[9], [0, -1, 0]), l = Math.hypot(...d);
          miss = ((Math.acos(Math.min(1, (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / l)) * 180) / Math.PI).toFixed(1) + ' deg';
        } else miss = +(Math.hypot(...tip.map((x, a) => x - ac.target![a])) * 100).toFixed(1);
      }
      const up = f.mode === 'up' && f.since > 0.2;
      if (f.body.X.some(v => !Number.isFinite(v))) { bad.push(`${figure} ${name}: not a number at ${k}`); break; }
      for (let b = 0; b < N; b++) if (!f.body.alive[b]) gone.add(f.s.joints.indexOf(part[b]));
      if (gone.size) for (let j = 0; j < glb.joints.length; j++) if (gone.has(glb.parents[j])) gone.add(j);
      if (f.mode !== 'fall' || f.since < 0.35) lowest = Infinity;
      else {
        let e = 0;
        for (let b = 0; b < N; b++) if (f.body.alive[b]) {
          const v = f.body.V, o = b * 3, m = 1 / f.body.im[b];
          e += m * (9.81 * f.body.X[o + 1] + 0.5 * (v[o] ** 2 + v[o + 1] ** 2 + v[o + 2] ** 2));
        }
        e /= f.s.total;
        lowest = Math.min(lowest, e);
        gain = Math.max(gain, e - lowest);
      }
      ['footL', 'footR'].forEach((foot, side) => {
        if (!f.body.alive[side ? 15 : 12]) return;
        const now = new Map<number, number[]>(), stands = up && !f.gait.feet[side].swing;
        shoe[foot].forEach(({ m, i }, id) => {
          const p = vertex(m, i), d = world.depth(n, p[0], p[1], p[2]);
          if (d * 1000 > sink) (sink = d * 1000), (where = `${foot} ${(k / 60).toFixed(2)}`);
          if (stands && world.top(p[0], p[2]) > p[1] - 0.004) now.set(id, p);
        });
        const moved: number[] = [];
        for (const [id, p] of now) {
          const q = touched[foot].get(id);
          if (q) moved.push(Math.hypot(p[0] - q[0], p[2] - q[2]) * 1000);
        }
        // The point it stands on: the one that moves least.
        if (moved.length > 2) slide.push(moved.sort((a, b) => a - b)[Math.floor(moved.length * 0.25)]);
        touched[foot] = now;
      });
      if (k % 4 === 0)
        glb.meshes.forEach((m, mi) => {
          if (/hair/.test(m.material)) return;
          for (let i = 0; i < m.position.length / 3; i += 5) {
            if (gone.has(m.joint[i * 4])) continue;
            const p = vertex(mi, i), d = world.depth(n, p[0], p[1], p[2]);
            if (d * 1000 > sink) (sink = d * 1000), (where = `${glb.joints[m.joint[i * 4]]} ${(k / 60).toFixed(2)}`);
          }
        });
      for (let b = 1; b < N; b++) {
        if (!f.body.alive[b]) continue;
        const a = f.body.bend(b, f.drawn), m = limits[b], o = (Math.max(m[0] - a[0], a[0] - m[1], m[2] - a[1], a[1] - m[3], m[4] - a[2], a[2] - m[5], 0) * 180) / Math.PI;
        if (o > over) (over = o), (tip = `${b} ${(k / 60).toFixed(2)}`);
        const d = Math.hypot(...[0, 1, 2].map(x => f.body.W[b * 3 + x] - lastW[b * 3 + x] - (lastW[b * 3 + x] - last[b * 3 + x])));
        if (k > 3) jerk.push(d);
      }
      last.set(lastW);
      lastW.set(f.body.W);
      if (up) hip = Math.max(hip, Math.hypot(f.skin.hip[0] - f.intent.x, f.skin.hip[2] - f.intent.z) * 100);
      gap = Math.max(gap, f.body.gap() * 1000);
    }
    const q = (l: number[], p: number) => +(l.sort((a, b) => a - b)[Math.floor(p * (l.length - 1))] ?? 0).toFixed(2);
    rows.push({ figure, case: name, slideP95: q(slide, 0.95), slideMax: q(slide, 1), sink: +sink.toFixed(1), where, over: +over.toFixed(1), at: tip, jerk: q(jerk, 0.999), jerkMax: q(jerk, 1), missCm: miss, hipCm: +hip.toFixed(1), gap: +gap.toFixed(1), gain: +gain.toFixed(2), ms: +(spent / (c.seconds * 60)).toFixed(4) });
  }
}
console.table(rows);
if (bad.length) log(bad.join('\n'));
