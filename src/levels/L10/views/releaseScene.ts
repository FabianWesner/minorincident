/**
 * "She lets it go with shaking hands, and the monster turns out to be a man." The release of the cure, and Bravo Two waking.
 * She stands at one end of the console, before its red button.
 */
import type { FilmRole } from '../../../render/filmStage';
import type { Cut } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';

type Point = { x: number; z: number };
/** The first picture of the wave through the towns; it begins at 8 s, but he comes first. */
const montageAt = 8,
  montageNext = 12;
/** The light may not stand shorter than this before he wakes. */
const lightUntil = 4.4;
/** Her hand lies over the button when she lets go of everything else; now it goes down. Nothing glows before (`released`). */
const pressed = 0.5;
/** Seconds since the button went down, for whatever is drawn of the cure. */
export const releasedFor = (sinceRelease: number): number => sinceRelease - pressed;
const smooth = (from: number, to: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const toward = (from: Point, to: Point) => Math.atan2(from.z - to.z, to.x - from.x);

const button: Shot = { size: 'detail', frame: [0.06, 1.24, 78, 0.95, 0.22, 27, -0.08, 0.6] };
const eyes: Shot = { size: 'close', frame: [0.02, 1.31, 42, 1.2, 0, 29, -0.1, 0.7] };
const light: Shot = { size: 'wide', frame: [1.5, 1.5, 164, 6.6, -0.55, 46, 1.6, 0.45] };
const fingers: Shot = { size: 'detail', frame: [0.3, 0.76, -58, 0.95, 0.22, 28, -0.08, 0.4] };
const face: Shot = { size: 'close', frame: [0.04, 0.93, 30, 1.2, -0.04, 28, -0.1, 0.45] };
const both: Shot = { size: 'two', frame: [0.43, 0.82, -72, 2.5, 0.08, 30, -0.35, 0.5] };

/** The soldier who was the Mega: when he woke, and free ground where he lay. */
export interface Woken {
  seconds: number;
  at: Point;
}
export class ReleaseScene {
  private readonly stands: Point;
  private readonly press: Point;
  private woken?: Woken;
  private wakes = Infinity;
  cuts: Cut[];
  /** `end`: which end of the console, 1 or -1. `body`: where the Mega lies, if it is near. */
  constructor(
    private readonly console: Point,
    private readonly floor: number,
    end: number,
    private readonly body?: Point,
  ) {
    // The red button as tools/blender/sslib/minigun_cure.py has it.
    this.press = { x: console.x + 0.424, z: console.z + 1.244 * end };
    this.stands = { x: console.x + 0.88, z: console.z + 1.244 * end };
    this.cuts = this.first(montageAt);
  }
  private first(until: number): Cut[] {
    const { press, stands, console, body, floor } = this;
    return [
      { shot: button, seconds: 1.7, a: press, b: stands, floor },
      { shot: eyes, seconds: 1.3, a: stands, b: console, floor },
      { shot: light, seconds: until - 3, a: stands, b: body ?? console, floor },
    ];
  }
  /** He wakes: the rest of the scene is his. */
  wake(woken: Woken): void {
    if (this.woken || woken.seconds > montageAt - 1) return;
    this.woken = woken;
    this.wakes = Math.max(lightUntil, woken.seconds + 0.3);
    const { floor } = this,
      him = woken.at,
      her = this.beside(him),
      rest = montageNext - this.wakes;
    this.cuts = [
      ...this.first(this.wakes),
      { shot: fingers, seconds: 0.25 * rest, a: him, b: her, floor },
      { shot: face, seconds: 0.3 * rest, a: him, b: her, floor },
      { shot: both, seconds: 0.45 * rest, a: him, b: her, floor },
    ];
  }
  /** She comes from the console. */
  private beside(him: Point): Point {
    const dx = this.stands.x - him.x,
      dz = this.stands.z - him.z,
      d = Math.hypot(dx, dz) || 1;
    return { x: him.x + (dx / d) * 0.86, z: him.z + (dz / d) * 0.86 };
  }
  her(t: number, zero: number, him: number): FilmRole {
    const { floor, stands, press } = this,
      kneels = this.wakes + 0.55 * (montageNext - this.wakes);
    if (this.woken && t >= kneels) {
      const { at } = this.woken,
        p = this.beside(at),
        yaw = toward(p, at),
        lays = smooth(kneels + 1, kneels + 1.7, t),
        // Forward and to her right, from where she kneels.
        point = (ahead: number, y: number, right: number) => [
          p.x + ahead * Math.cos(yaw) + right * Math.sin(yaw),
          floor + y,
          p.z - ahead * Math.sin(yaw) + right * Math.cos(yaw),
        ];
      return {
        take: 2,
        at: [p.x, p.z, yaw],
        does: 'kneel',
        since: zero + Math.round(kneels * 60),
        watch: him,
        // Her right hand on his left shoulder.
        grips: lays > 0.02 ? [NaN, NaN, NaN, ...point(0.25 + 0.51 * lays, 0.55 + 0.2 * lays, 0.17 + 0.09 * lays)] : undefined,
        mood: { relief: 0.55, grief: 0.35 },
      };
    }
    // The thumb shakes until the button is down.
    const down = smooth(pressed - 0.14, pressed, t),
      shake = (1 - down) * 0.012,
      // From above, the wrist behind the button's edge, so that the palm comes down on it.
      up = 0.07 * (1 - down) + 0.05 * smooth(1.2, 1.6, t),
      wrist = [press.x + 0.12 + shake * Math.sin(t * 37), floor + 1.27 + up + shake * Math.sin(t * 43), press.z + shake * Math.sin(t * 31)];
    const shut = smooth(1.85, 2.1, t) * (1 - smooth(3.2, 3.5, t));
    return {
      take: 1,
      at: [stands.x, stands.z, Math.PI],
      does: 'stand',
      since: zero,
      watch: t < 1.7 ? [press.x, floor + 1.2, press.z] : [this.console.x, floor + 1.4 + 5 * smooth(3.1, 4.2, t), this.console.z],
      shut,
      grips: t < 3 ? [NaN, NaN, NaN, ...wrist] : undefined,
      mood: { fear: 0.65 * (1 - smooth(1.8, 2.4, t)), grief: 0.35, relief: 0.5 * smooth(2.1, 3.4, t), resolve: 0.4, guard: 0.6 },
    };
  }
  /** Bravo Two. Until he wakes he lies where the Mega fell. */
  him(t: number, zero: number, her: number): FilmRole | undefined {
    if (!this.woken || t < this.wakes) return undefined;
    const { at } = this.woken,
      { floor, wakes } = this,
      rest = montageNext - wakes,
      own = t < wakes + 0.25 * rest,
      yaw = toward(at, this.beside(at)),
      turn = Math.sin((t - wakes) * 2.6);
    const hand = (side: number) => [
      at.x + 0.31 * Math.cos(yaw) + side * (0.1 + 0.02 * turn) * Math.sin(yaw),
      floor + 0.74 + 0.025 * Math.sin((t - wakes) * 3.4 + side),
      at.z - 0.31 * Math.sin(yaw) + side * (0.1 + 0.02 * turn) * Math.cos(yaw),
    ];
    const sinks = smooth(wakes + 0.6 * rest, wakes + 0.75 * rest, t);
    return {
      take: 1,
      at: [at.x, at.z, yaw],
      does: 'kneel',
      since: zero + Math.round((wakes - 1.2) * 60),
      watch: own ? [at.x + 0.31 * Math.cos(yaw), floor + 0.74, at.z - 0.31 * Math.sin(yaw)] : her,
      grips: sinks < 0.5 ? [...hand(-1), ...hand(1)] : undefined,
      mood: { fear: own ? 0.5 : 0.15, grief: own ? 0.3 : 0.75, relief: 0.6 * sinks },
    };
  }
  /** From here on he speaks. */
  get speaks(): number {
    return this.wakes + 0.2;
  }
  /** Until here his own words stand; then those on the radio go on. */
  get spoken(): number {
    return this.wakes + 0.72 * (montageNext - this.wakes);
  }
}
