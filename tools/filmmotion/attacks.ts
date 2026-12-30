// Do the infected's blows and bites reach her? The game itself runs in here, the film's figures move after it as in the street, and in the tick of each hit the
// skin of the hands (or the face) is measured against hers, on the whole meshes: 0 to 3 cm apart, and not through her.
//   node --import tsx tools/filmmotion/attacks.ts MODELS [archetype=figure,...] [stand,walk,run] [strip=FOLDER] [ALL=1]
// Fails when an attack of the game shows no move, or the same one twice running, or when more than one hit in four is farther off or deeper in than that.
// MODELS: figures in the size of the street (filmpack/sized.mts writes them into MODELS/sized). `strip`: pictures of the first attack of each kind, from three sides.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../../src/debug/scenarios';
import { infectedDef } from '../../src/data/infected';
import { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { enlist, sheetOf } from './cast';
import { Figure } from './core/figure';
import { calm } from './core/gait';
import { World } from './core/world';
import { assaultOf } from './crowd/street/assault';
import { type Prey, preyOf } from './crowd/street/attacks';
import { type Body, Moves } from './crowd/street/moves';
import { Life } from './life/life';
import type { Glb } from './measure';
import { load } from './load';
import { limbs } from './page/limbs';
import { shotOf, type Shot, skinned, strip } from './preview';
import { find } from './recipes';

const [models, ...more] = process.argv.slice(2), given = (k: string) => more.find(a => a.startsWith(k + '='))?.slice(k.length + 1), ways: Record<string, (t: number) => { x: number; z: number }> = {
  stand: () => ({ x: 0, z: 0 }), walk: t => ({ x: 0.4 * Math.cos(t / 90), z: 0.4 * Math.sin(t / 90) }), run: t => ({ x: Math.cos(t / 150), z: Math.sin(t / 150) }),
};
/** Each body the game has, small to giant; the crawler is anybody who has lost his legs. */
const usual = 'runner=resident-a-infected,runner=trial-zombie,runner=rosa-infected,hazmat=technician-infected,firefighter=firefighter-infected,riot=riot-infected,bloated=bloated,brute=brute,crawler=resident-a-infected,alpha=trial-alpha';
const pairs = (more.find(a => /^[a-z-]+=[a-z-]+(,|$)/.test(a) && !a.startsWith('strip=')) ?? usual).split(',').map(p => p.split('=')), asked = more.find(a => /^(stand|walk|run)(,|$)/.test(a))?.split(',') ?? Object.keys(ways), pictures = given('strip');
const file = (who: string) => join(models, 'sized', (who === 'heroine' ? 'heroine-game' : who) + '.glb');
for (const who of new Set(['heroine', ...pairs.map(p => p[1])])) { const at = file(who); if (!existsSync(at)) throw new Error(`${at} is missing`); enlist(who, { file: at, motion: find(who).motion }); }
const lives = (who: string) => { const raw = readFileSync(file(who)); return JSON.parse(JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()).scenes[0].extras.life); };

/** As the worker's double (moves.worker.ts), without a tape. */
class Plain implements Body {
  figure!: Figure; shown!: { life: Life }; still = false;
  constructor(private readonly who: string) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    this.figure = new Figure(load(this.who).s, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.shown = { life: new Life(this.figure, this.who, lives(this.who)) };
    this.figure.tick(1 / 60); this.keep(); this.keep();
  }
  hold() {} jumped() {}
  cut(limb: keyof typeof limbs) { this.figure.cut(limbs[limb]); }
  keep(dt = 1 / 60) { this.shown.life.tick(dt); }
}
type Mesh = { at: Float32Array; index: Uint32Array; from: Glb['meshes'][number] };
const meshes = (f: Figure, who: string): Mesh[] => { const { glb } = load(who), shot = shotOf(f.skin, ''); return glb.meshes.map(m => ({ at: skinned(glb, m, shot), index: m.index, from: m })); };
/** The points of the skin that these joints carry. */
function skinOf(all: Mesh[], glb: Glb, want: RegExp, every = 1) {
  const out: number[][] = [];
  for (const { at, from } of all) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < at.length / 3; i += every) {
    let most = 0;
    for (let k = 1; k < 4; k++) if (from.weight[i * 4 + k] > from.weight[i * 4 + most]) most = k;
    if (want.test(glb.joints[from.joint[i * 4 + most]])) out.push([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
  }
  return out;
}
/** Whether her skin goes round a point: the solid angles of all her triangles (winding number), which open edges of cloth do not disturb. */
function inside(p: number[], hers: Mesh[]) {
  let all = 0;
  for (const { at, index, from } of hers) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], ax = at[a] - p[0], ay = at[a + 1] - p[1], az = at[a + 2] - p[2], bx = at[b] - p[0], by = at[b + 1] - p[1], bz = at[b + 2] - p[2], cx = at[c] - p[0], cy = at[c + 1] - p[1], cz = at[c + 2] - p[2];
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz), lc = Math.hypot(cx, cy, cz);
    all += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return all / (2 * Math.PI) > 0.5;
}
/** Metres from the nearest of these points to the skin of a figure; below 0 as deep as the deepest is in it. */
function gap(points: number[][], hers: Mesh[]) {
  if (!points.length) return 9;
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], near = 0.25, tri: number[][] = [];
  for (const p of points) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], p[k] - near)), (hi[k] = Math.max(hi[k], p[k] + near));
  for (const { at, index, from } of hers) if (!/^(hair|lash|brow)/.test(from.material)) for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    if ([0, 1, 2].every(k => Math.max(at[a + k], at[b + k], at[c + k]) > lo[k] && Math.min(at[a + k], at[b + k], at[c + k]) < hi[k])) tri.push([at[a], at[a + 1], at[a + 2], at[b], at[b + 1], at[b + 2], at[c], at[c + 1], at[c + 2]]);
  }
  if (!tri.length) return 9;
  const cell = 0.04, grid = new Map<number, number[][]>(), key = (x: number, y: number, z: number) => (Math.floor(x / cell) * 73856093) ^ (Math.floor(y / cell) * 19349663) ^ (Math.floor(z / cell) * 83492791);
  for (const t of tri) { const k = key((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3); (grid.get(k) ?? grid.set(k, []).get(k)!).push(t); }
  const about = (p: number[], n: number) => { const out: number[][] = []; for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) out.push(...(grid.get(key(p[0] + x * cell, p[1] + y * cell, p[2] + z * cell)) ?? [])); return out; };
  let least = 9;
  const within: [number, number[]][] = [];
  for (const p of points) {
    let best = 9, square = 0, side = 1, of = about(p, 1);
    if (!of.length) of = least > 0.05 ? about(p, 5) : [];
    for (const t of of) {
      // To the middle, the corners and the foot on the plane: enough for triangles of a centimetre or two.
      const u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], v = [t[6] - t[0], t[7] - t[1], t[8] - t[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-10) continue;
      const h = ((p[0] - t[0]) * n[0] + (p[1] - t[1]) * n[1] + (p[2] - t[2]) * n[2]) / l, w = [p[0] - t[0] - (n[0] / l) * h, p[1] - t[1] - (n[1] / l) * h, p[2] - t[2] - (n[2] / l) * h];
      const uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], wu = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], wv = w[0] * v[0] + w[1] * v[1] + w[2] * v[2], det = uu * vv - uv * uv;
      let s = Math.max(0, (vv * wu - uv * wv) / det), r = Math.max(0, (uu * wv - uv * wu) / det);
      if (s + r > 1) { const q = s + r; s /= q; r /= q; }
      const d = Math.hypot(p[0] - t[0] - u[0] * s - v[0] * r, p[1] - t[1] - u[1] * s - v[1] * r, p[2] - t[2] - u[2] * s - v[2] * r);
      // On an edge the face that looks at it more squarely says on which side it is.
      if (d < best - 1e-5 || (d < best + 1e-5 && Math.abs(h) > square)) (best = d), (square = Math.abs(h)), (side = h < 0 ? -1 : 1);
    }
    if (best > 0.15) continue;
    // Pockets, straps and folds have two sides: whether a point is in her the whole of her says, below.
    if (side < 0) within.push([best, p]); else least = Math.min(least, best);
  }
  for (const [far, p] of within.sort((a, b) => b[0] - a[0])) if (inside(p, hers)) return -far; else least = Math.min(least, far);
  return least;
}

let bad = 0;
const total = { n: 0, good: 0 }, shown = new Set<string>(), q = (a: number[], p: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] * 100 : NaN).toFixed(1);
for (const [kind, who] of pairs) {
  const def = infectedDef('infected.' + kind);
  for (const way of asked) {
    const gaps: number[] = [], deep: number[] = [], off: number[] = [], back: number[] = [], far: string[] = [], moves: Record<string, number> = {};
    let hits = 0, silent = 0, same = 0, head = 9;
    const slid = [0, 0];
    for (let turn = 0; turn < (process.env.TURNS ? +process.env.TURNS : 4); turn++) {
      const w = new SimWorld();
      await w.init();
      w.loadScenario('horde-arena', 1);
      const ai = w.requireInfected();
      ai.configureHumanBrain();
      w.requireCombat().damage.god = true;
      const a = turn * 1.7 + 0.4, e = w.entities.get(ai.spawn(def.id, { x: 2.2 * Math.cos(a), z: 2.2 * Math.sin(a) }, { state: 'chase', ...(kind === 'alpha' ? { alphaType: 'brute' } : {}) } as never))!, b = e.infected!, me = w.entities.get(1)!;
      if (b.human) Object.assign(b.human, { mode: 'chase', targetId: 1, looking: false, pauseUntil: 0 });
      b.state = 'chase';
      const ground = new World(), street = new Moves<Plain>(w, ground, () => 2), her = new Plain('heroine'), him = new Plain(who);
      street.asks = o => assaultOf(w, o);
      street.enter(me, 'heroine', her); const one = street.enter(e, who, him);
      if (kind === 'crawler') { him.figure.sheet.prone || (him.cut('shinL'), him.cut('shinR')); him.figure.crawl(); }
      let hit = '', last = '';
      // As the worker knows her: her skin in the last picture, and on by as much as it moved since the one before.
      const others = street.prey;
      let was: number[] | undefined, hers: Prey | undefined;
      street.prey = id => (id === 1 ? hers : others(id));
      const film: { t: number; him: Shot; her: Shot }[] = [];
      w.events.on('infected.attack', s => { if (s.type === 'infected.attack' && s.sourceId === e.id && s.targetId === 1 && !s.special.startsWith('alpha.')) hit = one.blow?.plan.kind ?? 'nothing'; });
      let wants: { at: number; name: string } | undefined, planted: number[][] = [];
      for (let t = 0; t < 700; t++) {
        w.setInput({ move: ways[way](t) } as never);
        w.update();
        const now = preyOf(her.figure), at = Array.from(now.at);
        hers = { ...now, at: at.map((x, k) => (was ? 2 * x - was[k] : x)) }; was = at;
        street.step(1, [e.transform.x, 8, e.transform.z + 8], 1700, t + 9);
        if (process.env.TRACE && one.blow && !one.blow.landed && hits < +process.env.TRACE) console.warn(w.tick, one.blow.why().slice(0, 330));
        const { skin } = him.figure, d = Math.hypot(e.transform.x - me.transform.x, e.transform.z - me.transform.z);
        off.push(Math.hypot(skin.hip[0] - e.transform.x, skin.hip[2] - e.transform.z));
        // A foot that stands does not go anywhere.
        const feet = him.figure.gait.feet.map((o, k) => (o.swing || him.figure.mode !== 'up' ? [] : skin.place[him.figure.s.joints.indexOf(k ? 'footR' : 'footL')].slice()));
        feet.forEach((p, k) => { const o = planted[k], n = +!one.blow; if (p.length && o?.length) slid[n] = Math.max(slid[n], Math.hypot(p[0] - o[0], p[2] - o[2])); });
        planted = feet;
        if (pictures) { film.push({ t, him: shotOf(skin, `${t}`), her: shotOf(her.figure.skin, '') }); if (film.length > 90) film.shift(); }
        if (hit) {
          hits++;
          const name = hit; hit = '';
          moves[name] = (moves[name] ?? 0) + 1;
          if (name === last) same++;
          last = name;
          const plan = one.blow?.plan, mine = meshes(him.figure, who), hers = meshes(her.figure, 'heroine'), { glb } = load(who);
          if (!plan) { silent++; continue; }
          const g = plan.mouth ? [gap(skinOf(mine, glb, /^(head|jaw|neck)/), hers)] : [0, 1].filter(h => plan.hands[h]).map(h => gap(skinOf(mine, glb, new RegExp(`^(hand|thumb|index|middle|little|weaponSocket).*${'LR'[h]}$`)), hers));
          if (process.env.WHY) console.warn(one.blow!.why());
          // His head is no ram: while the hands strike it stays out of her.
          if (!plan.mouth) head = Math.min(head, gap(skinOf(mine, glb, /^(head|jaw|neck)/, 4), hers));
          const best = g.reduce((x, y) => (Math.abs(y) < Math.abs(x) ? y : x)), worst = Math.min(...g), reach = d <= 1.75;
          (reach ? gaps : back).push(best);
          deep.push(worst);
          const good = best < 0.03 && worst > -0.02;
          if (reach) { total.n++; if (good) total.good++; }
          if ((!good && reach) || process.env.ALL) far.push(`${name} ${g.map(x => (x * 100).toFixed(1)).join('/')} from ${d.toFixed(2)} off ${(off.at(-1)! * 100).toFixed(0)}`);
          if (pictures && hits > +(kind === 'crawler') && !shown.has(`${who} ${name} ${way}`)) wants = { at: t + 24, name };
        }
        if (wants && t === wants.at && pictures) {
          const { name, at } = wants, pick = film.filter(f => [-32, -20, -12, -6, -2, 0, 4, 10, 16, 24].includes(f.t - at + 24));
          shown.add(`${who} ${name} ${way}`);
          for (const f of pick) f.him.label = `${name} ${f.t - at + 24 > 0 ? '+' : ''}${f.t - at + 24}`;
          const mid = [0, 0.85, 0], yaw = me.transform.yaw + Math.PI / 2;
          for (const [side, azimuth, elevation] of [['front', yaw, 0.12], ['side', yaw + Math.PI / 2, 0.12], ['behind', yaw + Math.PI, 0.5]] as const)
            strip(join(pictures, `${who}-${name}-${way}-${side}.jpg`), [{ glb: load('heroine').glb, shots: pick.map((f, i) => ({ ...f.her, label: pick[i].him.label })) }, { glb: load(who).glb, shots: pick.map(f => f.him) }], ground, { azimuth, elevation, tall: 2, w: 300, h: 330, columns: 5, centre: mid });
          wants = undefined;
        }
      }
      w.dispose();
    }
    const middle = [...off].sort((x, y) => x - y);
    if (silent || same || middle.some(Number.isNaN)) bad++;
    console.warn(`${kind} ${who} ${way}: ${hits} hits, ${silent} without a blow, same twice ${same}; gap cm middle ${q(gaps, 0.5)} 90% ${q(gaps, 0.9)} most ${q(gaps, 1)}, deepest ${q(deep, 0)}${back.length ? `; ${back.length} from over 1.75 m: ${q(back, 0.5)}` : ''}; head ${(Math.min(head, 0) * 100).toFixed(1)}; off its place up to ${(middle.at(-1)! * 100).toFixed(0)}, foot ${(slid[0] * 100).toFixed(1)} cm a tick (${(slid[1] * 100).toFixed(1)} without a blow); ${JSON.stringify(moves)}`);
    for (const f of far.slice(0, process.env.ALL ? 99 : 5)) console.warn('   ', f);
  }
}
console.warn(`${total.good} of ${total.n} hits within reach touch her skin (up to 3 cm off, up to 2 cm in)`);
process.exit(bad || total.good < 0.75 * total.n ? 1 : 0);
