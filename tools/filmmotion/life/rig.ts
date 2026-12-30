// Gives a figure's file the joints it needs for hair, cloth and soft parts: reads any export, writes a new GLB next to it.
//   node --import tsx tools/filmmotion/life/rig.ts IN.glb OUT.glb                                   a figure whose file says itself what moves (scene extras `figure`)
//   node --import tsx tools/filmmotion/life/rig.ts --beds IN.glb OUT.glb                            a finished figure with cords from before they had a bed
//   node --import tsx tools/filmmotion/life/rig.ts [heroine|zombie|alpha|resident] [IN.glb OUT.glb]  the first four, by the table in parts.ts
// Only weights near the moving parts change. What the simulation needs to know travels in the file (scene extras `life`).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Ray, Triangle, Vector3 } from 'three';
import { pixar } from '../../filmlab/root';
import type { Character } from '../cast';
import { readGlb } from '../measure';
import { face, parts, solids, standard, told, type Part, type Pick, type Told } from './parts';
import type { Spec } from './secondary';
import { swings } from './tune';

const home = pixar + '/', sources: Record<Character, string> = {
  heroine: home + 'face-opus/heroine3.glb', zombie: home + 'zombie/zombie2.glb', alpha: home + 'alpha/alpha2-eyes.glb', resident: home + 'face-opus/resident_face.glb',
};
type Mesh = { material: string; name: string; n: number; p: Float32Array; joint: Uint8Array; weight: Float32Array; index: Uint32Array; sway?: Float32Array; piece?: Float32Array; attributes: Record<string, number> };
type Island = { m: Mesh; piece?: string; v: number[]; lo: number[]; hi: number[]; mid: number[] };
const width: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, count: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Cloth = { material: string; p: ArrayLike<number>; joint: ArrayLike<number>; weight: ArrayLike<number>; index: ArrayLike<number> };
/** Cords lie on the trunk's cloth: what carries the cloth under each of their points, and its true way out there. */
export function beds(spec: Spec, meshes: Cloth[]) {
  const swinging = new Set(spec.chains.flatMap(c => c.joints)), flesh = new Map(spec.blobs.map(o => [o.joint, o.parent])), reach = 0.07;
  for (const c of spec.chains) {
    if (c.look !== 'cord' || c.over) continue;
    const near = c.nodes.map(() => [] as { d: number; by: [number, number][]; soft?: [number, number]; out: number[] }[]);
    for (const m of meshes) {
      if (/^(skin|hair|eye|teeth|tongue|rubber|metal)/.test(m.material)) continue;
      for (let i = 0; i < m.index.length; i += 3) {
        const v = [m.index[i], m.index[i + 1], m.index[i + 2]], [a, b, d] = v.map(q => [m.p[q * 3], m.p[q * 3 + 1], m.p[q * 3 + 2]]), mid = a.map((x, k) => (x + b[k] + d[k]) / 3);
        c.nodes.forEach((q, n) => {
          const far = [mid, a, b, d].map(p => dist(p, q)), least = Math.min(...far), corner = v[far.indexOf(Math.min(...far.slice(1))) - 1];
          if (least > reach || v.some(x => [0, 1, 2, 3].some(k => swinging.has(m.joint[x * 4 + k]) && m.weight[x * 4 + k] > 0.05))) return;
          const e = b.map((x, k) => x - a[k]), f = d.map((x, k) => x - a[k]), w = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
          // The outside of the front only, no lining. Soft flesh only shifts, its bone carries the cloth.
          if (w[2] <= 0) return;
          const by = [0, 1, 2, 3].map(k => [m.joint[corner * 4 + k], +m.weight[corner * 4 + k].toFixed(4)] as [number, number]).filter(x => x[1] > 0);
          near[n].push({ d: least, by: by.map(([x, share]) => [flesh.get(x) ?? x, share]), soft: by.filter(x => flesh.has(x[0])).sort((x, y) => y[1] - x[1])[0], out: w });
        });
      }
    }
    if (near.some(l => l.length < 3)) continue;
    c.over = near.map(l => {
      const sum = l.reduce((o, t) => o.map((x, k) => x + t.out[k] * (1 - t.d / reach)), [0, 0, 0]), len = Math.hypot(...sum);
      const { by, soft } = l.reduce((a, t) => (t.d < a.d ? t : a));
      return { by: by.sort((a, z) => z[1] - a[1]), ...(soft ? { soft } : {}), out: sum.map(x => +(x / len).toFixed(4)) };
    });
  }
}

export function rig(who: Character | undefined, file: string, out: string) {
  const b = readFileSync(file), size = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + size).toString()), chunks: Buffer[] = [b.subarray(28 + size, 28 + size + b.readUInt32LE(20 + size))];
  let end = chunks[0].length;
  const said = j.scenes[0].extras?.figure as Told | string | undefined, tells = who ? undefined : typeof said === 'string' ? (JSON.parse(said) as Told) : said;
  if (!who && !tells) throw Error(`${file} does not say what moves: no scene extras "figure"`);
  const read = (i: number) => {
    const a = j.accessors[i], view = j.bufferViews[a.bufferView], c = count[a.type], w = width[a.componentType], stride = view.byteStride ?? c * w, start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0), o = new Float64Array(a.count * c), bin = chunks[0], t = a.componentType;
    for (let k = 0; k < a.count; k++) for (let q = 0; q < c; q++) {
      const at = start + k * stride + q * w, v = t === 5126 ? bin.readFloatLE(at) : t === 5125 ? bin.readUInt32LE(at) : t === 5123 ? bin.readUInt16LE(at) : bin[at];
      o[k * c + q] = a.normalized ? v / (t === 5121 ? 255 : 65535) : v;
    }
    return o;
  };
  const write = (data: Float32Array | Uint8Array, type: string, componentType: number, target?: number) => {
    const pad = Buffer.alloc((4 - (end % 4)) % 4), bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    chunks.push(pad, bytes);
    j.bufferViews.push({ buffer: 0, byteOffset: end + pad.length, byteLength: bytes.length, ...(target ? { target } : {}) });
    end += pad.length + bytes.length;
    return j.accessors.push({ bufferView: j.bufferViews.length - 1, componentType, count: data.length / count[type], type }) - 1;
  };
  const skin = j.skins[0], up: number[] = [];
  if (j.skins.length > 1) throw Error('one skin expected');
  j.nodes.forEach((o: { children?: number[] }, i: number) => o.children?.forEach(c => (up[c] = i)));
  const place = (i: number): number[] => { const t = j.nodes[i].translation ?? [0, 0, 0]; return up[i] === undefined ? t : place(up[i]).map((v, k) => v + t[k]); };
  const names: string[] = skin.joints.map((i: number) => j.nodes[i].name), bind: number[][] = skin.joints.map(place), J = (n: string) => { const i = names.indexOf(n); if (i < 0) throw Error('no joint ' + n); return i; };
  const own = names.length;
  const meshes: Mesh[] = [];
  for (const m of j.meshes) for (const p of m.primitives) {
    const a = p.attributes;
    if (a.JOINTS_0 === undefined) continue;
    const pos = new Float32Array(read(a.POSITION));
    meshes.push({ material: j.materials[p.material].name, name: m.name, n: pos.length / 3, p: pos, joint: Uint8Array.from(read(a.JOINTS_0)), weight: new Float32Array(read(a.WEIGHTS_0)), index: new Uint32Array(read(p.indices)), sway: a._SWAY === undefined ? undefined : new Float32Array(read(a._SWAY)), piece: tells && a._PIECE !== undefined ? new Float32Array(read(a._PIECE)) : undefined, attributes: a });
  }
  // Untouched weights: targets and small pieces look at them.
  const first = new Map(meshes.map(m => [m, { joint: m.joint.slice(), weight: m.weight.slice() }]));
  const islands: Island[] = meshes.flatMap(m => {
    const id = new Int32Array(m.n), seen = new Map<string, number>();
    for (let i = 0; i < m.n; i++) { const k = [0, 1, 2].map(c => Math.round(m.p[i * 3 + c] * 1e4)).join() + (m.piece ? '/' + Math.round(m.piece[i]) : ''); if (!seen.has(k)) seen.set(k, i); id[i] = seen.get(k)!; }
    const p = Int32Array.from({ length: m.n }, (_, i) => i), find = (x: number) => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; };
    for (let i = 0; i < m.index.length; i += 3) for (const k of [1, 2]) p[find(id[m.index[i + k]])] = find(id[m.index[i]]);
    const groups = new Map<number, number[]>();
    for (let i = 0; i < m.n; i++) { const r = find(id[i]); if (!groups.has(r)) groups.set(r, []); groups.get(r)!.push(i); }
    return [...groups.values()].map(v => {
      const lo = [9, 9, 9], hi = [-9, -9, -9];
      for (const i of v) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], m.p[i * 3 + k])), (hi[k] = Math.max(hi[k], m.p[i * 3 + k]));
      return { m, piece: m.piece && tells?.pieces[Math.round(m.piece[v[0]])], v, lo, hi, mid: lo.map((x, k) => (x + hi[k]) / 2) };
    });
  });
  const within = (x: number, r?: [number, number]) => !r || (x >= r[0] && x <= r[1]);
  const chosen = (list: Pick[]) => islands.filter(i => list.some(s => s.pieces ? !!i.piece && s.pieces.includes(i.piece) : !!s.material?.test(i.m.material) && within(i.mid[0], s.x) && within(i.mid[1], s.y) && within(i.mid[2], s.z) && within(i.lo[1], s.low) && within(i.hi[1], s.high) && within(i.lo[2], s.back) && i.v.length >= (s.min ?? 0)));
  const at = (m: Mesh, i: number) => [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]];
  const joint = (name: string, parent: number, p: number[]) => {
    const i = names.push(name) - 1, node = j.nodes.push({ name, translation: p.map((v, k) => v - bind[parent][k]) }) - 1, above = j.nodes[skin.joints[parent]];
    bind.push(p); (above.children ??= []).push(node); skin.joints.push(node);
    return i;
  };
  /** Adds joints to a vertex; `list` = [joint, share], the old ones keep the rest. */
  const touched = new Set<Mesh>(), taken = new Map<Mesh, Uint8Array>(meshes.map(m => [m, new Uint8Array(m.n)]));
  // At a round belly up to seven joints meet and a file keeps four. Cut hard, one point kept the belly and the cloth above it did not, and the shirt came through the vest. So the soft parts are gathered whole and cut once, softly: a joint fades out before it drops out.
  const gathered = new Map<Mesh, Map<number, [number, number][]>>(), soft = (k: number) => /^(belly|flank|lap|ribs)/.test(names[k]);
  const gather = (m: Mesh, i: number, list: [number, number][], rest: number) => {
    const of = gathered.get(m) ?? gathered.set(m, new Map()).get(m)!, old = of.get(i) ?? [0, 1, 2, 3].map(k => [m.joint[i * 4 + k], m.weight[i * 4 + k]] as [number, number]);
    of.set(i, [...list, ...old.map(([k, w]) => [k, w * rest] as [number, number])].filter(x => x[1] > 0));
  };
  const cut = () => {
    for (const [m, of] of gathered) for (const [i, list] of of) {
      // Without a belly nothing changes, nor where the arm holds: there the cloth would be pulled out.
      if (!list.some(([k]) => /^(belly|flank|lap)/.test(names[k])) || list.some(([k, w]) => /^arm/.test(names[k]) && w > 0.2)) continue;
      // What swings far counts more, breath less, and both legs count as one: a point between them must not go with the left alone.
      const legs = list.reduce((n, [k, w]) => n + (/^leg[LR]$/.test(names[k]) ? w : 0), 0), count = ([k, w]: [number, number]) => (/^leg[LR]$/.test(names[k]) ? legs : w * (/^(belly|flank)/.test(names[k]) ? 1.5 : /^ribs/.test(names[k]) ? 0.4 : 1));
      const all = list.map(x => ({ k: x[0], w: x[1], c: count(x) })).sort((x, y) => y.c - x.c), off = 0.5 * (all[4]?.c ?? 0), kept = all.slice(0, 4).map(x => ({ k: x.k, w: x.w * (1 - off / x.c) })), whole = kept.reduce((n, x) => n + x.w, 0);
      for (let q = 0; q < 4; q++) (m.joint[i * 4 + q] = kept[q]?.k ?? 0), (m.weight[i * 4 + q] = (kept[q]?.w ?? 0) / whole);
    }
  };
  const bond = (m: Mesh, i: number, list: [number, number][]) => {
    const sum = list.reduce((n, x) => n + x[1], 0);
    if (sum < 0.004) return;
    const rest = 1 - Math.min(1, sum);
    if (list.some(x => soft(x[0]))) gather(m, i, list, rest);
    const all = [...list, ...[0, 1, 2, 3].map(k => [m.joint[i * 4 + k], m.weight[i * 4 + k] * rest] as [number, number])].filter(x => x[1] > 0.002).sort((x, y) => y[1] - x[1]).slice(0, 4), whole = all.reduce((n, x) => n + x[1], 0);
    for (let k = 0; k < 4; k++) (m.joint[i * 4 + k] = all[k]?.[0] ?? 0), (m.weight[i * 4 + k] = (all[k]?.[1] ?? 0) / whole);
    touched.add(m);
  };
  /** The weights the artist gave to the skin around a place: what a node follows. */
  const follows = (list: Island[], p: number[]) => {
    const near = list.flatMap(i => i.v.map(v => ({ m: i.m, v, d: dist(at(i.m, v), p) }))).sort((x, y) => x.d - y.d).slice(0, 12), sum = new Map<number, number>();
    for (const { m, v } of near) for (let k = 0; k < 4; k++) { const f = first.get(m)!, w = f.weight[v * 4 + k]; if (w) sum.set(f.joint[v * 4 + k], (sum.get(f.joint[v * 4 + k]) ?? 0) + w); }
    const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = top.reduce((n, x) => n + x[1], 0);
    return top.map(([a, w]) => [a, +(w / all).toFixed(4)] as [number, number]);
  };
  /** What a chain lies on: the new weights of the cloth right under each of its points, and which way is out. */
  const under = (hosts: Island[], nodes: number[][]) => {
    const list = hosts.flatMap(h => h.v.map(v => ({ m: h.m, v, p: at(h.m, v) })));
    return nodes.map(q => {
      const h = list.reduce((a, x) => (dist(x.p, q) < dist(a.p, q) ? x : a)), sum = [0, 1, 2, 3].map(k => [h.m.joint[h.v * 4 + k], +h.m.weight[h.v * 4 + k].toFixed(4)] as [number, number]).filter(x => x[1] > 0), l = Math.hypot(q[0], q[2] - bind[J('hip')][2]);
      return { by: sum, out: r([q[0] / l, 0, (q[2] - bind[J('hip')][2]) / l]) };
    });
  };
  const spec: Spec = { figure: who ?? tells!.name, joints: own, chains: [], blobs: [], solids: [], links: [] };
  /** Locks torn into pieces where hidden faces were left out are whole again: the third number of `_SWAY` counts the locks, 0 is none. */
  const bundled = (list: Island[]) => {
    const whole = new Map<string, Island>(), out: Island[] = [];
    for (const i of list) {
      const n = tells && i.m.sway ? Math.round(i.m.sway[i.v[0] * 3 + 2]) : 0, key = i.m.name + '/' + n, o = n ? whole.get(key) : undefined;
      if (!o) { const one = n ? { ...i, v: [...i.v], lo: [...i.lo], hi: [...i.hi] } : i; if (n) whole.set(key, one), parted.set(one, [i]); out.push(one); continue; }
      o.v.push(...i.v); parted.get(o)!.push(i);
      for (let k = 0; k < 3; k++) (o.lo[k] = Math.min(o.lo[k], i.lo[k])), (o.hi[k] = Math.max(o.hi[k], i.hi[k])), (o.mid = o.lo.map((x, k) => (x + o.hi[k]) / 2));
    }
    return out;
  }, parted = new Map<Island, Island[]>();
  const mean = (list: number[][]) => [0, 1, 2].map(k => list.reduce((n, p) => n + p[k], 0) / list.length);
  /** Share of each joint of a chain at a place along it (0 root, `n` tip). */
  const along = (t: number, js: number[]): [number, number][] => js.map((a, i) => [a, (i ? smooth(i - 0.45, i + 0.45, t) : smooth(-0.15, 0.4, t)) * (i < js.length - 1 ? 1 - smooth(i + 0.55, i + 1.45, t) : 1)]);
  /** Small pieces that belong to a big one (stitches, fringe, patches, knots) copy the weights of the nearest place on it. */
  const adopt = (hosts: Island[], reach: number, not: Set<Island>, lies = false) => {
    const list = hosts.flatMap(h => h.v.map(v => ({ m: h.m, v, p: at(h.m, v) }))), box = [0, 1, 2].map(k => [Math.min(...hosts.map(h => h.lo[k])) - reach, Math.max(...hosts.map(h => h.hi[k])) + reach]);
    for (const i of islands) {
      // In a file with names only small loose things are adopted, never what moves by itself.
      if (tells && (!i.piece || loose.has(i.piece) || apart.has(i.piece) || i.v.length > 0.3 * list.length)) continue;
      if (not.has(i) || hosts.includes(i) || /^(skin|hair|eye|teeth)/.test(i.m.material) || i.mid.some((x, k) => x < box[k][0] || x > box[k][1])) continue;
      const pairs = i.v.map(v => { const p = at(i.m, v); let best = list[0], d = 9; for (const h of list) { const e = dist(p, h.p); if (e < d) (d = e), (best = h); } return { v, best, d }; });
      // The piece sits on the host when its nearest point does.
      if (Math.min(...pairs.map(p => p.d)) > reach || (pairs.reduce((n, p) => n + p.d, 0) / pairs.length > reach * 3)) continue;
      // Under an apron (`lies`) half of it has to: the shirt's hem band runs all round and touches the panel only at its sides; taken along, it swung off the shirt as a loop at the back (mrs-alvarez 7.7 cm from the panel, depot-clerk 7.6).
      if (lies && pairs.map(p => p.d).sort((a, b) => a - b)[pairs.length >> 1] > reach) { log.push(`${i.v.length} points at ${r(i.mid)} touch the apron and lie beside it: left there`); continue; }
      // In the artist's weights it has to move like the cloth under it: a pocket edge under a vest belongs to the trousers.
      const alike = pairs.reduce((n, { v, best }) => { const a = first.get(i.m)!, b = first.get(best.m)!; for (let k = 0; k < 4; k++) for (let q = 0; q < 4; q++) if (a.joint[v * 4 + k] === b.joint[best.v * 4 + q]) n += Math.min(a.weight[v * 4 + k], b.weight[best.v * 4 + q]); return n; }, 0) / pairs.length;
      if (alike < 0.37) { log.push(`${i.v.length} points at ${r(i.mid)} move with other cloth (${alike.toFixed(2)}): left there`); continue; }
      not.add(i);
      for (const { v, best } of pairs) for (let k = 0; k < 4; k++) (i.m.joint[v * 4 + k] = best.m.joint[best.v * 4 + k]), (i.m.weight[v * 4 + k] = best.m.weight[best.v * 4 + k]);
      touched.add(i.m);
    }
  };
  const used = new Set<Island>(), log: string[] = [];
  /** Pieces that hang or swing on their own. */
  const loose = new Set((tells?.moving ?? []).filter(m => m.kind !== 'blob' && m.kind !== 'own').flatMap(m => m.on ?? []));
  /** Stays with the body though it lies close to what swings, like the short trousers below a skirt; it still counts as body for the solids. */
  const apart = new Set((tells?.moving ?? []).flatMap(m => (m.more?.apart as string[]) ?? []));
  /** Share of a vertex that hangs on a joint or anything below it, in the artist's weights. */
  const below = (joint: number) => { const parent = skin.joints.map((i: number) => skin.joints.indexOf(up[i])), yes = names.map((_, i) => { let k = i; while (k >= 0 && k !== joint) k = parent[k] ?? -1; return k === joint; }); return (m: Mesh, i: number) => { const f = first.get(m)!; let s = 0; for (let k = 0; k < 4; k++) if (yes[f.joint[i * 4 + k]]) s += f.weight[i * 4 + k]; return s; }; };
  const r = (p: number[]) => p.map(v => +v.toFixed(4));
  const chain = (name: string, look: string, parent: number, js: number[], nodes: number[][], follow?: [number, number][][], hits?: string[]) => spec.chains.push({ name, look, parent, joints: js, nodes: nodes.map(r), follow, hits });
  const build: { [K in Part['kind']]: (p: Extract<Part, { kind: K }>) => void } = {
    own(p) { const js = p.joints.map(J); chain(p.name, p.look, J(p.parent), js, [...js.map(i => bind[i]), p.tip]); },
    strand(p) {
      const list = chosen(p.from);
      if (!list.length) return void log.push(`${p.name}: NOT FOUND`);
      const v = list.flatMap(i => i.v.map(k => ({ m: i.m, k, p: at(i.m, k) }))), hi = Math.max(...v.map(x => x.p[1])), lo = Math.min(...v.map(x => x.p[1])), n = p.joints;
      const nodes = p.path ?? Array.from({ length: n + 1 }, (_, i) => { const y = hi - ((hi - lo) * i) / n, near = v.filter(x => Math.abs(x.p[1] - y) < (hi - lo) / n / 3.2); return near.length ? [mean(near.map(x => x.p))[0], y, mean(near.map(x => x.p))[2]] : [0, y, 0]; });
      const js: number[] = [];
      for (let i = 0; i < n; i++) js.push(joint(p.name + 'abcdefgh'[i], i ? js[i - 1] : J(p.parent), nodes[i]));
      for (const x of v) {
        let t = ((hi - x.p[1]) / (hi - lo)) * n;
        if (p.path) {
          let d = 9;
          for (let k = 0; k < n; k++) { const a = nodes[k], e = nodes[k + 1].map((v, c) => v - a[c]), s = clamp(e.reduce((sum, v, c) => sum + v * (x.p[c] - a[c]), 0) / e.reduce((sum, v) => sum + v * v, 0)), far = dist(x.p, a.map((v, c) => v + e[c] * s)); if (far < d) (d = far), (t = k + s); }
          for (let k = 0; k < 4; k++) (x.m.joint[x.k * 4 + k] = k ? 0 : J(p.parent)), (x.m.weight[x.k * 4 + k] = k ? 0 : 1);
        }
        bond(x.m, x.k, along(t, js));
      }
      list.forEach(i => used.add(i));
      if (!/^hair/.test(p.name)) adopt(list, 0.012, used);
      // The root hangs where the cloth holds it.
      chain(p.name, p.look, J(p.parent), js, nodes, p.path ? undefined : [follows(list, nodes[0])]);
    },
    ring(p) {
      const list = chosen(p.from), [top, ...below] = p.levels, n = p.columns, all = list.flatMap(i => i.v.map(k => ({ m: i.m, k, p: at(i.m, k) })));
      if (!list.length) return void log.push(`${p.name}: NOT FOUND`);
      const own = all.filter(x => x.p[1] < top + 0.03), cx = 0, cz = mean(own.map(x => x.p))[2], angle = (q: number[]) => Math.atan2(q[0] - cx, q[2] - cz), columns: number[][] = [], step = (2 * Math.PI) / n;
      const ids: number[] = [];
      for (let c = 0; c < n; c++) {
        const a = c * step, nodes = p.levels.map(y => {
          // Outer cloth in this direction.
          for (let wide = 0.5; ; wide *= 1.5) { const near = all.filter(x => Math.abs(x.p[1] - y) < 0.05 * wide * 2 && Math.abs(Math.atan2(Math.sin(angle(x.p) - a), Math.cos(angle(x.p) - a))) < step * wide); if (near.length > 5) { const q = mean(near.map(x => x.p)), d = near.reduce((s, x) => s + Math.hypot(x.p[0] - cx, x.p[2] - cz), 0) / near.length; void q; return [cx + Math.sin(a) * d, y, cz + Math.cos(a) * d]; } }
        });
        const js: number[] = [];
        for (let i = 0; i < below.length; i++) js.push(joint(`${p.name}${c + 1}${'abcdefgh'[i]}`, i ? js[i - 1] : J(p.parent), nodes[i]));
        columns.push(js);
        ids.push(spec.chains.length);
        chain(`${p.name}${c + 1}`, p.look, J(p.parent), js, nodes, nodes.map(q => follows(list, q)), p.hits);
      }
      // Neighbours hold each other: cloth does not tear.
      for (let c = 0; c < n; c++) for (let i = 1; i < p.levels.length; i++) spec.links.push([ids[c], ids[(c + 1) % n], i]);
      for (const x of own) {
        const a = (angle(x.p) / step + n) % n, c0 = Math.floor(a) % n, f = smooth(0, 1, a - Math.floor(a));
        let t = 0;
        for (let i = 0; i < below.length; i++) if (x.p[1] <= p.levels[i]) t = i + clamp((p.levels[i] - x.p[1]) / (p.levels[i] - p.levels[i + 1]), 0, 1);
        const s: [number, number][] = [];
        for (const [c, w] of [[c0, 1 - f], [(c0 + 1) % n, f]] as const) for (const [q, v] of along(t, columns[c])) s.push([q, v * w * smooth(top + 0.03, top - 0.03, x.p[1])]);
        bond(x.m, x.k, s);
      }
      list.forEach(i => used.add(i));
      adopt(list, 0.03, used, list.some(i => !!i.piece?.startsWith('apron_')));
      // A bag beside a skirt took the weights of the folds below it corner by corner, and its box came out through its own flap.
      const held = islands.filter(i => i.piece && p.stiff?.includes(i.piece)), sum = new Map<number, number>();
      for (const i of held.filter(i => i.piece === p.stiff![0])) for (const v of i.v) for (let k = 0; k < 4; k++) sum.set(i.m.joint[v * 4 + k], (sum.get(i.m.joint[v * 4 + k]) ?? 0) + i.m.weight[v * 4 + k]);
      const most = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), whole = most.reduce((n, [, w]) => n + w, 0);
      if (whole > 0) for (const i of held) { touched.add(i.m); for (const v of i.v) for (let k = 0; k < 4; k++) (i.m.joint[v * 4 + k] = most[k]?.[0] ?? 0), (i.m.weight[v * 4 + k] = (most[k]?.[1] ?? 0) / whole); }
    },
    locks(p) {
      const list = bundled(chosen(p.from).filter(i => !used.has(i))), most = list.reduce((a, i) => (i.v.length > a.v.length ? i : a)), usual = list.map(i => i.v.length).sort((x, y) => x - y)[list.length >> 1], /** Hair that lies close to the head does not swing; a figure with names may have none. */ cap = tells && most.v.length < 4 * usual ? undefined : most, head = J(p.parent), centre = [bind[head][0], p.whorl[1] - 0.1, p.whorl[2]];
      const locks = list.filter(i => i !== cap && i.v.length > 20).map(i => {
        const far = (q: number[]) => i.v.reduce((a, v) => (dist(at(i.m, v), q) > dist(at(i.m, a), q) ? v : a)), a = far(p.whorl), z = far(at(i.m, a)), [root, tip] = dist(at(i.m, a), p.whorl) < dist(at(i.m, z), p.whorl) ? [a, z] : [z, a], from = at(i.m, root), to = at(i.m, tip), l = dist(from, to);
        const far01 = i.v.map(v => clamp(dist(at(i.m, v), from) / l)), reach = i.m.sway ? i.v.map(v => clamp(i.m.sway![v * 3])) : far01;
        // `_SWAY` says how loose a point is, not where on the lock it sits. The joints go along the free length: from where the lock leaves the head to its tip.
        const off = far01.filter((_, k) => reach[k] > 0.12), start = i.m.sway && off.length ? Math.min(...off) : 0;
        return { i, reach, l, swings: !i.m.sway || off.length > 0, free: far01.map(u => (u - start) / Math.max(1e-3, 1 - start)), dir: to.map((x, k) => x - centre[k]).map((x, _, d) => x / Math.hypot(d[0], d[1], d[2])) };
      });
      // Groups by the way the tips point.
      let mids = Array.from({ length: p.groups }, (_, g) => { const a = (g / p.groups) * 2 * Math.PI; return [Math.sin(a), 0.1, Math.cos(a)]; }), of: number[] = [];
      for (let k = 0; k < 12; k++) {
        of = locks.map(x => mids.reduce((a, m, g) => (dist(m, x.dir) < dist(mids[a], x.dir) ? g : a), 0));
        mids = mids.map((m, g) => { const own = locks.filter((_, i) => of[i] === g); return own.length ? mean(own.map(x => x.dir)) : m; });
      }
      let number = p.first;
      for (let g = 0; g < p.groups; g++) {
        const own = locks.filter((_, i) => of[i] === g);
        if (!own.length) continue;
        if (!own.some(x => x.swings)) continue;
        const all = own.filter(x => x.swings).flatMap(x => x.i.v.map((v, k) => ({ t: x.free[k], p: at(x.i.m, v) })).filter(q => q.t > -0.1)), /** Short locks may not reach the end of the measure: then their farthest points count. */ slice = (a: number, z: number) => { const some = all.filter(x => x.t >= a - (a ? 0 : 0.1) && x.t <= z); return mean((some.length ? some : [...all].sort((x, y) => Math.abs(x.t - (a + z) / 2) - Math.abs(y.t - (a + z) / 2)).slice(0, 12)).map(x => x.p)); }, nodes = p.joints > 1 ? [slice(0, 0.3), slice(0.45, 0.65), slice(0.9, 1)] : [slice(0, 0.35), slice(0.85, 1)], js: number[] = [], name = 'hair' + number++;
        for (let i = 0; i < p.joints; i++) js.push(joint(name + 'ab'[i], i ? js[i - 1] : head, nodes[i]));
        const longest = Math.max(...own.map(x => x.l));
        for (const x of own) x.reach.forEach((t, k) => {
          const s = 0.95 * smooth(0.12, 0.9, t) * smooth(0, 0.6, x.l / longest), second = p.joints > 1 ? smooth(0.45, 0.95, t) : 0;
          bond(x.i.m, x.i.v[k], p.joints > 1 ? [[js[0], s * (1 - second)], [js[1], s * second]] : [[js[0], s]]);
        });
        chain(name, p.look, head, js, nodes);
      }
      if (tells) {
        // Wisps and small locks move like the hair they lie on; the scalp hair under them counts as well, so what lies close to the head stays.
        const big = new Set(locks.map(x => x.i)), under = [...big, ...(cap ? [cap] : [])].flatMap(h => h.v.map(v => ({ m: h.m, v, p: at(h.m, v) })));
        let n = 0;
        if (big.size) for (const i of list) {
          if (big.has(i) || i === cap) continue;
          n++;
          for (const v of i.v) {
            const q = at(i.m, v), near: { h: (typeof under)[0]; d: number }[] = [], sum = new Map<number, number>();
            for (const h of under) { const d = dist(h.p, q); if (near.length < 5 || d < near[4].d) { near.push({ h, d }); near.sort((x, y) => x.d - y.d); near.length = Math.min(5, near.length); } }
            for (const { h, d } of near) for (let k = 0; k < 4; k++) { const w = h.m.weight[h.v * 4 + k] / (d * d + 1e-6); if (w) sum.set(h.m.joint[h.v * 4 + k], (sum.get(h.m.joint[h.v * 4 + k]) ?? 0) + w); }
            const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), whole = top.reduce((n, x) => n + x[1], 0);
            for (let k = 0; k < 4; k++) (i.m.joint[v * 4 + k] = top[k]?.[0] ?? 0), (i.m.weight[v * 4 + k] = (top[k]?.[1] ?? 0) / whole);
          }
          touched.add(i.m);
        }
        log.push(`${p.look}: ${locks.length} locks swing, ${n} small pieces go with them`);
      }
      list.forEach(i => (parted.get(i) ?? [i]).forEach(x => used.add(x)));
    },
    flap(p) {
      const list = chosen(p.from), mine = tells && below(J(p.parent)), a = joint(p.name, J(p.parent), p.root), l = dist(p.root, p.tip), d = p.tip.map((v, k) => (v - p.root[k]) / l);
      if (!list.length) return void log.push(`${p.name}: NOT FOUND`);
      for (const i of list) for (const v of i.v) { const q = at(i.m, v), t = q.reduce((n, x, k) => n + (x - p.root[k]) * d[k], 0) / l; bond(i.m, v, [[a, 0.95 * smooth(0.05, 0.95, t) * (mine ? clamp(mine(i.m, v)) : 1)]]); }
      list.forEach(i => used.add(i));
      adopt(list, 0.012, used);
      chain(p.name, p.look, J(p.parent), [a], [p.root, p.tip]);
    },
    blob(p) {
      const on = [p.parent, ...(p.also ? [p.also] : [])], as = on.map((o, k) => joint(k ? `${p.name}_${o}` : p.name, J(o), p.at)), to = p.also ? J(p.also) : -2, high = names.map((_, k) => { let q = k; while (q >= 0 && q !== to) q = skin.joints.indexOf(up[skin.joints[q]]); return q === to; }), no = names.map(n => !!p.not?.test(n));
      for (const m of meshes) {
        if (p.material && !p.material.test(m.material)) continue;
        const f = first.get(m)!;
        for (let i = 0; i < m.n; i++) {
          if (p.pieces && !(m.piece && p.pieces.includes(tells!.pieces[Math.round(m.piece[i])]))) continue;
          const q = at(m, i), e = Math.hypot(...q.map((x, k) => (x - p.at[k]) / p.size[k]));
          if (e >= 1) continue;
          let free = 1;
          for (let k = 0; k < 4; k++) if (no[f.joint[i * 4 + k]]) free -= f.weight[i * 4 + k];
          const w = p.most * smooth(1, p.full ?? 0, e) * clamp(free);
          if (w < 0.01) continue;
          let up = 0;
          if (p.also) { for (let k = 0; k < 4; k++) if (!no[f.joint[i * 4 + k]] && high[f.joint[i * 4 + k]]) up += f.weight[i * 4 + k]; up = Math.min(1, up / free); }
          bond(m, i, as.map((a, k) => [a, w * (k ? up : 1 - up)]));
        }
      }
      as.forEach((a, k) => spec.blobs.push({ name: names[a], look: p.look, joint: a, parent: J(on[k]), at: r(p.at), ...(p.sag ? { sag: +p.sag.toFixed(4), side: p.side ?? 0 } : {}) }));
    },
  };
  // Soft parts last: they push what is already tied to chains, too.
  const sides: number[] = [], hj = J('head');
  for (const m of meshes) if (/^skin/.test(m.material)) { const f = first.get(m)!; for (let i = 0; i < m.n; i++) for (let k = 0; k < 4; k++) if (f.joint[i * 4 + k] === hj && f.weight[i * 4 + k] > 0.6) sides.push(Math.abs(at(m, i)[0])); }
  const broad = sides.sort((a, b) => a - b)[Math.floor(sides.length * 0.9)], grown = who ? broad / face[who] : 1, big = Math.abs(grown - 1) < 0.05 ? 1 : grown, top = bind[J('head')];
  if (big !== 1) log.push(`head ${big.toFixed(2)} of the measured size`);
  const fitted = (q: number[]) => q.map((v, k) => top[k] + (v - top[k]) * big), range = (b: [number, number] | undefined, k: number) => b?.map(v => top[k] + (v - top[k]) * big) as [number, number] | undefined;
  const fit = (p: Part): Part => {
    if (p.parent !== 'head' || big === 1) return p;
    if (p.kind === 'blob') return { ...p, at: fitted(p.at), size: p.size.map(v => v * big) };
    if (p.kind === 'own') return { ...p, tip: fitted(p.tip) };
    if (p.kind !== 'locks' && p.kind !== 'strand') return p;
    const from = p.from.map(f => ({ ...f, x: range(f.x, 0), y: range(f.y, 1), z: range(f.z, 2), low: range(f.low, 1), high: range(f.high, 1) }));
    return p.kind === 'locks' ? { ...p, from, whorl: fitted(p.whorl) } : { ...p, from };
  };
  const solid = (name: string, from: string, to: string | number[], counts: (m: Mesh, i: number) => boolean) => {
    const a = J(from), start = bind[a], stop = typeof to === 'string' ? bind[J(to)] : to, l = dist(start, stop), d = stop.map((v, k) => (v - start[k]) / l), wide: number[][] = [], side = Math.abs(d[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    // Its own axes: along the bone, to the side, forward.
    const s = side.map((v, k) => v - d[k] * (side[0] * d[0] + side[1] * d[1] + side[2] * d[2])), sl = Math.hypot(...s), u = s.map(v => v / sl), w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const trunk = /^(chest|belly)$/.test(name) ? /^(torso|spine|chest|clavicle[LR])$/ : name === 'head' ? /^head$/ : name === 'pack' ? /^backpackSocket$/ : new RegExp(`^(${from}|${from.replace('leg', 'knee')})$`);
    for (const m of meshes) {
      const f = first.get(m)!;
      for (let i = 0; i < m.n; i++) {
        if (!counts(m, i)) continue;
        let mine = 0;
        for (let k = 0; k < 4; k++) if (trunk.test(names[f.joint[i * 4 + k]])) mine += f.weight[i * 4 + k];
        if (mine < 0.6) continue;
        const q = at(m, i).map((v, k) => v - start[k]), t = (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / l;
        if (t < 0 || t > 1) continue;
        wide.push([q[0] * u[0] + q[1] * u[1] + q[2] * u[2], q[0] * w[0] + q[1] * w[1] + q[2] * w[2]]);
      }
    }
    if (wide.length < 12) { log.push(`solid ${name}: only ${wide.length} points`); return; }
    const q = (k: number, f: number) => wide.map(x => x[k]).sort((x, y) => x - y)[Math.floor(f * (wide.length - 1))];
    const mu = (q(0, 0.04) + q(0, 0.96)) / 2, mw = (q(1, 0.04) + q(1, 0.96)) / 2, ru = (q(0, 0.96) - q(0, 0.04)) / 2, rw = (q(1, 0.96) - q(1, 0.04)) / 2, mid = start.map((v, k) => v + d[k] * l * 0.5 + u[k] * mu + w[k] * mw);
    return { name, joint: a, at: r(mid), axes: [r(u), r(d), r(w)], half: +(l / 2).toFixed(4), wide: +ru.toFixed(4), deep: +rw.toFixed(4) };
  };
  // Patches and fringe that hang on a moving part are no body either; known once the chains are built.
  const hanging = new Map<Mesh, Set<number>>(), hung = (m: Mesh, i: number) => { if (!hanging.size) for (const h of used) { const o = hanging.get(h.m) ?? hanging.set(h.m, new Set()).get(h.m)!; for (const v of h.v) o.add(v); } return !!hanging.get(m)?.has(i); };
  const piece = (m: Mesh, i: number) => tells!.pieces[Math.round(m.piece?.[i] ?? -1)], outside = (m: Mesh, i: number) => !/^(hair|eye|teeth|rubber_lash|lash|tongue)/.test(m.material) && !loose.has(piece(m, i)) && !hung(m, i), bare = (m: Mesh) => /^skin/.test(m.material);
  /** Top of the head without hair and hat. */
  const crown = () => { const h = below(J('head')), y: number[] = []; for (const m of meshes) if (bare(m)) for (let i = 0; i < m.n; i++) if (h(m, i) > 0.6) y.push(m.p[i * 3 + 1]); return [0, y.sort((a, b) => a - b)[Math.floor(y.length * 0.97)], bind[J('head')][2]]; };
  const usual = (name: string, from: string, to: string) => (name === 'head' ? solid(name, from, crown(), (m, i) => bare(m) || (/^hair/.test(m.material) && !loose.has(piece(m, i)))) : (solid(name, from, to, outside) ?? solid(name, from, to, m => !/^hair/.test(m.material))));
  const list = who ? parts[who] : told(tells!);
  if (tells && !list.some(p => p.kind === 'blob' && p.name === 'ribs')) {
    // Breath: the front of the chest, as large as the trunk is there.
    const c = usual('chest', 'chest', 'neck');
    if (c) list.push({ kind: 'blob', name: 'ribs', parent: 'spine', at: r([0, bind[J('chest')][1], c.at[2] + 0.7 * c.deep]), size: r([1.05 * c.wide, bind[J('neck')][1] - bind[J('chest')][1], 1.2 * c.deep]), most: 0.8, not: /^(arm|foreArm|hand|head|neck|leg|backpack)/, look: 'ribs' });
  }
  if (tells && !list.some(p => p.kind === 'blob' && p.name === 'belly')) {
    // A round belly swings after the body: only where the trunk is thick for its height, and the more the thicker.
    const c = usual('belly', 'torso', 'chest'), front = c ? c.at[2] + c.deep - bind[J('torso')][2] : 0, round = c ? smooth(0.165, 0.215, front / bind[J('head')][1]) : 0;
    log.push(`belly ${(front * 100).toFixed(1)} cm in front of the spine, ${((100 * front) / bind[J('head')][1]).toFixed(1)} % of the height to the head: swings ${round.toFixed(2)}`);
    if (c && round > 0.15) {
      const all = { kind: 'blob' as const, not: /^(arm|foreArm|hand|head|neck|leg|shin|backpack)/ }, rump = { ...all, parent: 'hip', also: 'torso', full: 0.3, not: /^(?!(root|hip|torso|spine)$)/ }, sag = 0.62 * c.wide * round;
      list.push({ ...all, name: 'belly', parent: 'torso', at: r([0, c.at[1], c.at[2] + 0.55 * c.deep]), size: r([1.15 * c.wide, 1.5 * c.half + 0.6 * c.deep, 1.1 * c.deep]), most: +(0.9 * round).toFixed(2), look: 'belly', sag: 0.7 * sag });
      // Where the trunk is thickest, mostly at the hem, it hangs on the hip: a side each and the front, which sink when it lies.
      const trunk = below(J('hip')), legs = [below(J('legL')), below(J('legR'))], arms = [below(J('clavicleL')), below(J('clavicleR'))], cloud: number[][] = [];
      for (const m of meshes) if (!/^(hair|eye|teeth)/.test(m.material)) for (let i = 0; i < m.n; i++) if (trunk(m, i) - legs[0](m, i) - legs[1](m, i) - arms[0](m, i) - arms[1](m, i) > 0.7 && m.p[i * 3 + 1] < bind[J('chest')][1]) cloud.push(at(m, i));
      const far = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(0.97 * list.length)], wide = far(cloud.map(p => Math.abs(p[0]))), rim = cloud.filter(p => Math.abs(p[0]) > 0.93 * wide), y = rim.reduce((n, p) => n + p[1], 0) / rim.length, band = cloud.filter(p => Math.abs(p[1] - y) < 0.25 * c.wide), front = far(band.map(p => p[2])), back = -far(band.map(p => -p[2])), mid = (front + back) / 2, deep = (front - back) / 2, high = 1.15 * wide;
      log.push(`thickest at ${(y * 100).toFixed(0)} cm: ${(wide * 200).toFixed(0)} cm wide, ${(deep * 200).toFixed(0)} cm deep`);
      for (const side of [1, -1]) list.push({ ...rump, name: side > 0 ? 'flankL' : 'flankR', at: r([side * 0.9 * wide, y, mid]), size: r([1.05 * wide, high, 1.7 * deep]), most: +(0.9 * round).toFixed(2), look: 'flank', sag, side });
      list.push({ ...rump, name: 'lap', at: r([0, y, mid + 0.95 * deep]), size: r([1.25 * wide, high, 1.2 * deep]), most: +(0.9 * round).toFixed(2), look: 'flank', sag });
    }
  }
  for (const p of list.map(fit).sort((a, z) => Number(a.kind === 'blob') - Number(z.kind === 'blob'))) (build[p.kind] as (p: Part) => void)(p);
  cut();
  // Sample the host after the four-joint cut. A facing a few millimetres
  // inside the armhole can otherwise keep a flank instead of the clavicle.
  const sample = (point: Vector3, hosts: string[], ray?: Ray) => {
    const tri = new Triangle(), hit = new Vector3(), bary = new Vector3();
    let best = ray ? 0.035 : 0.012;
    const weights = new Map<number, number>();
    for (const m of meshes) for (let k = 0; k < m.index.length; k += 3) {
      if (!hosts.includes(piece(m, m.index[k]))) continue;
      const v = m.index.subarray(k, k + 3);
      tri.a.fromArray(m.p, 3 * v[0]); tri.b.fromArray(m.p, 3 * v[1]); tri.c.fromArray(m.p, 3 * v[2]);
      if (ray) {
        if (!ray.intersectTriangle(tri.c, tri.b, tri.a, true, hit)) continue;
      } else tri.closestPointToPoint(point, hit);
      const d = hit.distanceTo(point);
      if (!(d < best) || !tri.getBarycoord(hit, bary)) continue;
      best = d;
      weights.clear();
      v.forEach((corner, c) => {
        for (let q = 4 * corner; q < 4 * corner + 4; q++) weights.set(m.joint[q], (weights.get(m.joint[q]) ?? 0) + bary.getComponent(c) * m.weight[q]);
      });
    }
    return weights;
  };
  const sew = (m: Mesh, vertices: number[], weights: Map<number, number>) => {
    const kept = [...weights].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), total = kept.reduce((n, [, w]) => n + w, 0);
    if (!total) return;
    for (const v of vertices) for (let k = 0; k < 4; k++) {
      m.joint[v * 4 + k] = kept[k]?.[0] ?? 0;
      m.weight[v * 4 + k] = (kept[k]?.[1] ?? 0) / total;
    }
    touched.add(m);
  };
  if (tells) for (const i of islands) {
    if (i.piece === 'vest_facing') {
      for (const v of i.v) sew(i.m, [v], sample(new Vector3(...at(i.m, v)), ['vest_trunk']));
    }
  }
  // A shirt under the facing follows the same bend.
  if (tells?.pieces.includes('vest_facing')) for (const { m, piece: name, v } of islands) {
    if (name !== 'top_trunk' || m.attributes.NORMAL === undefined) continue;
    const normals = read(m.attributes.NORMAL);
    for (const i of v) {
      const p = new Vector3(...at(m, i)), n = new Vector3().fromArray(normals, 3 * i);
      sew(m, [i], sample(p, ['vest_facing'], new Ray(p, n)));
    }
  }
  // The tailor omits the band when a loose top covers it. Follow the
  // shirt along the trouser normal, fading back to the leg at the hem.
  if (tells && !tells.pieces.includes('band') && tells.pieces.includes('top_trunk')) {
    const hem = Math.min(...islands.filter(i => i.piece === 'top_trunk').map(i => i.lo[1]));
    for (const { m, piece: name, v } of islands) {
      if (name !== 'legL' && name !== 'legR') continue;
      if (m.attributes.NORMAL === undefined || hem > bind[J(name)][1]) continue;
      const normals = read(m.attributes.NORMAL);
      const rows = v.filter(i => m.p[3 * i + 1] >= hem - .04).map(i => {
        const p = new Vector3(...at(m, i)), n = new Vector3().fromArray(normals, 3 * i);
        return { i, p, w: sample(p, ['top_trunk'], new Ray(p, n)) };
      });
      const bare = rows.filter(q => !q.w.size);
      for (const { p, i, w } of rows) {
        if (!w.size) continue;
        const share = smooth(0, .03, Math.min(...bare.map(q => p.distanceTo(q.p))));
        for (const [j, x] of w) w.set(j, share * x);
        for (let k = i * 4; k < i * 4 + 4; k++) w.set(m.joint[k], (w.get(m.joint[k]) ?? 0) + (1 - share) * m.weight[k]);
        sew(m, [i], w);
      }
    }
  }
  // On the bend between hip and swinging skirt even a button a millimetre off the
  // placket can get quite different weights. Sew its centre to the finished triangle.
  if (tells && list.some(p => p.kind === 'ring')) for (const i of islands) {
    if (!i.piece || !/^(button_waist|(?:top_|vest_)?button)$/.test(i.piece)) continue;
    const prefix = i.piece.slice(0, -'button'.length);
    const hosts = i.piece === 'button_waist' ? ['band'] : [prefix + 'strip', prefix + 'edge'];
    sew(i.m, i.v, sample(new Vector3(...i.mid), hosts));
  }
  // Skirts move first, what lies on them after.
  const ring = spec.chains.filter(c => c.follow && c.follow.length > 1), rest = spec.chains.filter(c => !ring.includes(c)), skirt = parts[who ?? 'zombie'].find(p => p.kind === 'ring' && p.name === 'skirt');
  spec.links = spec.links.map(([a, z, i]) => [ring.indexOf(spec.chains[a]), ring.indexOf(spec.chains[z]), i]);
  spec.chains = [...ring, ...rest];
  if (tells) for (const p of list) {
    if (p.kind !== 'strand' || !p.over) continue;
    const on = list.find(x => x.kind === 'ring' && x.name === p.over), c = rest.find(x => x.name === p.name);
    if (on?.kind !== 'ring') throw Error(`${tells.name}: ${p.name} lies over "${p.over}", which is no ring`);
    if (c) c.over = under(chosen(on.from), c.nodes);
  }
  else if (skirt?.kind === 'ring') for (const c of rest) if (c.look === 'sash') c.over = under(chosen(skirt.from), c.nodes);
  if (who) for (const [name, from, to, material] of solids[who]) { const o = solid(name, from, to, m => material.test(m.material)); if (o) spec.solids.push(o); }
  else {
    const extra = tells!.solids ?? [], touch = new Set(spec.chains.flatMap(c => c.hits ?? swings[c.look].hits ?? []));
    for (const [name, from, to] of standard) if (touch.has(name) && !extra.some(e => e[0] === name)) { const o = usual(name, from, to); if (o) spec.solids.push(o); }
    for (const [name, from, to, on, share] of extra.filter((e, k) => !extra.some((x, q) => q > k && x[0] === e[0]))) { const o = solid(name, from, to, on?.length ? (m, i) => on.includes(piece(m, i)) : outside); if (o && share) (o.wide = +(o.wide * share).toFixed(4)), (o.deep = +(o.deep * share).toFixed(4)); if (o) spec.solids.push(o); }
  }
  beds(spec, meshes);
  // New weights, bind matrices and what the simulation reads.
  for (const m of touched) { m.attributes.JOINTS_0 = write(m.joint, 'VEC4', 5121, 34962); m.attributes.WEIGHTS_0 = write(m.weight, 'VEC4', 5126, 34962); }
  const old = read(skin.inverseBindMatrices), all = new Float32Array(names.length * 16);
  all.set(old);
  for (let i = own; i < names.length; i++) all.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bind[i][0], -bind[i][1], -bind[i][2], 1], i * 16);
  skin.inverseBindMatrices = write(all, 'MAT4', 5126);
  (j.scenes[0].extras ??= {}).life = JSON.stringify(spec);
  j.buffers[0].byteLength = end;
  const head = Buffer.from(JSON.stringify(j)), headPad = Buffer.alloc((4 - (head.length % 4)) % 4, 0x20), tail = Buffer.alloc((4 - (end % 4)) % 4), lengths = [head.length + headPad.length, end + tail.length], intro = Buffer.alloc(20), part = Buffer.alloc(8);
  intro.write('glTF'); intro.writeUInt32LE(2, 4); intro.writeUInt32LE(28 + lengths[0] + lengths[1], 8); intro.writeUInt32LE(lengths[0], 12); intro.write('JSON', 16);
  part.writeUInt32LE(lengths[1], 0); part.write('BIN\0', 4);
  writeFileSync(out, Buffer.concat([intro, head, headPad, part, ...chunks, tail]));
  return { own, joints: names.length, chains: spec.chains.length, blobs: spec.blobs.length, solids: spec.solids.map(s => `${s.name} ${(s.wide * 100).toFixed(1)}x${(s.deep * 100).toFixed(1)}`), log, spec };
}
/** Only the beds of the cords, for a figure that was finished before they existed: its mesh and joints stay byte for byte. */
export function bedded(file: string, out: string) {
  const b = readFileSync(file), size = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + size).toString()), extras = j.scenes[0].extras, spec = JSON.parse(extras.life) as Spec, before = spec.chains.filter(c => c.over).length;
  beds(spec, readGlb(file).meshes.map(m => ({ material: m.material, p: m.position, joint: m.joint, weight: m.weight, index: m.index })));
  extras.life = JSON.stringify(spec);
  const head = Buffer.from(JSON.stringify(j)), pad = Buffer.alloc((4 - (head.length % 4)) % 4, 0x20), rest = b.subarray(20 + size), intro = Buffer.from(b.subarray(0, 20));
  intro.writeUInt32LE(20 + head.length + pad.length + rest.length, 8); intro.writeUInt32LE(head.length + pad.length, 12);
  writeFileSync(out, Buffer.concat([intro, head, pad, rest]));
  return spec.chains.filter(c => c.over).length - before;
}
if (process.argv[1]?.endsWith('rig.ts') && process.argv[2] === '--beds') console.warn(`${bedded(process.argv[3], process.argv[4])} cords got a bed`);
else if (process.argv[1]?.endsWith('rig.ts')) {
  const args = process.argv.slice(2), named = !args[0]?.endsWith('.glb'), [who, a, z] = named ? args : [undefined, ...args];
  mkdirSync(home + 'life', { recursive: true });
  if (!named && !z) throw Error('rig.ts IN.glb OUT.glb');
  for (const w of (who ? [who] : named ? Object.keys(parts) : [undefined]) as (Character | undefined)[]) { const { spec, ...o } = rig(w, a ?? sources[w!], z ?? `${home}life/${w}.glb`); console.warn(spec.figure, JSON.stringify(o), '\n  ', spec.chains.map(c => c.name + ':' + c.nodes.map(n => n.map(v => v.toFixed(2)).join(' ')).join(' | ')).join('\n   ')); }
}
