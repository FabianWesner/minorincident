// Where somebody at rest is: on the seat or at the mark of a scene instead of where the game's capsule waits. On the page and in the worker.
import { wrap } from '../../core/math';
import type { Figure } from '../../core/figure';
import type { Rest } from '../../core/repose';
import { B } from '../../core/skeleton';

type Place = { x: number; z: number; yaw: number };
/** Metres a second to the seat, and how much faster than the game back to it. */
const slow = 0.9, back = 0.15, chased = 1.8;
/** Seconds somebody who has got up stands before the seat when the game stays where it is. */
const patient = 2.5;
export class Settle {
  private of?: Figure;
  private at?: Place;
  private readonly rest = {} as Rest;
  /** `t`: where the game has it. Gives where it is. `put` makes the figure anew at a place, for whoever is first seen there. */
  step(f: Figure, t: Place, rest: Rest | undefined, dt: number, put: (x: number, z: number, yaw: number) => Figure): Place {
    const { place, seat } = rest ?? {}, fresh = f !== this.of, up = f.mode === 'up';
    if (!up) { this.at = undefined; this.of = f; f.calm(undefined); return t; }
    let to: Place = place ? { x: place[0], z: place[1], yaw: place[2] } : t;
    if (seat) {
      // Where the feet stand while the hips are on the seat: shins upright; on a low one farther ahead, no knee bent more than some eighty degrees.
      const { s } = f, knee = s.shin + s.ankle, hip = seat[1] + s.radius[B.leg[0]] - s.hipDrop - f.world.land(to.x + Math.cos(to.yaw) * 0.35, to.z - Math.sin(to.yaw) * 0.35), far = Math.sqrt(Math.max(0.2 * s.thigh ** 2, s.thigh ** 2 - (hip - knee) ** 2, s.thigh ** 2 + s.shin ** 2 - 0.35 * s.thigh * s.shin - (hip - s.ankle) ** 2)) + 0.02;
      to = { x: to.x + Math.cos(to.yaw) * far, z: to.z - Math.sin(to.yaw) * far, yaw: to.yaw };
    }
    if (fresh) {
      this.at = place ? { ...to } : undefined;
      if (place && Math.hypot(to.x - f.intent.x, to.z - f.intent.z) > 0.02) f = put(to.x, to.z, to.yaw);
      this.of = f;
      f.calm(rest);
      f.repose?.now();
      return this.at ?? t;
    }
    const sits = f.repose?.sits ?? 0;
    if (!this.at && !place) return f.calm(rest), t;
    const p = (this.at ??= { ...t });
    // Up first, then away.
    if (seat || sits < 0.03) {
      const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), game = Math.hypot(t.x - this.was.x, t.z - this.was.z) / dt;
      // Up from a seat it stands before it until the game goes on, and joins it on the way: two steps there, a stop and a new start would be a shuffle.
      this.waits = place || !rest || this.fast > 0 || game > 0.3 || d > 0.9 ? 0 : this.waits + dt;
      // Sets off and stops as somebody walks.
      const wish = this.waits && this.waits < patient ? 0 : Math.min(place ? Math.max(slow, game, 1.2 * d) : game + (rest ? back + 0.15 * d : chased + 0.8 * d), game + 0.15 + 4.5 * d);
      this.fast = Math.min(wish, this.fast + (rest ? 3 : 14) * dt);
      const most = this.fast * dt, k = d > most ? most / d : 1;
      p.x += dx * k; p.z += dz * k;
      const turn = wrap(to.yaw - p.yaw);
      p.yaw = wrap(p.yaw + Math.max(-5 * dt, Math.min(5 * dt, turn)));
      this.there = d < 0.05 && Math.abs(turn) < 0.25;
    } else this.fast = 0;
    this.was.x = t.x; this.was.z = t.z;
    if (!place && this.there && sits < 0.03 && Math.hypot(t.x - p.x, t.z - p.z) < 0.004 && Math.abs(wrap(t.yaw - p.yaw)) < 0.02) this.at = undefined;
    if (rest && seat && !this.there && sits < 0.03) f.calm(Object.assign(this.rest, rest, { seat: undefined }));
    else f.calm(rest);
    return p;
  }
  private waits = 0;
  private there = false;
  private fast = 0;
  private readonly was = { x: 0, z: 0 };
}
