import { Matrix4, type BufferGeometry, type Mesh, type Node } from 'three/webgpu';
import { bindInfected } from './emotion/infectedSurface';
import { Fn, If, mix, positionGeometry, uniform, varying, vec3, vec4 } from 'three/tsl';
import landmarks from './faceBands.json' with { type: 'json' };

const bands: Record<string, number[]> = landmarks;
const frames = new WeakMap<BufferGeometry, Matrix4>();
const absent = new Matrix4().makeScale(0, 0, 0);
/** Figures whose calm mouth is painted: the drawn mouth would only cover it with flat skin. */
const paintedMouths = new Set(['npc.sam.aftermath', 'npc.rosa.aftermath', 'npc.brother', 'npc.civilian-adult-f', 'npc.civilian-adult-m', 'npc.civilian-elderly', 'npc.civilian-kid', 'npc.civilian-man-b', 'npc.dale.aftermath', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-woman-b.aftermath', 'npc.depot-clerk', 'npc.firefighter-alive', 'npc.helicopter-pilot', 'npc.lab-guard', 'npc.lab-tech-a', 'npc.lab-tech-b', 'npc.mr-okafor.aftermath', 'npc.mrs-alvarez', 'npc.national-guard', 'npc.paramedic', 'npc.police-officer', 'npc.shelter-survivor.bandaged', 'npc.shelter-survivor.lying', 'npc.shelter-survivor.sitting', 'npc.civilian-man-a', 'npc.civilian-man-a.aftermath', 'npc.civilian-man-b.aftermath', 'npc.marcus.aftermath', 'npc.mia.aftermath']);
/** Their irises are painted larger than the drawn ones: a drawn glance would show both at once. */
const paintedEyes = new Set(['npc.sam.aftermath', 'npc.rosa.aftermath', 'npc.brother', 'npc.civilian-adult-f', 'npc.civilian-adult-m', 'npc.civilian-elderly', 'npc.civilian-kid', 'npc.civilian-man-b', 'npc.dale.aftermath', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-woman-b.aftermath', 'npc.depot-clerk', 'npc.firefighter-alive', 'npc.lab-guard', 'npc.lab-tech-a', 'npc.lab-tech-b', 'npc.mr-okafor.aftermath', 'npc.mrs-alvarez', 'npc.national-guard', 'npc.paramedic', 'npc.police-officer', 'npc.shelter-survivor.bandaged', 'npc.shelter-survivor.lying', 'npc.shelter-survivor.sitting', 'npc.civilian-man-a', 'npc.civilian-man-a.aftermath', 'npc.civilian-man-b.aftermath', 'npc.marcus.aftermath', 'npc.mia.aftermath']);
/** Painted figures whose eyes sit behind goggles: lids take the colour of the glass, brows stay painted. */
const goggled = new Set(['npc.helicopter-pilot']);
/** A peak hangs over their eyes: lids and brows stop short of it instead of painting its underside. */
const peaked = new Set(['npc.police-officer']);
/** Painted fairer than the others: lids and lips take their lighter skin, and the painted lips give way at the first word. */
const fair = new Set(['npc.sam.aftermath', 'npc.rosa.aftermath', 'npc.brother', 'npc.civilian-adult-f', 'npc.civilian-adult-m', 'npc.civilian-elderly', 'npc.civilian-kid', 'npc.civilian-man-b', 'npc.dale.aftermath', 'npc.civilian-woman-a', 'npc.civilian-woman-b', 'npc.civilian-woman-b.aftermath', 'npc.depot-clerk', 'npc.lab-guard', 'npc.lab-tech-a', 'npc.lab-tech-b', 'npc.mr-okafor.aftermath', 'npc.mrs-alvarez', 'npc.shelter-survivor.bandaged', 'npc.shelter-survivor.lying', 'npc.shelter-survivor.sitting', 'npc.civilian-man-a', 'npc.civilian-man-a.aftermath', 'npc.civilian-man-b.aftermath', 'npc.marcus.aftermath', 'npc.mia.aftermath']);
/** Their moustache hangs over the lip: a word opens the mouth below it without drawing bare skin around. */
const bearded = new Set(['npc.dale.aftermath', 'npc.sam.aftermath']);
/** The same moustache under eyes at the shared height: lids that travel, bushy brows that stay his own. */
const moustached = new Set(['npc.mr-okafor.aftermath']);
/** A full beard: the skin round a speaking mouth is hair, not bare. */
const fullBeard = new Set(['npc.civilian-man-b', 'npc.civilian-man-b.aftermath']);

/** A fringe hangs over their brows: a blink leaves those painted instead of drawing new ones across the hair. */
const fringed = new Set(['npc.firefighter-alive']);
/** Low-set eyes under hair swept across one brow: the lid keeps to the eye, so a blink never pales the fringe or the brow. */
const swept = new Set(['npc.civilian-woman-b', 'npc.civilian-woman-b.aftermath', 'npc.depot-clerk', 'npc.mrs-alvarez']);
/** A long face with heavy brows close above the eyes: the same narrow lid, set at the shared height. */
const long = new Set(['npc.lab-guard', 'npc.lab-tech-a', 'npc.lab-tech-b']);
/** The same lids over a small mouth: it opens no wider than her painted smile. */
const smallMouth = new Set(['npc.lab-tech-b']);
/** Heavy brows under a cap and curls stay painted, and his short mouth opens below the ball of the nose, teeth showing. */
const stern = new Set(['npc.lab-guard']);
/** Their lids travel over the eye at the shared height instead of fading in, and a blink leaves the painted brows alone. */
const travelling = new Set(['npc.shelter-survivor.bandaged', 'npc.shelter-survivor.lying', 'npc.shelter-survivor.sitting', 'npc.rosa.aftermath', 'npc.marcus.aftermath', 'npc.mia.aftermath', 'npc.civilian-woman-a']);
/** Of these, a tanned face under loose curls: warmer lids, and nothing is drawn on the locks that hang before the eyes. */
const curled = new Set(['npc.rosa.aftermath']);
/** Big round eyes close over a low mouth: the upper lid does the closing, and a word stays clear of the nose. */
const boyish = new Set(['npc.shelter-survivor.lying', 'npc.shelter-survivor.sitting']);
/** Flatter faces than the shared sculpt: their lids start further back, as a share of the head size. */
const shallow: Record<string, number> = { 'npc.dale.aftermath': 0.024, 'npc.sam.aftermath': 0.024, 'npc.firefighter-alive': 0.024, 'npc.lab-guard': 0.018 };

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
 * landmarks in bind space, continuously across UV islands and mip levels.
 * A distant body whose head sits elsewhere has its own row, `id:lod`. */
export function bindFace(geometry: BufferGeometry, id: string, inverseHead: Matrix4, lod?: string) {
  const band = bands[`${id}:${lod}`] ?? bands[id];
  if (!band) return;
  // A fifth value turns the paint further than the nod: a head joint that rests tilted itself.
  const [size, angle, chin, height, rest = 0] = band;
  const frame = new Matrix4().makeRotationZ(-angle - rest).multiply(inverseHead);
  bindInfected(geometry, id, frame, band, lod);
  frame.premultiply(new Matrix4().makeScale(1 / size, 1 / (size * height), 1 / (size * 0.075)));
  frame.elements[13] -= chin / height;
  frame.elements[12] += shallow[id] ?? 0;
  // The homogeneous coordinate carries the flag to the shared shader.
  if (paintedMouths.has(id)) frame.elements[15] = goggled.has(id) ? 4 : paintedEyes.has(id) ? (peaked.has(id) ? 3.25 : fair.has(id) ? (bearded.has(id) ? 2.65 : moustached.has(id) ? 2.755 : fullBeard.has(id) ? 2.72 : stern.has(id) ? 2.88 : smallMouth.has(id) ? 2.872 : long.has(id) ? 2.89 : swept.has(id) ? 2.85 : curled.has(id) ? 2.77 : boyish.has(id) ? 2.79 : travelling.has(id) ? 2.785 : 2.75) : fringed.has(id) ? 2.95 : 3) : 2;
  frames.set(geometry, frame);
}

/** A copy of the figure's surface keeps its face; `moved` is how a baked pose has carried the head. */
export function carryFace(from: BufferGeometry, to: BufferGeometry, moved?: Matrix4) {
  const frame = frames.get(from);
  if (frame && from !== to) frames.set(to, moved ? frame.clone().multiply(moved.clone().invert()) : frame);
}

// Portrait choices use 0..287. Above bit eight carry eyelid closure,
// horizontal glance and mouth aperture, each quantised to sixteen steps.
// The remaining three exact float32 bits encode expression and brow lift
// (0 resting, 1..3 neutral or speaking, 4..7 distressed). The per-figure
// emotion model writes it (emotion/faces.ts packFace).

function coordinates() {
  const frame = uniform(absent).onObjectUpdate(({ object }) => frames.get((object as Mesh).geometry) ?? absent);
  return varying(frame.mul(vec4(positionGeometry, 1)));
}

/** The kinds of face that the fourth face coordinate tells apart (bindFace). */
function faceKinds(w: Node<'float'>) {
  const peak = w.greaterThan(3.1).and(w.lessThan(3.4));
  const pale = w.greaterThan(2.6).and(w.lessThan(2.9));
  const hairy = pale.and(w.lessThan(2.7));
  const moustache = pale.and(w.greaterThan(2.752)).and(w.lessThan(2.76));
  const sweep = pale.and(w.greaterThan(2.8));
  const drawnLong = sweep.and(w.greaterThan(2.87));
  const small = drawnLong.and(w.lessThan(2.876));
  const heavy = drawnLong.and(w.greaterThan(2.876)).and(w.lessThan(2.885));
  const fringe = w.greaterThan(2.9).and(w.lessThan(2.98));
  const beard = w.greaterThan(2.7).and(w.lessThan(2.735));
  const travels = moustache.or(pale.and(w.greaterThan(2.765)).and(w.lessThan(2.795)));
  const boy = travels.and(w.greaterThan(2.7875));
  const curls = travels.and(w.lessThan(2.778));
  return { peak, pale, hairy, moustache, sweep, drawnLong, small, heavy, fringe, beard, travels, boy, curls };
}
type Drawing = ReturnType<typeof faceKinds> & {
  /** Position on the face: `u` from its middle line, `h` upwards. */
  face: Node<'vec4'>;
  u: Node<'float'>;
  h: Node<'float'>;
  rgb: Node<'vec3'>;
  skin: Node<'vec3'>;
  passenger: boolean;
};
const ink = vec3(0.031, 0.012, 0.009);
/** Glance and lids over the painted eyes. */
function drawnEyes(
  { face, u, h, rgb, skin, passenger, peak, hairy, sweep, drawnLong, heavy, fringe, boy }: Drawing,
  blink: Node<'float'>,
  glance: Node<'float'>,
  gear?: Node<'bool'>,
) {
  const pos = face.xyz;
  const aged = vec3(0.64, 0.236, 0.113);
  // Eyes painted a little below the shared placement, with room for a peak and the painted brows above them.
  const level = peak.select(0.51, fringe.select(0.53, sweep.select(drawnLong.select(heavy.select(0.43, 0.475), 0.465), 0.55))).toVar();
  // Half the height of the painted eye.
  const tall = peak.select(0.115, fringe.select(0.15, sweep.select(drawnLong.select(heavy.select(0.096, 0.116), 0.118), boy.select(0.186, 0.18)))).toVar();
  const eye = u.sub(fringe.select(0.455, heavy.select(0.448, 0.47))).div(0.27).pow2().add(h.sub(level).div(tall).pow2()).toVar();
  const lid = h.sub(level).add(u.sub(0.47).pow2().mul(0.42)).abs();
  const iris = pos.z.sub(glance).abs().sub(0.43).div(0.135).pow2().add(h.sub(level).div(0.143).pow2()).toVar();
  const moved = mix(ink, vec3(1, 0.97, 0.88), iris.smoothstep(0.78, 1.15)).toVar();
  const gaze = mix(rgb, moved, glance.abs().mul(face.w.greaterThan(2.5).select(0, 9)).mul(eye.smoothstep(0.52, 0.89).oneMinus()));
  // Reduced passenger atlases can lose the entire painted iris. Reuse the
  // fitted eye and gaze coordinates to keep a readable outline and catchlight.
  let visible: Node<'vec3'> = gaze.toVar();
  if (passenger) {
    const glint = pos.z.sub(glance).abs().sub(0.38).pow2().add(h.sub(level).sub(0.06).pow2());
    const pupil = mix(moved, vec3(1), glint.smoothstep(0.0007, 0.0026).oneMinus());
    const outlined = mix(pupil, ink, eye.smoothstep(0.77, 1));
    visible = mix(rgb, outlined, eye.smoothstep(1.09, 1.33).oneMinus()).toVar();
  }
  const goggles = face.w.greaterThan(3.5);
  // On the long face the lids slide over the eye, the longUpper one further, so no open eye shines through a half closed one.
  const longShut = h.sub(level).add(u.sub(0.47).pow2().mul(0.42)).add(0.04),
    apart = blink.mul(1.18).min(1).oneMinus();
  const longUpper = longShut.sub(apart.mul(0.17)),
    parted = longUpper.max(longShut.negate().sub(apart.mul(0.09)));
  const slide = mix(ink, skin, longUpper.abs().smoothstep(0.013, 0.036).max(eye.smoothstep(0.9, 1.2)));
  const longLids = mix(
    visible,
    slide,
    parted.smoothstep(-0.012, 0).mul(blink.greaterThan(0).select(1, 0)).mul(eye.smoothstep(1.04, heavy.select(1.2, 1.47)).oneMinus()),
  );
  // Everybody else's lids travel, never fade: they meet on the lash line, and half closed the eye still looks out between them.
  // The boy's upper lid starts on its painted line and comes all the way down; his lower one hardly moves.
  const off = u.sub(0.47).pow2();
  const lash = boy.select(off.mul(1.1).add(level).sub(0.105), off.mul(-0.42).add(level));
  const shut = blink.mul(1.18).min(1).toVar();
  const upper = h.sub(mix(boy.select(off.mul(-1.9).add(level).add(0.185), level.add(tall.mul(1.28))), lash, shut)), lower = mix(level.sub(tall.mul(1.28)), lash, shut).sub(h);
  const covered = upper.max(lower).smoothstep(-0.008, 0.008);
  const eyelid = boy.select(mix(skin.mul(0.80), skin, eye.smoothstep(0.55, 1.15).max(upper.smoothstep(0.02, 0.16).oneMinus().mul(0.4))), skin);
  const slid = mix(ink, eyelid, upper.abs().smoothstep(0.015, 0.045));
  // Below the eye there is only cheek: the lid reaches past the painted rim, or a pale arc of it stays.
  const under = h.lessThan(level).select(0.72, 1);
  const travelled = mix(visible, slid, covered.max(upper.abs().smoothstep(0.015, 0.03).oneMinus()).mul(shut.mul(12).min(1)).mul(eye.mul(under).smoothstep(1.04, 1.47).oneMinus()));
  // A beard's owner has his eyes higher up: his lid slides down over them, so no open eye shines through it.
  const high = h.sub(0.612);
  const socket = u.sub(0.48).div(0.34).pow2().add(high.div(0.128).pow2());
  const edge = blink.mul(-0.275).add(0.135).sub(u.sub(0.47).pow2().mul(0.5)).toVar();
  const cover = high.sub(edge).smoothstep(-0.006, 0.006);
  // The crease above it closes the lid off against the brow.
  const crease = socket.smoothstep(0.66, 1.02).mul(high.smoothstep(-0.02, 0.05)).mul(0.62);
  const fold = mix(ink, mix(aged, vec3(0.36, 0.115, 0.058), crease), high.sub(edge).smoothstep(0.012, 0.032));
  const closing = mix(rgb, fold, cover.mul(socket.smoothstep(0.98, 1.34).oneMinus()).mul(blink.mul(8).min(1)));
  // Behind the goggles the lid is seen through the glass. The mouth keeps to bare skin: mic and frame hang in front of it.
  const behind = gear
    ? gear.select(mix(rgb, mix(ink, vec3(0.075, 0.021, 0.005), lid.smoothstep(0.015, 0.045)), blink.mul(1.18).min(1).mul(eye.smoothstep(1.0, 1.35).oneMinus())), rgb)
    : rgb;
  return goggles.select(behind, hairy.select(closing, drawnLong.select(longLids, travelled))).toVar();
}
/** The mouth of a speaking or frightened face. `raised` is what lies below it, `speaking` how far it shows. */
function drawnMouth(
  { u, h, skin, peak, hairy, moustache, drawnLong, small, heavy, beard, boy }: Drawing,
  raised: Node<'vec3'>,
  open: Node<'float'>,
  fear: Node<'bool'>,
  speaking: Node<'float'>,
) {
  // Under a peak the face is low: a flatter mouth, bent like the painted smile, fits between nose and chin.
  const m = peak.select(h.sub(0.22).sub(u.pow2().mul(0.53)).div(0.4).add(0.22), h).toVar();
  // A moustache over the lip hangs a flat upper edge there and the lower lip drops with the jaw.
  // Between a moustache and a full beard the mouth opens less high, and its teeth show.
  const lips = hairy.or(moustache).select(
    u.div(0.215).pow2().add(m.sub(0.248).add(u.pow2().mul(0.5)).div(m.greaterThan(u.pow2().mul(-0.5).add(0.248)).select(0.014, open.mul(0.11).add(0.022))).pow2()),
    beard.select(
      u.div(open.mul(0.03).add(0.2)).pow2().add(m.sub(0.205).div(open.mul(0.062).add(0.024)).pow2()),
      // The long face speaks through his whole painted smile, corners included.
      drawnLong.select(
        u
          .div(small.select(0.31, heavy.select(0.33, 0.42)))
          .pow2()
          .add(
            m.sub(small.select(0.212, 0.2)).sub(u.pow2().mul(fear.select(-0.06, 0.2))).add(open.mul(small.select(0.03, heavy.select(0.07, 0.045)))).div(open.mul(small.select(0.098, heavy.select(0.09, 0.13))).add(0.03)).pow2(),
          ),
        boy.select(
          u.div(open.mul(0.07).add(0.17)).pow2().add(m.sub(0.205).add(open.mul(0.025)).div(open.mul(0.115).add(0.026)).pow2()),
          u.div(open.mul(0.09).add(0.17)).pow2().add(m.sub(0.22).div(open.mul(0.17).add(0.026)).pow2()),
        ),
      ),
    ),
  ).toVar();
  const throat = mix(vec3(0.42, 0.055, 0.067), vec3(0.052, 0.004, 0.008), m.smoothstep(0.10, 0.16));
  const teeth = m.sub(open.mul(0.03).add(0.212)).smoothstep(-0.004, 0.004).mul(u.smoothstep(0.15, 0.18).oneMinus());
  const row = m.sub(open.mul(-0.015).add(0.205)).smoothstep(-0.006, 0.006).mul(u.smoothstep(0.22, 0.25).oneMinus()).mul(heavy.select(open, 0));
  const inside = mix(throat, vec3(0.8, 0.72, 0.6).mul(heavy.select(0.72, 1)), beard.select(teeth, row));
  // In a beard the bare skin round the lips stays as small as it is painted.
  const rim = beard.select(mix(vec3(0.5, 0.135, 0.075), skin.mul(0.9), lips.smoothstep(1.35, 2)), skin);
  const jaw = mix(inside, rim, lips.smoothstep(0.73, 1.12));
  const patch = u.div(peak.select(0.36, beard.select(0.31, 0.32))).pow2().add(m.sub(beard.select(0.192, boy.select(0.205, 0.22))).div(beard.select(0.094, boy.select(0.095, 0.18))).pow2()).smoothstep(0.86, 1.22);
  // Stubble keeps its hairs round a speaking mouth, as a beard does.
  const mask = hairy.or(moustache).or(drawnLong).select(lips.smoothstep(0.8, 1.05), boy.select(patch.min(lips.smoothstep(1.0, 1.3)), patch)).oneMinus();
  return mix(raised, jaw, mask.mul(speaking));
}
/** The living face over its paint. Call it outside a shader function (it reads per-vertex face coordinates), use the result inside.
 * `tint` is the person's complexion over the painted one (complexionTint).
 * A select compiles to branches and writes out again whatever both of its sides read, so shared values are stored first. */
export function livingFace(packed: Node<'float'>, passenger = false, label?: Node<'float'>, turned?: Node<'bool'>) {
  const at = coordinates();
  return Fn(([rgb, tint]: [Node<'vec3'>, Node<'vec3'>]) => {
    const face = at.toVar(),
      pos = face.xyz;
    const result = rgb.toVar();
    const kinds = faceKinds(face.w);
    const { peak, pale, hairy, moustache, sweep, heavy, fringe, beard, travels, boy, curls } = kinds;
    const code = packed.div(512).floor().toVar();
    const u = pos.z.abs(), h = pos.y;
    // Sample the paint before branching. Inside the branch its mip level is undefined where the
    // condition flips, which drew a dashed line down the temple.
    const drawn = code.greaterThan(0).and(pos.x.greaterThan(0.048)).and(peak.and(pos.x.greaterThan(0.089)).not()).and(curls.and(pos.x.greaterThan(0.125)).and(h.greaterThan(0.6)).not());
    If(turned ? drawn.and(turned.not()) : drawn, () => {
      const own = peak.or(pale).select(
        sweep.select(vec3(0.82, 0.35, 0.155).mul(heavy.select(0.88, 1)), beard.select(vec3(0.71, 0.26, 0.115), curls.select(vec3(0.72, 0.3, 0.155), moustache.select(vec3(0.60, 0.245, 0.125), boy.select(vec3(0.755, 0.318, 0.168), vec3(0.75, 0.367, 0.225)))))),
        fringe.select(
          mix(vec3(0.95, 0.48, 0.23), vec3(0.82, 0.35, 0.165), pos.y.smoothstep(0.3, 0.5)),
          face.w.greaterThan(2.5).and(face.w.lessThan(3.5)).select(vec3(0.64, 0.29, 0.143), vec3(0.84, 0.352, 0.168)),
        ),
      );
      const skin = own.mul(tint).toVar();
      const drawing = { ...kinds, face, u, h, rgb, skin, passenger };
      const blink = code.mod(16).div(15).toVar();
      const glance = code.div(16).floor().mod(16).sub(8).mul(0.012).toVar();
      const open = code.div(256).floor().mod(16).div(15).toVar();
      const browCode = code.div(4096).floor();
      const fear = browCode.greaterThanEqual(4);
      const goggles = face.w.greaterThan(3.5);
      // Behind the goggles the lid is seen through the glass. The mouth keeps to bare skin: mic and frame hang in front of it.
      const gear = label ? goggles.and(label.greaterThan(0.486)) : undefined;
      const eyes = drawnEyes(drawing, blink, glance, gear);
      // Follow the painted arches in expressions.py so lifting a brow never
      // leaves a second line above the original.
      const arc = fear.select(u.mul(-0.2).add(0.837), u.sub(0.45).pow2().mul(-0.72).add(passenger ? 0.826 : 0.761)).toVar();
      const lift = browCode.mod(4).mul(0.016);
      const brow = h.sub(arc).sub(lift).abs().smoothstep(0.021, 0.049).oneMinus();
      const span = u.sub(0.47).abs().smoothstep(0.20, 0.28).oneMinus();
      const base = mix(eyes, skin, h.sub(arc).abs().smoothstep(0.039, 0.083).oneMinus().mul(span)).toVar();
      const brows = mix(base, ink, brow.mul(span));
      // Painted faces carry their brows in both panels, partly under the hair.
      const painted = face.w.greaterThan(1.5);
      const raised = passenger ? goggles.or(peak).select(eyes, brows) : mix(eyes, brows, painted.select(0, browCode.min(1).max(sweep.or(travels).select(0, blink))).mul(fringe.or(hairy).or(heavy).or(moustache).or(goggles).select(0, 1))).toVar();
      const speaking = painted.select(open.mul(pale.select(8, 2)).min(1), browCode.min(1).max(open.mul(2).min(1)));
      let mouth: Node<'vec3'> = drawnMouth(drawing, raised, open, fear, gear ? gear.select(0, speaking) : speaking);
      if (passenger) {
        const smile = h.sub(0.205).sub(u.pow2().mul(1.12)).abs().smoothstep(0.02, 0.051).oneMinus();
        const resting = mix(raised, ink, smile.mul(u.smoothstep(0.24, 0.31).oneMinus()));
        mouth = browCode.add(open).equal(0).select(resting, mouth);
      }
      result.assign(mouth);
    });
    return result;
  });
}
