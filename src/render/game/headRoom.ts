import { Vector3 } from 'three';
import { viewProbes } from '../../presentation/ViewQa';
import type { SimWorld } from '../../sim/root/SimWorld';
import { pickBodies } from '../characters/PickBodies';

/** Metres from the middle of a head to the lens: half a head, the brim of a hat and the near plane. */
export const headClearance = 0.46;
/** The lens gives way so far; further out it would no longer be her own eyes. */
const most = 0.6;
const body = { feet: new Vector3(), hip: new Vector3(), head: new Vector3() };

/** The middle of a head as it was drawn last. */
export function drawnHead(id: number, out: Vector3): boolean {
  if (viewProbes.figures?.head?.(id, out)) return true;
  if (!pickBodies.body(id, body)) return false;
  out.copy(body.head);
  return true;
}

/** In a tight group somebody leans, and his head or his hat is where her eyes are. Walls and circles on the ground do not know
 * that, so the lens steps aside from the heads that are drawn. */
export class HeadRoom {
  private readonly aside = new Vector3();
  private readonly at = new Vector3();
  private readonly heads: Vector3[] = [];
  constructor(private readonly head = drawnHead) {}
  place(world: Pick<SimWorld, 'entities' | 'solids'>, eye: Vector3, behind: Vector3, seconds: number, fresh: boolean): void {
    const { aside, at, heads } = this;
    let n = 0;
    for (const e of world.entities.iterate()) {
      if (e.id === 1 || e.hidden || !(e.civilian || e.infected) || Math.abs(e.transform.x - eye.x) + Math.abs(e.transform.z - eye.z) > 2.6) continue;
      if (this.head(e.id, (heads[n] ??= new Vector3()))) n++;
    }
    at.copy(eye);
    for (let turn = 0; turn < 6; turn++) {
      let moved = false;
      for (let i = 0; i < n; i++) {
        const high = Math.abs(at.y - heads[i].y);
        if (high >= headClearance) continue;
        const x = at.x - heads[i].x,
          z = at.z - heads[i].z,
          flat = Math.hypot(x, z),
          gap = Math.sqrt(headClearance * headClearance - high * high) - flat;
        if (gap <= 1e-3) continue;
        moved = true;
        // Straight through the middle there is no side: then back, where she comes from.
        if (flat < 0.02) at.addScaledVector(behind, gap);
        else at.set(at.x + (x / flat) * gap, at.y, at.z + (z / flat) * gap);
      }
      if (!moved) break;
    }
    at.sub(eye).setY(0).clampLength(0, most);
    for (let share = 1; share > 0; share -= 0.25) {
      if (world.solids.clear({ x: eye.x + at.x * share, y: eye.y - 0.45, z: eye.z + at.z * share }, 0.2, 1, false)) {
        at.multiplyScalar(share);
        break;
      }
      if (share <= 0.25) at.set(0, 0, 0);
    }
    if (fresh) aside.copy(at);
    // Out of a head at once, back at leisure.
    else aside.lerp(at, 1 - Math.exp(-(at.lengthSq() > aside.lengthSq() ? 30 : 6) * seconds));
    eye.add(aside);
  }
}
