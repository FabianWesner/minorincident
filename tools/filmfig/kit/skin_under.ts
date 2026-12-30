// Skin under a shirt is shirt. At neck, chest and back every piece of skin that lies further in from the bare skin than a finger's width takes the colour and the kind of the cloth it lies under.
// Why: clothes keep a strip of skin under every edge one can look into (sweater.throat, 3.5 cm), and a collar's leaf, a cardigan or a vest covers it only while the figure stands still. When it falls or bends, a slit opens between two garments, and the strip looked out of it.
// A real shirt goes on under its collar, so nothing is missing now when the slit opens. What one sees stays as built; the border is cut clean through the triangles. Arms keep their skin for cuts and wounds, and so does every tear that is meant.
// Works on any finished file, whatever is worn. figure.sh: after rig.ts and surface.py, before the light versions, which take the new colour from it.
//   node --import tsx tools/filmfig/kit/skin_under.ts IN.glb OUT.glb          a file that has had the step gets it anew, from its skin as built
//   .. --came=LIST.json    also the skin that shoulder.ts --came=LIST.json saw come out in motion, at the sides too
//   .. --back      only takes the step back
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

type V = [number, number, number];
type Prim = { attributes: Record<string, number>; indices: number; targets?: Record<string, number>[]; material: number };
const wide = .18, keeps = [.5, .95], least = .006, reach = .03; // share of the height round the arm joints that is looked at; share of the neckline that shoulder.ts allows where skin stays skin: beside the neck, and in the middle of the throat, where a collar stands open; m on a man of 1.55 m: how deep it lies below the cloth; how far off that cloth may be
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const [, , file, out] = process.argv; if (!file || !out) throw Error('skin_under.ts IN.glb OUT.glb');
let b = Buffer.from(readFileSync(file)); const n0 = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n0).toString()), bin = 28 + n0;
const bytes: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, size: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
/** Reads one accessor. */
const field = (i: number) => {
  const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = size[a.type], w = bytes[a.componentType], stride = v.byteStride ?? c * w, start = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), t = a.componentType, full = a.normalized ? (t === 5121 ? 255 : 65535) : 1;
  if (a.sparse || !w) throw Error('accessor of an unknown kind'); const at = (k: number, q: number) => start + k * stride + q * w;
  return { a, n: a.count as number, get: (k: number, q: number) => (t === 5126 ? b.readFloatLE(at(k, q)) : t === 5125 ? b.readUInt32LE(at(k, q)) : t === 5123 ? b.readUInt16LE(at(k, q)) : b[at(k, q)]) / full };
};
const names: string[] = j.skins[0].joints.map((i: number) => j.nodes[i].name), up: number[] = []; j.nodes.forEach((o: { children?: number[] }, i: number) => o.children?.forEach(c => (up[c] = i)));
const place = (i: number): V => { const t = (j.nodes[i].translation ?? [0, 0, 0]) as V; return up[i] === undefined ? t : place(up[i]).map((v, k) => v + t[k]) as V; }, joint = (n: string) => place(j.nodes.findIndex((o: { name: string }) => o.name === n));
/** Takes the step back, so that a better one starts from the skin as it was built: all corners of the skin are still in the file, only triangles had gone over to the cloth. Files since 29 Dec 17:00 say which corner is which; for older ones it is the skin corner straight above, at most 2 cm away, and the length of the lining stands in skin_under.txt beside the file. */
const before = () => {
  const said = j.asset.extras?.skin_under as { corners: string } | undefined, txt = file.replace(/[^/]*$/, 'skin_under.txt'), told = said ? undefined : existsSync(txt) ? /\((\d+) triangles\)/.exec(readFileSync(txt, 'utf8')) : null; if (!said && !told) return 0;
  const all: Prim[] = j.nodes.flatMap((o: { mesh?: number }) => (o.mesh === undefined ? [] : j.meshes[o.mesh].primitives)), mat = (p: Prim) => j.materials[p.material].name as string, body = all.filter(p => p.attributes.JOINTS_0 !== undefined && !/hair/.test(mat(p))), skins = body.filter(p => mat(p).startsWith('skin')), wears = body.filter(p => !mat(p).startsWith('skin') && !/eye/.test(mat(p)) && !p.targets);
  const host = wears.reduce((a, c) => (field(c.indices).n > field(a.indices).n ? c : a)), ix = field(host.indices), n = said ? Buffer.from(said.corners, 'base64').length / 8 : 3 * +told![1], start = ix.n - n, line = Array.from({ length: n }, (_, k) => ix.get(start + k, 0)), first = Math.min(...line), back = skins.map(() => [] as number[]);
  // skin_under.txt may be left from a build before: then its number does not fit this file, which has not had the step
  const strange = (why: string) => { if (said) throw Error('cannot take the step back: ' + why); console.log(`skin_under.txt is of another file (${why}), this one is taken as it is`); return 0; };
  if (start < 0) return strange('longer than the cloth'); for (let k = 0; k < start; k++) if (ix.get(k, 0) >= first) return strange('no lining at the end of the cloth');
  if (said) { const c = Buffer.from(said.corners, 'base64'); for (let k = 0; k < n; k++) back[c.readUInt32LE(8 * k)].push(c.readUInt32LE(8 * k + 4)); }
  else {
    const three = (f: ReturnType<typeof field>, i: number) => [f.get(i, 0), f.get(i, 1), f.get(i, 2)] as V, hp = field(host.attributes.POSITION), hn = field(host.attributes.NORMAL), R = .024, box = (p: V) => p.map(v => Math.floor(v / R)), at = new Map<string, [number, number, V][]>(); skins.forEach((s, m) => { const f = field(s.attributes.POSITION); for (let i = 0; i < f.n; i++) { const p = three(f, i), k = box(p).join(); (at.get(k) ?? at.set(k, []).get(k)!).push([m, i, p]); } });
    const uv = skins.map(s => field(s.attributes.TEXCOORD_0)), found = new Map<number, [number, number][]>(); let lost = 0;
    for (const i of new Set(line)) { const p = three(hp, i), q = three(hn, i), c = box(p), L: [number, number, number][] = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const [m, v, s] of at.get([c[0] + x, c[1] + y, c[2] + z].join()) ?? []) { const d = sub(s, p), up = dot(d, q); if (up > -1e-5 && up < R) L.push([Math.hypot(...d.map((e, k) => e - up * q[k])), m, v]); } const low = Math.min(...L.map(o => o[0])); found.set(i, low < 2e-5 ? L.filter(o => o[0] < low + 2e-6).map(o => [o[1], o[2]]) : []); if (!(low < 2e-5)) lost++; }
    // at a seam of the picture several corners stand at one place: those that lie together in the picture belong together
    // and the lining goes through one list of skin after the other: where a triangle would fit into two, its neighbours before and after decide
    const fits = Array.from({ length: n / 3 }, (_, o) => skins.map((_, m) => { const [A, B, C] = [0, 1, 2].map(e => found.get(line[3 * o + e])!.filter(q => q[0] === m).map(q => q[1])), f = uv[m], w = (x: number, y: number) => Math.hypot(f.get(x, 0) - f.get(y, 0), f.get(x, 1) - f.get(y, 1)); let most = 9, pick: number[] | undefined; for (const a of A) for (const c of B) for (const e of C) { const s = w(a, c) + w(c, e) + w(e, a); if (s < most) { most = s; pick = [a, c, e]; } } return pick; }));
    const cost = (o: number, m: number) => (fits[o][m] ? 0 : 1), sum = fits.map(() => skins.map(() => 0)), came = fits.map(() => skins.map(() => 0));
    fits.forEach((_, o) => skins.forEach((_, m) => { let low = 1e9; for (let q = 0; q <= m; q++) { const v = o ? sum[o - 1][q] : 0; if (v < low) { low = v; came[o][m] = q; } } sum[o][m] = low + cost(o, m); }));
    for (let o = fits.length - 1, m = sum[o].indexOf(Math.min(...sum[o])); o >= 0; m = came[o][m], o--) { const q = fits[o][m]; if (q) back[m].push(...q); else lost += 1e3; }
    if (lost) return strange(`${lost % 1e3} corners and ${Math.floor(lost / 1e3)} triangles of skin not found again`);
  }
  const put = (i: number, list: number[]) => { const q = Buffer.from(Uint32Array.from(list).buffer), a = j.accessors[i], pad = Buffer.alloc(-(b.length - bin) & 3); a.bufferView = j.bufferViews.push({ buffer: 0, byteOffset: b.length + pad.length - bin, byteLength: q.length }) - 1; a.byteOffset = 0; a.count = list.length; a.componentType = 5125; b = Buffer.concat([b, pad, q]); };
  // Corners the step had made stand at the end of the list; place, place in the picture and normal of each are an exact mix of two others. So every piece leads back to three corners of the build, and they are the triangle it was cut from.
  skins.forEach((s, m) => {
    const f = field(s.indices), A = [field(s.attributes.POSITION), field(s.attributes.TEXCOORD_0), field(s.attributes.NORMAL)], n = A[0].n, all = [...Array.from({ length: f.n }, (_, k) => f.get(k, 0)), ...back[m]], R = .06, box = (i: number) => [0, 1, 2].map(k => Math.floor(A[0].get(i, k) / R));
    const at = Array.from({ length: n }, (_, i) => [0, 1, 2, 0, 1, 0, 1, 2].map((k, q) => A[q < 3 ? 0 : q < 5 ? 1 : 2].get(i, k))), cells = new Map<string, number[]>(); at.forEach((_, i) => { const k = box(i).join(); (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); });
    const from = new Map<number, [number, number]>(); let v = n - 1;
    for (; v >= 0; v--) {
      const p = at[v], c = box(v), L: [number, number[]][] = []; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const i of cells.get([c[0] + x, c[1] + y, c[2] + z].join()) ?? []) if (i < v) { const d = at[i].map((e, k) => e - p[k]), l = Math.hypot(d[0], d[1], d[2]); if (l > 1e-5) L.push([i, [d[0] / l, d[1] / l, d[2] / l, l]]); }
      let low = 99, pair: [number, number] | undefined;
      for (let a = 0; a < L.length; a++) for (let e = a + 1; e < L.length; e++) { const [i, d] = L[a], [o, g] = L[e]; if (d[0] * g[0] + d[1] * g[1] + d[2] * g[2] > -.95) continue; const k = d[3] / (d[3] + g[3]), off = p.map((q, w) => q - at[i][w] * (1 - k) - at[o][w] * k); if (Math.hypot(off[0], off[1], off[2]) > 6e-5) continue; const miss = Math.round(Math.hypot(off[3], off[4]) / 2e-5) + Math.round(Math.hypot(off[5], off[6], off[7]) / 1e-3) + d[3] + g[3]; if (miss < low) { low = miss; pair = [i, o]; } } if (low > 4) pair = undefined;
      if (!pair) break; from.set(v, pair);
    }
    const leaves = (i: number): number[] => { const q = from.get(i); return q ? [...leaves(q[0]), ...leaves(q[1])] : [i]; }, same = (i: number) => at[i].slice(0, 5).map(q => Math.round(q * 1e5)).join(), whole = new Map<string, number[]>(), odd: number[][] = [];
    for (let k = 0; k < all.length; k += 3) {
      const q = all.slice(k, k + 3), l = [...new Set(q.flatMap(leaves))]; if (q.every(i => i <= v)) { whole.set(q.map(same).sort().join(' '), q); continue; } if (l.length !== 3) { odd.push(q); continue; }
      const cr = (t: number[]) => cross(sub(at[t[1]].slice(0, 3) as V, at[t[0]].slice(0, 3) as V), sub(at[t[2]].slice(0, 3) as V, at[t[0]].slice(0, 3) as V)); whole.set(l.map(same).sort().join(' '), dot(cr(q), cr(l)) > 0 ? l : [l[1], l[0], l[2]]);
    }
    // a piece whose corner has two readings: its triangle is there already through the pieces beside it
    const left = odd.filter(q => { const l = new Set(q.flatMap(leaves).map(same)); return ![...whole.values()].some(w => w.every(i => l.has(same(i)))); });
    put(s.indices, [...whole.values(), ...left].flat()); if (!left.length) for (const i of new Set([...Object.values(s.attributes), ...(s.targets ?? []).flatMap(o => Object.values(o))])) j.accessors[i].count = v + 1;
  });
  put(host.indices, Array.from({ length: start }, (_, k) => ix.get(k, 0))); for (const i of new Set(Object.values(host.attributes))) j.accessors[i].count = first; if (j.asset.extras) delete j.asset.extras.skin_under; return n / 3;
};
const undone = before(); if (undone) console.log(`the step from before is taken back: ${undone} triangles are skin again, its corners as built`);
if (process.argv.includes('--back')) { const long = b.length - bin, z = Buffer.alloc(-long & 3), t = Buffer.from(JSON.stringify((j.buffers[0].byteLength = long + z.length, j))), l = Buffer.concat([t, Buffer.alloc(-t.length & 3, 32)]), h = Buffer.alloc(20), m = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + l.length + long + z.length, 8); h.writeUInt32LE(l.length, 12); h.write('JSON', 16); m.writeUInt32LE(long + z.length, 0); m.write('BIN\0', 4); writeFileSync(out, Buffer.concat([h, l, m, b.subarray(bin), z])); process.exit(0); }
// every mesh as one: points at one place are one point, skin apart from cloth
const corner: [Prim, number][] = [], P: V[] = [], T: V[] = [], kind: string[] = [], W: Map<number, number>[] = [], weld = new Map<string, number>(), spots: { id: number[]; prim: Prim }[] = [], uses: Prim[] = [];
for (const node of j.nodes) if (node.mesh !== undefined && j.meshes[node.mesh]) for (const p of j.meshes[node.mesh].primitives) {
  const m = j.materials[p.material].name as string; if (/hair/.test(m) || p.attributes.JOINTS_0 === undefined) continue;
  const what = /eye/.test(m) ? 'eye' : m.startsWith('skin') ? 'skin' : 'cloth', pos = field(p.attributes.POSITION), jo = field(p.attributes.JOINTS_0), we = field(p.attributes.WEIGHTS_0), ix = field(p.indices), id: number[] = [];
  for (let i = 0; i < pos.n; i++) { const q = [0, 1, 2].map(k => pos.get(i, k)) as V, key = what + (p.targets && what === 'cloth' ? 'teeth' : '') + q.map(v => Math.round(v * 5e4)).join(); let v = weld.get(key); if (v === undefined) { weld.set(key, (v = P.length)); P.push(q); kind.push(p.targets && what === 'cloth' ? 'teeth' : what); const w = new Map<number, number>(); let s = 0; for (let k = 0; k < 4; k++) s += we.get(i, k); for (let k = 0; k < 4; k++) if (we.get(i, k) > 0) w.set(jo.get(i, k), (w.get(jo.get(i, k)) ?? 0) + we.get(i, k) / s); W.push(w); } id.push(v); }
  for (let i = 0; i < ix.n; i += 3) { const t = [id[ix.get(i, 0)], id[ix.get(i + 1, 0)], id[ix.get(i + 2, 0)]] as V; if (new Set(t).size === 3) T.push(t); }
  if (what === 'skin') spots.push({ id, prim: p }); if (what === 'cloth' && !p.targets) { uses.push(p); id.forEach((v, i) => (corner[v] ??= [p, i])); }
}
const height = Math.max(...P.map(p => p[1])), scale = height / 1.55, arms = [joint('armL'), joint('armR')], span = (p: V) => Math.min(...arms.map(a => Math.hypot(...sub(p, a)))) / height;
// what is seen at rest, from all round, level to steeply from above, as in shoulder.ts: from below one looks in between collar and shirt
const px = .002 * scale, seen = new Map<string, [V, number, boolean]>(), mostly = (i: number, of: RegExp) => { let s = 0; for (const [k, v] of W[i]) if (of.test(names[k])) s += v; return s > .5; }, skinny = T.map(t => kind[t[0]] === 'skin'), bare = T.map((t, k) => skinny[k] && t.every(i => mostly(i, /^(head|jaw|fore|wrist|hand)/))), shown = new Uint32Array(T.length), views: V[] = []; for (const [n, e] of [[12, 0], [12, .3], [10, .6], [10, .9], [6, 1.2]]) for (let a = 0; a < n; a++) { const w = a * 2 * Math.PI / n + e; views.push([Math.sin(w) * Math.cos(e), Math.sin(e), Math.cos(w) * Math.cos(e)]); }
for (const d of views) {
  const n = Math.hypot(d[2], d[0]), u: V = [d[2] / n, 0, -d[0] / n], v = cross(d, u), X = P.map(p => [dot(p, u) / px, dot(p, v) / px, dot(p, d)]); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of X) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = Math.ceil(x1 - x0) + 2, h = Math.ceil(y1 - y0) + 2, z = new Float32Array(w * h).fill(-1e9), id = new Int32Array(w * h).fill(-1), at = new Float32Array(w * h * 2);
  T.forEach((t, k) => {
    const [a, c, e] = t.map(i => X[i]), D = (c[0] - a[0]) * (e[1] - a[1]) - (e[0] - a[0]) * (c[1] - a[1]); if (Math.abs(D) < 1e-9 || (D < 0 && kind[t[0]] === 'skin')) return;
    for (let y = Math.ceil(Math.min(a[1], c[1], e[1]) - y0); y <= Math.max(a[1], c[1], e[1]) - y0; y++) for (let x = Math.ceil(Math.min(a[0], c[0], e[0]) - x0); x <= Math.max(a[0], c[0], e[0]) - x0; x++) {
      const p = x + x0 - a[0], q = y + y0 - a[1], f = (p * (e[1] - a[1]) - (e[0] - a[0]) * q) / D, g = ((c[0] - a[0]) * q - p * (c[1] - a[1])) / D; if (f < 0 || g < 0 || f + g > 1) continue; const s = a[2] * (1 - f - g) + c[2] * f + e[2] * g, o = y * w + x; if (s > z[o]) { z[o] = s; id[o] = k; at[2 * o] = f; at[2 * o + 1] = g; }
    }
  });
  for (const k of id) if (k >= 0) shown[k]++;
  // what runs on without a jump into the face or a bare arm
  const on = new Uint8Array(w * h), todo: number[] = []; id.forEach((k, o) => { if (k >= 0 && bare[k]) { on[o] = 1; todo.push(o); } });
  while (todo.length) { const o = todo.pop()!; for (const q of [o - 1, o + 1, o - w, o + w]) if (q >= 0 && q < w * h && !on[q] && id[q] >= 0 && skinny[id[q]] && Math.abs(z[q] - z[o]) < .006 * scale) { on[q] = 1; todo.push(q); } }
  // a small patch with cloth or a jump all around it is a slit between two garments, no skin somebody means to show
  const small = new Uint8Array(w * h), done = new Uint8Array(w * h); id.forEach((k, s) => { if (k < 0 || !skinny[k] || on[s] || done[s]) return; const l = [s]; done[s] = 1; for (let e = 0; e < l.length; e++) for (const q of [l[e] - 1, l[e] + 1, l[e] - w, l[e] + w]) if (q >= 0 && q < w * h && !done[q] && !on[q] && id[q] >= 0 && skinny[id[q]] && Math.abs(z[q] - z[l[e]]) < .006 * scale) { done[q] = 1; l.push(q); } if (l.length * px * px < 3e-4 * scale * scale) for (const q of l) small[q] = 1; });
  id.forEach((k, o) => { if (k >= 0 && !small[o] && kind[T[k][0]] === 'skin' && span(P[T[k][0]]) < wide + .1) { const [a, c, e] = T[k].map(i => P[i]), f = at[2 * o], g = at[2 * o + 1], p = a.map((v, q) => v * (1 - f - g) + c[q] * f + e[q] * g) as V; const name = p.map(v => Math.round(v / px)).join(); if (on[o] || !seen.get(name)?.[2]) seen.set(name, [p, k, !!on[o]]); } });
}
// cloth in cells, and the way out of the skin
const G = .02 * scale, cell = (p: V) => p.map(v => Math.floor(v / G)).join(), grid = new Map<string, number[]>(), N = P.map(() => [0, 0, 0] as V);
T.forEach((t, k) => {
  if (kind[t[0]] === 'skin') { const n = cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]])); for (const i of t) for (let e = 0; e < 3; e++) N[i][e] += n[e]; }
  if (kind[t[0]] !== 'cloth' || span(P[t[0]]) > wide + .1) return; const lo = [0, 1, 2].map(e => Math.floor(Math.min(...t.map(i => P[i][e])) / G)), hi = [0, 1, 2].map(e => Math.floor(Math.max(...t.map(i => P[i][e])) / G));
  for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const c = [x, y, z].join(), l = grid.get(c); if (l) l.push(k); else grid.set(c, [k]); }
});
const part = (w: Map<number, number>, of: RegExp) => { let s = 0; for (const [i, v] of w) if (of.test(names[i])) s += v; return s; }, limb = (w: Map<number, number>) => part(w, /^(arm|elbow|fore|wrist|hand)/), head = (w: Map<number, number>) => part(w, /^(head|jaw)/);
/** The first cloth on the way out from `back` below a point of skin; h = how far above the point it lies. */
const cloth = (p: V, n: V, back: number, far: number) => {
  const o = p.map((v, e) => v - n[e] * back) as V, done = new Set<number>(); let best: { h: number; k: number; u: number; v: number } | undefined;
  for (let r = 0; r < back + far + G / 3; r += G / 3) for (const k of grid.get(cell(o.map((v, e) => v + n[e] * r) as V)) ?? []) {
    if (done.has(k)) continue; done.add(k); const [a, c, e] = T[k].map(i => P[i]), e1 = sub(c, a), e2 = sub(e, a), q = cross(n, e2), det = dot(e1, q); if (Math.abs(det) < 1e-12) continue;
    const f = sub(o, a), u = dot(f, q) / det, g = cross(f, e1), v = dot(n, g) / det, t = dot(e2, g) / det; if (u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t - back < (best?.h ?? far)) best = { h: t - back, k, u, v };
  }
  return best;
};
const F = .02 * scale, near = new Map<string, V[]>(), key = (p: V) => p.map(v => Math.floor(v / F));
// skin that already stands a little outside of its cloth is seen, but by mistake, unless it belongs to a bare throat
for (const [p, tri, joined] of seen.values()) { const [a, c, e] = T[tri].map(i => P[i]), m = cross(sub(c, a), sub(e, a)), long = Math.hypot(...m) || 1; if (!joined && cloth(p, m.map(v => v / long) as V, .006 * scale, 0)) continue; const k = key(p).join(), l = near.get(k); if (l) l.push(p); else near.set(k, [p]); }
const who = file.split('/').pop()!.replace('.glb', ''), table = <T>(f: URL | string): T => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}) as T,
  recipe = (n: string) => table<{ body?: { base?: string }; from?: string; neckline?: number; bare?: unknown }>(new URL(`../figures/${n}.json`, import.meta.url)), bodies = table<Record<string, { neckline?: number; from?: string } | undefined>>(new URL('./bodies.json', import.meta.url));
const body = (n: string): string => { const q = recipe(n); return q.body?.base ?? (q.from ? body(q.from) : ''); }, collar = (n = ''): number | undefined => bodies[n] && (bodies[n].neckline ?? collar(bodies[n].from)), rim = height * +(recipe(who).neckline ?? collar(body(who)) ?? .012); // the same words as in shoulder.ts
const torn = [...((table<{ tears?: unknown }>(file.replace(/\.glb$/, '.json')).tears ?? []) as [V, V, number][]), ...((recipe(who).bare ?? []) as [string, number, number, number, number][]).map(([s, x, y, z, q]) => { const o = joint('arm' + s).map((v, i) => v + [x, y, z][i] / 100) as V; return [o, o, q / 100] as [V, V, number]; })];
const meant = (p: V) => torn.some(([a, c, q]) => { const d = sub(c, a), w = sub(p, a), k = Math.max(0, Math.min(1, dot(w, d) / (dot(d, d) || 1))); return Math.hypot(...w.map((v, i) => v - k * d[i])) < 1.3 * q + .01 * scale; });
const up2 = P.map((_, i) => i), root = (i: number): number => { while (up2[i] !== i) i = up2[i] = up2[up2[i]]; return i; }; for (const [a, c, e] of T) { up2[root(a)] = root(c); up2[root(c)] = root(e); }
const area = new Map<number, number>(); for (const x of T) if (kind[x[0]] === 'cloth') area.set(root(x[0]), (area.get(root(x[0])) ?? 0) + Math.hypot(...cross(sub(P[x[1]], P[x[0]]), sub(P[x[2]], P[x[0]]))) / 2);
// of a piece that is seen the tone is taken where most of it is seen: hidden cloth is baked dark
const best = new Map<number, [number, number]>(), sum = new Map<number, number>(); T.forEach((x, k) => { if (kind[x[0]] !== 'cloth' || !shown[k] || span(P[x[0]]) > wide + .05) return; const q = root(x[0]); sum.set(q, (sum.get(q) ?? 0) + shown[k]); if (shown[k] > (best.get(q)?.[0] ?? 0)) best.set(q, [shown[k], x[0]]); });
const large = P.map((_, i) => i).filter(i => kind[i] === 'cloth' && corner[i] && span(P[i]) < wide + .05 && area.get(root(i))! > .012 * scale * scale && (sum.get(root(i)) ?? 0) > 2000 && limb(W[i]) < .5 && head(W[i]) < .3), shade = new Map<number, number>();
const farther = (p: V) => { const c = key(p); let m = 9; const n = Math.ceil(rim / F) + 1; for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) for (const q of near.get([c[0] + x, c[1] + y, c[2] + z].join()) ?? []) m = Math.min(m, Math.hypot(...sub(p, q))); return m; };
type Point = { at: V; n: V; w: Map<number, number>; f: number; name: string };
// A slit seen in motion can be closer to a collar than the usual margin.
// Keep a full sample between the lining and visible skin. Require cloth at
// least 6 mm over the reported skin, and leave the new lining on its own bones.
const named = process.argv.find(a => a.startsWith('--came='))?.slice(7);
const slit = least * scale, only = new Set<string>();
const came = named ? (JSON.parse(readFileSync(named, 'utf8')) as V[]).filter(p => {
  let i = -1, distance = Infinity;
  P.forEach((q, k) => {
    if (kind[k] !== 'skin') return;
    const d = Math.hypot(...sub(p, q));
    if (d < distance) { distance = d; i = k; }
  });
  if (i < 0 || distance > slit) return false;
  const length = Math.hypot(...N[i]) || 1;
  return (cloth(p, N[i].map(v => v / length) as V, 0, 2 * reach * scale)?.h ?? 0) > slit;
}) : [];
const corners: number[] = []; // of every corner of the lining: which list of skin, which number in it; see `before`
/** A corner; f = how far beyond the skin that stays, metres; below 0 it stays skin, as it does at the arms and at the sides from a hand's width below them down: there no slit opens, and the skin of an armpit stretches more than cloth may. */
const known = new Map<string, number>(), corner3 = (at: V, n: V, w: Map<number, number>): Point => {
  const name = at.map(v => Math.round(v * 1e6)).join(); let f = known.get(name);
  if (f === undefined) {
    const distance = farther(at);
    const neck = distance - rim * (keeps[1] + (keeps[0] - keeps[1]) * Math.max(0, Math.min(1, (Math.abs(at[0]) / scale - .01) / .01)));
    const side = Math.min((wide - span(at)) * height, Math.max(at[1] - arms[0][1] + .07 * height, .5 * Math.abs(arms[0][0]) - Math.abs(at[0])), neck);
    if (limb(w) > .2 || head(w) > .3 || meant(at)) f = -1;
    else {
      f = side;
      // A turned collar can lift off the shirt beside the neck. Continue the
      // lining under that fold only where the skin rides with the collar and
      // is buried a full seam below cloth. Keep one sample of bare neck.
      const across = Math.abs(at[0] / arms[0][0]);
      if (side <= 0 && distance > px && at[1] > arms[0][1] && span(at) < wide && across > .25 && across < .55 && part(w, /^(chest|neck)$/) > .9) {
        const l = Math.hypot(...n) || 1;
        if ((cloth(at, n.map(v => v / l) as V, 0, 2 * reach * scale)?.h ?? 0) > slit) f = distance - px;
      }
      for (const q of came) f = Math.max(f, Math.min(distance - px, slit - Math.hypot(...sub(at, q))));
      if (side <= 0 && f > 0) only.add(name);
    }
    known.set(name, f);
  }
  return { at, n, w, f, name };
};
/** What became cloth goes with the cloth above it and lies clear below it, or it would come through in its new colour: it had the weights of the neck, the shirt over it those of the chest. Nothing moves at the border, towards an arm or the head. */
const step = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); }, settled = new Map<string, Point>(), settle = (p: Point): Point => {
  let q = settled.get(p.name); if (q) return q; if (only.has(p.name)) return p; const l = Math.hypot(...p.n) || 1, n = p.n.map(v => v / l) as V, k0 = step(p.f / (.025 * scale)) * (1 - step((limb(p.w) - .05) / .15)) * (1 - step((head(p.w) - .1) / .2)), c = k0 > 0 ? cloth(p.at, n, .012 * scale, reach * scale) : undefined;
  // in the fold of an armpit the first cloth can be that of the arm's side: the more it goes with the arm than the skin does, the less is taken from it
  const over = new Map<number, number>(); if (c) [1 - c.u - c.v, c.u, c.v].forEach((x, i) => W[T[c.k][i]].forEach((v, b) => over.set(b, (over.get(b) ?? 0) + x * v)));
  const k = k0 * (1 - step((Math.abs(limb(over) - limb(p.w)) - .05) / .15));
  if (!c) q = p; else { const w = new Map<number, number>(), down = Math.max(0, least * scale - c.h) * k0; p.w.forEach((v, b) => w.set(b, v * (1 - k))); over.forEach((v, b) => w.set(b, (w.get(b) ?? 0) + v * k)); q = { ...p, w, at: p.at.map((v, e) => v - n[e] * down) as V }; }
  settled.set(p.name, q); return q;
};
const four = (w: Map<number, number>) => { const l = [...w].sort((a, c) => c[1] - a[1]).slice(0, 4), all = l.reduce((a, q) => a + q[1], 0); return l.map(([b, v]) => [b, v / all] as [number, number]); };
/** New bytes for an accessor; what nobody uses any more is left out at the end. */
const chunks: Buffer[] = [b.subarray(bin)]; let end = b.length - bin;
const again = (i: number, values: number[], c: number) => { const a = j.accessors[i], t = a.componentType, data = t === 5126 ? Float32Array.from(values) : t === 5125 ? Uint32Array.from(values) : t === 5123 ? Uint16Array.from(values) : Uint8Array.from(values), q = Buffer.from(data.buffer), pad = Buffer.alloc(-end & 3), old = j.bufferViews[a.bufferView]; chunks.push(pad, q); end += pad.length; a.bufferView = j.bufferViews.push({ buffer: 0, byteOffset: end, byteLength: q.length, ...(old.target ? { target: old.target } : {}) }) - 1; end += q.length; a.byteOffset = 0; a.count = values.length / c; };
const whole = (i: number) => { const g = field(i), c = size[g.a.type]; if (g.a.normalized) throw Error('normalized accessor'); return { c, list: Array.from({ length: g.n * c }, (_, k) => g.get(Math.floor(k / c), k % c)) }; };
const lining: Point[][] = []; let lined = 0;
for (const s of spots) {
  const prim = s.prim, ix = field(prim.indices), keep: number[] = [], born = new Map<string, number>(), mix: [number, number, number][] = [], pts: Point[] = [], point = (x: number) => (pts[x] ??= corner3(P[s.id[x]], N[s.id[x]], W[s.id[x]]));
  const between = (a: number, c: number, k: number) => {
    if (point(a).name > point(c).name) { [a, c] = [c, a]; k = 1 - k; } const name = `${a} ${c} ${k.toFixed(6)}`; let x = born.get(name); if (x !== undefined) return x; const p = point(a), q = point(c), w = new Map<number, number>();
    p.w.forEach((v, b) => w.set(b, v * (1 - k))); q.w.forEach((v, b) => w.set(b, (w.get(b) ?? 0) + v * k)); born.set(name, (x = s.id.length + mix.push([a, c, k]) - 1)); pts[x] = corner3(p.at.map((v, e) => v * (1 - k) + q.at[e] * k) as V, p.n.map((v, e) => v * (1 - k) + q.n[e] * k) as V, w); return x;
  };
  /** f at a point of an edge, without a new corner. */
  const probe = (a: number, c: number, k: number) => { const p = point(a), q = point(c), w = new Map<number, number>(); p.w.forEach((v, b) => w.set(b, v * (1 - k))); q.w.forEach((v, b) => w.set(b, (w.get(b) ?? 0) + v * k)); return corner3(p.at.map((v, e) => v * (1 - k) + q.at[e] * k) as V, p.n, w).f; };
  // A long edge that the border crosses is halved first: between far corners the distance says nothing about the middle. No other edge: skin that stays keeps its triangles, or the small ones at the tip of an open collar are taken for covered skin by the checks (office-woman). It hangs on the edge alone, so both of its triangles do the same.
  const long = (a: number, c: number) => { const p = point(a), q = point(c), l = Math.hypot(...sub(p.at, q.at)); if (l <= .01 * scale || Math.max(p.f, q.f) + l <= 0 || Math.min(p.f, q.f) - l >= 0 || Math.min(span(p.at), span(q.at)) >= wide) return 0; const m = Math.max(4, 2 * Math.ceil(l / .008 / scale)), s = Array.from({ length: m + 1 }, (_, e) => (e ? (e < m ? probe(a, c, e / m) : q.f) : p.f)); return s.some(v => v > 0) && s.some(v => v <= 0) ? l : 0; };
  for (let i = 0; i < ix.n; i += 3) {
    const first = [0, 1, 2].map(k => ix.get(i + k, 0)); if (first.every(x => span(P[s.id[x]]) > wide + .05)) { keep.push(...first); continue; }
    for (const todo = [first]; todo.length; ) {
      // a flat sliver is not halved further: beside a long edge that the border just misses it would go on for ever (soldier-infected ran out of memory)
      const t = todo.pop()!, [p, q, o] = t.map(x => point(x).at), flat = Math.hypot(...cross(sub(q, p), sub(o, p))) < 2e-5 * scale * scale, l = flat ? [0, 0, 0] : t.map((x, k) => long(x, t[(k + 1) % 3])), most = Math.max(...l);
      if (most) { const k = l.indexOf(most), [x, y, o] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], m = between(x, y, .5); todo.push([x, m, o], [m, y, o]); continue; }
      const g = t.map(x => point(x).f); if (g.every(v => v <= 0)) { keep.push(...t); continue; }
      const inside: number[] = [], outside: number[] = []; t.forEach((x, k) => { const y = t[(k + 1) % 3], a = g[k], c = g[(k + 1) % 3]; (a > 0 ? inside : outside).push(x); if (a * c < 0) { const m = between(x, y, Math.max(.02, Math.min(.98, a / (a - c)))); inside.push(m); outside.push(m); } });
      for (let k = 2; k < outside.length; k++) keep.push(outside[0], outside[k - 1], outside[k]); for (let k = 2; k < inside.length; k++) { lining.push([inside[0], inside[k - 1], inside[k]].map(point).map(settle)); corners.push(...[inside[0], inside[k - 1], inside[k]].flatMap(x => [spots.indexOf(s), x])); }
    }
  }
  if (!mix.length && keep.length === ix.n) continue; const made = mix.map((_, k) => { const q = point(s.id.length + k); return { at: q.at, w: four(q.w) }; }), done = new Set<number>();
  for (const [name, i] of [...Object.entries(prim.attributes), ...(prim.targets ?? []).flatMap(o => Object.entries(o).map(([n, i]) => ['target ' + n, i] as [string, number]))]) {
    if (done.has(i)) continue; done.add(i); // two shapes of the face may share one list
    if (j.accessors[i].bufferView === undefined) { j.accessors[i].count += mix.length; continue; } const { c, list } = whole(i);
    mix.forEach(([a, d, k], m) => { for (let q = 0; q < c; q++) list.push(name === 'POSITION' ? made[m].at[q] : name === 'JOINTS_0' ? made[m].w[q]?.[0] ?? 0 : name === 'WEIGHTS_0' ? made[m].w[q]?.[1] ?? 0 : list[a * c + q] * (1 - k) + list[d * c + q] * k); }); again(i, list, c);
  }
  if (j.accessors[prim.indices].componentType !== 5125) j.accessors[prim.indices].componentType = 5125; again(prim.indices, keep, 1);
}
if (lining.length && !(uses.length && large.length)) throw Error('covered skin, but no large piece of cloth to be seen');
if (lining.length) {
  // each patch has one tone, that of the nearest large piece one sees
  const host = uses.reduce((a, c) => (field(c.indices).n > field(a.indices).n ? c : a)), start = j.accessors[host.attributes.POSITION].count, points: Point[] = [], from: number[] = [], index: number[] = [], num = new Map<string, number>(), w4: [number, number][][] = [];
  for (const t of lining) { const m = [0, 1, 2].map(e => (t[0].at[e] + t[1].at[e] + t[2].at[e]) / 3) as V; let next = -1, d = 9; for (const i of large) { if (corner[i][0] !== host) continue; const q = Math.hypot(...sub(P[i], m)); if (q < d) { d = q; next = i; } } const r0 = root(next), tone = shade.get(r0) ?? (shade.set(r0, best.get(r0)![1]), best.get(r0)![1]); lined += Math.hypot(...cross(sub(t[1].at, t[0].at), sub(t[2].at, t[0].at))) * 5e3;
    for (const q of t) { const name = tone + ' ' + q.name; let x = num.get(name); if (x === undefined) { num.set(name, (x = start + points.push(q) - 1)); from.push(corner[tone][1]); } index.push(x); } }
  for (const [name, i] of Object.entries(host.attributes)) { const { c, list } = whole(i); points.forEach((q, k) => { const w = (w4[k] ??= four(q.w)), l = Math.hypot(...q.n) || 1; for (let e = 0; e < c; e++) list.push(name === 'POSITION' ? q.at[e] : name === 'NORMAL' ? q.n[e] / l : name === 'JOINTS_0' ? w[e]?.[0] ?? 0 : name === 'WEIGHTS_0' ? w[e]?.[1] ?? 0 : list[from[k] * c + e]); }); again(i, list, c); }
  const { list } = whole(host.indices); again(host.indices, [...list, ...index], 1);
}
for (const a of j.accessors) if (a.min && a.type === 'VEC3' && a.bufferView !== undefined) { const v = j.bufferViews[a.bufferView], all = v.byteOffset >= b.length - bin ? Buffer.concat(chunks) : undefined; if (!all) continue; const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < a.count; i++) for (let q = 0; q < 3; q++) { const x = all.readFloatLE(v.byteOffset + (i * 3 + q) * 4); lo[q] = Math.min(lo[q], x); hi[q] = Math.max(hi[q], x); } a.min = lo; a.max = hi; }
// only the bytes somebody uses
const bytesAll = Buffer.concat(chunks), views2: object[] = [], moved = new Map<number, number>(), parts: Buffer[] = []; let long = 0;
for (const o of [...j.accessors, ...(j.images ?? [])]) if (o.bufferView !== undefined) { let k = moved.get(o.bufferView); if (k === undefined) { const v = j.bufferViews[o.bufferView], pad = Buffer.alloc(-long & 3), q = bytesAll.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); parts.push(pad, q); long += pad.length; moved.set(o.bufferView, (k = views2.push({ ...v, byteOffset: long }) - 1)); long += q.length; } o.bufferView = k; }
parts.push(Buffer.alloc(-long & 3)); long += -long & 3; j.bufferViews = views2; j.buffers[0].byteLength = long;
if (corners.length) j.asset.extras = { ...j.asset.extras, skin_under: { corners: Buffer.from(Uint32Array.from(corners).buffer).toString('base64') } };
const text = Buffer.from(JSON.stringify(j)), lead = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), top = Buffer.alloc(20), mark = Buffer.alloc(8); top.write('glTF'); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + lead.length + long, 8); top.writeUInt32LE(lead.length, 12); top.write('JSON', 16); mark.writeUInt32LE(long, 0); mark.write('BIN\0', 4); writeFileSync(out, Buffer.concat([top, lead, mark, ...parts]));
console.log(`${out.split('/').pop()}: ${lined.toFixed(0)} cm2 of skin (${lining.length} triangles) under the clothes of neck, chest and back are cloth now, in ${shade.size} tones`);
