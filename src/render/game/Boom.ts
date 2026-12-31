import { Vector3 } from 'three';
import { lookDirection } from './heroPose';

/** Radians: the ways round her side to try, and how far down the lens may look from above a fence. */
const swings = [0, 0.3, -0.3, 0.6, -0.6, 0.85, -0.85, 1.05, -1.05, 1.2, -1.2];
export const steepest = 0.61;
/** Metres: nearer than `least` her body hides the street or itself; from `enough` on it is a view from behind. */
const least = 1.35;
const enough = 2.35;
const back = new Vector3();
const up = new Vector3(0, 1, 0);
/** Radians from the middle of the picture. */
const widest = 0.45;
/** How far along `way` from her shoulder the lens is `least` from her head too: round the other side the way there passes her. */
export function clearOf(head: Vector3, shoulder: Vector3, way: Vector3): number {
  const off = back.copy(shoulder).sub(head),
    along = off.dot(way);
  return Math.max(least, Math.sqrt(Math.max(0, least * least + along * along - off.lengthSq())) - along);
}
/** Seconds between two looks around for a better place. */
const pause = 0.05;

/** Turns the look to the side until she, at `her` from the lens, is well inside the picture. */
export function keepInPicture(look: Vector3, her: Vector3): Vector3 {
  const off = Math.atan2(look.x * her.z - look.z * her.x, look.x * her.x + look.z * her.z),
    over = Math.abs(off) - widest;
  return over > 0 ? look.applyAxisAngle(up, -Math.sign(off) * over) : look;
}

/** Where the camera from behind stands when a wall or a fence is at her back: straight behind her, higher, or round her freer side. */
export class Boom {
  /** Radians round her side (to her right) and down, as shown now. */
  swing = 0;
  pitch = 0;
  /** A room: its ceiling is not known, so the lens never rises above a fence there. */
  roof = false;
  /** 0..1: the lens looks over a group from higher and further back, and looks nearer, so that she stays in the picture. */
  above = 0;
  private to = [0, 0];
  private wait = 0;
  private hurry = false;
  private roomy = enough;

  reset(): void {
    this.swing = this.wait = 0;
    this.to = [0, 0];
  }

  /** The way from her shoulder to the lens. `free`: metres without anything in between; `fresh`: the picture starts here. */
  direction(heading: number, pitch: number, length: number, seconds: number, fresh: boolean, free: (way: Vector3) => number, out: Vector3): Vector3 {
    this.wait -= seconds;
    // Leave room for another stride towards a fence before bars cross the lens.
    this.roomy = Math.min(enough, length) + (this.roof ? 0 : 0.75);
    if (this.wait <= 0 || fresh) {
      this.wait = pause;
      this.to = this.choose(heading, pitch, free);
    }
    const raised = Math.min(steepest, Math.max(pitch, this.to[1]));
    // Out of a wall that comes at her back it goes quicker than back again.
    const tight = this.wait === pause && free(this.way(heading, this.swing, this.pitch, back)) < this.roomy * 0.8;
    this.hurry = this.wait === pause ? tight : this.hurry;
    const ease = fresh ? 1 : 1 - Math.exp(-(this.hurry ? 14 : 4) * seconds);
    this.swing += (this.to[0] - this.swing) * ease;
    this.pitch = fresh || !this.to[1] && Math.abs(raised - this.pitch) < 0.02 ? raised : this.pitch + (raised - this.pitch) * ease;
    return this.way(heading, this.swing, this.pitch, out);
  }

  /** What the lens looks at: the street ahead of her, nearer the further round it stands, so that she stays in the picture. */
  ahead(): number {
    return (4 - 2 * Math.abs(this.swing)) * (1 - 0.35 * this.above);
  }

  private way(heading: number, swing: number, pitch: number, out: Vector3): Vector3 {
    return lookDirection(heading - swing, pitch, out).negate();
  }

  private choose(heading: number, pitch: number, free: (way: Vector3) => number): number[] {
    const level = Math.min(steepest, pitch);
    let best = [0, 0],
      cheapest = Infinity;
    for (const swing of swings)
      for (const raise of [0, 0.36, steepest]) {
        if (raise && (this.roof || raise <= level)) continue;
        const kept = swing === this.to[0] && raise === this.to[1];
        const price = 0.55 * Math.abs(swing) + (raise ? 0.12 + 0.3 * raise : 0) - (kept ? 0.14 : 0);
        if (price >= cheapest) continue;
        const room = free(this.way(heading, swing, raise || level, back));
        const cost = price + 3 * Math.max(0, 1 - room / this.roomy);
        if (cost < cheapest) {
          cheapest = cost;
          best = [swing, raise];
        }
      }
    return best;
  }
}

/** In a group the raised boom looks past her shoes. Bias the neutral
 * framing down, leaving pitch input free when looking up or over a wall. */
export function frameFeet(look: Vector3, feet: Vector3, pitch: number, fov: number): void {
  if (pitch <= 0) return;
  const horizontal = Math.hypot(look.x, look.z);
  const ahead = (feet.x * look.x + feet.z * look.z) / horizontal;
  if (ahead <= 0) return;
  const down = Math.atan2(-look.y, horizontal);
  const edge = Math.atan(0.72 * Math.tan(fov * Math.PI / 360));
  const over = Math.atan2(-feet.y, ahead) - down - edge;
  if (over <= 0) return;
  const angle = down + Math.min(0.115, over * 0.65) * Math.min(1, pitch / 0.1);
  const scale = Math.cos(angle) / horizontal;
  look.set(look.x * scale, -Math.sin(angle), look.z * scale);
}
