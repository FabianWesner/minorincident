// Plays a recorded game motion on the figure in the page: the new figure through the retarget, today's courier as recorded.
import { Group, Quaternion, Vector3, type Bone, type MeshStandardMaterial, type Object3D } from 'three/webgpu';
import { dress, loadFigure, type Figure } from '../figure';
import type { Shared } from '../surfaces';
import { retarget, type Motion, type Recording } from './retarget';
import { targetOf } from './target';

const folder = '/file/Users/wesner/Workspace/mi-pixar/lab/motion/';
const props: Record<string, { file: string; class: (m: MeshStandardMaterial) => string }> = {
  bat: { file: 'wpn.baseball-bat', class: m => (/wood/.test(m.name) ? 'leather' : 'rubber') },
  pistol: { file: 'wpn.pistol', class: m => (/sidewalk|dark/i.test(m.name) ? 'metal' : 'rubber') },
};
export type Player = { motion: Motion; show(seconds: number): void };
const bound = new WeakMap<Figure, ReturnType<typeof targetOf>>(), held = new WeakMap<Figure, Map<string, Object3D>>();
export async function player(f: Figure, clip: string, shared?: Shared): Promise<Player> {
  const recording = (await (await fetch(`${folder}${clip}.json`)).json()) as Recording;
  const old = !!f.bone('elbowL');
  // Measured once, before anything has moved.
  let target = bound.get(f);
  if (!target && !old) {
    const turn = f.stage.rotation.y;
    f.stage.rotation.y = 0;
    bound.set(f, (target = targetOf(f.model)));
    f.stage.rotation.y = turn;
  }
  const motion = old ? ({ ...recording, seconds: recording.frames.length / recording.fps, checks: {} } as unknown as Motion) : retarget(recording, target!);
  const list = held.get(f) ?? new Map<string, Object3D>();
  held.set(f, list);
  for (const [name, o] of list) o.visible = name === clip;
  const socket = f.bone('weaponSocketR');
  if (props[clip] && shared && socket && !list.has(clip)) {
    const w = await loadFigure(`/assets/models/${props[clip].file}.glb`);
    for (const m of w.meshes) {
      const material = (m.material = (m.material as MeshStandardMaterial).clone());
      material.name = props[clip].class(material);
      m.geometry.deleteAttribute('color');
    }
    dress(w, shared);
    const grip = w.bone('grip')!.getWorldPosition(new Vector3());
    // Weapons lie along +X like today's figures; loadFigure has turned this one to +Z. The old rig wants it back.
    if (old) {
      w.model.rotation.y = 0;
      w.root.updateMatrixWorld(true);
      w.bone('grip')!.getWorldPosition(grip);
    }
    w.root.position.copy(grip).negate();
    const holder = new Group();
    // The retarget turns the pistol hand forward; the gun keeps its aim.
    if (clip === 'pistol' && !old) holder.rotation.x = Math.PI / 2;
    holder.add(w.root);
    socket.add(holder);
    list.set(clip, holder);
  }
  const q = new Quaternion(), p = new Quaternion(), r = new Quaternion(), v = new Vector3(), a = new Quaternion(), b = new Quaternion();
  const nodes = recording.joints.map(n => f.bone(n)), hip = f.bone('hip')!;
  const parent = nodes.map(o => {
    let at = o?.parent ?? null;
    while (at && !nodes.includes(at)) at = at.parent;
    return at ? nodes.indexOf(at) : -1;
  });
  const unit = old ? hip.position.y / recording.rest[recording.joints.indexOf('hip') * 7 + 1] : 1;
  return {
    motion,
    show(seconds) {
      const count = motion.frames.length, at = (((seconds * motion.fps) % count) + count) % count, i = Math.floor(at), j = motion.speed || recording.clip === 'idle' ? (i + 1) % count : Math.min(count - 1, i + 1), t = at - i;
      if (old) {
        const row = recording.frames[i];
        nodes.forEach((node, k) => {
          if (!node) return;
          q.fromArray(row, k * 7 + 3);
          if (parent[k] >= 0) q.premultiply(p.fromArray(row, parent[k] * 7 + 3).invert());
          node.quaternion.copy(q);
        });
        hip.position.fromArray(row, recording.joints.indexOf('hip') * 7).multiplyScalar(unit);
      } else {
        const one = motion.frames[i], two = motion.frames[j];
        target!.bones.forEach((bone: Bone, k: number) => bone.quaternion.copy(a.fromArray(one.turns, k * 4).slerp(b.fromArray(two.turns, k * 4), t)));
        hip.position.fromArray(one.hip).lerp(v.fromArray(two.hip), t);
      }
      void r;
      f.root.updateMatrixWorld(true);
    },
  };
}
