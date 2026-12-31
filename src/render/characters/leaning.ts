import type { SurvivorState } from '../../data/survivor';
import type { SimWorld } from '../../sim/root/SimWorld';
import { standingBox } from '../../sim/interact/courierPush';
import type { StagedCourier } from '../levelView';

/** Seconds until both hands are on it, and until they are off again. */
const onS = 0.22,
  /** Shorter touches than this are only a bump. */
  bumpS = 0.12,
  /** Metres between her hands, how high they can be, and how far she bends to it. */
  apartM = 0.36,
  reachM = 0.86,
  bend = 0.42;

/** She pushes something heavy (`PropSystem.pushed`): both hands on its near side, her weight behind it, the weapon put away. */
export class Leaning {
  private weight = 0;
  private last = 0;
  private hold?: NonNullable<StagedCourier['hold']>;
  private facingYaw = 0;
  stage(world: SimWorld, pose: SurvivorState, time: number): StagedCourier | undefined {
    const push = world.systems.props?.pushed,
      t = world.entities.get(1)!.transform,
      step = Math.max(0, Math.min(0.1, time - this.last)) / onS;
    this.last = time;
    const on = !!push && world.tick - push.tick <= 1 && world.tick - push.since > bumpS * 60 && !pose.attack && !world.inputFrame.left.held && !world.inputFrame.right.held;
    this.weight = Math.max(0, Math.min(1, this.weight + (on ? step : -step)));
    if (!this.weight) return void (this.hold = undefined);
    if (on) {
      const { nx, nz, item } = push,
        box = standingBox(item),
        c = Math.cos(box.yaw ?? 0),
        s = Math.sin(box.yaw ?? 0),
        top = box.y + box.halfY,
        floor = t.y - 0.7,
        y = Math.min(top, floor + reachM),
        // On her left and on her right, brought to the nearest point of the thing.
        hand = (side: number) => {
          const dx = t.x + nx * 0.35 + (nz * side * apartM) / 2 - box.x,
            dz = t.z + nz * 0.35 - (nx * side * apartM) / 2 - box.z,
            x = Math.max(-box.halfX, Math.min(box.halfX, dx * c - dz * s)),
            z = Math.max(-box.halfZ, Math.min(box.halfZ, dx * s + dz * c));
          return { x: box.x + x * c + z * s, y, z: box.z - x * s + z * c };
        };
      this.hold = { left: hand(1), right: hand(-1), flat: top > y + 0.05 };
      this.facingYaw = -Math.atan2(nz, nx);
    }
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    return this.hold && { pose, stowed: true, hold: { ...this.hold, weight: w, lean: bend * w }, ...(on ? { facingYaw: this.facingYaw } : {}) };
  }
}
