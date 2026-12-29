// Film lab page. Everything is chosen by URL parameters; tools drive it through window.lab.
import { Box3, PerspectiveCamera, SkinnedMesh, Vector3, WebGPURenderer, Mesh } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cameraFraming } from '../../src/data/cameraFraming';
import { Stage } from './stage';
import { dress, loadFigure, pose, relax, type Figure } from './figure';
import type { RigName } from './rigs';

const q = new URLSearchParams(location.search);
const get = (k: string, d: string) => q.get(k) ?? d;
const webgl = get('backend', 'webgpu') === 'webgl';
const look = get('look', 'film');
const canvas = document.querySelector('canvas')!;

/** Bounds of the figure as posed; `only` keeps the vertices that follow these joints. */
function bounds(f: Figure, only?: RegExp) {
  const box = new Box3(), v = new Vector3();
  f.root.updateMatrixWorld(true);
  for (const m of f.meshes) {
    if (!m.visible) continue;
    const s = m as SkinnedMesh, { position, skinIndex, skinWeight } = m.geometry.attributes, step = Math.max(1, Math.floor(position.count / 6000));
    for (let i = 0; i < position.count; i += step) {
      if (only && s.isSkinnedMesh) {
        let best = 0;
        for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
        if (!only.test(s.skeleton.bones[skinIndex.getComponent(i, best)].name)) continue;
      }
      box.expandByPoint(m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld));
    }
  }
  return box;
}
export const cameras = ['front34', 'front', 'side', 'back', 'portrait', 'face', 'hands', 'feet', 'eyes', 'bent', 'game', 'gameclose'] as const;
function frame(camera: PerspectiveCamera, f: Figure, name: string, screen?: { w: number; h: number }) {
  if (screen) camera.aspect = screen.w / screen.h;
  const all = bounds(f), size = all.getSize(new Vector3()), target = all.getCenter(new Vector3());
  const place = (box: Box3, azimuth: number, elevation: number, margin: number, tall?: number) => {
    const s = box.getSize(new Vector3()), c = box.getCenter(new Vector3());
    const need = Math.max(tall ?? s.y, Math.hypot(s.x, s.z) / camera.aspect) * margin;
    const d = need / 2 / Math.tan((camera.fov * Math.PI) / 360) + Math.max(s.x, s.z) / 2;
    const a = azimuth + f.stage.rotation.y;
    camera.position.set(Math.sin(a) * Math.cos(elevation), Math.sin(elevation), Math.cos(a) * Math.cos(elevation)).multiplyScalar(d).add(c);
    camera.lookAt(c);
  };
  const boned = f.meshes.some(m => (m as SkinnedMesh).isSkinnedMesh);
  /** Figures without joints are cut by height. */
  const slice = (low: number, high: number, side = 0) => {
    const b = new Box3(), v = new Vector3(), flat = Math.sin(f.stage.rotation.y), deep = Math.cos(f.stage.rotation.y);
    for (const m of f.meshes)
      for (let i = 0; i < m.geometry.attributes.position.count; i += 3) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        const h = (v.y - all.min.y) / size.y;
        if (h >= low && h <= high && (!side || v.x * deep - v.z * flat > side * size.y)) b.expandByPoint(v);
      }
    return b;
  };
  const headBox = () => {
    let b = boned ? bounds(f, /^(head|jaw|eye|hair|brow|lid)/i) : slice(0.79, 1);
    if (b.isEmpty()) b = new Box3(new Vector3(target.x - 0.16, all.max.y - size.y * 0.22, target.z - 0.16), new Vector3(target.x + 0.16, all.max.y, target.z + 0.16));
    return b;
  };
  camera.fov = cameraFraming.fovDeg;
  // turn<degrees>[t<degrees>]: the crop of the portrait from any side; t bends the head (see `shot`), + forward.
  const round = /^turn(\d+)/.exec(name);
  if (round) {
    const neck = f.bone('head')?.getWorldPosition(new Vector3()) ?? new Vector3(0, all.max.y * 0.8, 0), h = (all.max.y - all.min.y) * Number(get('crop', '0.352'));
    const c = new Vector3(neck.x, all.max.y - h * 0.4716, neck.z);
    place(new Box3(c.clone().subScalar(h * 0.05), c.clone().addScalar(h * 0.05)), (Number(round[1]) * Math.PI) / 180, 0.08, 1.05, h);
  } else switch (name) {
    case 'front': place(all, 0, 0.03, 1.08); break;
    case 'side': place(all, Math.PI / 2, 0.03, 1.08); break;
    case 'back': place(all, Math.PI, 0.05, 1.08); break;
    case 'front34': place(all, 0.55, 0.12, 1.08); break;
    case 'face': place(headBox(), 0.42, 0.02, 1.12); break;
    case 'bent': {
      // What the game's camera sees of a head that hangs by 20 degrees: is there a face under the hair?
      const n = f.bone('head')?.getWorldPosition(new Vector3()) ?? new Vector3(0, all.max.y * 0.8, 0), h = all.max.y - n.y;
      place(new Box3(new Vector3(n.x - h / 2, n.y - h * 0.15, n.z - h / 2), new Vector3(n.x + h / 2, all.max.y, n.z + h / 2)), 0.4, 0.98, 1.25);
      break;
    }
    case 'eyes': {
      const b = headBox(), h = b.max.y - b.min.y, c = b.getCenter(new Vector3());
      place(new Box3(new Vector3(c.x - h * 0.3, b.min.y + h * 0.28, b.min.z), new Vector3(c.x + h * 0.3, b.min.y + h * 0.68, b.max.z)), 0.2, 0, 1);
      break;
    }
    case 'portrait': {
      // The angle and crop of targets/<figure>-face.png (3:2): her right side towards us, from the hair to the chest.
      const neck = f.bone('head')?.getWorldPosition(new Vector3()) ?? new Vector3(0, all.max.y * 0.8, 0), h = all.max.y - all.min.y, a = f.stage.rotation.y - 0.62, crop = Number(get('crop', '0.352'));
      const c = new Vector3(neck.x, all.max.y - h * crop * 0.4716, neck.z).addScaledVector(new Vector3(Math.cos(a), 0, -Math.sin(a)), h * 0.004);
      const d = (h * crop) / 2 / Math.tan((camera.fov * Math.PI) / 360);
      camera.position.set(Math.sin(a), 0.02, Math.cos(a)).multiplyScalar(d).add(c);
      camera.lookAt(c);
      break;
    }
    case 'hands': {
      const b = !boned ? slice(0.3, 0.62, 0.15) : bounds(f, /^(handL|thumbL|index(Tip)?L|middle(Tip)?L|little(Tip)?L)$/i);
      place(b.isEmpty() ? all : b, 0.85, 0.1, 1.5);
      break;
    }
    case 'feet': {
      const b = !boned ? slice(0, 0.07) : bounds(f, /^(foot|toe)/i);
      place(b.isEmpty() ? all : b, 0.6, 0.35, 1.25);
      break;
    }
    default: {
      // The game: 25 degrees, 19 m, 0.30 pi from the zenith, azimuth 45 degrees; zoom 1 and 1.5.
      const zoom = name === 'gameclose' ? 1.5 : 1;
      target.set(0, 0.7, 0);
      camera.position.setFromSphericalCoords(cameraFraming.radiusM / zoom, cameraFraming.polar, Math.PI / 4).add(target);
      camera.lookAt(target);
    }
  }
  // Game pictures are cut out of a 1080-line screen, so a pixel is a pixel of the game.
  if (name.startsWith('game') && screen) {
    camera.aspect = 1920 / 1080;
    camera.setViewOffset(1920, 1080, (1920 - screen.w) / 2, (1080 - screen.h) / 2, screen.w, screen.h);
  } else camera.clearViewOffset();
  camera.near = 0.02;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return target;
}
async function start() {
  const url = get('figure', '');
  if (!url) throw Error('?figure=<file.glb>');
  const f = await loadFigure(url, q.get('albedo') ?? undefined);
  const id = get('id', url.split('/').at(-1)!);
  if (q.get('split')) await (await import('./split')).split(f, q.get('split')!);
  if (q.get('cut')) Object.assign(f.report, { cut: (await import('./cut')).cut(f, q.get('cut')!.split(','), q.get('part') === '1') });
  let renderer: WebGPURenderer, camera: PerspectiveCamera, draw: () => void, use: (r: RigName) => void;
  let studio = false, yaw = 0;
  const place = () => {
    const b = bounds(f), c = b.getCenter(new Vector3());
    return { b, c, r: b.getSize(new Vector3()).length() / 2 };
  };
  if (look === 'game') {
    const { Renderer } = await import('../../src/render/Renderer');
    renderer = new Renderer(canvas, { forceWebGL: webgl, toneMapping: null, profile: false, afterInit() {}, onNodeBuild() {} } as never);
    await renderer.init();
    camera = new PerspectiveCamera(cameraFraming.fovDeg, 1, 0.05, 80);
    const { gameStage } = await import('./game');
    f.stage.rotation.y = Math.PI / 4 - 0.42;
    draw = await gameStage(renderer, camera, get('rig', 'day') === 'night' ? 'night' : 'morning', f, id);
    use = () => {};
  } else {
    renderer = new WebGPURenderer({ canvas, forceWebGL: webgl, antialias: false });
    await renderer.init();
    const stage = new Stage(renderer);
    camera = stage.camera;
    dress(f, stage.shared, look === 'crowd');
    stage.scene.add(f.root);
    use = name => {
      f.stage.rotation.y = stage.use(name).yaw;
      studio = name === 'studio';
      yaw = f.stage.rotation.y;
      f.root.updateMatrixWorld(true);
    };
    use(get('rig', 'studio') as RigName);
    const v = new Vector3();
    draw = () => {
      const { c, r } = place();
      stage.cover(c, r * 1.05);
      (['footL', 'footR', 'hip', 'chest', 'toeL', 'toeR'] as const).forEach((n, i) => {
        const b = f.bone(n);
        if (b) (stage.balls.array[i] as Vector3).copy(b.getWorldPosition(v));
      });
      stage.render(look !== 'crowd');
    };
    Object.assign(window, { stage });
  }
  /** N copies behind her, for the cost test. kind: palette (game look only), film, crowd. */
  const copies = async (n: number, kind: string, url?: string) => {
    const c = await import('./cost');
    const stage = (window as unknown as { stage?: Stage }).stage;
    // Another file as the crowd: the stand-in of the same figure.
    const g = url ? await loadFigure(url) : f;
    if (url && stage && kind === 'film') dress(g, stage.shared);
    const made = kind === 'crowd' ? c.crowd(g, n, (_, map) => c.crowdCoat(stage!.shared, map), c.fuse(g)) : c.crowd(g, n, (m: Mesh) => m.material as never);
    if (stage) {
      stage.scene.add(made.root);
      draw = () => {
        stage.cover(new Vector3(0, 0.7, 0), 7);
        stage.render(q.get('ao') !== '0');
      };
    } else f.root.parent!.add(made.root);
    return { triangles: made.triangles, draws: made.draws, memory: c.memory(g) };
  };
  /**
   * One of the recorded game motions, seen by a camera that stays put. `at` are seconds; returns a picture for each.
   * The bars on the floor pass by with the game's speed, so a sliding foot shows.
   */
  const film = async (o: { clip: string; at: number[]; azimuth?: number; tall?: number; width: number; height: number; ratio?: number; elevation?: number; centre?: number[]; type?: string }) => {
    const { player } = await import('./motion/play');
    const stage = (window as unknown as { stage?: Stage }).stage;
    const p = await player(f, o.clip, stage?.shared);
    resize(o.width, o.height, o.ratio);
    f.stage.rotation.y = yaw;
    camera.clearViewOffset();
    camera.fov = cameraFraming.fovDeg;
    camera.aspect = o.width / o.height;
    const c = new Vector3(...((o.centre ?? [0, 0.7, 0.05]) as [number, number, number])).applyAxisAngle(new Vector3(0, 1, 0), yaw), a = (o.azimuth ?? 1.1) + yaw, e = o.elevation ?? 0.1;
    const d = (o.tall ?? 1.75) / 2 / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(c);
    camera.lookAt(c);
    camera.near = 0.02;
    camera.updateProjectionMatrix();
    const flat = document.createElement('canvas'), pictures: string[] = [];
    flat.width = o.width;
    flat.height = o.height;
    const ctx = flat.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    for (const t of o.at) {
      p.show(t);
      if (stage) {
        const stride = p.motion.speed * p.motion.seconds;
        // A whole number of bars per cycle, so that the picture loops.
        stage.bars.value = stride ? stride / Math.max(1, Math.round(stride / 0.32)) : 0.32;
        stage.travel.value = p.motion.speed * t;
        stage.heading.value = yaw;
      }
      paint();
      paint();
      await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue.onSubmittedWorkDone();
      paint();
      ctx.drawImage(canvas, 0, 0, o.width, o.height);
      pictures.push(flat.toDataURL(o.type ?? 'image/png', 0.95));
    }
    if (stage) stage.bars.value = 0;
    return { frames: pictures, seconds: p.motion.seconds, fps: p.motion.fps, checks: p.motion.checks, notes: p.motion.notes };
  };
  const measure = async (camera_: string) => {
    resize(1920, 1080, 1);
    frame(camera, f, camera_);
    camera.aspect = 1920 / 1080;
    camera.updateProjectionMatrix();
    return (await import('./cost')).measure(renderer, camera, draw);
  };
  let play: (t: number) => void = () => {};
  const setPose = async (spec: string) => {
    if (spec === 'relax') relax(f);
    else {
      play = await pose(f, spec);
      play(Number(spec.split('@')[1] ?? 0));
    }
    f.root.updateMatrixWorld(true);
  };
  await setPose(get('pose', 'bind'));
  const resize = (w: number, h: number, ratio = 1) => {
    renderer.setPixelRatio(ratio);
    if (look === 'game') {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    } else (window as unknown as { stage: Stage }).stage.size(w, h);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
  };
  /** Face shapes by name: morph('smile', 1). */
  const morph = (name: string, weight: number) => {
    for (const m of f.meshes as Mesh[]) {
      const i = m.morphTargetDictionary?.[name];
      if (i !== undefined) m.morphTargetInfluences![i] = weight;
    }
  };
  for (const part of (q.get('morph') ?? '').split(',').filter(Boolean)) morph(part.split(':')[0], Number(part.split(':')[1] ?? 1));
  // three r186 uploads morph weights one change late and then skips an object that looks unchanged, so a held expression never
  // arrives. A weight that differs in the seventh digit every frame keeps the object fresh.
  let beat = 1e-7;
  const paint = () => {
    beat = -beat;
    for (const m of f.meshes) m.morphTargetInfluences?.forEach((w, i, all) => (all[i] = Math.round(w * 1e5) / 1e5 + beat));
    draw();
  };
  /** The paintings look past the painter, not over their shoulder: eye joints turn by this share towards the camera, 24 degrees at most. */
  let turned = false;
  const look2camera = (share: number) => {
    if (!share && !turned) return; // clips keep their own eyes
    turned = !!share;
    for (const n of ['eyeL', 'eyeR']) {
      const eye = f.bone(n);
      if (!eye) continue;
      eye.quaternion.identity();
      if (share) {
        const d = eye.parent!.worldToLocal(camera.position.clone()).sub(eye.position), most = 0.42;
        eye.rotation.set(Math.max(-most, Math.min(most, -Math.atan2(d.y, Math.hypot(d.x, d.z)) * share)), Math.max(-most, Math.min(most, Math.atan2(d.x, d.z) * share)), 0, 'YXZ');
      }
    }
    f.root.updateMatrixWorld(true);
  };
  /** `spot`: a close look at one place, for the library: a joint (or the ground in the middle), metres above it, height of the picture in metres, degrees round and above. side 0: in the middle of the body, 1: her left, -1: her right. */
  type Spot = { joint?: string | null; dy: number; tall: number; az: number; el: number; side?: number };
  const shot = async (o: { camera: string; rig?: RigName; width: number; height: number; ratio?: number; spot?: Spot }) => {
    if (o.rig) use(o.rig);
    resize(o.width, o.height, o.ratio);
    // For the portrait in the studio she turns, camera and lamps stay.
    if (studio) f.stage.rotation.y = yaw + (o.camera === 'portrait' ? 0.62 : 0);
    const head = f.bone('head'), bend = Number(/^turn\d+t(-?\d+)$/.exec(o.camera)?.[1] ?? 0), rest = head?.quaternion.clone();
    head?.rotateX((bend * Math.PI) / 180);
    f.root.updateMatrixWorld(true);
    frame(camera, f, o.camera, { w: o.width, h: o.height });
    if (o.spot) {
      const s = o.spot, joint = s.joint ? f.bone(s.joint) : undefined, a = (s.az * Math.PI) / 180 + f.stage.rotation.y, e = (s.el * Math.PI) / 180;
      if (s.joint && !joint) throw Error('no joint ' + s.joint);
      const c = joint ? f.stage.worldToLocal(joint.getWorldPosition(new Vector3())) : new Vector3();
      if (!s.side) c.x = 0;
      f.stage.localToWorld(c).y += s.dy;
      camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(s.tall / 2 / Math.tan((camera.fov * Math.PI) / 360)).add(c);
      camera.lookAt(c);
      camera.updateMatrixWorld(true);
    }
    look2camera(o.spot || o.camera === 'portrait' || o.camera === 'face' ? Number(get('gaze', '0')) : 0);
    paint();
    paint();
    await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue.onSubmittedWorkDone();
    const flat = document.createElement('canvas');
    flat.width = o.width;
    flat.height = o.height;
    paint();
    const ctx = flat.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, o.width, o.height);
    if (bend) head?.quaternion.copy(rest!);
    return flat.toDataURL('image/png');
  };
  Object.assign(window, { lab: { f, report: f.report, shot, morph, setPose, use, film, copies, measure, renderer, camera, cameras } });
  if (!q.has('headless')) {
    const fit = () => resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
    fit();
    addEventListener('resize', fit);
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(frame(camera, f, get('camera', 'front34')));
    const t0 = performance.now(), still = get('pose', 'bind').includes('@');
    await renderer.setAnimationLoop(() => {
      if (!still) play((performance.now() - t0) / 1000);
      controls.update();
      paint();
    });
  }
}
start().catch(e => {
  console.error(e.stack ?? e);
  Object.assign(window, { failed: String(e) });
});
