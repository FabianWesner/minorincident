import { Vector4, type Texture, type Vector3 } from 'three/webgpu';
import { attribute, color, mix, positionGeometry, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import type { SurvivorState, SurvivorVariant } from '../../data/survivor';
import { weaponKeyMap } from '../../data/weaponSlots';
import type { Materials } from '../Materials';

// Lid opening, asymmetry, outer brow rise and brow lift. Mouth half width,
// half gap, corner rise and exposed teeth, in bind millimetres.
const features = {
  steady: [0.94, 0, 5, 0, 30, 2, -3, 0],
  aim: [0.68, 0.1, 13, -6, 31, 2, -6, 0],
  squint: [0.35, 0.34, 15, -7, 29, 3, -8, 0],
  brace: [0.44, 0, 16, -7, 41, 10, -9, 1],
  wince: [0.08, 0.08, 9, -9, 35, 8, -14, 0.72],
  effort: [0.76, 0, 17, -4, 33, 22, -6, 0.34],
  hurt: [0, 0, -13, -7, 37, 13, -15, 0.48],
  strained: [0.57, 0.05, -10, -4, 26, 8, -7, 0.24],
  afraid: [1.16, 0, -12, 9, 21, 17, -4, 0],
  relief: [0.84, 0, -3, 4, 39, 9, 17, 0.42],
  ride: [0.83, 0, 9, -3, 23, 3, 0, 0],
  down: [0.19, 0.17, -8, -5, 30, 6, -12, 0],
  dead: [0, 0, -7, -4, 27, 3, -9, 0],
  talk: [0.99, 0, -2, 5, 27, 9, 3, 0.24],
};
export type Expression = keyof typeof features;
/** How much a weapon action's authored face overrides the emotion blend. */
const actionWeight: Partial<Record<Expression, number>> = { aim: 0.45, squint: 0.6, brace: 0.6, wince: 0.7, effort: 0.5 };

export function expression(
  pose: SurvivorState,
  tick: number,
  hp: number,
  riding: boolean,
  aiming: boolean,
  danger: boolean,
  talking: boolean,
  relieved: boolean,
): Expression {
  const { animation, attack } = pose;
  if (hp <= 0 || pose.diedAt != null || animation === 'die') return 'dead';
  if (
    (pose.knockdown && tick < pose.knockdown.until) ||
    pose.scriptedClip === 'crawl' ||
    animation === 'knockdown' ||
    animation === 'get-up'
  )
    return 'down';
  if (animation === 'hurt') return 'hurt';
  if ((attack && tick < attack.endsAt) || animation === 'shoot' || animation === 'swing' || animation === 'kick') {
    const key = attack && weaponKeyMap[attack.actionId];
    if (key === 5) return 'wince';
    if (key === 3 || key === 4 || key === 8) return 'brace';
    return key === 1 || animation === 'swing' || animation === 'kick' ? 'effort' : 'squint';
  }
  if (aiming) return 'aim';
  if (talking) return 'talk';
  if (danger) return 'afraid';
  if (hp <= 0.3) return 'strained';
  if (relieved || animation === 'hand-over') return 'relief';
  return riding ? 'ride' : 'steady';
}

/** The walking and seated copies share one set of uniforms per renderer. */
export class CourierFace {
  readonly eyes = uniform(new Vector4(...features.steady.slice(0, 4)));
  readonly lips = uniform(new Vector4(...features.steady.slice(4)));
  readonly gaze = uniform(new Vector4(0, 0, 1, 0));
  private readonly goal = new Vector4();
  private readonly blended: number[] = new Array<number>(8).fill(0);
  private last = -Infinity;

  /** Use the residual after posing the neck so the pupils lead the turn and settle as it catches up. */
  track(
    time: number,
    state: Expression,
    actor: import('./CharacterView').CharacterView,
    facing: number,
    target: Vector3 | null,
    blink = 0,
    channels?: readonly number[],
  ) {
    if (!target || state === 'dead' || state === 'down') return this.sample(time, state, 0, 0, blink, channels);
    const dx = target.x - actor.position.x,
      dz = target.z - actor.position.z;
    const yaw = Math.atan2(-dz, dx);
    const angle = yaw - facing;
    if (Math.cos(angle) <= 0) return this.sample(time, state, 0, 0, blink, channels);
    const residual = yaw - (actor.headYaw() ?? facing);
    const horizontal = Math.max(-1, Math.min(1, Math.sin(residual) * 2.6 + Math.sin(angle) * 0.46));
    const vertical = Math.max(-1, Math.min(0, ((target.y - actor.position.y - 1.22) / Math.max(0.5, Math.hypot(dx, dz))) * 2));
    this.sample(time, state, horizontal, vertical, blink, channels);
  }
  /** `channels` is the figure's blended emotion (emotion/faces.ts). Weapon
   * actions keep their authored read on top of it; without channels the
   * named preset alone is the target. */
  sample(time: number, state: Expression, horizontal: number, vertical: number, blink = 0, channels?: readonly number[]) {
    const dt = time >= this.last ? time - this.last : Infinity;
    this.last = time;
    const preset = features[state];
    let target: readonly number[] = preset;
    if (channels && state !== 'dead') {
      const action = actionWeight[state] ?? 0;
      for (let i = 0; i < 8; i++) this.blended[i] = channels[i] + (preset[i] - channels[i]) * action;
      target = this.blended;
    }
    const blend = 1 - Math.exp(-15 * dt);
    const eyes = this.eyes.value,
      lips = this.lips.value,
      gaze = this.gaze.value;
    eyes.lerp(this.goal.fromArray(target), blend);
    lips.lerp(this.goal.fromArray(target, 4), blend);
    // Even the first frozen game-over frame must lose any smile.
    if (state === 'dead') {
      lips.z = Math.min(-2, lips.z);
      lips.w = 0;
      gaze.w = 0;
      eyes.x = eyes.y = 0;
    }
    const beat = Math.floor(time * 2.7);
    const track = 1 - Math.exp(-26 * dt);
    gaze.x += (horizontal * 13 + 1.6 * Math.sin(beat * 17) - gaze.x) * track;
    gaze.y += (vertical * 7 + Math.sin(beat * 31) - gaze.y) * track;
    gaze.z = 1 - blink;
    gaze.w += ((state === 'talk' ? 1 : 0) - gaze.w) * blend;
    this.speech.value = gaze.w * (6 * Math.sin(time * 32) + 2 * Math.sin(time * 19));
  }
  private readonly speech = uniform(0);

  // The scanned faces have different jaw and eye lines. Project on the original
  // skin before deformation, excluding the armour islands on the same draw.
  surface(map: Texture, variant: SurvivorVariant) {
    const female = variant === 'female';
    const p = varying(positionGeometry.mul(1000));
    const x = p.z.negate(),
      u = x.abs(),
      y = p.y.sub(female ? 1232 : 1222);
    const eyeX = u.sub(female ? 61 : 64);
    const ink = color('#321c24');
    let skin = mix(color('#ee9674'), color(female ? '#ffd2a1' : '#ffc8a2'), y.smoothstep(-113, 21));
    // His face front looks away from the key light: lift it towards the lit cheeks.
    const front = p.x.smoothstep(60, 118);
    const lift = mix(vec3(1), vec3(1.4, 1.27, 1.29), front).mul(y.smoothstep(-40, 60).mul(front).mul(0.3).add(1));
    if (!female) {
      skin = skin.mul(lift);
      // Blush and a few freckles on his cheeks.
      const cheek = vec2(u.sub(80).div(34), y.add(48).div(21)).length();
      skin = mix(skin, color('#ee7a5e'), cheek.smoothstep(0.1, 1).oneMinus().mul(0.42));
      const cell = vec2(u.add(y.mul(0.35)), y).div(11);
      const speck = cell
        .fract()
        .sub(0.5)
        .add(cell.floor().dot(vec2(2.7, 4.3)).sin().mul(0.24))
        .length();
      const spots = speck
        .smoothstep(0.1, 0.17)
        .oneMinus()
        .mul(vec2(u.sub(66).div(44), y.add(43).div(15)).length().smoothstep(0.75, 1).oneMinus());
      skin = mix(skin, color('#c4683f'), spots.mul(0.6));
    }
    const socket = vec2(eyeX.div(53), y.sub(11).div(69)).length();
    const jaw = vec2(u.div(56), y.add(67).div(40)).length();
    const paint = texture(map).rgb;
    // The painted forehead between the brows takes the same lift; the hair over it is far darker.
    const bare = paint.r.smoothstep(0.55, 0.8).mul(y.smoothstep(-110, -90)).mul(attribute('_role', 'float').equal(0).select(1, 0));
    const base = female ? paint : paint.mul(mix(vec3(1), lift, bare));

    const mask = socket
      .min(jaw)
      .min(vec2(u.div(44), y.add(20).div(49)).length())
      .smoothstep(0.84, 1.08)
      .oneMinus()
      .mul(p.x.smoothstep(46, 85))
      .mul(attribute('_role', 'float').equal(0).select(1, 0));
    const open = this.eyes.x.add(this.eyes.y.mul(x.sign())).mul(this.gaze.z).max(0);
    const height = open.mul(35).add(3);
    const lid = y.sub(open.oneMinus().mul(eyeX.pow2().mul(0.004).sub(7)));
    const outline = vec2(eyeX.div(37), lid.div(height)).length();
    const iris = vec2(x.sign().mul(eyeX.add(5)).sub(this.gaze.x), y.sub(this.gaze.y).sub(3));
    const radius = iris.div(vec2(24, 31)).length();
    const brown = female
      ? mix(color('#361b20'), color('#9a4c26'), iris.y.negate().smoothstep(0, 27))
      : mix(color('#5a2a18'), color('#ee8c30'), iris.y.negate().smoothstep(-8, 25));
    const pupil = mix(color('#190f1c'), brown, radius.smoothstep(0.57, 0.65));
    const shine = iris
      .sub(vec2(-6, 12))
      .length()
      .smoothstep(6, 8)
      .oneMinus()
      .max(iris.sub(vec2(8, -11)).length().smoothstep(2, 4).oneMinus());
    const globe = mix(
      mix(pupil, color('#fff7e6').mul(female ? 1 : 2.4), radius.smoothstep(0.9, 1)),
      color('#ffffff').mul(female ? 1 : 4),
      shine,
    );
    const edge = outline.oneMinus().mul(height.min(36));
    const eye = mix(ink, globe, edge.sub(lid.smoothstep(0, 20).mul(2)).smoothstep(3, 5).mul(open.smoothstep(0.08, 0.25)));
    const browY = this.eyes.w
      .add(52)
      .add(this.eyes.z.mul(eyeX.div(33)))
      .sub(eyeX.pow2().mul(0.007));
    const brow = vec2(eyeX.div(36), y.sub(browY).div(7)).length();
    const face = mix(mix(skin, eye, edge.smoothstep(-1, 1)), ink, brow.smoothstep(0.8, 1.1).oneMinus());
    const gap = this.lips.y.add(this.speech).max(1);
    const side = u.div(this.lips.x);
    const lip = y.add(female ? 66 : 73).sub(this.lips.z.mul(side.min(1).pow2()));
    const inside = vec2(side, lip.div(gap.add(2)))
      .length()
      .oneMinus()
      .mul(gap.add(2));
    const teeth = lip.div(gap).add(this.lips.w.mul(2)).smoothstep(0.88, 1.04).mul(this.lips.w.smoothstep(0, 0.2));
    const mouth = mix(
      mix(color('#4b1824'), color('#dc625c'), lip.negate().smoothstep(7, 17)),
      color('#fff4dd'),
      teeth.mul(inside.smoothstep(2, 4)),
    );
    return mix(base, mix(face, mouth, inside.smoothstep(-1, 1)), mask);
  }
}
const faces = new WeakMap<Materials, CourierFace>();
export function courierFace(materials: Materials) {
  let face = faces.get(materials);
  if (!face) faces.set(materials, (face = new CourierFace()));
  return face;
}
