// Do the clothes of the light bodies hold as well as those of the full figure? They are cut down from it, and a cloth of few triangles can sink into the skin or open where the full one does not.
// Full and light body stand in the same poses, seen from round about; counted is skin that shows on the light one where the full one shows none nearby. Colours and dark spots: kit/light_check.py. Must fail: figures/trial-cap (a thigh comes through the trousers), trial-skirt (skin across under the hem), both as of 29 Dec 13:00.
//   node --import tsx tools/filmfig/kit/light_cloth.ts FILE.glb ..      the full figure; its .lod1.glb and .lod2.glb lie beside it. Exit 1 when BAD. A few seconds, no picture card
//   .. --picture=/path/OUT      full and light side by side at the worst moment, OUT-NAME-lod1.png: skin red, cloth grey, hair dark
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { load, play, type V } from './pose';

const px = 260, near = 3, most = { lod1: 14, lod2: 30 };      // picture height (the size of a light body on the screen or more); pixels round about in which the full one may show its skin; pixels of skin in one piece that are too many
const scenes = ['live-crouch', 'live-run', 'live-crawl', 'live-die-front', 'live-shove'], VIEWS: V[] = [[0, .5, 1], [1, .5, .3], [-1, .5, .3], [0, .5, -1]];
type Body = { P: V[]; W: [number, number][][]; T: [number, number, number][]; kind: Uint8Array };      // kind of a triangle: 1 skin, 2 cloth, 3 hair, eyes and hands (thinner hair on the light one may show the nape, and a hand lies on the clothes, not under them)

/** `soles`: what follows the foot is no skin; for a figure from before the areas, whose light body has slivers of its soles in the class of skin */
function body(file: string, joints: string[], soles: boolean): Body {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n), P: V[] = [], W: [number, number][][] = [], T: [number, number, number][] = [], kind: number[] = [];
  const size: Record<number, [number, (o: number) => number, number]> = { 5126: [4, o => bin.readFloatLE(o), 1], 5125: [4, o => bin.readUInt32LE(o), 1], 5123: [2, o => bin.readUInt16LE(o), 65535], 5121: [1, o => bin[o], 255] };
  const read = (i: number) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type as string]!, [w, get, full] = size[a.componentType], step = v.byteStride ?? c * w, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return Array.from({ length: a.count }, (_, k) => Array.from({ length: c }, (_, q) => get(start + k * step + q * w) / (a.normalized ? full : 1))); };
  for (const node of j.nodes) if (node.mesh !== undefined && !/^wound/.test(node.name ?? '')) for (const p of j.meshes[node.mesh].primitives) {
    const at = p.attributes, stuff = j.materials[p.material].name as string; if (at.JOINTS_0 === undefined) continue;
    const own = j.skins[node.skin ?? 0].joints.map((i: number) => joints.indexOf(j.nodes[i].name)), from = P.length, J = read(at.JOINTS_0), S = read(at.WEIGHTS_0), area = at._SURFACE === undefined ? undefined : read(at._SURFACE), I = read(p.indices).flat();
    if (own.includes(-1)) throw new Error(`${file}: a joint that the full figure does not have`);
    P.push(...(read(at.POSITION) as V[])); J.forEach((js, i) => W.push(js.map((v, k) => [own[v], S[i][k]] as [number, number]).filter(w => w[1] > .001)));
    // _SURFACE.x = class + 16 x area; class 0 in area 1 is skin, class 1 hair
    for (let i = 0; i < I.length; i += 3) { T.push([from + I[i], from + I[i + 1], from + I[i + 2]]); const c = area ? Math.round(area[I[i]][0]) : 0; const on = (what: RegExp) => [0, 1, 2].some(k => W[from + I[i + k]].reduce((n, [b, w]) => n + (what.test(joints[b]) ? w : 0), 0) > .5), hand = on(soles ? /^(hand|thumb|index|middle|little|foot|toe)/ : /^(hand|thumb|index|middle|little)/), skin = /^skin/.test(stuff) || c === 16;
      kind.push(skin && !hand ? 1 : skin || /^hair|eye|teeth/.test(stuff) || c % 16 === 1 ? 3 : 2); }
  }
  return { P, W, T, kind: Uint8Array.from(kind) };
}

/** what a body shows, pixel by pixel: 0 nothing, else the kind */
function draw(b: Body, Q: Float64Array, from: number, eye: V, mid: V, tall: number) {
  const l = Math.hypot(...eye), d = eye.map(v => v / l) as V, r: V = [d[2], 0, -d[0]], q = Math.hypot(r[0], r[2]); r[0] /= q; r[2] /= q; const u: V = [d[1] * r[2], d[2] * r[0] - d[0] * r[2], -d[1] * r[0]], k = px / tall, X = new Float64Array(b.P.length * 3);
  for (let i = 0; i < b.P.length; i++) { const x = Q[(from + i) * 3] - mid[0], y = Q[(from + i) * 3 + 1] - mid[1], z = Q[(from + i) * 3 + 2] - mid[2]; X[i * 3] = (x * r[0] + z * r[2]) * k + px / 2; X[i * 3 + 1] = (x * u[0] + y * u[1] + z * u[2]) * k + px / 2; X[i * 3 + 2] = x * d[0] + y * d[1] + z * d[2]; }
  const Z = new Float64Array(px * px).fill(-1e9), out = new Uint8Array(px * px);
  b.T.forEach(([a, e, c], t) => {
    const ax = X[a * 3], ay = X[a * 3 + 1], bx = X[e * 3], by = X[e * 3 + 1], cx = X[c * 3], cy = X[c * 3 + 1], D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-9) return;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(px - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(px - 1, Math.max(ax, bx, cx)); x++) {
      const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / D, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / D; if (v < 0 || w < 0 || v + w > 1) continue;
      const z = X[a * 3 + 2] * (1 - v - w) + X[e * 3 + 2] * v + X[c * 3 + 2] * w, i = y * px + x; if (z > Z[i]) { Z[i] = z; out[i] = b.kind[t]; }
    }
  });
  return out;
}

/** the largest piece of skin on `light` that has cloth of the full figure round about and no skin */
function through(full: Uint8Array, light: Uint8Array): [number, number] {
  const on = new Uint8Array(px * px); let best = 0, at = 0;
  for (let y = near; y < px - near; y++) for (let x = near; x < px - near; x++) {
    const i = y * px + x; if (light[i] !== 1 || full[i] !== 2) continue; let skin = false;
    for (let a = -near; a <= near && !skin; a++) for (let b = -near; b <= near; b++) if (full[i + a * px + b] === 1) { skin = true; break; } if (!skin) on[i] = 1;
  }
  for (let i = 0; i < on.length; i++) if (on[i]) { const go = [i]; on[i] = 0; let n = 0; while (go.length) { const k = go.pop()!; n++; for (const e of [k - 1, k + 1, k - px, k + px]) if (on[e]) { on[e] = 0; go.push(e); } } if (n > best) { best = n; at = i; } }
  return [best, at];
}

const TINT = [[255, 255, 255], [220, 60, 40], [150, 160, 170], [60, 50, 50]];
function png(file: string, pair: Uint8Array[]) {
  const raw = Buffer.alloc(px * (1 + px * 2 * 3)); for (let y = 0; y < px; y++) for (let x = 0; x < px * 2; x++) raw.set(TINT[pair[x < px ? 0 : 1][(px - 1 - y) * px + (x % px)]], y * (1 + px * 6) + 1 + x * 3);
  const part = (kind: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(kind, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(px * 2, 0); head.writeUInt32BE(px, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}

let bad = 0; const picture = process.argv.find(a => a.startsWith('--picture='))?.slice(10);
for (const file of process.argv.slice(2).filter(a => !a.startsWith('--'))) {
  let fig; try { fig = load(file); } catch (e) { if (/no clothes found/.test(String(e))) { console.log(`${file}: wears nothing, nothing to compare`); continue; } throw e; }
  const lods = (['lod1', 'lod2'] as const).filter(k => existsSync(file.replace(/\.glb$/, `.${k}.glb`))); if (!lods.length) { console.log(`BAD  ${fig.who}: no light body beside it`); bad++; continue; }
  const raw = readFileSync(file), old = !JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras?.figure?.areas, all = [body(file, fig.g.joints, false), ...lods.map(k => body(file.replace(/\.glb$/, `.${k}.glb`), fig.g.joints, old))], from: number[] = []; let n = 0; for (const b of all) { from.push(n); n += b.P.length; }
  const P = all.flatMap(b => b.P), W = all.flatMap(b => b.W), worst = lods.map(() => [0, '', []] as [number, string, Uint8Array[]]);
  play({ ...fig, P, W }, scenes, 40, (when, at) => {
    const Q = new Float64Array(n * 3), lo: V = [9, 9, 9], hi: V = [-9, -9, -9]; for (let i = 0; i < n; i++) { const p = at(i); for (let k = 0; k < 3; k++) { Q[i * 3 + k] = p[k]; lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
    const mid = lo.map((v, k) => (v + hi[k]) / 2) as V, tall = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1.02;
    for (const [s, eye] of VIEWS.entries()) { const full = draw(all[0], Q, 0, eye, mid, tall); lods.forEach((_, k) => { const light = draw(all[k + 1], Q, from[k + 1], eye, mid, tall), [c, i] = through(full, light); if (c > worst[k][0]) worst[k] = [c, `${when}, from ${['the front', 'her left', 'her right', 'behind'][s]}, ${Math.floor(i / px / px * 100)} % up, ${Math.round(i % px / px * 100)} % across`, [full, light]]; }); }
  });
  lods.forEach((k, i) => { const w = worst[i], over = w[0] > most[k]; if (over) bad++; if (picture && w[0]) png(`${picture}-${fig.who}-${k}.png`, w[2]); console.log(`${over ? 'BAD  ' : ''}${fig.who}.${k}: ${w[0] ? `skin through the clothes on ${w[0]} pixels in one piece (${most[k]} are let off): ${w[1]}` : 'no skin that the full figure does not show'}`); });
}
console.log(bad ? `${bad} BAD: the clothes of the light body do not hold` : 'clothes of the light bodies good'); process.exit(bad ? 1 : 0);
