// The playground: click to walk, drag the body, push the buttons. Everything that moves comes from ../core.
import { BoxGeometry, PlaneGeometry, Group, Mesh, MeshBasicNodeMaterial, Color, type InstancedMesh, type Object3D, Raycaster, Vector2, Vector3, WebGPURenderer } from 'three/webgpu';
import { Fn, max, mix, normalWorld, positionWorld, smoothstep, uniform, vec4 } from 'three/tsl';
import { Stage } from '../../filmlab/stage';
import type { RigName } from '../../filmlab/rigs';
import { cases as moves, type Case } from '../cases';
import { expressions, type Expression } from '../life/face';
import { scenes } from '../life/scenes';
import type { ActionName } from '../core/actions';
import type { Character } from '../cast';
import { World, type Box } from '../core/world';
import { B } from '../core/skeleton';
import { Doll, opponents, shown, unharmed, type Limb } from './doll';
import { Gore } from './gore';
import { pictures, type Stock } from './stock';
import { Ball } from './ball';

const q = new URLSearchParams(location.search), canvas = document.querySelector('canvas')!, side = document.querySelector('aside')!, meter = document.querySelector('#meter')!, wait = document.querySelector<HTMLElement>('#wait')!;
const step = 1 / 60, cases = { ...moves, ...scenes };

async function start() {
  const renderer = new WebGPURenderer({ canvas, forceWebGL: q.get('backend') === 'webgl', antialias: false });
  await renderer.init();
  const stage = new Stage(renderer), scene = new Group(), props = new Group();
  stage.use((q.get('rig') ?? 'day') as RigName);
  stage.tiles.value = 1;
  stage.scene.add(scene);
  scene.add(props);
  // Boxes take the light of the floor, and the same two shadows of the sky: from the body as a whole, and in the corners of the picture. `there`: how much of a box is left.
  const painted = (paint: Color, there?: unknown) => {
    const boxes = new MeshBasicNodeMaterial();
    boxes.colorNode = Fn(() => {
      const n = normalWorld, l = stage.light as never as { key: { look(p: unknown, n: unknown, a: number, b: number): { x: unknown } }; keyDir: unknown; keyColor: never; fill(n: unknown): { mul(x: unknown): never } };
      const lit = max(n.dot(l.keyDir as never), 0) as never as { mul(x: unknown): never }, p = positionWorld.add(n.mul(0.004));
      const corners = stage.shared.ao.value as never, sky = (stage.sky(positionWorld, n) as never as { mul(x: unknown): never }).mul(there ? mix(1, corners, smoothstep(0.6, 1, there as never)) : corners);
      return vec4(uniform(paint).mul((l.keyColor as never as { mul(x: unknown): { mul(x: unknown): { add(x: unknown): never } } }).mul(lit).mul(l.key.look(p, n, 24, 10).x).add(l.fill(n).mul(sky))) as never, 1);
    })();
    return boxes;
  };
  // What stands between lens and figure turns to glass; each box says how much of it is still there.
  const left = uniform(1).onObjectUpdate(({ object }) => object!.userData.there as number), glass = painted(new Color('#8d867c'), left);
  glass.transparent = true;
  glass.depthWrite = false;
  glass.opacityNode = left;
  const boxes = painted(new Color('#8d867c')), ball = new Ball(painted(new Color('#b8322a')));
  scene.add(...ball.meshes);
  const show = (w: World) => {
    props.clear();
    stage.ghosts.clear();
    for (const b of w.boxes) {
      const m = new Mesh(new BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), boxes);
      m.position.set(b.x, b.y, b.z);
      m.rotation.y = b.yaw;
      m.userData = { there: 1, box: b };
      props.add(m);
    }
    if (w.flat) return;
    // Uneven ground, on top of the floor.
    const g = new PlaneGeometry(14, 14, 200, 200).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, w.land!(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    props.add(new Mesh(g, boxes));
  };
  /** A kerb, stairs, a wall and two crates around the middle. */
  const field: Box[] = [
    { x: 0, y: 0.06, z: -3.4, hx: 2.2, hy: 0.06, hz: 1.2, yaw: 0 },
    ...[0, 1, 2, 3].map(i => ({ x: 4.2 + i * 0.32, y: 0.08 * (i + 1), z: -0.5, hx: 1.6, hy: 0.08 * (i + 1), hz: 1.1, yaw: 0 })),
    { x: -3.6, y: 0.95, z: 0.4, hx: 0.12, hy: 0.95, hz: 1.7, yaw: 0.25 }, { x: 2.1, y: 0.32, z: 3.4, hx: 0.42, hy: 0.32, hz: 0.42, yaw: 0.5 }, { x: 2.7, y: 0.2, z: 2.7, hx: 0.3, hy: 0.2, hz: 0.3, yaw: 0.1 },
  ];
  const playground = () => field.reduce((w, b) => w.add(b), new World());
  let world = playground();
  show(world);

  const dolls = new Map<string, Doll>();
  const get = async (who: Character, slot: string) => {
    let d = dolls.get(who + slot);
    if (!d || d.lost.length) {
      const s = await prepare(who);
      d?.dispose();
      dolls.set(who + slot, (d = new Doll(stage.shared, s, who, world)));
    }
    return d;
  };
  // Loading, and everything that would stop the picture at its first use: pictures to the graphics card, shaders for the whole
  // figure and its weapons; then blood, wounds and loose limbs. What somebody waits for goes at full speed and alone, the rest bit by bit between the frames.
  const stocks = new Map<Character, Promise<Stock>>(), rests = new Map<Character, Promise<void>>(), done = new Set<Character>(), complete = new Set<Character>();
  const panes: Mesh[] = [];
  const kept: Doll[] = [], urgent = new Map<string, Character>();
  let blood: Promise<void> | undefined;
  /** What somebody waits for, by what for: shown on the page, and nothing else is worked on. */
  const want = (what: string, who?: Character) => {
    if (who) urgent.set(what, who);
    else urgent.delete(what);
    const first = [...urgent.values()].at(-1);
    if (first) wait.dataset.who = first;
    wait.hidden = !first;
    refresh();
  };
  // Not by frames alone: a page that is covered or in the background gets none, and a click would wait until somebody looks.
  const channel = new MessageChannel(), queue: (() => void)[] = [];
  channel.port1.onmessage = () => queue.shift()?.();
  const soon = () => new Promise<void>(next => (queue.push(next), channel.port2.postMessage(0)));
  const pauses = (who?: Character) => async () => {
    const mine = () => !who || [...urgent.values()].includes(who);
    do {
      if (document.hidden ? mine() || !urgent.size : who ? mine() : urgent.size) return soon();
      await picture();
    } while (urgent.size && !mine());
  };
  const prepare = (who: Character) => {
    let s = stocks.get(who);
    if (!s) { stocks.set(who, (s = Doll.stock(who, stage.shared, pauses(who)).then(async s => (q.has('headless') || (await rehearse(who, s)), done.add(who), s)))); s.catch(() => stocks.delete(who)); }
    return s;
  };
  /** Everything that can come off a figure, too. */
  const finish = (who: Character) => {
    let r = rests.get(who);
    if (!r) { rests.set(who, (r = prepare(who).then(async s => { if (!q.has('headless')) await (unharmed(who) ? wet() : pieces(who, s)); complete.add(who); }))); r.catch(() => rests.delete(who)); }
    return r;
  };
  /** Does something that needs all of the figure: at once, or as soon as it is there. */
  const when = async (act: () => void) => {
    const { who } = me;
    if (!complete.has(who)) {
      want('all', who);
      await finish(who).finally(() => want('all'));
      if (me.who !== who) return;
    }
    act();
    refresh();
  };
  // WebGL draws nothing while the graphics driver finishes a shader: with a figure on the page each gets a picture of its own.
  const slow = !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend, picture = () => new Promise<void>(next => { const t = setTimeout(next, 250); requestAnimationFrame(() => (clearTimeout(t), next())); });
  const seen = new Map<Mesh, unknown>();
  /** WebGL asks for finished shaders once a frame; without frames nobody would ever hear of them, and `prime` builds them on the spot. */
  const compile = (root: Object3D, m: Mesh) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const unseen = new Promise<void>(next => (timer = setInterval(() => document.hidden && next(), 400)));
    return Promise.race([stage.compile(root, m), unseen]).finally(() => clearInterval(timer));
  };
  /** Without a name it is for everybody and stands aside for nobody. */
  const play = async (who: Character | undefined, root: Object3D) => {
    const pause = pauses(who);
    root.updateMatrixWorld(true);
    const all: Mesh[] = [];
    root.traverseVisible(o => (o as Mesh).isMesh && seen.get(o as Mesh) !== (o as Mesh).geometry && all.push(o as Mesh));
    // While somebody waits the graphics driver gets all of it at once; otherwise one thing per picture.
    const together = !!who && [...urgent.values()].includes(who);
    if (together) await Promise.all(all.map(m => compile(root, m)));
    for (const m of all) {
      seen.set(m, m.geometry);
      if (together) { stage.prime(root, m); await (live && slow ? picture() : pause()); }
      else for (const part of (await compile(root, m), [1, 2, 3])) { await pause(); stage.prime(root, m, part); }
      await pause();
    }
  };
  const rehearse = async (who: Character, s: Stock) => {
    const pause = pauses(who);
    performance.mark(who + ' dressed');
    for (const p of pictures(s.model.meshes)) { renderer.initTexture(p); await pause(); }
    performance.mark(who + ' pictures');
    // The renderer forgets a shader when the last mesh that used it changes or goes: one whole doll and one in pieces stay as they are.
    const whole = new Doll(stage.shared, s, who, new World());
    kept.push(whole);
    whole.arm();
    await play(who, whole.root);
    performance.mark(who + ' whole');
  };
  const wet = () => (blood ??= bleed().catch(e => ((blood = undefined), Promise.reject(e))));
  const pieces = async (who: Character, s: Stock) => {
    await wet();
    const d = new Doll(stage.shared, s, who, new World()), pause = pauses(who);
    kept.push(d);
    d.arm();
    for (const limb of ['armL', 'foreArmR', 'legL', 'shinR', 'head'] as const) { d.cut(limb); await pause(); await play(who, d.root); }
    d.gore.free();
    performance.mark(who + ' pieces');
  };
  const bleed = async () => {
    const drops = new Group();
    for (const m of Gore.fill(stage.shared)) { m.count = 1; m.visible = true; drops.add(m); }
    await play(undefined, drops);
    for (const m of [...drops.children] as InstancedMesh[]) { m.count = 0; m.removeFromParent(); }
    for (const mesh of ball.meshes) {
      // A rehearsal of its own: the balls in the scene stay where they are.
      const twin = mesh.clone();
      twin.visible = true;
      await play(undefined, new Group().add(twin));
      panes.push(twin);
    }
    const pane = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), glass);
    pane.userData.there = 0.5;
    await play(undefined, new Group().add(pane));
    panes.push(pane);
  };
  let me!: Doll, foe: Doll | undefined, weapon: 'none' | 'bat' | 'pistol' = 'none', wild = false, next: ActionName = 'forehand';
  const mood = { scared: 0, tired: 0, strength: 1, slow: 1, push: 1.1 };
  const link = () => {
    me.puppet.rival = foe?.puppet;
    if (foe) { foe.puppet.rival = me.puppet; foe.puppet.wild = wild && !unharmed(me.who); }
    me.hold(weapon);
  };
  /** Where the figure last stood in good order. */
  const place = { x: 0, z: 0, yaw: 0.6 };
  let mending = false;
  /** A figure whose numbers broke would be gone for good, and the camera with it: it comes back whole, where it was. */
  const mend = () => {
    if (mending) return;
    mending = true;
    console.warn('a figure broke and was replaced:', me.sound ? foe?.who : me.who);
    held = undefined;
    const { who } = me, other = foe?.who;
    void (async () => {
      if (!me.sound) await choose(who);
      if (other && foe && !foe.sound) await oppose(other);
      refresh();
    })().finally(() => (mending = false));
  };
  /** Of several quick choices the last one counts. */
  const latest = { me: 0, foe: 0 };
  /** Wakes the work in the background: there is something new to prepare. */
  let asleep: (() => void) | undefined;
  const choose = async (who: Character) => {
    const turn = ++latest.me;
    want('me', done.has(who) ? undefined : who);
    const d = await get(who, '').finally(() => turn === latest.me && want('me'));
    if (turn !== latest.me) return;
    const at = me?.sound ? me.figure.intent : place;
    if (me) { scene.remove(me.root); if (me.lost.length) me.dispose(); }
    d.reset(world, at?.x ?? 0, at?.z ?? 0, at?.yaw ?? 0.6);
    eye.d = 5.2 * Math.max(0.9, d.skeleton.height / 1.45);
    me = d;
    if (unharmed(who)) weapon = 'none';
    scene.add(d.root);
    link();
    face = undefined;
    asleep?.();
  };
  const oppose = async (who?: Character) => {
    const turn = ++latest.foe;
    want('foe', !who || done.has(who) ? undefined : who);
    const d = who && (await get(who, 'foe').finally(() => turn === latest.foe && want('foe')));
    if (turn !== latest.foe) return;
    if (foe) { scene.remove(foe.root); if (foe.lost.length) foe.dispose(); foe = undefined; }
    if (d) {
      foe = d;
      const i = me.sound ? me.figure.intent : place, a = i.yaw;
      foe.reset(world, i.x + Math.sin(a) * 1.6, i.z + Math.cos(a) * 1.6, a + Math.PI, 7);
      scene.add(foe.root);
    }
    me.puppet.rival = undefined;
    link();
  };

  let live = false;
  // Camera: turns around the figure, follows it softly.
  const eye = { a: 0.75, e: 0.32, d: 5.2, wide: 1, to: new Vector3(0, 0.7, 0) };
  const mid = new Vector3();
  /** Fades the boxes that stand in the way from the lens to the middle, the head or a shoulder of a figure. The camera itself keeps still. */
  const veil = (dt: number, t: number) => {
    const lens = [stage.camera.position.x + eye.to.x, stage.camera.position.y, stage.camera.position.z + eye.to.z], spots: number[][] = [];
    if (live) for (const d of foe ? [me, foe] : [me]) {
      const x = d.at(0, t), y = d.at(1, t), z = d.at(2, t), h = d.skeleton.height, far = Math.hypot(lens[0] - x, lens[2] - z) || 1, wide = (h * 0.24) / far, sx = (lens[2] - z) * wide, sz = (x - lens[0]) * wide;
      spots.push([x, y, z], [x + sx, y, z + sz], [x - sx, y, z - sz], [x, y + h * 0.35, z]);
    }
    for (const m of props.children as Mesh[]) {
      const b = m.userData.box as Box | undefined;
      if (!b) continue;
      const s = Math.sin(b.yaw), c = Math.cos(b.yaw), half = [b.hx, b.hy, b.hz], own = (p: number[]) => [(p[0] - b.x) * c - (p[2] - b.z) * s, p[1] - b.y, (p[0] - b.x) * s + (p[2] - b.z) * c], to = own(lens);
      const hides = spots.some(p => {
        const o = own(p);
        // Low things one stands on or beside hide only feet.
        if (o[1] > b.hy - 0.1) return false;
        let into = 0, out = 1;
        for (let k = 0; k < 3; k++) {
          const w = to[k] - o[k] || 1e-9, u = (-half[k] - 0.03 - o[k]) / w, v = (half[k] + 0.03 - o[k]) / w;
          into = Math.max(into, Math.min(u, v)); out = Math.min(out, Math.max(u, v));
        }
        return into < out;
      });
      const goal = hides ? 0.13 : 1, was = m.userData.there as number;
      const there = Math.abs(goal - was) < 0.005 ? goal : was + (goal - was) * (1 - Math.exp(-dt * 9));
      m.userData.there = there;
      m.material = there === 1 ? boxes : glass;
      // The dark in corners would still show its outline.
      if (there < 0.6) stage.ghosts.add(m); else stage.ghosts.delete(m);
    }
  };
  const aim = (dt: number, t: number) => {
    const h = me.skeleton.height;
    // With an opponent the picture holds both.
    mid.set(me.at(0, t), 0, me.at(2, t));
    let wide = 1;
    if (foe) {
      const dx = foe.at(0, t) - mid.x, dz = foe.at(2, t) - mid.z, l = Math.hypot(dx, dz), k = 0.45 * Math.min(1, 3 / (l || 1));
      mid.x += dx * k; mid.z += dz * k;
      wide = Math.max(1, foe.skeleton.height / 1.6) * (1 + 0.12 * Math.min(l, 4));
    }
    eye.wide += (wide - eye.wide) * (1 - Math.exp(-dt * 2.5));
    eye.to.x += (mid.x - eye.to.x) * (1 - Math.exp(-dt * 5)); eye.to.z += (mid.z - eye.to.z) * (1 - Math.exp(-dt * 5)); eye.to.y += (Math.max(h * 0.34, me.at(1, t) * 0.8) - eye.to.y) * (1 - Math.exp(-dt * 3));
    // The world slides under the lens, so that light and floor never end.
    scene.position.set(-eye.to.x, 0, -eye.to.z);
    stage.origin.value.set(eye.to.x, 0, eye.to.z);
    const c = stage.camera;
    c.position.set(Math.sin(eye.a) * Math.cos(eye.e), Math.sin(eye.e), Math.cos(eye.a) * Math.cos(eye.e)).multiplyScalar(eye.d * eye.wide);
    c.position.y += eye.to.y;
    c.lookAt(0, eye.to.y, 0);
    // The panel covers the right side: the middle of the picture is the middle of what is left.
    if (live && innerWidth > 720) c.setViewOffset(innerWidth, innerHeight, 142, 0, innerWidth, innerHeight);
    else c.clearViewOffset();
    c.near = 0.05;
    c.updateProjectionMatrix();
  };
  const v = new Vector3(), centre = new Vector3();
  const draw = () => {
    scene.updateMatrixWorld(true);
    // What is cut off throws no shadow any more where it would have been.
    const { s: { joints, carrier }, body } = me.figure;
    (['footL', 'footR', 'hip', 'chest', 'toeL', 'toeR'] as const).forEach((n, i) => (body.alive[carrier[joints.indexOf(n)]] ? me.model.bone(n)!.getWorldPosition(v) : v.set(0, -9, 0), (stage.balls.array[i] as Vector3).copy(v)));
    centre.set(0, eye.to.y, 0);
    let r = me.skeleton.height * 0.95;
    if (foe) {
      v.set(foe.at(0, 1) - eye.to.x, eye.to.y, foe.at(2, 1) - eye.to.z);
      const l = v.distanceTo(centre);
      if (l < 4) { centre.lerp(v, 0.5); r += l / 2 + 0.2; }
    }
    stage.cover(centre, r);
    stage.render();
  };

  // Pointer.
  const ray = new Raycaster(), point = new Vector2(), pointer = { down: 0, x: 0, y: 0, since: 0, moved: 0, run: false }, plane = { n: new Vector3(), d: 0 };
  let held: Doll | undefined;
  const cast = (e: { clientX: number; clientY: number }) => {
    point.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    ray.setFromCamera(point, stage.camera);
    const o = ray.ray.origin.clone().add(new Vector3(eye.to.x, 0, eye.to.z));
    return { from: o.toArray(), dir: ray.ray.direction.toArray() };
  };
  const ground = (r: { from: number[]; dir: number[] }) => {
    for (let t = 0.2; t < 40; t += 0.05) {
      const x = r.from[0] + r.dir[0] * t, y = r.from[1] + r.dir[1] * t, z = r.from[2] + r.dir[2] * t;
      if (y <= world.top(x, z, y + 0.06)) return { x, z };
    }
  };
  const pick = (r: { from: number[]; dir: number[] }) => {
    for (const d of foe ? [me, foe] : [me]) {
      const hit = d.puppet.pick(r.from, r.dir);
      if (hit) return { d, ...hit };
    }
  };
  const drag = (r: { from: number[]; dir: number[] }) => {
    const g = held!.puppet, n = plane.n, t = (plane.d - n.x * r.from[0] - n.y * r.from[1] - n.z * r.from[2]) / (n.x * r.dir[0] + n.y * r.dir[1] + n.z * r.dir[2]);
    for (let k = 0; k < 3; k++) g.hand[k] = r.from[k] + r.dir[k] * Math.min(30, Math.max(0, t));
    g.hand[1] = Math.max(0.02, g.hand[1]);
  };
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = 0; pointer.since = performance.now();
    if (e.button === 2 || e.ctrlKey || e.altKey) return void (pointer.down = 2);
    const r = cast(e), hit = pick(r);
    pointer.down = 1;
    if (hit && e.shiftKey) {
      if (!unharmed(hit.d.who)) hit.d.puppet.shot(hit.body, hit.world, [r.dir[0], r.dir[1] * 0.3, r.dir[2]]);
      pointer.down = 0;
    } else if (hit) {
      held = hit.d;
      canvas.className = 'held';
      stage.camera.getWorldDirection(plane.n);
      plane.d = plane.n.x * hit.world[0] + plane.n.y * hit.world[1] + plane.n.z * hit.world[2];
      hit.d.puppet.grab(hit.body, hit.at, hit.world);
    } else go(e, false);
  });
  const go = (e: { clientX: number; clientY: number }, run: boolean) => {
    const g = ground(cast(e));
    if (g) me.puppet.goal = { ...g, run };
  };
  let lastMove: PointerEvent | undefined;
  canvas.addEventListener('pointermove', e => {
    lastMove = e;
    if (pointer.down === 2) {
      eye.a -= (e.clientX - pointer.x) * 0.006; eye.e = Math.min(1.45, Math.max(0.04, eye.e + (e.clientY - pointer.y) * 0.005));
    } else if (!pointer.down) canvas.className = pick(cast(e)) ? 'over' : '';
    pointer.moved += Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer.x = e.clientX; pointer.y = e.clientY;
  });
  const up = () => {
    if (held) { held.puppet.release(); held = undefined; canvas.className = ''; }
    else if (pointer.down === 1 && performance.now() - pointer.since > 250 && me.puppet.goal?.run) me.puppet.goal = undefined;
    pointer.down = 0;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => (e.preventDefault(), (eye.d = Math.min(14, Math.max(1.4, eye.d * Math.exp(e.deltaY * 0.001))))), { passive: false });
  const keys = new Set<string>();
  const strike = () => {
    if (weapon === 'pistol') return fire();
    if (weapon === 'bat') { me.puppet.strike(next); next = next === 'forehand' ? 'backhand' : 'forehand'; }
    else me.puppet.strike(me.figure.sheet.heavy ? 'slam' : me.figure.sheet.undead ? 'claw' : 'shove');
  };
  const fire = () => {
    if (unharmed(me.who)) return;
    if (weapon !== 'pistol') take('pistol');
    if (me.figure.actor.name !== 'aim') me.puppet.strike('aim');
    else me.puppet.shoot();
  };
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if (!e.repeat) {
      if (k === ' ') strike();
      if (k === 'f') me.puppet.strike('shove');
      if (k === 'q' && !unharmed(me.who)) if (me.figure.actor.name === 'aim') me.puppet.lower(); else { take('pistol'); me.puppet.strike('aim'); }
      if (k === 'e') fire();
    }
    if (k === ' ') e.preventDefault();
    keys.add(k);
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  const stick = () => {
    const x = +(keys.has('d') || keys.has('arrowright')) - +(keys.has('a') || keys.has('arrowleft')), y = +(keys.has('w') || keys.has('arrowup')) - +(keys.has('s') || keys.has('arrowdown')), l = Math.hypot(x, y) || 1, s = Math.sin(eye.a), c = Math.cos(eye.a);
    me.puppet.stick = [(x * c - y * s) / l, (-x * s - y * c) / l];
    me.puppet.hurry = !keys.has('shift');
    if (pointer.down === 1 && !held && lastMove && performance.now() - pointer.since > 220) go({ clientX: pointer.x, clientY: pointer.y }, true);
  };

  // Panel.
  const button = (into: Element, text: string, act: () => void, pressed?: () => boolean, busy?: () => boolean, rough = false) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.type = 'button';
    b.onclick = () => (act(), b.blur(), refresh());
    if (pressed) marks.push(() => b.setAttribute('aria-pressed', String(pressed())));
    if (busy) marks.push(() => b.setAttribute('aria-busy', String(busy())));
    if (rough) marks.push(() => (b.hidden = !!me && unharmed(me.who)));
    into.append(b);
  };
  const marks: (() => void)[] = [], refresh = () => (side.classList.toggle('gentle', !!me && unharmed(me.who)), marks.forEach(m => m()));
  const group = (title: string, rough = false) => {
    const h = document.createElement('h2'), r = document.createElement('div');
    h.textContent = title;
    r.className = 'row';
    side.append(h, r);
    // `rough`: not for those whom nobody hurts.
    if (rough) marks.push(() => (h.hidden = r.hidden = !!me && unharmed(me.who)));
    return r;
  };
  const slider = (text: string, low: number, high: number, get: () => number, set: (x: number) => void, unit = (x: number) => Math.round(x * 100) + '%') => {
    const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('output');
    Object.assign(i, { type: 'range', min: String(low), max: String(high), step: '0.01' });
    i.value = String(get());
    o.textContent = unit(get());
    i.oninput = () => (set(Number(i.value)), (o.textContent = unit(Number(i.value))));
    l.append(text, i, o);
    side.append(l);
  };
  const who = group('Figure');
  for (const n of Object.keys(shown)) button(who, shown[n], () => void choose(n).then(refresh), () => (urgent.get('me') ?? me?.who) === n, () => urgent.get('me') === n);
  const against = group('Opponent');
  button(against, 'None', () => void oppose().then(refresh), () => !foe && !urgent.has('foe'));
  for (const n of opponents()) button(against, shown[n], () => void oppose(n).then(refresh), () => (urgent.get('foe') ?? foe?.who) === n, () => urgent.get('foe') === n);
  button(against, 'Attacks', () => ((wild = !wild), link()), () => wild, undefined, true);
  const take = (w: typeof weapon) => {
    if (unharmed(me.who)) w = 'none';
    if (w !== weapon) me.puppet.lower();
    weapon = w;
    me.hold(w);
    refresh();
  };
  const arms = group('In the hand', true);
  for (const w of ['none', 'bat', 'pistol'] as const) button(arms, { none: 'Nothing', bat: 'Bat', pistol: 'Pistol' }[w], () => take(w), () => weapon === w);
  const acts = group('Actions');
  for (const [n, a] of [['Forehand', 'forehand'], ['Backhand', 'backhand'], ['Overhead', 'overhead']] as const) button(acts, n, () => (take('bat'), me.puppet.strike(a)), undefined, undefined, true);
  button(acts, 'Shoot', fire, undefined, undefined, true);
  // An attack never takes a limb off, only "Cut off" does: it waits for nothing.
  for (const [n, a] of [['Shove', 'shove'], ['Throw', 'throw'], ['Claw', 'claw'], ['Bite', 'bite'], ['Slam', 'slam'], ['Roar', 'roar']] as const) button(acts, n, () => me.puppet.strike(a), undefined, undefined, /claw|bite|slam/.test(a));
  // What a child does instead of fighting.
  button(acts, 'Hide', () => me.puppet.hide(), () => !!me?.puppet.hiding);
  marks.push(() => ((acts.lastElementChild as HTMLElement).hidden = !me || !unharmed(me.who)));
  // A face stays until another is chosen; Calm gives it back to what the body feels.
  const faces = group('Face');
  let face: Expression | undefined;
  const wear = (d?: Doll) => d?.shown.express(face, 1, Infinity);
  for (const [n, x] of [['Calm', undefined], ['Happy', 'happy'], ['Afraid', 'scared'], ['Angry', 'angry'], ['Pain', 'pain'], ['Sad', 'sad'], ['Tired', 'tired']] as const) button(faces, n, () => ((face = x), wear(me)), () => face === x);
  const hits = group('Push from');
  const facing = (a: number) => {
    const y = me.figure.intent.yaw + a;
    me.puppet.shove(Math.sin(y), Math.cos(y), mood.push);
  };
  button(hits, 'Front', () => facing(Math.PI)); button(hits, 'Back', () => facing(0)); button(hits, 'Left', () => facing(-Math.PI / 2)); button(hits, 'Right', () => facing(Math.PI / 2));
  slider('Push', 0.2, 3, () => mood.push, x => (mood.push = x), x => x.toFixed(1));
  const wounds = group('Shots and falls');
  const wound = (b: number) => {
    const f = me.figure, X = f.body.X, y = f.intent.yaw, front = [Math.sin(y), 0, Math.cos(y)], r = f.s.radius[b];
    me.puppet.shot(b, [X[b * 3] + front[0] * r, X[b * 3 + 1] + (b === 3 ? r * 0.4 : 0), X[b * 3 + 2] + front[2] * r], front.map(n => -n), b === 3 ? 0.35 : 0.65);
  };
  for (const [n, b] of [['Shoulder', B.arm[0]], ['Belly', B.belly], ['Leg', B.leg[1]], ['Head', B.head]] as const) button(wounds, n, () => void when(() => wound(b)), undefined, undefined, true);
  button(wounds, 'Blast', () => {
    const f = me.figure, i = f.intent, a = i.yaw + 0.5;
    f.blast([i.x + Math.sin(a), f.world.top(i.x, i.z), i.z + Math.cos(a)], 7.5);
    f.fall(-Math.sin(a) * 2, -Math.cos(a) * 2);
  }, undefined, undefined, true);
  button(wounds, 'Fall', () => me.figure.fall(0, 0)); button(wounds, 'Die', () => me.figure.die(), undefined, undefined, true);
  button(wounds, 'Heal', () => {
    if (me.lost.length) return void choose(me.who).then(refresh);
    const f = me.figure;
    f.heal();
    if (foe && !foe.lost.length) foe.figure.heal();
  });
  const off = group('Cut off', true);
  const lose = (limb: Limb) => {
    if (limb.endsWith('R') && !limb.startsWith('leg') && !limb.startsWith('shin')) take('none');
    me.cut(limb);
  };
  for (const [n, l] of [['Left arm', 'armL'], ['Right arm', 'foreArmR'], ['Left leg', 'legL'], ['Right shin', 'shinR'], ['Head', 'head']] as const) button(off, n, () => void when(() => lose(l)));
  slider('Fear', 0, 1, () => mood.scared, x => (mood.scared = x)); slider('Tiredness', 0, 1, () => mood.tired, x => (mood.tired = x)); slider('Strength', 0, 1.5, () => mood.strength, x => (mood.strength = x)); slider('Time', 0.05, 1, () => mood.slow, x => (mood.slow = x));

  const size = (w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, Number(q.get('ratio') ?? 1.5))) => {
    renderer.setPixelRatio(ratio);
    stage.size(w, h);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
  };
  size();
  addEventListener('resize', () => size());
  await choose((q.get('figure') ?? 'heroine') as Character);
  // Somebody was quicker and chose another one.
  while (!me) await soon();
  if (q.get('opponent')) await oppose(q.get('opponent') as Character);
  refresh();
  live = !q.has('headless');
  // The others follow while the page is in use. A phone, or somebody who saves data, only gets what is asked for.
  const sparing = matchMedia('(pointer: coarse)').matches || !!(navigator as never as { connection?: { saveData?: boolean } }).connection?.saveData;
  let prepared = !live;
  if (!prepared) void (async () => {
    const failed = new Set<Character>();
    for (;;) {
      // First all of those on the page, then the others whole, then everything.
      const here = [me.who, ...(foe ? [foe.who] : [])], open = (set: Set<Character>, list: Character[]) => list.find(w => !set.has(w) && !failed.has(w));
      // Each figure fills some 100 MB of the graphics card: five are kept ready, more only for those who ask for them.
      const all = [...stocks.keys(), ...Object.keys(shown).filter(w => !stocks.has(w))].slice(0, 5);
      const last = open(complete, here), other = sparing ? undefined : open(done, all), rest = sparing ? undefined : open(complete, all), who = last ?? other ?? rest;
      prepared = !who;
      if (who) await (who === last || !other ? finish(who) : prepare(who)).catch(() => failed.add(who));
      else { await new Promise<void>(next => (asleep = next)); failed.clear(); }
    }
  })();
  let last = performance.now(), rest = 0, cost = 0, frames = 0, mark = last;
  const frame = (dt: number) => {
    const i = me.figure.intent;
    i.scared = mood.scared; i.tired = mood.tired; me.figure.strength = mood.strength;
    stick();
    // Alone, it looks at the pointer for a while after that moved.
    const watch = lastMove && !foe && !held && performance.now() - lastMove.timeStamp < 2500;
    me.shown.life.threat = watch ? 0 : undefined;
    me.puppet.watch = undefined;
    if (watch) {
      const c = cast(lastMove!), k = eye.d * eye.wide * 0.65;
      me.puppet.watch = c.from.map((x, i) => x + c.dir[i] * k);
    }
    if (held && lastMove) drag(cast(lastMove));
    rest = Math.min(rest + dt * mood.slow, 5 * step);
    while (rest >= step) {
      const t = performance.now();
      me.tick(step);
      foe?.tick(step);
      ball.tick(step, world, me, foe);
      cost += (performance.now() - t - cost) * 0.05;
      rest -= step;
      if (!me.sound || (foe && !foe.sound)) return mend();
      const { x, z, yaw } = me.figure.intent;
      place.x = x; place.z = z; place.yaw = yaw;
    }
    if (mending) return;
    const t = rest / step;
    me.show(t);
    foe?.show(t);
    ball.show(t);
    aim(dt, t);
    draw();
    // Asked after the picture, because the page around may move the lens once more.
    veil(dt, t);
  };
  await renderer.setAnimationLoop(() => {
    if (!live) return;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frame(dt);
    if (++frames && now - mark > 500) { meter.textContent = `${Math.round((frames * 1000) / (now - mark))} fps, motion ${cost.toFixed(2)} ms per tick`; frames = 0; mark = now; if (unharmed(me.who)) refresh(); }
  });

  /** A case takes limbs off the figure; the mesh follows. */
  const trim = (d: Doll) => {
    const a = d.figure.body.alive;
    for (const [l, b, up] of [['armL', 4, 2], ['armR', 7, 2], ['foreArmL', 5, 4], ['foreArmR', 8, 7], ['legL', 10, 0], ['legR', 13, 0], ['shinL', 11, 10], ['shinR', 14, 13], ['head', 3, 2]] as const) if (!a[b] && a[up]) d.cut(l);
  };
  /** Films a case tick by tick, for strips and videos. `at` are seconds. */
  const film = async (o: { name: string; who: Character; at: number[]; w: number; h: number; azimuth?: number; elevation?: number; tall?: number; lift?: number; rig?: RigName; ratio?: number; type?: string; follow?: string }) => {
    live = false;
    side.style.display = 'none';
    stage.use(o.rig ?? 'day');
    const c: Case = cases[o.name], d = await get(o.who, ''), box = c.world?.() ?? new World();
    if (me !== d) { scene.remove(me.root); scene.add(d.root); me = d; }
    if (foe) { scene.remove(foe.root); foe = undefined; }
    world = box;
    show(box);
    d.reset(box);
    const f = d.figure, tool = /hand|head$|swing|carry|combo|pistol/.test(o.name) ? (o.name === 'pistol' ? 'pistol' : /shot|die/.test(o.name) ? 'none' : 'bat') : 'none', flat = document.createElement('canvas'), out: string[] = [];
    d.hold(tool);
    flat.width = o.w; flat.height = o.h;
    size(o.w, o.h, o.ratio ?? 1);
    const tall = o.tall ?? d.skeleton.height * 1.3;
    eye.wide = 1; eye.a = o.azimuth ?? 1.1; eye.e = o.elevation ?? 0.12; eye.d = tall / 2 / Math.tan((stage.camera.fov * Math.PI) / 360);
    let k = 0, height = 0;
    for (const at of o.at) {
      while (k * step <= at + 1e-6) { c.act(f, k * step, step); if (o.name === 'life-faces' && k % 90 === 0) d.shown.express((Object.keys(expressions) as Expression[])[k / 90], 1, 1.1); trim(d); f.tick(step); d.keep(); k++; height += (box.top(f.intent.x, f.intent.z) - height) * 0.12; }
      d.show(1);
      eye.to.set(d.at(0, 1), height + (o.lift ?? 0.42) * tall, d.at(2, 1));
      // `follow`: a joint stays in the middle of the picture (faces).
      if (o.follow) { scene.position.set(0, 0, 0); scene.updateMatrixWorld(true); d.model.bone(o.follow)!.getWorldPosition(eye.to); eye.to.y += (o.lift ?? 0) * tall; }
      aim(0, 1);
      draw(); draw();
      await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue.onSubmittedWorkDone();
      await new Promise(done => requestAnimationFrame(done));
      draw();
      flat.getContext('2d')!.drawImage(canvas, 0, 0, o.w, o.h);
      out.push(flat.toDataURL(o.type ?? 'image/png', 0.95));
    }
    return out;
  };
  const back = () => ((world = playground()), show(world), (side.style.display = ''), size(), (live = true), choose(me.who));
  Object.assign(window, { lab: { film, back, stage, camera: stage.camera, get me() { return me; }, get foe() { return foe; }, get prepared() { return prepared; }, eye, mood, choose, oppose, take, strike, lose, run: (on: boolean) => ((live = on), (last = performance.now())), frame } });
}
start().catch(e => {
  console.error(e.stack ?? e);
  wait.textContent = 'This page needs a browser with WebGPU or WebGL 2. ' + e;
  Object.assign(window, { failed: String(e) });
});
