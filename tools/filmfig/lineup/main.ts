// Any figures in one row at one scale: in the rest pose, waiting with their own habits, or walking past at their own pace. Used by shoot.mts.
import { Box3, Group, Vector3, WebGPURenderer } from 'three/webgpu';
import { Stage } from '../../filmlab/stage';
import type { RigName } from '../../filmlab/rigs';
import { enlist, type Character, type Entry } from '../../filmmotion/cast';
import { World } from '../../filmmotion/core/world';
import { Doll, files } from '../../filmmotion/page/doll';

export type Guest = Entry & { name: Character };
const start = async () => {
  const canvas = document.querySelector('canvas')!, renderer = new WebGPURenderer({ canvas, antialias: false });
  await renderer.init();
  const stage = new Stage(renderer), row = new Group(), world = new World(), all: { doll: Doll; at: Group; seed: number }[] = [];
  stage.scene.add(row);
  /** Puts them side by side, `gap` metres apart; tells how wide and how tall the row is. */
  const load = async (guests: Guest[], gap: number) => {
    const size = new Vector3(), sizes: Vector3[] = [];
    for (const [i, { name, ...entry }] of guests.entries()) {
      enlist(name, entry);
      files[name] = '/file' + entry.file;
      const doll = await Doll.load(name, stage.shared, world), at = new Group();
      sizes.push(new Box3().setFromObject(doll.model.root).getSize(size).clone());
      at.add(doll.root);
      row.add(at);
      all.push({ doll, at, seed: 11 + i * 7 });
    }
    // The rest pose spreads the arms: standing and walking need less than that.
    const wide = sizes.map(s => Math.max(s.x * 0.72, s.z, s.y * 0.42) + gap), whole = wide.reduce((a, b) => a + b, 0);
    let x = -whole / 2;
    all.forEach(({ at }, i) => { at.position.x = x + wide[i] / 2; x += wide[i]; });
    return { whole, tall: Math.max(...sizes.map(s => s.y)) };
  };
  const begin = (way: 'rest' | 'stand' | 'walk' | 'run') => {
    for (const { doll, seed } of all) {
      doll.reset(world, 0, 0, 0, seed);
      if (way === 'walk' || way === 'run') doll.puppet.goal = { x: 0, z: 200, run: way === 'run' };
    }
  };
  /** Everybody falls, or dies: pushed to his own left (x) and ahead (z). */
  const down = (dead: boolean, x: number, z: number) => { for (const { doll } of all) if (dead) doll.figure.die(x, z); else doll.figure.fall(x, z); };
  const go = (seconds: number) => {
    for (let k = Math.round(seconds * 60); k > 0; k--) for (const { doll } of all) doll.tick(1 / 60);
  };
  const shot = async (o: { rig: RigName; turn: number; w: number; h: number; ratio: number; tall: number; rest?: boolean; type?: string; above?: number }) => {
    stage.use(o.rig);
    renderer.setPixelRatio(o.ratio);
    stage.size(o.w, o.h);
    for (const { doll, at } of all) {
      if (!o.rest) doll.show(1);
      // Everybody walks in his own place of the row.
      const f = doll.figure, lies = f.mode !== 'up', X = f.body.X;
      doll.root.position.set(lies ? -(X[0] + X[6]) / 2 : -f.intent.x, 0, lies ? -(X[2] + X[8]) / 2 : -f.intent.z);
      at.rotation.y = o.turn;
    }
    // One figure alone: bars on the floor go with its way and show whether a foot slides.
    stage.bars.value = all.length === 1 && !o.rest ? 0.25 : 0;
    stage.travel.value = all.length === 1 ? all[0].doll.figure.intent.z : 0;
    stage.heading.value = o.turn;
    row.updateMatrixWorld(true);
    const c = stage.camera, d = o.tall / 2 / Math.tan((c.fov * Math.PI) / 360), y = o.tall * 0.46;
    c.clearViewOffset();
    c.position.set(0, y + d * (0.05 + (o.above ?? 0)), d);
    c.lookAt(0, y, 0);
    c.updateProjectionMatrix();
    stage.cover(new Vector3(0, 1, 0), Math.max(1, (o.tall * o.w) / o.h / 2));
    stage.render();
    stage.render();
    await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue.onSubmittedWorkDone();
    return canvas.toDataURL(o.type ?? 'image/png');
  };
  Object.assign(window, { lab: { load, begin, down, go, shot } });
};
start().catch(e => (console.error(e), Object.assign(window, { failed: String(e) })));
