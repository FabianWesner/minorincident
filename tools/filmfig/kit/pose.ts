import { readFileSync } from 'node:fs';
// The clothes of a finished figure as one welded mesh, and their points in motion: for the checks under.ts and turned.ts
import { cases } from '../../filmmotion/cases';
import { sheetOf } from '../../filmmotion/cast';
import { Figure } from '../../filmmotion/core/figure';
import { calm } from '../../filmmotion/core/gait';
import { qrot } from '../../filmmotion/core/math';
import { World } from '../../filmmotion/core/world';
import { persona, type Expression } from '../../filmmotion/life/face';
import { Life } from '../../filmmotion/life/life';
import { Posture } from '../../filmmotion/life/posture';
import type { Spec } from '../../filmmotion/life/secondary';
import { readGlb, skeletonOf } from '../../filmmotion/measure';
import { find } from '../../filmmotion/recipes';

export type V = [number, number, number];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** way along n from p to the triangle abc if one meets it from behind, that is if it lies above p; with the place on it */
export function lid(p: V, n: V, a: V, b: V, c: V): [number, number, number] | undefined {
  const e = sub(b, a), f = sub(c, a), h = cross(n, f), D = dot(e, h); if (D > -1e-12) return;
  const o = sub(p, a), u = dot(o, h) / D, q = cross(o, e), v = dot(n, q) / D, l = dot(f, q) / D; return u >= 0 && v >= 0 && u + v <= 1 && l > 0 ? [l, u, v] : undefined;
}

export function load(file: string) {
  const who = file.split('/').pop()!.replace('.glb', ''); try { sheetOf(who); } catch { find(who); }
  const g = readGlb(file), s = skeletonOf(g, sheetOf(who).kg), P: V[] = [], W: [number, number][][] = [], T: [number, number, number][] = [], weld = new Map<string, number>();
  for (const m of g.meshes) if (!/skin|hair|eye|teeth/.test(m.material)) {
    const id: number[] = [];
    for (let i = 0; i < m.position.length / 3; i++) {
      const p = [0, 1, 2].map(k => m.position[i * 3 + k]) as V, key = p.map(v => Math.round(v * 5e4)).join(); let q = weld.get(key);
      if (q === undefined) { weld.set(key, (q = P.length)); P.push(p); const w: [number, number][] = []; for (let k = 0; k < 4; k++) if (m.weight[i * 4 + k] > .001) w.push([m.joint[i * 4 + k], m.weight[i * 4 + k]]); const all = w.reduce((a, b) => a + b[1], 0); W.push(w.map(([b, v]) => [b, v / all])); }
      id.push(q);
    }
    for (let i = 0; i < m.index.length; i += 3) { const t = [0, 1, 2].map(k => id[m.index[i + k]]) as [number, number, number]; if (new Set(t).size === 3) T.push(t); }
  }
  if (!T.length) throw new Error(`${who}: no clothes found, nothing to check`);
  const up = P.map((_, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const [a, b, c] of T) (up[root(a)] = root(b)), (up[root(b)] = root(c));
  const raw = readFileSync(file), told = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras?.life, spec = (typeof told === 'string' ? JSON.parse(told) : told) as Spec | undefined;
  return { who, spec, g, s, P, W, T, root, size: Math.max(...P.map(p => p[1])) / 1.4 };
}

const bent: Record<string, object> = { down: {}, crouch: { crouch: .45, hunch: .55 } };
/** The scenes run with hair and cloth swinging (life) when the name begins with `live-`, else with the bare joints. Calls `see` every `each` frames of every scene: at = a point where the bones carry it, turn = a direction fixed to that point */
export function play({ who, spec, s, P, W, size }: ReturnType<typeof load>, scenes: string[], each: number, see: (when: string, at: (i: number) => V, turn: (i: number, n: V) => V) => void) {
  for (const scene of scenes) {
    const lively = scene.startsWith('live-') && spec, name = scene.replace(/^live-/, ''), mood = name.startsWith('mood-') ? (name.slice(5) as Expression) : undefined, c = (cases as Record<string, { act: (f: unknown, t: number, dt: number) => void; seconds?: number; world?: () => World }>)[name]; if (!mood && !bent[name] && !c) throw Error(`no scene ${name}`);
    const sheet = { ...sheetOf(who), ...bent[name] }, f = new Figure(s, sheet, c?.world?.() ?? new World(), 1, calm()), life = mood && new Posture(f), swing = lively && new Life(f, who, spec!), bow = mood ? persona(sheet.persona ?? who, sheet.undead, sheet.heavy).bow : 1, end = c ? Math.min(c.seconds ?? 6, 6) : 2.5; if (bent[name]) f.intent.look = [0, 0, .42 * size];
    for (let k = 0, t = 0; t < end; k++, t += 1 / 60) {
      c?.act(f, t, 1 / 60); f.tick(1 / 60); if (swing) swing.tick(1 / 60); life?.tick(1 / 60, mood, 1, 0, 0, 0, 0, !!sheet.undead, bow); if (k % each) continue; const Q: V[] = [];
      const turn = (i: number, n: V): V => { const r: V = [0, 0, 0]; for (const [b, w] of W[i]) { const v = qrot([0, 0, 0], f.skin.world[b], n); for (let e = 0; e < 3; e++) r[e] += w * v[e]; } return r; };
      const at = (i: number): V => (Q[i] ??= (() => { const p: V = [0, 0, 0]; for (const [b, w] of W[i]) { const v = qrot([0, 0, 0], f.skin.world[b], sub(P[i], s.bind[b] as V)); for (let e = 0; e < 3; e++) p[e] += w * (v[e] + f.skin.place[b][e]); } return p; })());
      see(`${scene} ${t.toFixed(1)} s`, at, turn);
    }
  }
}
