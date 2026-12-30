import { Vector3 } from 'three';

/** Metres of to and fro between two steps that count as shaking. */
const least = 0.012;

/** Walking at a slant into a fence or a wall the body is pushed out and in again on every tick, 3 to 12 cm. The lens
 * keeps to the middle of that; without it the place is passed on unchanged. */
export class WallShake {
  private readonly last = new Vector3();
  private readonly step = new Vector3();
  private readonly jerk = new Vector3();
  private readonly travel = new Vector3();
  private readonly middle = new Vector3();
  private readonly off = new Vector3();
  private share = 0;
  /** `at`: where the body is, only looked at across the floor; the answer is where the lens takes it to be. */
  place(at: { x: number; z: number }, seconds: number, fresh: boolean, out: Vector3): Vector3 {
    const { last, step, jerk, travel, middle, off } = this;
    const x = at.x - last.x,
      z = at.z - last.z;
    if (fresh || x * x + z * z > 1) {
      this.share = 0;
      for (const v of [step, jerk, travel, off]) v.set(0, 0, 0);
      last.set(at.x, 0, at.z);
      return out.set(at.x, 0, at.z);
    }
    if (seconds > 0 && (x || z)) {
      const jx = x - step.x,
        jz = z - step.z;
      if (jx * jerk.x + jz * jerk.z < -4 * least * least) this.share = 1;
      // A single push out of a wall, faster across her way than she can run.
      const pace = travel.length();
      if (pace > 0.3 && Math.abs(x * travel.z - z * travel.x) / pace > 0.02 + 5 * seconds) this.share = 1;
      jerk.set(jx, 0, jz);
      step.set(x, 0, z);
      travel.lerp(off.set(x / seconds, 0, z / seconds), 1 - Math.exp(-6 * seconds));
    }
    // The middle of two steps already cancels an even to and fro.
    off.set(last.x + x / 2, 0, last.z + z / 2).sub(middle);
    last.set(at.x, 0, at.z);
    const speed = travel.length();
    if (this.share > 0.02) {
      // Along her way the lens stays with her, only what goes across it is calmed.
      const along = speed > 0.3 ? off.dot(travel) / (speed * speed) : 0;
      off.addScaledVector(travel, -along);
      middle.addScaledVector(travel, along).addScaledVector(off, 1 - Math.exp(-6 * seconds));
    } else middle.set(at.x, 0, at.z);
    out.set(at.x, 0, at.z).lerp(middle, Math.min(1, this.share * 1.5));
    this.share *= Math.exp(-3 * seconds);
    return out;
  }
}
