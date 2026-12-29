// A crowd as large as at the worst moment of a level, with the film figures, seen by the camera of the game. crowd.mts opens and times it.
//   ?zoom=1.5   ?without=LIST : what is left out, to see what it costs. life: hair, cloth, faces. body: those who stand and walk go by the plan alone. need: nobody is spared anything (else ../need.ts decides).
//   ao, film: corner shading, film materials. shadows, rim: both shadow maps, the second one. corners: three of four triangles.
//   most: eleven of twelve. graph: three does not walk through the bones again for every pass.
//   light: whoever is less than `few` pixels tall (200) is drawn with few triangles, never the heroine; without it nobody is.
//   single: figures one by one, as in the page; else equal ones are drawn together (filmlab/crowd.ts).
//   parts: all but the largest mesh of each figure, with its triangles repeated to as many as before. pixels: three of four pixels.
import { need } from '../need';
import { BufferAttribute, BufferGeometry, DefaultLoadingManager, Group, Vector3, WebGPURenderer } from 'three/webgpu';
import { Crowd } from '../../filmlab/crowd';
import { shelf } from '../../filmlab/figure';
import { Stage } from '../../filmlab/stage';
import { crowdMaterial } from '../../filmlab/surfaces';
import { cameraFraming } from '../../../src/data/cameraFraming';
import { enlist, type Entry } from '../cast';
import { World } from '../core/world';
import { Doll, files, lights, specks } from '../page/doll';
import type { Stock } from '../page/stock';
import { ill, people as grown } from './street/cast';

/** From crowd.mts: how each figure of the build moves, and who stands where at the worst moment (census.ts). */
declare const MOTION: Record<string, Entry['motion']>;
/** Those with a file of few triangles. */
declare const LIGHT: string[];
declare const MOMENT: { kind: 'still' | 'moving' | 'fighting' | 'falling' | 'corpse' | 'animal'; x: number; z: number; role?: string; state?: string }[];
const q = new URLSearchParams(location.search), without = new Set((q.get('without') ?? '').split(',')), zoom = Number(q.get('zoom') ?? 1.5), step = 1 / 60;
for (const [who, motion] of Object.entries(MOTION)) enlist(who, { file: '', motion }), (files[who] = `/models/${who}.glb`), LIGHT.includes(who) && !without.has('light') && ((lights[who] = `/light/${who}.glb`), without.has('speck') || (specks[who] = `/light/${who}.lod2.glb`));
shelf.at = '/models/';
DefaultLoadingManager.setURLModifier(url => url.replace(/^\/assets\//, '/'));
/** Whom a body of the level becomes: people by turns, the ill by turns, the heavy ones Alpha. */
const people = [...grown, 'trial-kid'];

/** What more triangles would cost: the same body with some of them cut in four, `goal` in all. */
function split(g: BufferGeometry, goal: number) {
  const from = g.index!.array, n = from.length / 3, every = n / Math.min(n, (goal - n) / 3), index: number[] = [], pairs = new Map<string, number>(), rows: [number, number][] = [], count = g.attributes.position.count;
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    if (!pairs.has(key)) pairs.set(key, count + rows.length), rows.push([a, b]);
    return pairs.get(key)!;
  };
  for (let t = 0, next = 0; t < n; t++) {
    const [a, b, c] = [from[t * 3], from[t * 3 + 1], from[t * 3 + 2]];
    if (t < next) { index.push(a, b, c); continue; }
    next += every;
    const d = mid(a, b), e = mid(b, c), f = mid(c, a);
    index.push(a, d, f, d, b, e, f, e, c, d, e, f);
  }
  const out = new BufferGeometry().setIndex(index);
  for (const [name, a] of Object.entries(g.attributes) as [string, BufferAttribute][]) {
    const s = a.itemSize, to = new (a.array.constructor as Float32ArrayConstructor)((count + rows.length) * s), whole = /skin|shape/i.test(name);
    for (let i = 0; i < count + rows.length; i++) for (let k = 0; k < s; k++) {
      const [x, y] = i < count ? [i, i] : rows[i - count], u = a.getComponent(x, k), v = whole ? u : a.getComponent(y, k);
      to[i * s + k] = a.normalized ? (u + v) / 2 * ({ 1: 255, 2: 65535 }[a.array.BYTES_PER_ELEMENT] ?? 1) : (u + v) / 2;
    }
    out.setAttribute(name, new BufferAttribute(to, s, a.normalized));
  }
  return out;
}

async function start() {
  const renderer = new WebGPURenderer({ canvas: document.querySelector('canvas')!, antialias: false, forceWebGL: q.has('webgl') });
  await renderer.init();
  const stage = new Stage(renderer), scene = new Group(), world = new World(), stocks = new Map<string, Stock>();
  stage.use('day');
  stage.scene.add(scene);
  const crowd = without.has('single') ? undefined : (stage.shared.crowd = new Crowd());
  if (crowd) stage.scene.add(crowd.root);
  renderer.setPixelRatio(without.has('pixels') ? 0.5 : 1);
  stage.size(innerWidth, innerHeight);
  type One = { d: Doll; kind: string; home: [number, number]; at: number; n: number; turn?: number };
  const all: One[] = [];
  let person = 0, sick = 0;
  for (const [n, b] of MOMENT.entries()) {
    if (b.kind === 'animal' || /corgi|dog|cat|rat/.test(b.role ?? '')) continue; // no film figure yet
    const infected = /infected|alpha/i.test(b.role ?? '');
    let who = n === 0 ? 'heroine' : /alpha|brute|butcher|mega/i.test(b.role ?? '') ? 'trial-alpha' : infected ? ill[sick++ % ill.length] : people[person++ % people.length];
    if (who === 'trial-kid' && (b.kind === 'corpse' || b.kind === 'fighting')) who = grown[person++ % grown.length];
    if (!stocks.has(who)) {
      stocks.set(who, await Doll.stock(who, stage.shared));
      if (q.has('triangles')) for (const m of stocks.get(who)!.light ?? []) m.geometry = split(m.geometry, Number(q.get('triangles')));
    }
    const d = new Doll(stage.shared, stocks.get(who)!, who, world);
    d.reset(world, b.x, b.z, n * 2.4, n + 1);
    d.figure.far = without.has('body');
    scene.add(crowd ? d.gore.root : d.root);
    all.push({ d, kind: b.kind, home: [b.x, b.z], at: n * 0.37, n });
  }
  if (without.has('film')) for (const { d } of all.slice(1)) for (const m of d.model.meshes) {
    const old = (m.userData.original ?? m.material) as { map?: never };
    m.material = (m.userData.plain ??= crowdMaterial({ map: old.map, vertexColors: false }, stage.shared)) as never;
  }
  const none = { render() {} } as never, { light } = stage;
  if (without.has('shadows')) light.key.render = (none as typeof light.key).render;
  if (without.has('shadows') || without.has('rim')) light.rim.render = (none as typeof light.rim).render;
  if (without.has('graph')) stage.scene.matrixWorldAutoUpdate = false;
  const cut = new Set<unknown>();
  for (const { d } of all) {
    const meshes = d.model.meshes, count = (m: (typeof meshes)[number]) => m.geometry.index!.count;
    if (without.has('parts')) {
      const most = meshes.reduce((a, m) => (count(m) > count(a) ? m : a)), sum = meshes.reduce((n, m) => n + count(m), 0);
      for (const m of meshes) m.visible = m === most;
      if (!cut.has(most.geometry)) {
        cut.add(most.geometry);
        const old = most.geometry.index!.array;
        most.geometry.setIndex(new BufferAttribute(Uint32Array.from({ length: sum }, (_, i) => old[i % old.length]), 1));
      }
    }
    if (without.has('corners') || without.has('most')) for (const m of meshes) m.geometry.setDrawRange(0, Math.floor((without.has('parts') ? m.geometry.index!.count : count(m)) / (without.has('most') ? 36 : 12)) * 3);
    if (without.has('graph')) d.model.bone('hip')!.visible = false;
  }
  // The fullest moment is one of flight; four at blows, as many as in the fullest fight (level 4), belong to the mix.
  for (const o of all.filter(o => o.kind === 'moving' && o.d.who !== 'trial-kid').slice(0, Math.max(0, 4 - all.filter(o => o.kind === 'fighting').length))) o.kind = 'fighting';
  // Those who fight do so in pairs, the odd one with the heroine.
  const fighters = all.filter(o => o.kind === 'fighting');
  fighters.forEach((o, i) => {
    const r = fighters[i ^ 1] ?? all[0];
    o.d.puppet.rival = r.d.puppet;
    o.d.puppet.wild = true;
  });
  let time = 0;
  const live = (o: One) => {
    const { puppet: p, figure: f } = o.d;
    if (o.kind === 'moving' && (o.at -= step) < 0) {
      // Up and down past its place, without ever arriving: the crowd stays as dense as it was.
      const a = o.n * 2.4, turn = (o.turn = -(o.turn ?? 1));
      o.at = 3;
      p.goal = { x: o.home[0] + Math.sin(a) * turn * 9, z: o.home[1] + Math.cos(a) * turn * 9, run: o.n % 2 > 0 };
    }
    if (o.kind === 'falling' && (o.at -= step) < 0) (o.at = 4 + (o.n % 4) * 0.5), p.shove(Math.sin(o.n), Math.cos(o.n), 3.2);
    if (o.kind === 'corpse' && !f.dead) f.die(Math.sin(o.n) * 0.7, Math.cos(o.n) * 0.7);
  };
  const { camera } = stage, by = !without.has('need') && !without.has('body');
  const cost = { motion: 0, life: 0, show: 0, draw: 0 };
  const tick = () => {
    time += step;
    const a = performance.now();
    const tall = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const o of all) {
      live(o);
      const { figure: f, shown } = o.d, h = f.skin.hip;
      if (by) need(f, shown.life, (tall * f.s.height) / Math.hypot(h[0] - camera.position.x, h[1] - camera.position.y, h[2] - camera.position.z), o.n === 0);
      o.d.puppet.tick(step);
    }
    const b = performance.now();
    if (!without.has('life')) for (const { d } of all) d.keep();
    cost.motion += b - a;
    cost.life += performance.now() - b;
  };
  const c = new Vector3();
  camera.position.setFromSphericalCoords(cameraFraming.radiusM * zoom, cameraFraming.polar, Math.PI / 4);
  camera.lookAt(0, 0.5, 0);
  camera.near = 0.1;
  camera.updateProjectionMatrix();
  if (crowd && q.has('few')) crowd.whole = Number(q.get('few'));
  const draw = (t: number) => {
    const a = performance.now();
    if (crowd) { camera.updateMatrixWorld(true); crowd.begin(camera, innerHeight); for (const o of all) o.d.crowd(t, crowd, o === all[0]); crowd.end(); }
    else for (const { d } of all) d.show(t);
    const b = performance.now();
    scene.updateMatrixWorld(true);
    stage.cover(c, 7 * zoom);
    stage.render(!without.has('ao'));
    cost.show += b - a;
    cost.draw += performance.now() - b;
  };
  // The dead have come to rest before anything is timed, the pictures and shaders are on the graphics card.
  for (let i = 0; i < 480; i++) tick();
  const gl = (renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl, device = gl ? { queue: { onSubmittedWorkDone: async () => void gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)) } } : (renderer.backend as unknown as { device: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device;
  let ahead = 0;
  if (crowd) {
    // The first cuts, and everybody once at every size, one of each kind without a head: nobody waits for a shape or a shader later.
    const a = performance.now(), torn: Doll[] = [];
    for (const [who, s] of stocks) if (who !== 'heroine') {
      await Doll.foresee(who, s, stage.shared, async () => {});
      const d = new Doll(stage.shared, s, who, world);
      scene.add(d.gore.root);
      d.arm(); d.cut('head');
      torn.push(d); all.push({ d, kind: 'still', home: [0, 0], at: 0, n: 0 });
    }
    const { whole, near, speck } = crowd;
    for (const [a, b, c] of [[1, 1, 1], [1, 1e9, 1], [1e9, 1e9, 1], [1e9, 1e9, 1e9]]) (crowd.whole = a), (crowd.near = b), (crowd.speck = c), draw(1), await device.queue.onSubmittedWorkDone();
    crowd.whole = whole; crowd.near = near; crowd.speck = speck;
    for (const d of torn) all.pop(), d.dispose();
    ahead = Math.round(performance.now() - a);
  }
  for (let i = 0; i < 30; i++) tick(), draw(1), await device.queue.onSubmittedWorkDone();
  const mid = (a: number[], f = 0.5) => +([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))] ?? 0).toFixed(2);
  /** Runs as the game does, in real time with 60 ticks a second and pictures as fast as they come; milliseconds a picture. */
  const run = async (seconds: number) => {
    const rows: { gap: number; motion: number; life: number; show: number; draw: number; ticks: number }[] = [];
    let last = await new Promise<number>(requestAnimationFrame), rest = 0;
    const end = last + seconds * 1000;
    while (last < end) {
      const now = await new Promise<number>(requestAnimationFrame), gap = now - last;
      last = now;
      cost.motion = cost.life = cost.show = cost.draw = 0;
      rest = Math.min(rest + gap / 1000, 5 * step);
      let ticks = 0;
      for (; rest >= step; rest -= step) tick(), ticks++;
      draw(rest / step);
      rows.push({ gap, ...cost, ticks });
    }
    rows.shift();
    const n = rows.reduce((a, r) => a + r.ticks, 0), sum = (k: 'motion' | 'life' | 'show' | 'draw' | 'gap') => rows.reduce((a, r) => a + r[k], 0), two = (x: number) => +x.toFixed(2);
    const info = renderer.info.render as unknown as { triangles: number; drawCalls: number };
    return {
      frames: rows.length, median: mid(rows.map(r => r.gap)), p95: mid(rows.map(r => r.gap), 0.95), worst: mid(rows.map(r => r.gap), 1),
      motion: [mid(rows.map(r => r.motion)), mid(rows.map(r => r.motion), 0.95)], life: [mid(rows.map(r => r.life + r.show)), mid(rows.map(r => r.life + r.show), 0.95)], drawing: [mid(rows.map(r => r.draw)), mid(rows.map(r => r.draw), 0.95)],
      perTick: { motion: two(sum('motion') / n), life: two(sum('life') / n) }, perFrame: { place: two(sum('show') / rows.length), draw: two(sum('draw') / rows.length), rest: two((sum('gap') - sum('motion') - sum('life') - sum('show') - sum('draw')) / rows.length) },
      ticksPerFrame: two(n / rows.length), walking: all.filter(o => Math.hypot(o.d.figure.intent.vx, o.d.figure.intent.vz) > 0.3).length, figures: all.length, triangles: info.triangles, draws: info.drawCalls,
    };
  };
  /** The same picture again and again, waited for: what drawing takes with the processor and the graphics card together. */
  const still = async (seconds: number) => {
    const took: number[] = [], own: number[] = [], end = performance.now() + seconds * 1000;
    while (performance.now() < end) {
      const a = performance.now();
      for (let i = 0; i < 4; i++) draw(1);
      own.push((performance.now() - a) / 4);
      await device.queue.onSubmittedWorkDone();
      took.push((performance.now() - a) / 4);
    }
    return { median: mid(took), p95: mid(took, 0.95), processor: mid(own) };
  };
  const cast = all.reduce<Record<string, number>>((r, o) => ((r[`${o.kind} ${o.d.who}`] = (r[`${o.kind} ${o.d.who}`] ?? 0) + 1), r), {});
  Object.assign(window, { lab: { ahead, crowd, stage, renderer, run, still, draw, tick, cast, all, asleep: () => all.filter(o => o.d.figure.body.asleep).length } });
}
start().catch(e => { console.error(e.stack ?? e); Object.assign(window, { failed: String(e) }); });
