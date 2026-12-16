import { Matrix4, type BufferGeometry, type Mesh, type Node } from 'three/webgpu';
import { sin, mix, positionGeometry, uniform, varying, vec3, vec4 } from 'three/tsl';
import { appearanceSample } from '../../data/crowdAppearance';
import landmarks from './faceBands.json' with { type: 'json' };

const bands: Record<string, number[]> = landmarks;
const frames = new WeakMap<BufferGeometry, Matrix4>();
const absent = new Matrix4().makeScale(0, 0, 0);

/** Fade eye tracking from 60° to the edge of the forward hemisphere.
 * A target directly behind the actor has no preferred side. */
export function eyeGlance(angle: number) {
  const forward = Math.max(0, Math.min(1, 2 * Math.cos(angle)));
  return -Math.sin(angle) * forward * forward * (3 - 2 * forward);
}

export function faceElevation(id: string) {
  return bands[id]?.[1] ?? 0;
}

/** Invert surface_transfer's rigid skull fit. Evaluate the expressions.py
 * landmarks in bind space, continuously across UV islands and mip levels. */
export function bindFace(geometry: BufferGeometry, id: string, inverseHead: Matrix4) {
  if (!bands[id]) return;
  const [size, angle, chin, height] = bands[id];
  const frame = new Matrix4().makeRotationZ(-angle).multiply(inverseHead);
  frame.premultiply(new Matrix4().makeScale(1 / size, 1 / (size * height), 1 / (size * 0.075)));
  frame.elements[13] -= chin / height;
  frames.set(geometry, frame);
}

// Portrait choices use 0..287. Above bit eight carry eyelid closure,
// horizontal glance and mouth aperture, each quantised to sixteen steps.
export function expressionCode(id: number, seconds: number, direction: number, running: boolean, scared: boolean, hit: boolean) {
  const seed = appearanceSample(id, 4);
  const t = seconds + (seed % 197) * 0.017;
  const cycle = Math.floor(t / 8);
  const second = 2 + (appearanceSample(id + cycle, 5) % 400) / 100;
  const blinkTime = t % 8 >= second ? t % 8 - second : t % 8;
  const blink = Math.round(15 * Math.max(0, 1 - Math.abs(blinkTime - 0.085) / 0.085));
  const glance = Math.max(-1, Math.min(1, direction + 0.25 * Math.sin(t * 3.1)));
  const dart = Math.round(7 * glance * Math.min(1, Math.max(0, Math.sin(t * 4.3) * 5)));
  const breath = Math.sin(t * (running ? 10 : 3.7));
  const open = hit ? 15 : Math.round((scared ? 8 : running ? 6 : 1) + (scared || running ? 4 : 1) * breath);
  return 512 * (blink + 16 * (8 + dart) + 256 * open);
}

function coordinates() {
  const frame = uniform(absent).onObjectUpdate(({ object }) => frames.get((object as Mesh).geometry) ?? absent);
  return varying(frame.mul(vec4(positionGeometry, 1)).xyz);
}

export function animateFace(rgb: Node<'vec3'>, packed: Node<'float'>, skin: Node<'vec3'>) {
  const pos = coordinates();
  const code = packed.div(512).floor();
  const blink = code.mod(16).div(15);
  const glance = code.div(16).floor().mod(16).sub(8).mul(0.012);
  const open = code.div(256).floor().div(15);
  const u = pos.z.abs(), h = pos.y;
  const eye = u.sub(0.47).div(0.27).pow2().add(h.sub(0.59).div(0.2).pow2());
  const lid = h.sub(0.58).add(u.sub(0.47).pow2().mul(0.42)).abs();
  const ink = vec3(0.031, 0.012, 0.009);
  const shutter = mix(ink, skin, lid.smoothstep(0.015, 0.045));
  const iris = pos.z.sub(glance).abs().sub(0.43).div(0.135).pow2().add(h.sub(0.60).div(0.143).pow2());
  const moved = mix(ink, vec3(1, 0.97, 0.88), iris.smoothstep(0.78, 1.15));
  const gaze = mix(rgb, moved, glance.abs().mul(9).mul(eye.smoothstep(0.52, 0.89).oneMinus()));
  const eyes = mix(gaze, shutter, blink.mul(eye.smoothstep(0.86, 1.31).oneMinus()));
  const arc = h.sub(0.82).sub(open.mul(0.07)).add(u.sub(0.47).pow2().mul(0.6));
  const brow = arc.abs().smoothstep(0.015, 0.045).oneMinus().mul(u.sub(0.47).abs().smoothstep(0.19, 0.26).oneMinus());
  const raised = mix(eyes, ink, brow.mul(open));
  const lips = u.div(open.mul(0.12).add(0.16)).pow2().add(h.sub(0.21).div(open.mul(0.18).add(0.021)).pow2());
  const mouth = mix(raised, vec3(0.065, 0.004, 0.008), lips.smoothstep(0.75, 1.16).oneMinus().mul(open.mul(2).min(1)));
  return code.greaterThan(0).and(pos.x.greaterThan(0.048)).select(mouth, rgb);
}

export function snarl(rgb: Node<'vec3'>, seed: Node<'float'>, active: Node<'float'>, clock: Node<'float'>) {
  const pos = coordinates();
  const beat = sin(clock.mul(8).add(seed)).mul(0.5).add(0.5);
  const lip = pos.y.sub(0.1).abs().add(pos.z.pow2().mul(0.48));
  const jaw = lip.smoothstep(0.02, 0.11).oneMinus().mul(beat).mul(active).mul(rgb.g.smoothstep(0.06, 0.32).oneMinus());
  return pos.x.greaterThan(0.05).select(mix(rgb, vec3(0.11, 0.004, 0.008), jaw), rgb);
}
