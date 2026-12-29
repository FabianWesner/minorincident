// Checks of hair, cloth and faces without a picture: node --import tsx [--expose-gc] tools/filmmotion/life/test.ts [cost]
// Same seed gives the same life; nothing breaks, sinks into the body or the ground, or trembles at rest; what it costs.
import { readFileSync } from 'node:fs';
import { cases } from '../cases';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { qmul, qrot } from '../core/math';
import { Puppet } from '../core/puppet';
import { B, type Skeleton } from '../core/skeleton';
import { World } from '../core/world';
import { readGlb, skeletonOf } from '../measure';
import { type Expression, Face, type Feeling, persona, personas, shapes } from './face';
import { Life, stumps } from './life';
import { scenes } from './scenes';
import type { Spec } from './secondary';
import { mouth } from './teeth';
import { swings } from './tune';

// The published figures, as play/models.ts leaves them.
const who: Character[] = ['heroine', 'zombie', 'alpha', 'resident'], dir = '/Users/wesner/Workspace/mi-pixar/play-src', dt = 1 / 60;
const models = new Map<Character, { s: Skeleton; spec: Spec }>();
for (const w of who) {
  const file = `${dir}/${w}.glb`, raw = readFileSync(file), j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString());
  models.set(w, { s: skeletonOf(readGlb(file), sheetOf(w).kg), spec: JSON.parse(j.scenes[0].extras.life) });
}
const make = (w: Character, world = new World(), seed = 1) => {
  const m = models.get(w)!, f = new Figure(m.s, sheetOf(w), world, seed, calm());
  return { f, life: new Life(f, w, m.spec) };
};
type Inside = { X: Float64Array; V: Float64Array; chains: { first: number; n: number; alive: boolean; ring: boolean; hits: Int32Array; tune: { thick: number } }[]; solids: { on: boolean; m: Float64Array; c: Float64Array; half: number; wide: number; deep: number }[]; clear: Float64Array; size: number };
type Nets = { skirts: { net: { first: number[]; parent: number; X: Float64Array } }[] };
/** Whether most of a skirt's first row points up along the body, over the belt. */
const turned = (l: Life, f: Figure) => (l.parts as unknown as Nets).skirts.some(({ net: { first, parent, X } }) => {
  const [x, y, z, w] = f.skin.world[parent], up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
  return first.filter(i => up.reduce((t, u, k) => t + (X[i * 3 + 3 + k] - X[i * 3 + k]) * u, 0) > 0).length * 2 > first.length;
});
/** Deepest place inside a body it should keep clear of, and under the ground, metres. */
function depth(l: Life) {
  const p = l.parts as unknown as Inside;
  let body = 0, ground = 0, at = '';
  p.chains.forEach((c, n) => {
    if (!c.alive) return;
    for (let i = c.first + 1; i < c.first + c.n; i++) {
      const y = p.X[i * 3 + 1]; if (-y > ground) ground = -y;
      // Pinned between a lying limb and the floor there is no place free of both: the floor wins.
      if (y < 0.03) continue;
      for (const h of c.hits) {
        const s = p.solids[h]; if (!s.on) continue;
        const r = c.tune.thick * p.size, v = [0, 1, 2].map(k => p.X[i * 3 + k] - s.c[k]), q = [0, 1, 2].map(a => v[0] * s.m[a * 3] + v[1] * s.m[a * 3 + 1] + v[2] * s.m[a * 3 + 2]);
        const over = Math.max(0, Math.abs(q[1]) - s.half), d = Math.hypot(q[0] / (s.wide + r), q[2] / (s.deep + r), over / (Math.min(s.wide, s.deep) + r)), clear = p.clear[i * p.solids.length + h];
        const deep = (clear - d) * Math.min(s.wide, s.deep); if (deep > body) (body = deep), (at = `${l.parts.spec.chains[n].name}/${l.parts.spec.solids[h].name}`);
      }
    }
  });
  return { body, ground, at };
}
/** How far a stump sticks out through cloth that goes all round, metres: by the limb's own oval from the file, not by what the simulation believes. */
function bare(l: Life, f: Figure, limb: string) {
  const { spec } = l.parts, s = spec.solids.find(x => x.name === limb), p = l.parts as unknown as Inside, rows = p.chains.filter(c => c.ring);
  if (!s || !rows.length) return 0;
  const [next, share] = stumps[limb.slice(0, -1)], root = f.s.bind[s.joint], to = f.s.bind[f.s.joints.indexOf(next + limb.slice(-1))], M = s.axes, Q = f.skin.world[s.joint], a = f.skin.place[s.joint];
  const on = (v: number[], k: number) => v[0] * M[k][0] + v[1] * M[k][1] + v[2] * M[k][2], from = [0, 1, 2].map(k => s.at[k] - root[k]), blade = on(to.map((x, k) => (x - root[k]) * share - from[k]), 1), start = on(from.map(x => -x), 1);
  let out = 0;
  rows.forEach((c, n) => {
    const d = rows[(n + 1) % rows.length];
    // Places all over the cells, not only at the knots.
    for (let i = 1; i < c.n; i++) for (const u of [0, 0.33, 0.67]) for (const w of [0, 0.5]) {
      const x = [0, 1, 2].map(k => { const at = (q: number, e: number) => p.X[(q + e) * 3 + k]; return (at(c.first, i) * (1 - w) + at(c.first, i - 1) * w) * (1 - u) + (at(d.first, i) * (1 - w) + at(d.first, i - 1) * w) * u - a[k]; });
      if (x[1] + a[1] < 0.03) continue;
      const v = qrot([0, 0, 0], [-Q[0], -Q[1], -Q[2], Q[3]], x) as number[], q = v.map((y, k) => y - from[k]), t = (on(q, 1) - start) / (blade - start);
      if (t < 0.35 || t > 1) continue;
      out = Math.max(out, (1 - Math.hypot(on(q, 0) / s.wide, on(q, 2) / s.deep)) * Math.min(s.wide, s.deep));
    }
  });
  return out;
}
let bad = 0;
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.warn((ok ? 'ok   ' : 'FAIL ') + text); };
const play = (w: Character, name: string, seed = 1, wind = 0) => {
  const c = { ...cases, ...scenes }[name], { f, life } = make(w, c.world?.() ?? new World(), seed);
  let hash = 0, body = 0, ground = 0, at = '', nan = false, over = 0, ticks = 0, face = 0;
  life.parts.wind[0] = wind;
  for (let k = 0, t = 0; t < c.seconds; t = ++k * dt) {
    c.act(f, t, dt); f.tick(dt); life.tick(dt);
    const d = depth(life), l = f.skin.local;
    ticks++;
    if (d.body > 0.03) over++;
    if (d.body > body) (body = d.body), (at = d.at + ' ' + t.toFixed(2));
    ground = Math.max(ground, d.ground);
    for (let i = 0; i < l.length; i++) { if (!Number.isFinite(l[i])) nan = true; hash = (Math.imul(hash, 31) + ((l[i] * 1e6) | 0)) | 0; }
    for (const x of life.face.weight) if (!Number.isFinite(x) || x > 2.1 || x < -1.4) nan = true; else face = Math.max(face, x);
  }
  return { hash, body, ground, at, nan, over: over / ticks, f, life };
};
if (process.argv[2] !== 'cost') {
  const wrong = Object.keys(personas).filter(n => persona(n, false).undead || !persona(n, true).undead);
  check(!wrong.length, `no attitude gives the living a face of the infected or the other way round${wrong.length ? ': ' + wrong.join(', ') : ''}`);
  for (const w of who) {
    const all = Object.keys(scenes).concat(['crawl', 'arm-off', 'leg-off', 'head-off', 'stairs', 'fall-run', 'blast', 'drag', 'wall-side'].filter(n => n in cases));
    let body = 0, ground = 0, over = 0, nan = false, where = '';
    for (const n of all) {
      const r = play(w, n);
      nan ||= r.nan; ground = Math.max(ground, r.ground); over = Math.max(over, r.over);
      if (r.body > body) (body = r.body), (where = `${n} ${r.at}`);
    }
    check(!nan, `${w}: finite in ${all.length} scenes`);
    check(ground < 0.01, `${w}: under the ground ${(ground * 1000).toFixed(1)} mm`);
    check(over < 0.1, `${w}: deepest in a body ${(body * 1000).toFixed(0)} mm (${where}), ticks deeper than 30 mm at most ${(over * 100).toFixed(1)} %`);
    check(play(w, 'life-fall').hash === play(w, 'life-fall').hash && play(w, 'life-idle', 1).hash !== play(w, 'life-idle', 2).hash, `${w}: same seed same life, other seed another`);
    check(!play(w, 'life-turn', 1, 12).nan && !play(w, 'life-turn', 1, -12).nan, `${w}: a storm of 12 m/s`);
    // What is left of a leg stays under the robe: standing on the other one for a moment, crawling, dead.
    for (const limb of ['legL', 'legR', 'shinL', 'shinR']) {
      const seen = [0, 0], body = { leg: B.leg, shin: B.shin }[limb.slice(0, -1) as 'leg' | 'shin'][limb.endsWith('L') ? 0 : 1];
      for (const dead of [0, 1]) {
        const { f, life } = make(w);
        let n = 0, over = 0;
        for (let k = 0; k < 360; k++) {
          if (k === 30) f.cut(body);
          if (k === 100) { if (dead) f.die(0.4, 0.3); else f.crawl(); }
          if (f.mode === 'crawl' && f.since > 0.8) { const i = f.intent; i.vx = Math.sin(i.yaw) * 0.5; i.vz = Math.cos(i.yaw) * 0.5; i.x += i.vx * dt; i.z += i.vz * dt; }
          f.tick(dt); life.tick(dt);
          if (k > 45) { n++; if (bare(life, f, limb) > 0.02) over++; }
        }
        seen[dead] = over / n;
      }
      check(Math.max(...seen) < 0.1, `${w} without ${limb}: stump more than 20 mm through the cloth in ${(seen[0] * 100).toFixed(0)} % of the ticks crawling, ${(seen[1] * 100).toFixed(0)} % dead`);
    }
    // Rolls over to crawl after a cut, as on the page: the cloth may fly up over the belt, but it does not stay there.
    if ((make(w).life.parts as unknown as Nets).skirts.length) {
      let stays = 0, runs = 0;
      for (const [limb, body] of [['legL', B.leg[0]], ['shinL', B.shin[0]]] as const) for (const pre of [0, 20]) for (const seed of [1, 3, 5]) {
        const { f, life } = make(w, new World(), seed), puppet = new Puppet(f), at = (n: string) => f.skin.place[f.s.joints.indexOf(n)];
        let up = 0;
        for (let k = 0; k < pre + 420; k++) {
          if (k === pre) f.cut(body);
          if (k === pre + 168) { const a = at('hip'), b = at('head'), way = Math.atan2(b[0] - a[0], b[2] - a[2]); puppet.goal = { x: a[0] + Math.sin(way) * 30, z: a[2] + Math.cos(way) * 30, run: false }; }
          puppet.tick(dt); life.tick(dt);
          if (k > pre + 360 && turned(life, f)) up++;
        }
        runs++; if (up > 20) stays++;
      }
      check(!stays, `${w}: the cloth stays turned up over the belt in ${stays} of ${runs} rolls into the crawl`);
    }
    // At rest: the body is held as it stands (its own habits are not the matter here), only the life runs. Change of each point's step
    // from tick to tick, the head's look included; and complete stillness when dead.
    {
      const { f, life } = make(w), p = life.parts as unknown as Inside, was = p.X.slice(), step = p.X.slice().fill(0);
      const hold = () => { const { local, world, place } = f.skin, a = local.slice(0, life.parts.spec.joints * 4), b = world.map(q => [...q]), c = place.map(q => [...q]); return () => { local.set(a); b.forEach((q, j) => q.forEach((x, k) => (world[j][k] = x))); c.forEach((q, j) => q.forEach((x, k) => (place[j][k] = x))); }; };
      const body = (n: number) => { for (let k = 0; k < n; k++) f.tick(dt), life.tick(dt); };
      // Acted moods are moves on purpose; this looks for trembling.
      life.face.moods = 0;
      body(200); f.tick(dt);
      let back = hold(), top = 0, left = 0;
      // A tail that goes along with the head sleeps on screen in its place while its stored points wait: what counts is the drawn one.
      const P = p.X.slice(), see = () => {
        P.set(p.X);
        life.parts.spec.chains.forEach((c, n) => {
          if (!swings[c.look].bound) return;
          const { world, place, local } = f.skin, first = p.chains[n].first; let q = [...world[c.parent]], at = [...place[c.parent]], from = f.s.bind[c.parent];
          c.nodes.forEach((node, i) => { const v = qrot([0, 0, 0], q, node.map((x, k) => x - from[k])); at = at.map((x, k) => x + v[k]); from = node; P.set(at, (first + i) * 3); if (i < c.joints.length) q = qmul([0, 0, 0, 1], q, [0, 1, 2, 3].map(k => local[c.joints[i] * 4 + k])) as number[]; });
        });
      };
      for (let k = 0; k < 900; k++) {
        back(); life.tick(dt); see();
        for (let i = 0; i < was.length; i += 3) { let j = 0; for (let c = i; c < i + 3; c++) { const s = P[c] - was[c]; j += (s - step[c]) ** 2; step[c] = s; was[c] = P[c]; } if (k > 240) top = Math.max(top, Math.sqrt(j)); }
      }
      check(top < 0.0015, `${w}: standing without moods, largest change of a step ${(top * 1000).toFixed(3)} mm`);
      f.die(0.4, 0.3); body(400); f.tick(dt); back = hold();
      for (let k = 0; k < 400; k++) { back(); life.tick(dt); if (k === 340) was.set(p.X); }
      for (let i = 0; i < was.length; i++) left = Math.max(left, Math.abs(p.X[i] - was[i]));
      check(left < 0.0005, `${w}: dead, moved in the last second ${(left * 1000).toFixed(3)} mm`);
    }
    // Lying, dead or pushed over: hair and cloth fall asleep while the body still stirs a little. As drawn, no joint may flick from one tick to the next.
    {
      let most = 0, at = '', runs = 0, crawl = 0;
      for (const [x, z] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (const dead of [true, false]) for (let seed = 1; seed <= (dead ? 6 : 4); seed++) {
        const { f, life } = make(w, new World(), seed), p = new Puppet(f), l = f.skin.local, chains = life.parts.spec.chains, was = l.slice(), up = new Map(chains.map(c => [c.parent, [...f.skin.world[c.parent]]])), loud = new Map<number, number>(), X = (life.parts as unknown as Inside).X, had = X.slice(), nets = (life.parts as unknown as Inside).chains.filter(c => c.ring);
        runs++;
        for (let k = 0, lies = 0; k < 400; k++) {
          if (k === 20) dead ? f.die(x, z) : p.shove(x, z, 1.8);
          p.tick(dt); life.tick(dt);
          lies = f.mode === 'fall' && f.resting ? lies + 1 : 0;
          // A head that tips over takes its hair along: what counts is what hair and cloth do while the part that carries them is quiet.
                    for (const [j, q] of up) { const w = f.skin.world[j]; if (Math.abs(q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + q[3] * w[3]) < 0.9995) loud.set(j, k); for (let c = 0; c < 4; c++) q[c] = w[c]; }
          if (lies > 20) for (const { parent, joints, follow } of chains) if (k > (loud.get(parent) ?? -99) + 10) for (const j of joints) {
            let same = 0;
            for (let c = j * 4; c < j * 4 + 4; c++) same += l[c] * was[c];
            // Skirts: a piece and the one above it may each turn 24 degrees about themselves, so 48 count as the 28 of hair and cords.
            const turn = (360 / Math.PI) * Math.acos(Math.min(1, Math.abs(same))) * ((follow?.length ?? 0) > 1 ? 28 / 48 : 1);
            if (turn > most) (most = turn), (at = `${f.s.joints[j]}, ${dead ? 'dead' : 'pushed'} ${x},${z}, seed ${seed}, tick ${k}`);
          }
          if (dead && k > 160) for (const c of nets) for (let i = c.first * 3 + 3; i < (c.first + c.n) * 3; i += 3) crawl = Math.max(crawl, Math.hypot(X[i] - had[i], X[i + 1] - had[i + 1], X[i + 2] - had[i + 2]));
          was.set(l); had.set(X);
        }
      }
      if (crawl) check(crawl < 0.02, `${w}: dead, a knot of skirt or robe goes at most ${(crawl * 1000).toFixed(1)} mm in a tick from 2.3 s after the shot`);
      check(most < 28, `${w}: lying still, hair and cloth turn at most ${most.toFixed(1)} degrees in a tick, skirts counted by 28/48 (${at}; ${runs} runs)`);
    }
    // Running and stopping: hair that lies on the head lifts off it, but does not swing into it (a fringe went through the forehead).
    {
      const { spec } = models.get(w)!, on = spec.chains.map((c, i) => ({ c, i })).filter(({ c }) => swings[c.look].outside);
      if (on.length) {
        const { f, life } = make(w), p = new Puppet(f), inside = life.parts as unknown as Inside & { chains: { away?: number[]; parent: number }[] }, h = f.s.joints.indexOf('head'), o = [0, 0, 0];
        let into = 0;
        for (let k = 0; k < 400; k++) {
          if (k === 30) p.goal = { x: f.intent.x, z: f.intent.z + 12, run: true }; if (k === 200) p.goal = undefined;
          p.tick(dt); life.tick(dt);
          for (const { c, i } of on) {
            const { first, n, away } = inside.chains[i], tip = c.nodes[n - 1]; if (!away) continue;
            qrot(o, f.skin.world[h], away); const out = o.slice(); qrot(o, f.skin.world[h], tip.map((v, a) => v - f.s.bind[h][a]));
            into = Math.max(into, -out.reduce((t, v, a) => t + v * (inside.X[(first + n - 1) * 3 + a] - f.skin.place[h][a] - o[a]), 0));
          }
        }
        check(into < 0.01, `${w}: running, hair on the head swings at most ${(into * 1000).toFixed(0)} mm into it`);
      }
    }
    // Falling: a loose strand bends as far as hair bends. Left behind by the head it lay straight across the face.
    {
      const free = models.get(w)!.spec.chains.filter(c => /^(lock|mop|curls)$/.test(c.look));
      let most = 0, at = '';
      if (free.length) for (const [x, z] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (let seed = 1; seed <= 4; seed++) {
        const { f, life } = make(w, new World(), seed);
        for (let k = 0; k < 90; k++) {
          if (k === 20) f.die(x, z);
          f.tick(dt); life.tick(dt);
          // In the air only: the ground may press it further.
          if (k > 20) for (const c of free) if (c.joints.every(j => f.skin.place[j][1] > 0.25)) for (const j of c.joints) { const turn = (360 / Math.PI) * Math.acos(Math.min(1, Math.abs(f.skin.local[j * 4 + 3]))) - (swings[c.look].bend * 180) / Math.PI; if (turn > most) (most = turn), (at = `${c.name}, shot ${x},${z}, seed ${seed}, ${((k - 19) / 60).toFixed(2)} s`); }
        }
      }
      if (free.length) check(most < 15, `${w}: falling, a loose strand bends at most ${most.toFixed(0)} degrees further than hair does (${at})`);
    }
    // Whoever is hit feels it: from a tenth of a second on nothing of a smile, set or its own; pain until the body has landed, then all of it slack.
    {
      const F = Object.fromEntries(shapes.map((n, i) => [n, i])), living = !make(w).life.face.p.undead;
      const { lift, seen } = mouth(`${dir}/${w}.glb`), bare = seen?.(shapes.map(() => 0)) ?? [0, 0];
      let smiles = -9, calmest = 9, late = 0, at = '', brows = 9, wrinkle = 9, high = -9, teeth = 0, fangs = 0;
      for (const mood of ['', 'happy', 'relieved', 'curious', 'scared', 'angry', 'sad', 'tired', 'pain'] as (Expression | '')[]) for (const way of ['die', 'head', 'belly']) {
        const { f, life } = make(w), p = new Puppet(f), X = f.body.X;
        life.face.rich = readFileSync(`${dir}/${w}.glb`).includes('"bare"');
        if (mood) (life.face.moods = 0), life.face.express(mood, 1, Infinity);
        let landed = 0;
        for (let k = 0; k < 260; k++) {
          if (k === 60) { const b = way === 'head' ? B.head : 0; if (way === 'die') f.die(); else p.shot(b, [X[b * 3], X[b * 3 + 1], X[b * 3 + 2] + 0.1], [0, 0, -1]); }
          f.tick(dt); life.tick(dt);
          const v = life.face.weight, t = (k - 60) * dt;
          if (t < 0.1 || (!f.dead && t > 2)) continue;
          // (Pressed lips use `smile` for their width: there the corners below tell.)
          if (v[F.smile] > smiles && (f.dead || !life.face.p.lips)) (smiles = v[F.smile]), (at = `${mood || 'own face'}, ${way} ${t.toFixed(2)} s`);
          if (t < 0.3) calmest = Math.min(calmest, v[F.browDown] + v[F.sneer] + v[F.fear]);
          // Until it lies: brows down, the lower lids up (`sneer` lifts them), the corners of the mouth lower than at rest, not counting what the jaw does.
          if (living && t > 0.2 && (f.dead ? !life.face.gone && t < 0.45 : t < 1.5)) (brows = Math.min(brows, v[F.browDown])), (wrinkle = Math.min(wrinkle, v[F.sneer]));
          if (living) high = Math.max(high, lift.reduce((sum, y, i) => sum + (i === F.open ? 0 : y * v[i]), 0));
          // Teeth: hardly any while a wound is held, and in a fall never more at the ends of the row than in its middle, which looks like fangs.
          if (living && seen && mood === '' && k % 6 === 0) { const [mid, ends] = seen(v); if (f.dead) fangs = Math.max(fangs, ends - mid); else teeth = Math.max(teeth, mid + ends); }
          if (f.dead && !landed && Math.hypot(f.body.V[B.head * 3], f.body.V[B.head * 3 + 1], f.body.V[B.head * 3 + 2]) < 0.5 && t > 0.4) landed = t;
          if (landed && t > landed + 0.5) late = Math.max(late, 1 - Math.min(v[0], v[1]), Math.abs(v[F.browUp]) - 0.2, v[F.open] - 0.5);
        }
      }
      check(smiles < (living ? -0.3 : 0.01) && calmest > 0.9 && late < 0.05, `${w}: hit or killed in nine moods, smile at most ${smiles.toFixed(2)} from 0.1 s on (${at}), pain in brows and mouth at least ${calmest.toFixed(2)}, ${late < 0.05 ? 'slack' : 'NOT slack'} half a second after landing`);
      if (living) check(brows > 0.5 && wrinkle > 0.7 && high < -0.002, `${w}: in pain the brows go down ${brows.toFixed(2)} and the lower lids up ${wrinkle.toFixed(2)} at least, from 0.2 s until landing; corners of the mouth ${(high * 1000).toFixed(1)} mm against rest at the highest`);
      if (living) check(teeth < Math.min(20, bare[0] + bare[1] + 2) && fangs < 5, `${w}: teeth in sight ${teeth.toFixed(0)} mm2 at most while a wound is held (at rest ${(bare[0] + bare[1]).toFixed(0)}), in a fall at most ${fangs.toFixed(0)} more at the ends than in the middle`);
    }
  }
  // Fell ill: one lid lame in every mood, level only when shut or torn open. Whoever was born so keeps both alike.
  const quiet = (): Feeling => ({ dt, up: true, fallen: false, unharmed: false, rising: false, crawls: false, heave: 0, since: 0, dead: false, scared: 0, tired: 0, pain: 0, ache: 0, effort: 0, stagger: 0, winded: 0, pant: -1, speed: 0, act: '', t: 0, hit: 0, head: [0, 0, 0, 1], eye: [0, 1.4, 0], threat: 0 });
  const lids = (who: string, mood?: Expression) => {
    const f = new Face(persona(who, true), 3), said = quiet(), seen: number[][] = [];
    f.rich = true; f.moods = 0;
    if (mood) f.express(mood, 1, 9);
    for (let k = 0; k < 900; k++) if (f.step(said), k > 60 && k < 500) seen.push([f.weight[0], f.weight[1]]);
    return [0, 1].map(e => seen.map(v => v[e]).sort((a, b) => a - b)[seen.length >> 1]);
  };
  const aim: [Expression | undefined, number, number][] = [[undefined, 0.02, 0.24], ['tired', 0.55, 0.7], ['angry', 0.05, 0.2], ['pain', 0.93, 0.93], ['scared', -0.2, -0.2]], off = aim.map(([m, l, r]) => { const [a, b] = lids('ill', m); return Math.max(Math.abs(a - l), Math.abs(b - r)); });
  check(Math.max(...off) < 0.04, `fell ill: lids at most ${Math.max(...off).toFixed(3)} beside the values set for calm, tired, angry, pain, scared`);
  {
    // A claw's third of a second to the contact and as long after it.
    const f = new Face(persona('ill', true), 3), s = quiet(), seen: number[] = []; let shut = 0, open = false;
    f.rich = true; f.moods = 0;
    // A claw every two seconds, so that one meets the time for a blink.
    for (let n = 0; n < 12; n++) for (let k = 60; k < 240; k++) { if (k < 180) (s.act = ''); else (s.act = 'claw'), (s.hit = 0.33), (s.t = (k - 180) / 60); f.step(s); if (k === 186) open = f.weight[0] < 0.1; if (k > 186 && k < 216) seen.push(f.weight[0], f.weight[1]), open && (shut = Math.max(shut, f.weight[0])); }
    check(Math.min(...seen) > 0 && shut < 0.1, `fell ill: strikes with narrow eyes, lids at least ${Math.min(...seen).toFixed(2)}, and no blink begins, at most ${shut.toFixed(2)}`);
  }
  {
    const half = (mood: Expression) => { const f = new Face(persona('curious', false), 3), s = quiet(); let most = -9; f.rich = true; f.moods = 0; f.express(mood, 0.5, 99); for (let k = 0; k < 300; k++) if (f.step(s), k > 60) most = Math.max(most, f.weight[shapes.indexOf('smile')]); return most; }, smirk = Math.max(half('pain'), half('sad'), half('tired'));
    check(smirk < 0.02, `child: half pained, sad or tired it does not smile, ${smirk.toFixed(2)}`);
    const f = new Face(persona('curious', false), 3), s = quiet(), at = (n: (typeof shapes)[number]) => f.weight[shapes.indexOf(n)]; f.rich = true; f.moods = 0; f.express('curious', 1, 99);
    const sum = [0, 0, 0, 0, 0], lid: number[] = []; for (let k = 0; k < 600; k++) if (f.step(s), k >= 60) (['browUp', 'open', 'fear', 'smile'] as const).forEach((n, i) => (sum[i] += at(n) / 540)), lid.push(f.weight[0]);
    sum[4] = lid.sort((a, b) => a - b)[lid.length >> 1];
    const off = Math.max(...[1.3, 0.38, 0.12, 0, -0.25].map((v, i) => Math.abs(sum[i] - v)));
    // Half a pain has a face of its own, and on the way to the whole nothing goes further than in either of them.
    const steady = (strong: number) => { const f = new Face(persona('curious', false), 3); f.rich = true; f.moods = 0; f.express('pain', strong, 99); const w = new Float64Array(shapes.length), lids: number[][] = []; for (let k = 0; k < 600; k++) if (f.step(quiet()), k >= 60) f.weight.forEach((v, i) => (w[i] += v / 540)), lids.push([f.weight[0], f.weight[1]]); [0, 1].forEach(e => (w[e] = lids.map(v => v[e]).sort((a, b) => a - b)[lids.length >> 1])); return (n: (typeof shapes)[number]) => w[shapes.indexOf(n)]; };
    const h = steady(0.5), w = steady(1), miss = Math.max(...([['fear', 0.8], ['browDown', 0.6], ['bare', 0.6], ['sneer', 1.1], ['blinkL', 0.15], ['blinkR', 0.38], ['browUp', 0], ['smile', 0]] as const).map(([n, v]) => Math.abs(h(n) - v)), ...([['fear', 0], ['browDown', 0.95], ['bare', 0.9], ['sneer', 0.8], ['blinkL', 0.97], ['blinkR', 0.97]] as const).map(([n, v]) => Math.abs(w(n) - v))), past = Math.max(...[0.6, 0.7, 0.8, 0.9].flatMap(k => { const m = steady(k); return shapes.map(n => Math.max(m(n) - Math.max(h(n), w(n)), Math.min(h(n), w(n)) - m(n))); }));
    check(miss < 0.05 && past < 0.02, `child: half and whole pain arrive as set, at most ${miss.toFixed(3)} beside it; on the way from one to the other nothing leaves the two by more than ${past.toFixed(3)}`);
    check(off < 0.05, `child: curious arrives as set, at most ${off.toFixed(3)} beside it (${sum.map(v => v.toFixed(2)).join(' ')})`);
  }
  const even = Math.max(...['drowsy', 'sour'].flatMap(p => aim.map(([m]) => { const [a, b] = lids(p, m); return Math.abs(a - b); })));
  check(even < 0.06, `born undead: both lids alike, at most ${even.toFixed(3)} apart`);
}
// Cost of the life alone, a crowd of 40 per figure.
for (const w of who) {
  const row: string[] = [];
  for (const level of [0, 1]) {
    const all = Array.from({ length: 40 }, (_, k) => make(w, new World(), k + 1)), times: number[] = [];
    for (const a of all) (a.life.level = level), (a.f.intent.look = [0, 1.2, 3]);
    let used = 0;
    for (let k = 0; k < 900; k++) {
      for (const [j, { f }] of all.entries()) { const t = (k + j * 9) / 60; f.intent.vz = Math.sin(t) > 0 ? 1.2 : 0; f.intent.z += f.intent.vz * dt; f.tick(dt); }
      if (k === 300) (globalThis as any).gc?.();
      const h = process.memoryUsage().heapUsed, t0 = performance.now();
      for (const { life } of all) life.tick(dt);
      const t1 = performance.now(), h1 = process.memoryUsage().heapUsed;
      if (k > 300) times.push(t1 - t0), (used += Math.max(0, h1 - h));
    }
    times.sort((a, b) => a - b);
    const mean = times.reduce((a, b) => a + b, 0) / times.length / 40;
    if (level === 0) check(mean < 0.02, `${w}: ${mean.toFixed(4)} ms per near figure`);
    row.push(`level ${level}: mean ${mean.toFixed(4)} median ${(times[times.length >> 1] / 40).toFixed(4)} 95% ${(times[Math.floor(times.length * 0.95)] / 40).toFixed(4)} ms, heap ${(used / times.length / 40).toFixed(0)} bytes per tick`);
  }
  console.warn(`     ${w}: ${row.join(' | ')}`);
}
console.warn(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
