import { GridHelper, PerspectiveCamera, Scene, Vector3, Box3 } from 'three/webgpu';
import { Renderer } from '../../src/render/Renderer';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Lighting } from '../../src/render/Lighting';
import { Materials } from '../../src/render/Materials';
import { alphaTypes } from '../../src/data/alphaTypes';
import { cameraFraming } from '../../src/data/cameraFraming';
import { figures, type Figure, type Tier } from './catalog';
import { loadActor, type Actor } from './actors';
import findings from './findings.json' with { type: 'json' };

type Progress = { status: string; score?: number; note?: string; accepted?: boolean };
const progress = (window as unknown as { figureProgress?: Record<string, Progress> }).figureProgress ?? {};
const el = (id: string) => document.getElementById(id)!;
const select = (id: string) => el(id) as HTMLSelectElement;
const input = (id: string) => el(id) as HTMLInputElement;
const stage = el('stage'),
  list = el('list'),
  clip = select('clip'),
  tier = select('tier'),
  group = select('group'),
  time = input('time');
const renderer = new Renderer(undefined, { forceWebGL: true, toneMapping: null, profile: false, afterInit() {}, onNodeBuild() {} });
const scene = new Scene(),
  lighting = new Lighting(scene),
  materials = new Materials(lighting);
lighting.set('midday');
// The survivor's rim light is a column over her feet, parked at the origin until a game sets it: right where the figure stands.
lighting.hero.value.set(1000, -100, 1000);
scene.backgroundNode = null;
scene.background = null;
const camera = new PerspectiveCamera(cameraFraming.fovDeg, 1, 0.008, 100);
const canvas = renderer.domElement;
stage.append(canvas);
const controls = new OrbitControls(camera, canvas);
controls.minDistance = 0.08;
controls.maxDistance = 40;
controls.autoRotateSpeed = 1.4;
const grid = new GridHelper(30, 120, 0xacc7c5, 0x788f93);
grid.material.transparent = true;
grid.material.opacity = 0.46;
scene.add(grid);
let actor: Actor | undefined,
  current = figures.find(f => f.id === 'inf.alpha')!,
  busy = false,
  playing = true,
  manual = false;
let at = 0,
  duration = 1,
  speed = 0,
  /** Time a looping clip has already run before the frame shown as 0 s. */
  lead = 0,
  pose: (t: number) => void;
const views: Record<string, RegExp> = { face: /head|jaw|brow/i, hands: /^(handR|pawFR)$/i, feet: /foot|paw|toe/i };
function frame(view: string, box?: Box3) {
  if (!actor) return;
  const b = box ?? actor.bounds(views[view]);
  if (b.isEmpty()) return frame('full');
  const size = b.getSize(new Vector3());
  b.getCenter(controls.target);
  const radius = Math.max(0.1, size.y, size.z / camera.aspect, (size.x * 0.68) / camera.aspect);
  const focus = view === 'hands' ? Math.max(radius, 0.27) : view === 'face' ? Math.min(radius, Math.max(0.35, size.y * 1.1)) : radius;
  const delta = new Vector3(1, view === 'full' ? 0.18 : 0.06, view === 'full' ? 0.51 : view === 'hands' ? 1.5 : 0.12)
    .normalize()
    .multiplyScalar(focus * (view === 'full' ? 3.36 : 2.8) + size.x * 0.4);
  if (view === 'game') delta.setFromSphericalCoords(cameraFraming.radiusM, cameraFraming.polar, Math.PI / 4);
  camera.position.copy(controls.target).add(delta);
  controls.update();
}
function resize(w: number, h: number, pixelRatio = 1) {
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function render() {
  grid.visible = input('grid').checked;
  grid.position.x = -((actor?.way?.() ?? at * speed) % 0.25);
  lighting.clock.value = at;
  renderer.nextNodeFrame();
  renderer.render(scene, camera);
}
function seek(t: number) {
  if (!actor) return;
  const target = Math.min(duration, Math.max(0, t));
  if (target < at || !pose) {
    pose = actor.start(actor.clips[clip.selectedIndex], input('expression').checked);
    // In the game a figure is met in mid stride: its feet are already planted when the cycle begins.
    lead = looping() ? duration * Math.ceil(1 / duration) : 0;
    at = -lead;
    pose(0);
  }
  // Reconstruct contact history on a seek, including reverse frame steps.
  while (target - at > 1 / 60 + 1e-6) pose(lead + (at += 1 / 60));
  if (target > at) pose(lead + target);
  at = target;
  time.value = String(at / duration);
  el('clock').textContent = at.toFixed(2) + ' / ' + duration.toFixed(2) + ' s';
}
const looping = () => speed > 0 || /^(idle|infected-idle|infected-search)$/.test(actor!.clips[clip.selectedIndex].name);
/** Play on. A gait carries its foot contacts from one cycle into the next, as in the game. */
function advance(dt: number) {
  if (at + dt < duration) return seek(at + dt);
  if (!looping()) return seek(0);
  at -= duration;
  lead += duration;
  seek(Math.min(at + dt, duration));
}
function choose(index: number) {
  if (!actor) return;
  clip.selectedIndex = index;
  const c = actor.clips[index];
  duration = c.seconds;
  speed = c.speed ?? 0;
  at = Infinity;
  seek(0);
}
function play(on: boolean) {
  playing = on;
  el('play').textContent = on ? 'Pause' : 'Play';
}
/** An infected resident is the same model as the healthy one, so it has the same state unless it was judged on its own. */
const stateOf = (f: Figure) => progress[f.key] ?? progress[f.id];
const statuses = ['Open', 'In progress', 'Done'] as const;
/** Done once the independent judge gives 90 % or more, or the final pass after a near miss is applied; anything already worked on is in progress. */
function status(f: Figure): (typeof statuses)[number] {
  const state = stateOf(f);
  return !state ? 'Open' : state.accepted || (state.score ?? 0) >= 90 ? 'Done' : 'In progress';
}
/** The refinement status and the target picture the figure is being worked towards. */
function target(panel: HTMLElement) {
  const state = stateOf(current);
  const refs = (window as unknown as { figureRefs?: Record<string, string> }).figureRefs;
  const reference = refs?.[current.key];
  if (!state && !reference) return;
  const head = document.createElement('h3');
  head.textContent = state ? state.status + (state.score === undefined ? '' : ' · ' + state.score + ' % match') : 'Target · not started';
  panel.append(head);
  if (state?.note) panel.append(Object.assign(document.createElement('p'), { textContent: state.note }));
  if (!reference) return;
  const picture = Object.assign(document.createElement('img'), { src: reference, alt: 'Target picture', title: 'Click to enlarge' });
  picture.style.cssText = 'width:100%;border-radius:8px;cursor:zoom-in';
  picture.onclick = () => {
    const big = picture.style.position !== 'fixed';
    picture.style.cssText = big
      ? 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#14202bee;z-index:20;cursor:zoom-out'
      : 'width:100%;border-radius:8px;cursor:zoom-in';
  };
  panel.append(picture);
}
function review() {
  const panel = el('report');
  panel.parentElement!.scrollTop = 0;
  panel.replaceChildren();
  target(panel);
  const item = (
    findings as Record<
      string,
      {
        severity: string;
        cause: string;
        sharpness: string;
        movement: string;
        issue: string;
        improve: string;
        clip: string;
        time: number;
        view: string;
        seam?: string;
      }
    >
  )[current.key];
  if (!item) {
    panel.append('Not inspected');
    return;
  }
  const line = (tag: string, s: string) => {
    const a = document.createElement(tag);
    a.textContent = s;
    panel.append(a);
    return a;
  };
  line('h3', item.severity + ' · ' + item.cause);
  line('p', item.issue);
  function inspect(name: string, t: number, view: string) {
    if (!actor) return;
    play(false);
    input('turn').checked = controls.autoRotate = false;
    input('expression').checked = true;
    const index = actor.clips.findIndex(c => c.name === name);
    if (index < 0) throw Error('Missing inspection clip ' + name);
    choose(index);
    seek(t);
    frame(view);
    render();
  }
  const jump = line('button', 'Inspect ' + item.clip + ' · ' + item.time.toFixed(2) + ' s');
  jump.onclick = () => inspect(item.clip, item.time, item.view);
  if (item.seam) {
    line('p', item.seam);
    line('button', 'Inspect collar · 0.00 s').onclick = () => inspect(actor!.clips[0].name, 0, 'face');
  }
  for (const [title, copy] of [
    ['Surface', item.sharpness],
    ['Motion', item.movement],
    ['Improve', item.improve],
  ]) {
    line('br', '');
    line('strong', title);
    line('p', copy);
  }
}
async function openFigure(f: Figure, lod = tier.value as Tier) {
  if (busy) return;
  busy = true;
  input('expression').checked = true;
  list.inert = true;
  const same = current === f;
  current = f;
  tier.value = lod;
  const notice = el('notice');
  notice.hidden = false;
  notice.textContent = 'Loading ' + f.name + '…';
  const previous = same ? actor?.clips[clip.selectedIndex]?.name : undefined;
  if (actor) {
    scene.remove(actor.root);
    actor.dispose();
    actor = undefined;
  }
  tier.disabled = clip.disabled = true;
  try {
    actor = await loadActor(f, lod, materials, Number(input('seed').value) || 1);
    scene.add(actor.root);
    clip.replaceChildren(...actor.clips.map(c => new Option(c.name, c.name)));
    choose(
      Math.max(
        0,
        actor.clips.findIndex(c => c.name === previous),
      ),
    );
    frame('full');
    render();
    el('family').textContent = f.group;
    document.querySelector('h1')!.textContent = label(f);
    const image = actor.texture.image as HTMLImageElement;
    el('info').textContent = actor.triangles.toLocaleString() + ' triangles · ' + image.width + ' × ' + image.height + ' px';
    input('seed').disabled = /Companions|Zoo|animals/.test(f.group) || f.id.startsWith('courier');
    el('expressions').style.display = ['Infected', 'Turned', 'Alphas'].includes(f.group) ? 'flex' : 'none';
    review();
    notice.hidden = true;
    for (const a of list.querySelectorAll('button')) a.setAttribute('aria-current', String(a.dataset.id === f.key));
  } catch (e) {
    notice.textContent = String(e);
    console.error(e);
    throw e;
  } finally {
    list.inert = false;
    busy = false;
    tier.disabled = clip.disabled = false;
  }
}
function label(f: Figure) {
  const type = Object.entries(alphaTypes).find(([, a]) => a.look === f.id)?.[0];
  return type ? f.name + ' · ' + type : f.name;
}
function filter() {
  list.replaceChildren();
  let last = '',
    count = 0;
  for (const f of figures) {
    if (
      (group.value && group.value !== f.group) ||
      (select('status').value && select('status').value !== status(f)) ||
      !(
        label(f) +
        ' ' +
        f.key +
        ' ' +
        f.group +
        (f.id === 'npc.national-guard' ? ' soldier army military' : '') +
        (f.id.includes('dog') || f.id.includes('hound') ? ' dog hound' : '') +
        (f.id.startsWith('npc.') ? ' pedestrian civilian' : '')
      )
        .toLowerCase()
        .includes(input('search').value.toLowerCase())
    )
      continue;
    if (f.group !== last) {
      const h = document.createElement('small');
      h.textContent = last = f.group;
      list.append(h);
    }
    const a = document.createElement('button');
    a.textContent = label(f);
    a.dataset.id = f.key;
    const badge = Object.assign(document.createElement('em'), { textContent: status(f) });
    badge.dataset.status = status(f);
    a.append(badge);
    a.setAttribute('aria-current', String(current === f));
    a.onclick = () => void openFigure(f);
    list.append(a);
    count++;
  }
  el('count').textContent = count + ' / ' + figures.length + ' FIGURES';
  if (!count) list.textContent = 'No matches';
}
const step = (dir: number) => {
  play(false);
  seek(at + dir / 60);
};
async function boot() {
  await renderer.init();
  new ResizeObserver(() => {
    if (!manual) {
      resize(stage.clientWidth, stage.clientHeight, Math.min(2, devicePixelRatio));
      frame('full');
    }
  }).observe(stage);
  group.add(new Option('All groups', ''));
  for (const g of new Set(figures.map(f => f.group))) group.add(new Option(g, g));
  select('status').add(new Option('All statuses', ''));
  for (const s of statuses) select('status').add(new Option(s + ' · ' + figures.filter(f => status(f) === s).length, s));
  select('status').onchange = group.onchange = input('search').oninput = filter;
  filter();
  clip.onchange = () => {
    choose(clip.selectedIndex);
    if (!actor) return;
    // Include the landing and the apex in the initial framing.
    const box = actor.bounds();
    for (let j = 1; j <= 6; j++) {
      seek((j * duration) / 6);
      box.union(actor.bounds());
    }
    seek(0);
    frame('full', box);
  };
  input('expression').onchange = () => {
    const saved = at;
    at = Infinity;
    seek(saved);
    render();
  };
  tier.onchange = input('seed').onchange = () => void openFigure(current);
  time.oninput = () => {
    play(false);
    seek(+time.value * duration);
  };
  el('play').onclick = () => play(!playing);
  el('back').onclick = () => step(-1);
  el('next').onclick = () => step(1);
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-view]')) b.onclick = () => frame(b.dataset.view!);
  document.onkeydown = e => {
    if ((e.target as HTMLElement).matches('input,select,button')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      play(!playing);
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') step(e.code === 'ArrowLeft' ? -1 : 1);
  };
  await openFigure(current);
  let last = performance.now();
  function animate(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (manual) return;
    if (actor && playing) advance(dt * Number(select('speed').value));
    controls.autoRotate = input('turn').checked;
    controls.update(dt);
    render();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
  Object.assign(window, {
    bench: {
      figures,
      openFigure,
      choose,
      frame,
      render,
      seek,
      advance,
      canvas,
      resize,
      camera,
      controls,
      actor: () => actor,
      stop: () => {
        manual = true;
        play(false);
      },
    },
  });
}
void boot().catch(err => {
  el('notice').textContent = String(err);
  console.error(err);
});
