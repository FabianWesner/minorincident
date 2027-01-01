/**
 * "He keeps his promise, and she gets the burden." Major Hale pushes the courier out of the elephant's way. She kneels beside
 * him; he puts the keys of the armoured car into her hand and dies.
 *
 * The parts of both, in a frame of their own: he lies with his hips at 0/0, his feet towards +x, the elephant is far off at +z.
 */
import type { FilmRole } from '../../../render/filmStage';
import type { Cut } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';

type Vec = readonly [x: number, y: number, z: number];
type Point = { x: number; z: number };
const smooth = (from: number, to: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const between = (a: Vec, b: Vec, k: number): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** When each shot begins, and the end. */
export const farewellAt = { push: 1, down: 2.5, keys: 4.5, face: 6.5, hers: 9, end: 11 } as const;
const takes = 3.6,
  gives = 5,
  closes = 5.5,
  gone = 8.2,
  /** He has sunk to the ground. */
  down = 3.3;
/** Her hand and his meet here, above his chest. */
const meeting: Vec = [-0.3, 0.44, 0.34];
/** Above his belt, where the tusk went in. He keeps his hand on it. */
const side: Vec = [-0.2, 0.243, 0.02];

/** From across the path, the elephant behind him; where a railing or one of the group would stand before the lens, from nearer or from another side. */
const wides: Shot[] = [7.2, 5.4, 4.2].flatMap(range =>
  [158, -158, 140, -140, 120, -120, 95, -95, 70, -70, 45, -45, 25, -25].map(
    (angle): Shot => ({
      size: 'wide',
      frame: [0.3, 1, angle, range, 0.15, Math.round((2 * Math.atan(2 / range) * 180) / Math.PI), -0.15 * range, 0.4],
    }),
  ),
);
const push: Shot = { size: 'two', frame: [0.35, 1.05, 48, 2.7, 0.12, 33, -0.25, 0.5] };
const sinking: Shot = { size: 'two', frame: [0.42, 0.62, -70, 3.15, 0.12, 31, -0.2, 0.55] };
const hands: Shot = { size: 'detail', frame: [0.34, 0.42, -48, 0.95, 0.5, 25, -0.08, 0.6] };
const his: Shot = { size: 'close', frame: [0.02, 0.17, -24, 1.25, 0.62, 25, -0.24, 0.6] };
const hers: Shot = { size: 'close', frame: [0, 0.87, -84, 1.35, -0.22, 26, -0.1, 0.62] };

export class Farewell {
  private readonly cos: number;
  private readonly sin: number;
  private readonly angle: number;
  readonly cuts: Cut[];
  /** `at`: where he lies. `threat`: the elephant. */
  constructor(
    private readonly at: Point,
    private readonly floor: number,
    private readonly threat: Point,
    /** Something or somebody stands between these two. */
    covered: (from: Point, to: Point) => boolean,
  ) {
    const dx = threat.x - at.x,
      dz = threat.z - at.z;
    this.angle = Math.atan2(dx, dz);
    this.cos = Math.cos(this.angle);
    this.sin = Math.sin(this.angle);
    const p = (x: number, z: number) => this.place([x, 0, z]),
      head = p(-0.62, 0),
      feet = p(0.9, 0),
      face = p(-0.35, 0.52),
      him = p(0, 0),
      stands = p(0, -0.9);
    const t = farewellAt;
    const wide =
      wides.find(({ frame: [along, , angle, range] }) => {
        const bearing = (angle * Math.PI) / 180;
        return !covered(p(range * Math.sin(-bearing), along + range * Math.cos(bearing)), him);
      }) ?? wides[0];
    const cut = (shot: Shot, seconds: number, a: Point, b: Point): Cut => ({ shot, seconds, a, b, floor });
    this.cuts = [
      cut(wide, t.push, him, p(0, 1)),
      cut(push, t.down - t.push, him, stands),
      cut(sinking, t.keys - t.down, head, feet),
      cut(hands, t.face - t.keys, head, feet),
      cut(his, t.hers - t.face, head, feet),
      cut(hers, t.end - t.hers, face, p(1, 0.52)),
    ];
  }
  place([x, , z]: Vec): Point {
    return { x: this.at.x + x * this.cos + z * this.sin, z: this.at.z - x * this.sin + z * this.cos };
  }
  private point(v: Vec): number[] {
    const { x, z } = this.place(v);
    return [x, this.floor + v[1], z];
  }
  private spot(x: number, z: number, yaw: number): [number, number, number] {
    const p = this.place([x, 0, z]);
    return [p.x, p.z, this.angle + yaw];
  }
  private readonly free = [NaN, NaN, NaN];

  /** Hale, `t` seconds into the scene; `zero` is the tick at which it began, `her` whom he looks at. */
  hale(t: number, zero: number, her: number): FilmRole {
    if (t < farewellAt.down) {
      const push = smooth(1.35, 1.75, t),
        z = -0.32 - 0.62 * push,
        lift = 1.06 - 0.05 * push,
        // Hardly has he pushed her when one hand goes to his side.
        hurt = between([-0.13, lift, z], [-0.17, 0.74, -0.08], smooth(1.55, 1.85, t));
      return {
        at: this.spot(0, 0, Math.PI / 2),
        does: 'stand',
        since: zero,
        watch: her,
        grips: [...this.point(hurt), ...this.point([0.13, lift - 0.25 * smooth(1.9, 2.3, t), z + 0.3 * smooth(1.9, 2.3, t)])],
        mood: { resolve: 0.7, fear: 0.5, pain: 0.8 * smooth(1.8, 2.2, t), guard: 1 },
      };
    }
    const reach = smooth(takes, takes + 0.5, t),
      falls = smooth(gone, gone + 0.7, t);
    let right = between([-0.05, 0.3, 0.22], [meeting[0] - 0.015, meeting[1] - 0.095, meeting[2] - 0.035], reach);
    right = between(right, [0.02, 0.1, 0.33], falls);
    const held: Vec = [side[0] - 0.05, side[1] + 0.03 - 0.04 * falls, side[2] - 0.03];
    const left = between(
      held,
      [meeting[0] + 0.075, meeting[1] - 0.07, meeting[2] - 0.045],
      smooth(gives, closes, t) * (1 - smooth(6.9, 7.8, t)),
    );
    return {
      take: 1,
      at: this.spot(0, 0, 0),
      does: 'lie',
      since: zero,
      seat: this.point([0, 0, 0]),
      grips: [...this.point(left), ...this.point(right)],
      // At the end his eyes look through her.
      watch: t < gone - 0.35 ? her : this.point([-0.4, 5, 3.5]),
      mood: { pain: 0.55 * (1 - smooth(6, 7, t)), relief: 0.25 + 0.4 * smooth(6.6, 7.4, t) * (1 - falls), guard: 1 - falls },
    };
  }
  /** The courier. */
  her(t: number, zero: number, hale: number): FilmRole {
    if (t < farewellAt.down) {
      const back = smooth(1.45, 2.2, t);
      return {
        at: this.spot(0, -0.72 - 0.85 * back, -Math.PI / 2),
        does: 'stand',
        since: zero,
        watch: hale,
        grips: t < 1.45 ? undefined : [...this.point([0.3, 0.9, -0.8 - 0.75 * back]), ...this.point([-0.3, 0.85, -0.8 - 0.75 * back])],
        mood: { fear: 0.9, guard: 1 },
      };
    }
    // Her hands do not know where to go until he takes one.
    const search = Math.sin((t - 3) * 7),
      reach = smooth(takes, takes + 0.45, t),
      tremble = 0.006 * Math.sin(t * 31);
    // Until he lies she holds him.
    const sinks = smooth(farewellAt.down, down, t),
      holds = (from: Vec, to: Vec) => between(from, to, sinks);
    let right = between(
      [-0.12 + 0.05 * search, 0.44 + 0.05 * Math.sin(t * 9), 0.36],
      [meeting[0] + 0.03, meeting[1] - 0.03 + tremble, meeting[2] + 0.1],
      reach,
    );
    let left = between(
      [-0.5 - 0.05 * search, 0.46 - 0.04 * Math.sin(t * 8), 0.38],
      [meeting[0] - 0.1, meeting[1] - 0.06, meeting[2] + 0.09],
      smooth(takes + 0.5, takes + 1.1, t),
    );
    const lets = smooth(down, takes, t);
    right = between(holds([-0.1, 0.62, 0.2], [-0.26, 0.34, 0.24]), right, lets);
    left = between(holds([-0.32, 0.72, 0.08], [-0.56, 0.36, 0.2]), left, lets);
    const turns = t > 10.1;
    return {
      take: 1,
      at: this.spot(-0.35, 0.78, Math.PI / 2),
      does: 'kneel',
      since: zero + Math.round((farewellAt.down - 1.2) * 60),
      // He is gone: she sees nothing for a moment, then the elephant.
      watch: turns ? [this.threat.x, this.floor + 2, this.threat.z] : t < 8.9 ? hale : this.point([-0.45, 0.55, -1.1]),
      grips: [...this.point(left), ...this.point(right)],
      mood: {
        grief: 0.55 + 0.4 * smooth(6.6, 8.8, t) - 0.5 * smooth(9.9, 10.5, t),
        fear: 0.35 * (1 - smooth(4, 6, t)),
        resolve: 0.75 * smooth(9.9, 10.5, t),
        guard: 1,
      },
    };
  }
  /** The dark place on his jacket under his hand, from the moment he lies. */
  wound(t: number): { at: number[]; yaw: number } | undefined {
    return t < down || t > farewellAt.hers ? undefined : { at: this.point(side), yaw: this.angle };
  }
  /** Somebody of the group, standing at this place: when the Major falls they turn to him one after the other. */
  witness(t: number, zero: number, hale: number, at: Point & { yaw: number }, n: number): FilmRole {
    const begins = farewellAt.down - 1 + 0.12 * n,
      turned = t > begins + 0.25,
      toHim = Math.atan2(at.z - this.at.z, this.at.x - at.x) - at.yaw;
    return {
      at: [at.x, at.z, at.yaw + Math.atan2(Math.sin(toHim), Math.cos(toHim)) * smooth(begins, begins + 0.8, t)],
      does: 'stand',
      since: zero,
      watch: turned ? hale : undefined,
      mood: { fear: 0.4, grief: 0.45 * smooth(begins, begins + 0.5, t) + 0.35 * smooth(farewellAt.keys, farewellAt.hers, t), guard: 1 },
    };
  }
  /** Where the ring of the keys is and how far it swings; nothing while he still has them in his pocket. */
  keys(t: number): { at: number[]; swing: number } | undefined {
    if (t < takes || t > farewellAt.hers) return undefined;
    const from = between([-0.05, 0.3, 0.22], [meeting[0], meeting[1] + 0.09, meeting[2] - 0.02], smooth(takes, takes + 0.5, t));
    const at = between(from, [meeting[0] + 0.05, meeting[1] - 0.03, meeting[2] - 0.075], smooth(gives - 0.2, closes, t));
    return { at: this.point(at), swing: 0.35 * Math.sin(t * 9) * Math.exp(-(t - takes) * 0.9) };
  }
}
export { meeting };
