import type { Figure } from './figure';
import { clamp, cross, ease, mix, qaxis, qbasis, qmul, qrel, qrot, qslerp, unit } from './math';
import { Solved } from './pose';
import { B } from './skeleton';

/** A supported carry between blows. Slide the shaft through the right
 * fist, keeping the other palm at its original station near the butt. */
export class Shaft {
  private weight = 0;
  private trial?: Solved;

  step(f: Figure, dt: number) {
    const { actor, weapon, s, drawn, gait, skin, inHand } = f;
    if (!weapon || !actor.inBoth) {
      this.weight = 0;
      return false;
    }
    if (actor.name && !actor.tool.stick) {
      this.weight = Math.max(0, this.weight - dt / 0.16);
      if (this.weight < 1e-6) return false;
    } else if (!actor.name || actor.home === 1) this.weight = Math.min(1, this.weight + dt / 0.32);
    else if (actor.toHit > dt) this.weight *= (actor.toHit - dt) / actor.toHit;
    else this.weight = 0;
    if (this.weight < 1e-6) return false;

    const t = this.trial ??= new Solved(s), { Q, at } = t;
    t.sticks[0] = t.sticks[1] = true;
    const turn = (b: number) => drawn.subarray(4 * b, 4 * b + 4);
    for (let c = 0; c < 4; c++) Q[2][c] = turn(2)[c];
    const joint = (name: string) => skin.place[s.joints.indexOf(name)];
    for (const i of [0, 1]) {
      const p = joint(i ? 'armR' : 'armL');
      for (let c = 0; c < 3; c++) at[B.arm[i]][c] = p[c];
    }
    const scale = weapon.scale * f.sheet.tool;
    const amount = ease(0, 1, this.weight) * ease(0, 0.48, this.weight);
    // A thick handle lies on both palms, and the fingers close as far as it lets them: their tips would end inside it.
    const round = (weapon.round ?? 0) * scale * 1.456 / s.height, off = Math.max(0, round - 0.01) * (s.height / 1.456) * amount;
    const spread = (weapon.slide ?? 0) * scale, gap = spread - weapon.second! * scale;
    // Follow the trunk as it turns away from the hips.
    const facing = qrot([], Q[2], [0, 0, 1]);
    const yaw = qaxis([], 0, 1, 0, Math.atan2(facing[0], facing[2])), run = gait.run, beat = gait.rightSwing;
    const world = (v: number[]) => qrot([], yaw, v) as number[];
    // Tip the end above the right hand. Both wrists still solve on the
    // same shaft. The normal wind-up takes over as the grip releases.
    const tuck = ease(0, 1, gait.tuck);
    const shaft = unit(world([-1 + 0.86 * tuck, 0.18 + 0.04 * beat + 0.8 * tuck, 0.13]));
    const across = unit(cross([], world([0, 0.46, -0.89]), shaft));
    const grip = qbasis([], across, cross([], shaft, across), shaft);
    // A broad belly leaves less reach. Bend the elbows above the belt.
    const reach = s.upper + s.fore;
    const broad = ease(0.42, 0.64, s.radius[0] / reach);
    // Slip down before the swing takes the shaft away from the free hand.
    const slide = spread * ease(0.67, 1, this.weight);
    // The reversed shovel hangs blade down. Lift its edge clear of the ground.
    const lift = weapon.reversed ? 0.3 : 0.125;
    const offset = world([-gap * 0.5 - 0.065 * tuck, lift * tuck - reach * (0.54 - 0.18 * broad - 0.11 * run) + 0.012 * beat,
      0.265 + 0.045 * ease(0.145, 0.185, s.radius[1]) + 0.031 * broad + 0.04 * gap]);
    const right = offset.map((x, c) => x + (at[4][c] + at[7][c]) / 2);
    const palm = (i: number, out: number[]) => {
      const h = B.hand[i];
      qrot(out, Q[h], s.grip[i]);
      for (let c = 0; c < 3; c++) out[c] += at[h][c];
      return out;
    };

    for (const i of [1, 0]) {
      const a = B.arm[i], h = a + 2;
      const goal = i ? right : palm(1, []);
      if (!i) {
        const back = qrot([], Q[9], [2 * off, 0, weapon.second! * scale - slide]);
        for (let c = 0; c < 3; c++) goal[c] += back[c];
      }
      const pad = qrot([], grip, s.grip[i]);
      t.reach(a, goal.map((x, c) => x - pad[c]), s.upper, s.fore, world([i ? -0.55 : 0.55, -1, -0.3]), true, 1);
      for (let c = 0; c < 4; c++) Q[h][c] = grip[c];
      t.bend(a, goal, o => palm(i, o));
      // Blend back into the original wind-up joint by joint.
      for (let b = h; b >= a; b--) {
        const parent = b === a ? 2 : b - 1;
        const old = qrel([], turn(parent), turn(b));
        qslerp(Q[b], old, qrel([], Q[parent], Q[b]), amount);
      }
      for (let b = a; b <= h; b++) {
        qmul(Q[b], Q[b === a ? 2 : b - 1], Q[b]);
        if (b > a) t.put(b);
      }
      if (!i) t.bend(a, goal, o => palm(i, o));
      for (let b = a; b <= h; b++) drawn.set(Q[b], b * 4);
    }
    inHand.at[0] += off;
    inHand.at[2] -= slide;
    f.fingers[0] = f.fingers[1] = mix(0.85, clamp(0.85 - 17 * (round - 0.026), 0.4, 0.85), amount);
    return true;
  }
}
