// What of a figure goes through its shield: drawn points inside the plate itself, by joint, and for how long. node --import tsx tools/filmmotion/through.ts riot-infected
import { NodeIO } from '@gltf-transform/core';
import { pixar } from '../filmlab/root';
import { qrot } from './core/math';
import { World } from './core/world';
import { load, make } from './load';
import { shotOf, skinned } from './preview';
import { scenes } from './life/scenes';
const file = pixar + '/step4/shield/riot-shield.glb', P: number[][] = [], tri: number[][] = [];
for (const o of (await new NodeIO().read(file)).getRoot().listNodes()) for (const q of o.getMesh()?.listPrimitives() ?? []) {
  const a = q.getAttribute('POSITION')!, from = P.length, ix = q.getIndices()!;
  for (let i = 0; i < a.getCount(); i++) P.push(a.getElement(i, []).map((n, k) => n * o.getWorldScale()[k] + o.getWorldTranslation()[k]));
  for (let i = 0; i < ix.getCount(); i += 3) tri.push([0, 1, 2].map(k => from + ix.getScalar(i + k)));
}
// The outer face as a table of heights: the furthest out at each place.
const cell = 0.01, thick = 0.012, face = new Map<string, number>();
for (const t of tri) for (let e = 1 / Math.ceil(Math.max(...[0, 1, 2].map(k => Math.hypot(...P[t[k]].map((n, c) => n - P[t[(k + 1) % 3]][c])))) / (0.6 * cell)), u = 0; u <= 1 + 1e-9; u += e) for (let v = 0; u + v <= 1 + 1e-9; v += e) { const p = [0, 1, 2].map(k => P[t[0]][k] * (1 - u - v) + P[t[1]][k] * u + P[t[2]][k] * v), n = `${Math.round(p[0] / cell)},${Math.round(p[1] / cell)}`; face.set(n, Math.max(face.get(n) ?? -9, p[2])); }
for (const who of process.argv.slice(2)) for (const name of ['things-shield', 'things-shoved']) {
  const { glb } = load(who), f = make(who, new World(), undefined, 1), scene = scenes[name], c = f.carried;
  c.take('shield', P.flat());
  const all = new Map<string, { most: number; when: number; ticks: number }>();
  for (let k = 0; k < scene.seconds * 60; k++) {
    scene.act(f, k / 60, 1 / 60); f.tick(1 / 60);
    if (k % 3) continue;
    const { at, turn } = c.shield!, back = [-turn[0], -turn[1], -turn[2], turn[3]], shot = shotOf(f.skin, ''), now = new Map<string, number>();
    for (const m of glb.meshes) {
      const p = skinned(glb, m, shot) as ArrayLike<number>;
      for (let i = 0; i < p.length; i += 3) {
        const l = qrot([0, 0, 0], back, [p[i] - at[0], p[i + 1] - at[1], p[i + 2] - at[2]]), z = face.get(`${Math.round(l[0] / cell)},${Math.round(l[1] / cell)}`);
        if (z === undefined || l[2] > z || l[2] < z - thick) continue;
        const w = (i / 3) * 4;
        let j = 0;
        for (let n = 1; n < 4; n++) if (m.weight[w + n] > m.weight[w + j]) j = n;
        const name = glb.joints[m.joint[w + j]].replace(/(index|middle|little|thumb|hand)(Tip|Twist)?(?=[LR]$)/, 'hand').replace('Twist', '');
        now.set(name, (now.get(name) ?? 0) + 1);
      }
    }
    for (const [n, v] of now) { const a = all.get(n) ?? { most: 0, when: 0, ticks: 0 }; all.set(n, a); if (v > a.most) (a.most = v), (a.when = k / 60); a.ticks += v > 3 ? 3 : 0; }
  }
  console.log(`${who} ${name}: ` + ([...all].filter(([, a]) => a.most > 3).sort((a, b) => b[1].most - a[1].most).map(([n, a]) => `${n} ${a.most} points at ${a.when.toFixed(2)} s, for ${(a.ticks / 60).toFixed(2)} s`).join('; ') || 'nothing goes through the plate'));
}
