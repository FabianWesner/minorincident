// The game's own view of her weapons goes on; only where trail, flash and shots begin comes from the weapon the film's heroine holds.
import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import { ActionView as Live } from '../../../../src/render/ActionView';
import type { Weapon } from '../../core/weapons';
import type { Film } from './film';
import { eyes, unseen } from './given';

const names = ['tip', 'grip', 'muzzle'];
/** A point of the model `root`, in its own metres. */
function inside(root: Object3D, o: Object3D) {
  const m = new Matrix4();
  for (let n: Object3D | null = o; n && n !== root; n = n.parent) {
    n.updateMatrix();
    m.premultiply(n.matrix);
  }
  return new Vector3().setFromMatrixPosition(m).toArray();
}
export class ActionView extends Live {
  private lend() {
    for (const h of Object.values(this.held)) {
      if (!h || h.model.userData.film) continue;
      h.model.userData.film = true;
      // One that she comes by later is hung on her after the film has hidden the game's figure: it would be seen beside the drawn one.
      h.model.traverse(o => unseen(o, !eyes.through));
      const grip = h.model.getObjectByName('grip'), from = grip ? inside(h.model, grip) : [0, 0, 0];
      h.model.traverse(o => {
        if (!names.includes(o.name)) return;
        const at = inside(h.model, o), own = o.getWorldPosition.bind(o);
        o.getWorldPosition = out => {
          if (eyes.through) return own(out);
          const f = (globalThis as { film?: Film }).film?.all.get(1)?.d.figure, w = f?.weapon as Weapon | undefined;
          if (!w) return own(out);
          const lay = ([x, y, z]: number[]) => (w.stands ? [y, -x, z] : [x, y, z]), g = w.grip ? [...w.grip, 0] : lay(from);
          return out.fromArray(f!.onWeapon(lay(at).map((x, c) => x - g[c])));
        };
      });
    }
  }
  override update(...a: Parameters<Live['update']>) {
    super.update(...a);
    // After it: a weapon that came into her hand in this very picture would else show once beside the drawn one.
    this.lend();
  }
  /** A shot: asked for before the picture, in the tick it leaves. */
  override aimGun(direction: { x: number; z: number }) {
    (globalThis as { film?: Film }).film?.fires(1);
    super.aimGun(direction);
  }
  override muzzle(out: Vector3) {
    this.lend();
    return super.muzzle(out);
  }
}
