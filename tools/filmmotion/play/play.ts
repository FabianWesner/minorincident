// The playground for everybody: the page of ../page with a loading bar, views, light, touch and a limit on pixels. ../page stays as it is;
// everything here hangs on the stage it draws with and on the handle it leaves on the window.
import { DefaultLoadingManager, Quaternion, Vector3, WebGPURenderer, type Matrix4, type PerspectiveCamera } from 'three/webgpu';
import { Stage } from '../../filmlab/stage';
import type { RigName } from '../../filmlab/rigs';
import { enlist, type Character, type Entry } from '../cast';
import list from './list.json' with { type: 'json' };
import { shelf } from '../../filmlab/figure';
import { files, type Doll } from '../page/doll';
import { Sharp } from './sharp';

/** File names and bytes, written by publish.ts. */
declare const SIZES: Record<string, number>;
declare const BUILD: string;
/** How the figures move that come from a recipe. */
declare const MOTION: Record<string, Entry['motion']>;
type View = 'game' | 'close' | 'portrait';
type Lab = { me: Doll; foe?: Doll; prepared?: boolean; eye: { a: number; e: number; d: number; wide: number; to: Vector3 }; choose(who: Character): Promise<void> };
const hook = window as unknown as { lab?: Lab; failed?: string };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = document.querySelector('canvas')!, load = $('load'), say = $('say'), bar = $<HTMLProgressElement>('done'), again = $<HTMLButtonElement>('again'), back = $<HTMLButtonElement>('back'), wait = $('wait'), panel = $('panel'), fold = $<HTMLButtonElement>('fold');
const names: Record<Character, string> = Object.fromEntries(Object.entries(list).map(([who, x]) => [who, x.text]));
for (const [who, motion] of Object.entries(MOTION)) enlist(who, { file: '', light: '', motion });

// Files lie next to the page.
for (const who of Object.keys(files)) files[who] = `models/${who}.glb`;
shelf.at = 'models/';
DefaultLoadingManager.setURLModifier(url => {
  const local = url.replace(/^\/assets\//, '');
  return /^(blob|data):/.test(local) || local.includes('?') ? local : `${local}?v=${BUILD}`;
});

// Loading: every file counts with its bytes. A file that fails is asked for once more.
const batch = new Map<string, { got: number; all: number }>();
let lost: string | undefined;
const progress = () => {
  let got = 0, all = 0;
  // The figure's own pictures are known before the figure has named them.
  const asked = [...batch.keys()].map(f => f.match(/^models\/([\w-]+)\.glb$/)?.[1]).filter(Boolean);
  for (const [f, n] of Object.entries(SIZES)) if (!batch.has(f) && asked.some(w => f.startsWith(`models/${w}/`) || f.startsWith('models/strands'))) all += n;
  for (const f of batch.values()) { got += f.got; all += f.all; }
  if (all) bar.value = got / all;
};
const plain = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href), name = Object.keys(SIZES).find(f => url.pathname.endsWith('/' + f));
  if (!name) return plain(input, init);
  const entry = { got: 0, all: SIZES[name] }, ask = async () => {
    const r = await plain(input instanceof Request ? input.clone() : input, init);
    if (!r.ok) throw Error(`${r.status} ${name}`);
    return r;
  };
  batch.set(name, entry);
  progress();
  try {
    const r = await ask().catch(() => new Promise(done => setTimeout(done, 700)).then(ask)), reader = r.body!.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        const { done, value } = await reader.read().catch(e => ((lost = name), Promise.reject(e)));
        if (done) return (entry.got = entry.all), progress(), c.close();
        entry.got = Math.min(entry.all, entry.got + value.length);
        progress();
        c.enqueue(value);
      },
    });
    // Models travel packed; a page may unpack that by itself everywhere.
    return new Response(name.endsWith('.glb') ? body.pipeThrough(new DecompressionStream('gzip') as never) : body, { status: r.status, headers: r.headers });
  } catch (e) {
    lost = name;
    throw e;
  }
};
let wanted: Character = 'heroine', shown = 0, pressed: HTMLElement | undefined;
const busy = (text: string) => {
  load.hidden = false;
  say.textContent = text;
  bar.hidden = false;
  again.hidden = back.hidden = true;
  shown = 0;
};
const fail = (text: string) => {
  load.hidden = false;
  say.textContent = text;
  bar.hidden = true;
  again.hidden = false;
  back.hidden = !hook.lab;
};
const broken = () => {
  const who = lost?.match(/^models\/([\w-]+)/)?.[1] as Character | undefined;
  fail(`${who && names[who] ? names[who][0].toUpperCase() + names[who].slice(1) : 'A part of this page'} could not be loaded. Please check your connection and try again.`);
};
again.onclick = () => {
  if (!hook.lab) return location.reload();
  // The same button once more: the page then marks it as it always does.
  wait.hidden = true;
  pressed?.click();
};
back.onclick = () => (wait.hidden = load.hidden = true);
new MutationObserver(() => {
  // What is already on its way in the background still counts.
  if (wait.dataset.who) wanted = wait.dataset.who;
  if (!wait.hidden) { batch.forEach((f, n) => f.got === f.all && batch.delete(n)); lost = undefined; busy(`Loading ${names[wanted]}`); }
  else if (load.classList.contains('again') && again.hidden) load.hidden = true;
  else if (!load.hidden && again.hidden) say.textContent = 'Almost ready. The first time takes a little longer.';
}).observe(wait, { attributes: true, attributeFilter: ['hidden', 'data-who'] });
addEventListener('unhandledrejection', () => lost && broken());

const sharp = new Sharp(), scale = WebGPURenderer.prototype.setPixelRatio, dense = () => Math.min(devicePixelRatio || 1, 2);
WebGPURenderer.prototype.setPixelRatio = function () {
  scale.call(this, Math.min(dense(), Math.sqrt(sharp.most / (innerWidth * innerHeight))));
};
// While other figures are being prepared the pace says nothing.
const watch = (now: number) => sharp.frame(now, hook.lab?.prepared === false, innerWidth * innerHeight * dense() ** 2) && dispatchEvent(new Event('resize'));

// Views. The page turns its camera around the body; the portrait looks at the head instead.
let stage: Stage | undefined, view: View = 'close', light: RigName = 'day', owner: Doll | undefined, rival: Doll | undefined, glide: { a: number; e: number; d: number } | undefined, near = 0, zoom = 1, last = 0;
const head = new Vector3(), place = new Vector3(), look = new Vector3(), away = new Vector3(), steady = new Vector3();
const turn = (v: View) => {
  view = v;
  zoom = 1;
  mark();
  const { lab } = hook;
  if (!lab) return;
  const h = lab.me.skeleton.height, yaw = lab.me.figure.intent.yaw;
  // The game: 25 degrees, 19 metres, a third of the way up, always from the same corner.
  if (v === 'game') glide = { a: Math.PI / 4, e: Math.PI * 0.2, d: 19 };
  if (v === 'close') glide = { a: yaw + 0.5, e: 0.24, d: 5.2 * Math.max(0.9, h / 1.45) };
  if (v === 'portrait') glide = { a: yaw + 0.42, e: 0.05, d: lab.eye.d };
  const two = Math.PI * 2;
  glide!.a = lab.eye.a + ((((glide!.a - lab.eye.a + Math.PI) % two) + two) % two) - Math.PI;
};
const closer = (k: number) => {
  const { lab } = hook;
  if (!lab) return;
  if (view === 'portrait') return void (zoom = Math.min(2.6, Math.max(0.55, zoom * k)));
  if (glide) glide = { ...glide, d: lab.eye.d };
  const least = lab.me.skeleton.height;
  lab.eye.d = Math.min(24, Math.max(least, lab.eye.d * k));
  if (glide) glide.d = lab.eye.d;
};
const camera = (c: PerspectiveCamera, dt: number) => {
  const lab = hook.lab!, { eye, me } = lab, soft = (k: number) => 1 - Math.exp(-dt * k);
  if (owner !== me) {
    owner = me;
    wanted = me.who;
    near = view === 'portrait' ? 1 : 0;
    turn(view);
    if (glide) { Object.assign(eye, glide); glide = undefined; }
    steady.set(0, 0, 0);
  }
  // Two figures are seen from the side, or one hides the other.
  if (rival !== lab.foe) {
    rival = lab.foe;
    if (rival && view !== 'portrait') { turn(view); if (view === 'close') glide!.a += 0.9; }
  }
  if (glide) {
    const k = soft(6);
    eye.a += (glide.a - eye.a) * k; eye.e += (glide.e - eye.e) * k; eye.d += (glide.d - eye.d) * k;
    if (Math.abs(glide.a - eye.a) + Math.abs(glide.e - eye.e) + Math.abs(glide.d - eye.d) < 0.004) glide = undefined;
  }
  near += ((view === 'portrait' ? 1 : 0) - near) * soft(7);
  if (near > 0.001) {
    const h = me.skeleton.height, room = me.who === 'zombie' ? 0.62 : 0.48, bone = me.model.bone('head')!, rest = me.model.eyes.length ? me.model.eyes[0].centre.y : h * 0.86;
    // From the neck joint up to the eyes, in the way the head is turned.
    bone.getWorldPosition(head).add(away.set(0, rest - restOf(me), 0).applyQuaternion(bone.getWorldQuaternion(turned).multiply(upright(me))));
    if (!steady.lengthSq()) steady.copy(head);
    steady.lerp(head, soft(9));
    const tall = h * room * zoom * Math.max(1, 0.78 / c.aspect), d = tall / 2 / Math.tan((c.fov * Math.PI) / 360);
    look.copy(steady).setY(steady.y - tall * 0.06);
    place.set(Math.sin(eye.a) * Math.cos(eye.e), Math.sin(eye.e), Math.cos(eye.a) * Math.cos(eye.e)).multiplyScalar(d).add(look);
    place.y = Math.max(0.06, place.y);
    c.position.lerp(place, near);
    look.lerp(away.set(0, eye.to.y, 0), 1 - near);
    c.lookAt(look);
  }
  if (!panel.hidden && innerWidth <= 760) c.position.sub(near > 0.5 ? look : look.set(0, eye.to.y, 0)).multiplyScalar(1.75).add(look);
  // The controls cover a part: the middle of the picture is the middle of what is left.
  const box = panel.hidden ? undefined : panel.getBoundingClientRect(), low = innerWidth <= 760;
  if (box) c.setViewOffset(innerWidth, innerHeight, low ? 0 : (innerWidth - box.left) / 2, low ? (innerHeight - box.top) / 2 : 0, innerWidth, innerHeight);
  else c.clearViewOffset();
  c.updateProjectionMatrix();
};
const turned = new Quaternion(), rests = new WeakMap<Doll, { y: number; q: Quaternion }>();
/** Height and inverse turn of the head joint in the bind pose, from the skin's own matrices. */
const bind = (d: Doll) => {
  let r = rests.get(d);
  if (!r) {
    const mesh = d.model.meshes.find(m => 'skeleton' in m) as unknown as { skeleton: { bones: { name: string }[]; boneInverses: { clone(): { invert(): never } }[] } };
    const i = mesh.skeleton.bones.findIndex(b => b.name === 'head'), m = mesh.skeleton.boneInverses[i].clone().invert() as Matrix4, p = new Vector3(), q = new Quaternion();
    m.decompose(p, q, new Vector3());
    rests.set(d, (r = { y: p.y, q: q.invert() }));
  }
  return r;
};
const restOf = (d: Doll) => bind(d).y, upright = (d: Doll) => bind(d).q;

const draw = Stage.prototype.render, enter = (onto: Stage) => { stage = onto; onto.use(light); };
Stage.prototype.render = function (occlusion = true) {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (stage !== this) enter(this);
  if (hook.lab?.me) camera(this.camera, dt);
  // Two empty rounds let the browser show the words before the shaders keep it busy.
  if (!load.hidden && hook.lab && wait.hidden && again.hidden && ++shown < 3) return;
  draw.call(this, occlusion);
  if (load.hidden) watch(now);
  // The first pictures build the shaders; the curtain stays until they are there.
  else if (hook.lab && wait.hidden && again.hidden && shown > 4) { load.hidden = true; load.classList.add('again'); (window as unknown as { ready: number }).ready ??= now; }
};

// Switches.
const marks: (() => void)[] = [], mark = () => marks.forEach(m => m());
const choice = <T extends string>(into: string, list: Record<T, string>, set: (x: T) => void, get: () => T) => {
  for (const [key, text] of Object.entries(list) as [T, string][]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = () => (set(key), b.blur(), mark());
    marks.push(() => b.setAttribute('aria-pressed', String(get() === key)));
    $(into).append(b);
  }
};
choice<View>('view', { game: 'Game view', close: 'Close', portrait: 'Portrait' }, turn, () => view);
choice<RigName>('light', { studio: 'Studio', day: 'Day', night: 'Night' } as Record<RigName, string>, x => ((light = x), stage?.use(x)), () => light);
const open = (on: boolean) => {
  panel.hidden = !on;
  fold.setAttribute('aria-expanded', String(on));
  fold.textContent = on ? 'Hide' : 'Controls';
  $('hint').hidden = on && innerWidth <= 760;
};
fold.onclick = () => (open(panel.hidden), fold.blur());
open(innerWidth > 1000 && innerHeight > 560);
mark();
panel.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (b) pressed = b;
}, true);
const touch = matchMedia('(pointer: coarse)').matches;
$('hint').textContent = touch
  ? 'Tap the ground to walk there, hold to run. Drag any part of the body. Two fingers turn and zoom the view.'
  : 'Click the ground to walk there, hold to run. Drag any part of the body. Drag with the right button to turn the view, scroll to zoom.';

// Two fingers turn and zoom; the first finger lets go of what it held.
const fingers = new Map<number, { x: number; y: number }>();
let pair: { x: number; y: number; far: number } | undefined, goal: unknown;
const measure = () => {
  const [a, b] = [...fingers.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
};
const gesture = (e: PointerEvent) => {
  if (!e.isTrusted || e.pointerType !== 'touch') {
    if (e.type === 'pointermove' && e.target === canvas && e.buttons === 2) glide = undefined;
    return;
  }
  if (e.type === 'pointerdown') {
    if (e.target !== canvas) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      goal = hook.lab?.me.puppet.goal;
      // A finger arrives without a move: tell the page where it is before it takes hold.
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: 'touch' }));
      return;
    }
    if (!pair) {
      canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: 'touch' }));
      if (hook.lab) hook.lab.me.puppet.goal = goal as never;
    }
    if (fingers.size === 2) pair = measure();
    e.stopImmediatePropagation();
    return;
  }
  const f = fingers.get(e.pointerId);
  if (!f) return;
  if (e.type === 'pointermove') {
    f.x = e.clientX; f.y = e.clientY;
    if (!pair) return;
    e.stopImmediatePropagation();
    if (fingers.size !== 2 || !hook.lab) return;
    const now = measure(), { eye } = hook.lab;
    glide = undefined;
    eye.a -= (now.x - pair.x) * 0.007;
    eye.e = Math.min(1.45, Math.max(0.02, eye.e + (now.y - pair.y) * 0.005));
    closer(pair.far / now.far);
    pair = now;
    return;
  }
  fingers.delete(e.pointerId);
  if (pair) e.stopImmediatePropagation();
  if (fingers.size === 2) pair = measure();
  if (!fingers.size) pair = undefined;
};
for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) addEventListener(n, gesture, true);
addEventListener('wheel', e => {
  if (e.target !== canvas) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
}, { capture: true, passive: false });

busy('Loading the heroine');
import('../page/main').then(async () => {
  // The page reports trouble through `failed`.
  while (!hook.lab && !hook.failed) await new Promise(done => setTimeout(done, 100));
  if (hook.failed) return lost ? broken() : fail('This browser cannot show the figures. Please open this page in a current version of Chrome, Edge, Safari or Firefox.');
  const keys = document.createElement('p');
  keys.textContent = 'Keys: W A S D run, Space strike, F shove, Q aim, E shoot. Shift-click shoots at a spot.';
  keys.className = 'rough';
  if (!touch) panel.append(keys);
});
