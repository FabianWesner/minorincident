import { Matrix4, type BufferGeometry, type Mesh, type Node } from 'three/webgpu';
import { sin, mix, positionGeometry, uniform, varying, vec3, vec4 } from 'three/tsl';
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
// The remaining three exact float32 bits encode expression and brow lift
// (0 resting, 1..3 neutral or speaking, 4..7 distressed). The per-figure
// emotion model writes it (emotion/faces.ts packFace).

function coordinates() {
  const frame = uniform(absent).onObjectUpdate(({ object }) => frames.get((object as Mesh).geometry) ?? absent);
  return varying(frame.mul(vec4(positionGeometry, 1)).xyz);
}

export function animateFace(rgb: Node<'vec3'>, packed: Node<'float'>, skin: Node<'vec3'>, passenger = false) {
  const pos = coordinates();
  const code = packed.div(512).floor();
  const blink = code.mod(16).div(15);
  const glance = code.div(16).floor().mod(16).sub(8).mul(0.012);
  const open = code.div(256).floor().mod(16).div(15);
  const browCode = code.div(4096).floor();
  const fear = browCode.greaterThanEqual(4);
  const u = pos.z.abs(), h = pos.y;
  const eye = u.sub(0.47).div(0.27).pow2().add(h.sub(0.55).div(0.18).pow2());
  const lid = h.sub(0.55).add(u.sub(0.47).pow2().mul(0.42)).abs();
  const ink = vec3(0.031, 0.012, 0.009);
  const shutter = mix(ink, skin, lid.smoothstep(0.015, 0.045));
  const iris = pos.z.sub(glance).abs().sub(0.43).div(0.135).pow2().add(h.sub(0.55).div(0.143).pow2());
  const moved = mix(ink, vec3(1, 0.97, 0.88), iris.smoothstep(0.78, 1.15));
  const gaze = mix(rgb, moved, glance.abs().mul(9).mul(eye.smoothstep(0.52, 0.89).oneMinus()));
  // Reduced passenger atlases can lose the entire painted iris. Reuse the
  // fitted eye and gaze coordinates to keep a readable outline and catchlight.
  let visible = gaze;
  if (passenger) {
    const glint = pos.z.sub(glance).abs().sub(0.38).pow2().add(h.sub(0.61).pow2());
    const pupil = mix(moved, vec3(1), glint.smoothstep(0.0007, 0.0026).oneMinus());
    const outlined = mix(pupil, ink, eye.smoothstep(0.77, 1));
    visible = mix(rgb, outlined, eye.smoothstep(1.09, 1.33).oneMinus());
  }
  const eyes = mix(visible, shutter, blink.mul(1.18).min(1).mul(eye.smoothstep(1.04, 1.47).oneMinus()));
  // Follow the painted arches in expressions.py so lifting a brow never
  // leaves a second line above the original.
  const arc = fear.select(u.mul(-0.2).add(0.837), u.sub(0.45).pow2().mul(-0.72).add(passenger ? 0.826 : 0.761));
  const lift = browCode.mod(4).mul(0.016);
  const brow = h.sub(arc).sub(lift).abs().smoothstep(0.021, 0.049).oneMinus();
  const span = u.sub(0.47).abs().smoothstep(0.20, 0.28).oneMinus();
  const base = mix(eyes, skin, h.sub(arc).abs().smoothstep(0.039, 0.083).oneMinus().mul(span));
  const brows = mix(base, ink, brow.mul(span));
  const raised = passenger ? brows : mix(eyes, brows, browCode.min(1).max(blink));
  const lips = u.div(open.mul(0.09).add(0.17)).pow2().add(h.sub(0.22).div(open.mul(0.17).add(0.026)).pow2());
  const inside = mix(vec3(0.42, 0.055, 0.067), vec3(0.052, 0.004, 0.008), h.smoothstep(0.10, 0.16));
  const jaw = mix(inside, skin, lips.smoothstep(0.73, 1.12));
  const mask = u.div(0.32).pow2().add(h.sub(0.22).div(0.18).pow2()).smoothstep(0.86, 1.22).oneMinus();
  let mouth = mix(raised, jaw, mask.mul(browCode.min(1).max(open.mul(2).min(1))));
  if (passenger) {
    const smile = h.sub(0.205).sub(u.pow2().mul(1.12)).abs().smoothstep(0.02, 0.051).oneMinus();
    const resting = mix(raised, ink, smile.mul(u.smoothstep(0.24, 0.31).oneMinus()));
    mouth = browCode.add(open).equal(0).select(resting, mouth);
  }
  return code.greaterThan(0).and(pos.x.greaterThan(0.048)).select(mouth, rgb);
}

/** The infected mouth. Above bit eight, `packed` may carry the body's mood
 * (emotion/infected.ts): rage widens a steady snarl and snaps, hunger chews
 * slowly, pain gapes. Without a mood the original beat stays. */
export function snarl(rgb: Node<'vec3'>, packed: Node<'float'>, active: Node<'float'>, clock: Node<'float'>) {
  const pos = coordinates();
  const seed = packed.mod(512);
  const mood = packed.div(512).floor();
  const rage = mood.mod(16).div(15),
    hunger = mood.div(16).floor().mod(16).div(15),
    pain = mood.div(256).floor().mod(16).div(15);
  const legacy = sin(clock.mul(8).add(seed)).mul(0.5).add(0.5);
  const chew = sin(clock.mul(3.1).add(seed)).mul(0.5).add(0.5);
  const snap = sin(clock.mul(11).add(seed)).mul(0.5).add(0.5);
  const felt = hunger.mul(chew).mul(0.75).add(rage.mul(snap.mul(0.35).add(0.6))).add(pain).min(1);
  const beat = mood.equal(0).select(legacy, felt);
  const reach = mood.equal(0).select(0.11, rage.mul(0.04).add(pain.mul(0.05)).add(0.1));
  const lip = pos.y.sub(0.1).abs().add(pos.z.pow2().mul(rage.mul(-0.2).add(0.48)));
  // An authored albedo can already be a texture.rgb view. Reading .g from
  // that view emits .xyz.y, which fails Tint lowering on Metal.
  const green = rgb.dot(vec3(0, 1, 0));
  const jaw = lip.smoothstep(0.02, reach).oneMinus().mul(beat).mul(active).mul(green.smoothstep(0.06, 0.32).oneMinus());
  return pos.x.greaterThan(0.05).select(mix(rgb, vec3(0.11, 0.004, 0.008), jaw), rgb);
}

/** Infected lid twitch (emotion/infected.ts, bits above 2^21): dims the eye glow as the lid jerks shut. */
export function lidTwitch(packed: Node<'float'>) {
  return packed.div(2097152).floor().div(7).mul(-0.85).add(1);
}
