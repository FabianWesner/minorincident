// The playground of the four-legged animals: ?figure=/file/ABSOLUTE.glb  &rig=day|studio|night  &scene=walk
import { Group, Vector3, WebGPURenderer } from 'three/webgpu';
import { cameraFraming } from '../../../../src/data/cameraFraming';
import { dress, loadFigure } from '../../../filmlab/figure';
import { Stage } from '../../../filmlab/stage';
import { Puppet } from '../puppet';
import { scenes } from './scenes';

const q = new URLSearchParams(location.search), dt = 1 / 60;
async function start() {
  const canvas = document.querySelector('canvas')!, renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: q.get('backend') === 'webgl' });
  await renderer.init();
  const stage = new Stage(renderer), world = new Group(), f = await loadFigure(q.get('figure') ?? '/file/Users/wesner/Workspace/mi-pixar/figures/corgi/corgi.glb');
  dress(f, stage.shared, false, /\.lod\d/.test(String(q.get('figure'))));
  stage.use((q.get('rig') ?? 'day') as never);
  stage.tiles.value = 1;
  world.add(f.root);
  stage.scene.add(world);
  const told = f.model.userData.figure ?? (f.model.parent?.userData as never), v = new Vector3(), eye = { a: Math.PI / 2, e: 0.1, d: 2.4, y: 0.26, game: 0, x: 0, z: 0 };
  let p = new Puppet(f, told), scene = q.get('scene') ?? 'stand', t = 0;
  const c = stage.camera, balls = ['pawFL', 'pawFR', 'hip', 'chest', 'pawBL', 'pawBR'];
  [0.035, 0.035, 0.1, 0.11, 0.035, 0.035].forEach((r, i) => ((stage.ballSize.array as number[])[i] = r));
  const tick = () => (scenes[scene].drive(p.beast, t), p.beast.step(dt), (t += dt));
  const look = () => {
    const at = p.beast.root.at, k = 1;
    (eye.x += (at[0] - eye.x) * k), (eye.z += (at[2] - eye.z) * k);
    world.position.set(-eye.x, 0, -eye.z);
    stage.origin.value.set(eye.x, 0, eye.z);
    if (eye.game) {
      // The lens of the game: 25 degrees, 19 m times zoom, 0.30 pi from the zenith.
      c.position.setFromSphericalCoords(cameraFraming.radiusM * eye.game, cameraFraming.polar, Math.PI / 4).add(v.set(0, 0.3, 0));
      c.lookAt(0, 0.3, 0);
    } else {
      c.position.set(Math.sin(eye.a) * Math.cos(eye.e) * eye.d, eye.y + Math.sin(eye.e) * eye.d, Math.cos(eye.a) * Math.cos(eye.e) * eye.d);
      c.lookAt(0, eye.y, 0);
    }
    c.near = 0.05;
  };
  const draw = () => {
    p.show();
    look();
    stage.scene.updateMatrixWorld(true);
    balls.forEach((n, i) => (stage.balls.array[i] as Vector3).copy(f.bone(n)!.getWorldPosition(v)));
    stage.cover(new Vector3(0, 0.3, 0), 0.75);
    stage.render();
  };
  const choose = (s: string) => ((scene = s), (t = 0), (p = new Puppet(f, told)));
  /** Pictures of a scene at these seconds. `game`: distance of the game's camera (zoom), cut out around the animal. */
  const film = async (o: { scene: string; at: number[]; w: number; h: number; ratio?: number; az?: number; el?: number; tall?: number; game?: number; type?: string; yaw?: number; y?: number }) => {
    choose(o.scene);
    p.beast.put(0, 0, o.yaw ?? 0);
    renderer.setPixelRatio(o.ratio ?? 1);
    stage.size(o.w, o.h);
    eye.game = o.game ?? 0;
    if (eye.game) (c.aspect = 1920 / 1080), c.setViewOffset(1920, 1080, (1920 - o.w) / 2, (1080 - o.h) / 2, o.w, o.h);
    else c.clearViewOffset(), (c.aspect = o.w / o.h);
    c.updateProjectionMatrix();
    (eye.a = o.az ?? 1.57), (eye.e = o.el ?? 0.1), (eye.y = o.y ?? 0.27), (eye.d = (o.tall ?? 0.8) / 2 / Math.tan((c.fov * Math.PI) / 360));
    const flat = document.createElement('canvas'), out: string[] = [];
    (flat.width = o.w * (o.ratio ?? 1)), (flat.height = o.h * (o.ratio ?? 1));
    const ctx = flat.getContext('2d')!;
    for (const s of o.at) {
      while (t < s - 1e-6) tick(), look();
      draw();
      await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue.onSubmittedWorkDone();
      draw();
      ctx.drawImage(canvas, 0, 0, flat.width, flat.height);
      out.push(flat.toDataURL(o.type ?? 'image/png', 0.95));
    }
    return out;
  };
  Object.assign(window, { lab: { film, choose, stage, eye, get puppet() { return p; }, has: p.has, report: f.report } });
  if (q.has('headless')) return void document.querySelector('aside')!.remove();
  const panel = document.querySelector('aside')!, text = document.createElement('p');
  for (const s of Object.keys(scenes)) {
    const b = document.createElement('button');
    (b.textContent = s), (b.onclick = () => (choose(s), [...panel.querySelectorAll('button')].forEach(x => x.setAttribute('aria-pressed', String(x === b)))));
    panel.append(b);
  }
  text.textContent = 'Drag turns, wheel comes closer. Scenes start again at their end.';
  panel.append(text);
  addEventListener('pointermove', e => { if (e.buttons) (eye.a -= e.movementX * 0.008), (eye.e = Math.min(1.4, Math.max(0.02, eye.e + e.movementY * 0.006))); });
  addEventListener('wheel', e => (eye.d = Math.min(20, Math.max(0.7, eye.d * Math.exp(e.deltaY * 0.001)))));
  const size = () => (renderer.setPixelRatio(Math.min(2, devicePixelRatio)), stage.size(innerWidth, innerHeight));
  addEventListener('resize', size);
  size();
  let last = 0, left = 0;
  renderer.setAnimationLoop(now => {
    left = Math.min(0.1, left + (now - last) / 1000);
    last = now;
    for (; left >= dt; left -= dt) if (tick(), t > scenes[scene].seconds) choose(scene);
    draw();
  });
}
start().catch(e => (Object.assign(window, { failed: String(e) }), console.error(e)));
