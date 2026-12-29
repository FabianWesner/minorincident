import { Matrix4, Vector2, Vector4, type BufferGeometry, type Mesh, type Node } from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, positionView, mix, uniform, varying, vec3, vec4, positionGeometry } from 'three/tsl';
import measurements from './infectedLandmarks.json' with { type: 'json' };
import { expression } from './infected';

// Measured on the undistorted lod0 portrait, after undoing the head tilt.
// Metres from the neck: eye plane X, eye line Y, midpoint Z, half-spacing,
// then mouth offset across/down from the midpoint and mouth half-extents. A ninth
// value of 1 marks a brute: few blunt teeth, thin lips, a crooked snarl, small sockets.
// A tenth value of 1 marks a modelled, painted mouth and eye sockets: the jaw
// then moves the sculpt itself and only the living iris and lids are drawn.
// A portrait that already paints its own lids and lips adds a manner as values 11-14: how far
// the eyes open, how level they stay, how ragged the teeth are and how crooked the mouth is.
// Beside a negative mouth width (a face that paints or models everything itself) value 11 says that its
// eyeballs carry painted lids, which show whenever the glow is out: in a blink and in death.
const native: Record<string, number[]> = measurements;
// Fades the drawn socket and mouth where the albedo already paints them. A negative second value keeps the painted
// mouth only while it is open; a negative first value keeps the painted eyes while they are open and narrows them to hunt.
// Below -1 he stares wide even then, his closed lids have a crease, and his shut mouth bares two whole clenched rows between lips.
const fades: Record<string, Vector2> = {
  // His sockets are modelled: the first value then asks for irises, and his eyes are red all over.
  'inf.crawler': new Vector2(0, 1),
  'inf.construction-worker': new Vector2(0.3, 0),
  'inf.delivery-driver': new Vector2(0.3, 0),
  'inf.baseball-cap': new Vector2(0.3, 0),
  // A dark red rim round his eyes, no green one; the glow fades from a hot middle.
  'inf.skater': new Vector2(0.02, 0),
  // Her eyes are one even ember (first value 0 beside a manner of her own).
  'inf.jogger': new Vector2(0, 0),
  // His embers burn hottest in the middle and his closed lids have a crease (0.03).
  'inf.sprinter': new Vector2(0.03, 0),
  // Her open, screaming mouth is painted from the target picture.
  'inf.cashier': new Vector2(0.3, 0),
  // His howling mouth is modelled, tooth by tooth; the jaw moves it.
  'inf.firefighter': new Vector2(1, 0),
  'inf.butcher': new Vector2(1, 0),
  'inf.bbq-dad': new Vector2(1, 0),
  'inf.brute': new Vector2(2, 0),
  'inf.bathrobe-neighbor': new Vector2(1, 0),
  'inf.riot-cop': new Vector2(1, 0),
  'inf.armored-football': new Vector2(1, 0),
  // Her scream is painted from the target picture; as the jaw closes, the drawn, clenched teeth take its place.
  'inf.suburban-mom': new Vector2(-1, -1),
  // Between howls she bares two ragged rows, her lips drawn thin (below -2). Her eyes burn hottest in the middle (just above -1).
  'inf.screamer': new Vector2(-0.9, -3),
  'inf.teen-skater': new Vector2(-2, -2),
  // Her closed lids have a crease; the mouth is modelled.
  'inf.college-student': new Vector2(-2, 0),
  'inf.hazmat': new Vector2(1, 0),
  // His turned panel paints the teeth itself; a drawn mouth spreads over the goggles, boom and helmet.
  'npc.helicopter-pilot': new Vector2(1, 0),
  // Raw sockets and blood round the drawn mouth are painted.
  'npc.mr-okafor.aftermath': new Vector2(0.3, 1),
  // His howling mouth is painted from the target picture, below the nose; the jaw moves it.
  'npc.marcus.aftermath': new Vector2(1.5, 0),
  'npc.sam.aftermath': new Vector2(1.5, 1),
};
const fits = new WeakMap<
  BufferGeometry,
  { frame: Matrix4; inverse: Matrix4; mouth: Vector4; sculpted: number; manner: Vector4; fade: Vector2 }
>();
const absent = new Matrix4().makeScale(0, 0, 0);
const missing = new Vector4(0, 0, 1, 1);
// Vector4 starts at w = 1, which would cant every mouth without a manner of its own.
const plain = new Vector4(0, 0, 0, 0);
const whole = new Vector2(1, 1);

export function bindInfected(geometry: BufferGeometry, id: string, local: Matrix4, band: number[], lod?: string) {
  const [size, , chin, height] = band;
  // Turned panels use the procedural landmarks from resident_panels.py.
  const [x, y, z, span, dx, drop, width, gap, brute, sculpted = 0, ...manner] = native[`${id}:${lod}`] ?? native[id] ?? [
    size * 0.1,
    size * (chin + 0.615 * height),
    0,
    size * 0.075 * 0.46,
    0,
    size * height * 0.375,
    size * 0.075 * 0.56,
    size * height * 0.24,
  ];
  const frame = new Matrix4().makeTranslation(-x, -y, -z).multiply(local);
  frame.premultiply(new Matrix4().makeScale(1 / span, 1 / span, 1 / span));
  fits.set(geometry, {
    frame,
    inverse: frame.clone().invert(),
    mouth: new Vector4(dx / span, drop / span, span / width, (brute ? -span : span) / gap),
    sculpted,
    fade: fades[id] ?? whole,
    manner: manner.length ? new Vector4(...manner) : plain,
  });
}

function channels(code: Node<'float'>) {
  const pose = code.div(128).floor().mod(16);
  const jaw = code.mod(16).div(15),
    lid = code.div(16).floor().mod(8).div(7);
  const turn = code.div(2048).floor().sub(7).div(7);
  const angry = pose.equal(expression.hunt).or(pose.equal(expression.strike)).or(pose.equal(expression.shriek));
  const hurt = pose.equal(expression.wince).select(turn, 0);
  return { pose, jaw, lid, turn, angry, hurt };
}

type Channels = ReturnType<typeof channels>;

/** How bright eyes without lids glow under a packed portrait code: fully, or what the slack face has left (`dyingFace`). */
export function eyeLight(packed: Node<'float'>) {
  const { pose, lid } = channels(packed.div(512).floor());
  return pose.equal(expression.slack).select(lid, 1);
}

/** How far the jaw carries a point down (negative: up), in face units. */
function drop(p: Node<'vec3'>, mouth: Node<'vec4'>, jaw: Node<'float'>) {
  const lip = p.y.add(mouth.y).mul(mouth.w);
  const front = p.x.smoothstep(-1.7, -0.35);
  const chin = lip.smoothstep(-0.75, 0.65).oneMinus().mul(front).mul(p.z.abs().smoothstep(0.9, 1.9).oneMinus());
  return { chin, front, hinge: chin.mul(jaw.sub(0.53)) };
}

/** Hinge the chin and cant the skull in the same frame used by the paint.
 * The bind-space shift precedes the existing welded skin matrix. */
function move(p: Node<'vec3'>, mouth: Node<'vec4'>, sculpted: Node<'float'>, { pose, jaw, lid, turn, hurt, angry }: Channels) {
  const { chin, front, hinge } = drop(p, mouth, jaw);
  const brow = p.y.smoothstep(0.02, 0.38).mul(p.y.smoothstep(0.46, 0.89).oneMinus()).mul(front);
  const pull = brow.mul(angry.select(-0.13, lid.sub(0.5).mul(0.26)));
  const drift = pose.equal(expression.drift),
    alert = pose.equal(expression.notice);
  const roll = turn.mul(drift.select(0.21, 0.095));
  const yaw = turn.mul(alert.select(0.32, 0.085));
  // The overhead game camera otherwise sees hair instead of the sockets.
  // Lift around the upper neck, preserving the eye-height performance.
  const overhead = cameraPosition.y.sub(attribute('_crowd3', 'vec4').y).smoothstep(2.5, 6);
  const awake = pose.equal(expression.slack).select(0, pose.equal(expression.rise).select(lid, 1));
  const lift = overhead.mul(awake).mul(drift.select(0.17, 0.32));
  const pitch = drift.select(-0.13, angry.select(jaw.mul(0.13).sub(0.045), jaw.mul(0.19))).add(lift);
  const sin = pitch.sin(),
    cos = pitch.cos().sub(1);
  const x = p.x.add(1.35),
    y = p.y.add(0.68);
  return p.add(
    vec3(
      p.z.mul(yaw).add(x.mul(cos)).sub(y.mul(sin)).sub(hinge.mul(0.15)),
      x
        .mul(sin)
        .add(y.mul(cos))
        .sub(p.z.mul(roll))
        .sub(hinge.mul(sculpted.mul(0.4).add(0.65)))
        .add(pull),
      y.mul(roll).sub(x.mul(yaw)).add(chin.mul(hurt).mul(0.21)),
    ),
  );
}

/** Replace the painted opening including BOTH old tooth rows. Keep the
 * surrounding torn lip and cheek colour, even as the teeth meet. */
function mouthPaint(
  rgb: Node<'vec3'>,
  p: Node<'vec3'>,
  mouth: Node<'vec4'>,
  manner: Node<'vec4'>,
  { pose, jaw, angry, hurt }: Channels,
  brute: Node<'bool'>,
  strength: Node<'float'>,
  clenched: Node<'bool'>,
  thin: Node<'bool'>,
) {
  // A select compiles to branches: every value shared across them is stored before the first one.
  const u = p.z.sub(mouth.x).mul(mouth.z).toVar(),
    h = p.y.add(mouth.y).mul(mouth.w).toVar(),
    depthScale = mouth.w.toVar();
  const width = angry.select(1.13, pose.equal(expression.howl).select(0.76, 0.93));
  const side = u.sub(hurt.mul(0.23)).div(width).toVar();
  const distant = positionView.z.negate().smoothstep(5, 14);
  // 0..1 as a brute's jaw drops past the snarl: its rows straighten and stay just under the lip.
  const open = jaw.sub(0.45).div(0.55).clamp(0, 1).toVar();
  // A brute is painted on the moved jaw: the lower row rides the chin and no tooth stretches with the skin.
  const fall = brute.select(jaw.sub(0.53).mul(0.65).mul(depthScale).mul(jaw.lessThan(0.53).select(0.2, 1)), 0).toVar();
  const gap = jaw
    .mul(clenched.select(0.3, 0.82))
    .add(clenched.select(0.56, 0.24))
    .add(distant.mul(0.11))
    .add(fall.mul(0.5))
    .sub(brute.select(open.mul(0.32), 0))
    .toVar();
  // Seen from below the underside of the lip shows: count its depth as height, so the row stays on the palate's edge.
  const below = pose.equal(expression.howl).select(1, open);
  const ledge = p.x.add(0.92).max(0).mul(depthScale).mul(below).mul(h.smoothstep(-0.2, 0.3)).toVar();
  const v = h
    .add(side.pow2().mul(brute.select(open.mul(0.5).oneMinus().mul(0.19), 0.19)))
    .sub(hurt.mul(u).mul(0.53))
    .add(clenched.select(-0.02, jaw.sub(0.5).mul(0.25)))
    .add(u.mul(manner.w))
    .add(brute.select(u.mul(0.17).mul(open.oneMinus()).add(open.mul(0.1)), 0))
    .add(fall.mul(0.5))
    .add(brute.select(ledge, 0))
    .toVar();
  const arch = side.pow2().pow2().add(v.div(gap).pow2());
  const edge = u
    .pow2()
    .pow2()
    .add(
      h
        .add(fall.max(0).mul(h.smoothstep(-0.6, 0.4).oneMinus()))
        .pow2()
        .pow2(),
    )
    .smoothstep(0.92, brute.select(1.25, manner.x.greaterThan(0).select(1.2, 3.8)))
    .oneMinus();
  const gum = v.abs().sub(gap).add(side.pow2().mul(0.26)).toVar();
  const lips = mix(vec3(0.16, 0.012, 0.016), vec3(0.27, 0.05, 0.045), gum.smoothstep(0.02, 0.2)).mul(gum.smoothstep(0.24, 0.42).mul(0.62).oneMinus()).toVar();
  // Thin lips over dead skin: a lit ridge, the crease below it, then the blotched chin.
  const blotch = u.mul(7).add(h.mul(5)).sin().mul(h.mul(9).sub(u.mul(4)).sin()).mul(0.13).add(1);
  // Blood has run from the lip in uneven streaks.
  const run = u.mul(5).add(h.mul(1.5)).add(0.9).sin().add(u.mul(13).sin().mul(0.4)).smoothstep(-0.7, 1.1);
  const flesh = mix(vec3(0.135, 0.1, 0.062), vec3(0.15, 0.03, 0.022), run.mul(0.8).add(0.1));
  const chin = flesh.mul(gum.smoothstep(0.24, 0.66).mul(0.55).add(0.5)).mul(blotch);
  const ridge = mix(lips, vec3(0.2, 0.075, 0.05), gum.smoothstep(0.03, 0.12).mul(gum.smoothstep(0.14, 0.23).oneMinus()));
  const gums = clenched.select(
    thin.select(mix(ridge, chin, gum.smoothstep(0.17, 0.27)), lips),
    mix(vec3(0.083, 0.003, 0.009), vec3(0.31, 0.092, 0.068), gum.smoothstep(-0.02, 0.88)).mul(
      brute.select(ledge.min(1).mul(0.55).oneMinus(), 1),
    ),
  );
  const tongue = vec3(0.28, 0.026, 0.047).mul(v.negate().smoothstep(0.3, 0.76));
  const pit = vec3(0.012, 0.001, 0.004).add(tongue);
  const line = side.mul(brute.select(2.35, 4.1)).add(v.lessThan(0).select(0.33, 0)).add(side.mul(8.3).sin().mul(manner.z).mul(0.26));
  const tooth = line.fract().sub(0.5).abs();
  const row = gap.sub(v.abs()).add(tooth.pow2().mul(brute.select(0.16, manner.z.mul(0.9).add(0.49))));
  const depth = brute
    .select(0.42, clenched.select(gap.mul(0.86), angry.select(0.37, 0.245)))
    .add(
      line
        .floor()
        .mul(19.1)
        .sin()
        .mul(brute.select(open.oneMinus().mul(0.056), clenched.select(thin.select(0.2, 0.07), manner.z.mul(0.15).add(0.056)))),
    )
    .mul(v.greaterThan(0).select(1, 0.72));
  const enamel = row
    .smoothstep(depth.sub(0.07), depth.add(0.06))
    .oneMinus()
    .mul(tooth.smoothstep(brute.select(0.43, 0.36), 0.5).oneMinus())
    .mul(v.abs().smoothstep(0.018, 0.068));
  const ivory = vec3(0.94, 0.78, 0.51).mul(distant.mul(0.53).add(1)).mul(row.smoothstep(-0.1, 0.18).mul(0.57).add(0.43));
  const inside = mix(pit, ivory, enamel);
  const cavity = arch.smoothstep(0.84, 1.1).oneMinus();
  return mix(rgb, mix(gums, inside, cavity), edge.max(cavity).mul(strength));
}

function eyes(
  rgb: Node<'vec3'>,
  p: Node<'vec3'>,
  manner: Node<'vec4'>,
  { angry, lid, pose }: Channels,
  brute: Node<'bool'>,
  shade: Node<'float'>,
) {
  // A select compiles to branches: whatever both of its sides read is stored beforehand.
  const under = rgb.toVar();
  const u = p.z.abs().sub(1).toVar();
  const own = manner.x.greaterThan(0);
  const slope = angry.select(0.39, 0.06).mul(manner.y.oneMinus());
  const v = p.y.sub(u.mul(slope)).toVar();
  const socket = u.div(0.73).pow2().add(p.y.div(0.59).pow2()).mul(brute.select(1.75, 1));
  const distant = positionView.z.negate().smoothstep(5, 14).toVar();
  const aperture = own
    .select(lid.smoothstep(0, 0.4).mul(manner.x).mul(shade.lessThan(0).and(angry).select(shade.lessThan(-1).select(1.2, 0.55), 1)), lid.mul(angry.select(0.36, 0.46)))
    .add(distant.mul(0.085))
    .toVar();
  const slit = v.abs().add(u.pow2().mul(0.62)).toVar();
  const iris = v
    .div(aperture.max(0.025))
    .pow2()
    .add(u.div(distant.mul(0.09).add(own.select(0.51, 0.46))).pow2())
    .smoothstep(0.76, 1.18)
    .oneMinus()
    .mul(lid.mul(7).min(1));
  const ridge = v.sub(aperture).sub(0.12).abs().smoothstep(0.046, 0.135).oneMinus();
  const ink = vec3(0.02, 0.004, 0.011);
  const fold = mix(ink, vec3(0.17, 0.092, 0.084), slit.smoothstep(0.028, 0.32));
  // Painted lids stay. Only the painted eyeball gives way to a lid that can close.
  const ball = u
    .div(0.56)
    .pow2()
    .add(v.div(manner.x.add(0.09)).pow2())
    .smoothstep(0.86, 1.2)
    .oneMinus()
    .mul(shade.lessThan(0).and(angry.not()).select(lid.smoothstep(0.2, 0.4).oneMinus(), 1));
  // A heavy upper lid with a crease under the brow, raw along the lashes, bruised below.
  const flesh = mix(vec3(0.2, 0.028, 0.024), v.greaterThan(0).select(vec3(0.17, 0.18, 0.085), vec3(0.15, 0.075, 0.05)), slit.smoothstep(0.05, 0.17))
    .mul(v.sub(0.23).abs().smoothstep(0.015, 0.075).mul(0.65).add(0.35))
    .mul(v.smoothstep(-0.3, 0.2).mul(0.45).add(0.6))
    .toVar();
  // A socket that is all painted keeps a dark red rim round the open eye; only the closed lid is green.
  // Above 1 the lid is bruised purple like the face round it.
  const hide = shade.greaterThan(1).select(vec3(0.088, 0.036, 0.046), vec3(0.115, 0.118, 0.045));
  const rim = lid.smoothstep(0.1, 0.5).mul(shade.abs().lessThan(0.05).or(shade.greaterThan(1)).select(1, 0));
  // Between 0.02 and 0.04 a red-brown lid, rounded over the ball, closes in that dark red rim.
  const round = shade.greaterThan(0.02).and(shade.lessThan(0.04));
  const bulge = u.div(0.6).pow2().add(v.sub(0.06).div(0.34).pow2()).smoothstep(0.1, 1).mul(0.62).oneMinus();
  const veiled = mix(flesh.mul(vec3(1.35, 0.86, 0.95)).mul(bulge), vec3(0.09, 0.012, 0.014), rim);
  const lids = mix(
    ink,
    shade.lessThan(-1).select(flesh, round.select(veiled, mix(hide, vec3(0.09, 0.012, 0.014), rim))),
    slit.smoothstep(0.03, shade.lessThan(-1).or(round).select(0.07, 0.2)),
  );
  const skin = own.select(mix(under, lids, ball), mix(under, mix(fold, ink, ridge), socket.smoothstep(0.79, 1.44).oneMinus().mul(shade)));
  const intensity = angry.select(1.62, pose.equal(expression.drift).select(0.36, lid)).mul(distant.mul(0.7).add(1));
  const core = u.add(0.05).pow2().add(v.pow2()).smoothstep(0.005, 0.115).oneMinus();
  return vec4(mix(skin, ink, iris), iris.mul(intensity).mul(own.and(shade.lessThan(-0.95).or(shade.abs().lessThan(0.01))).select(1.3, core.mul(1.4).add(0.52))));
}

/** A round glowing iris in the modelled socket: dark pupil, bright inner
 * ring and dark rim, with the upper lid closing over it. Without `irises` (0) the whole ball glows. */
function sculptedEyes(rgb: Node<'vec3'>, p: Node<'vec3'>, { angry, lid, pose }: Channels, irises: Node<'float'>) {
  const u = p.z.abs().sub(1),
    v = p.y;
  const distant = positionView.z.negate().smoothstep(5, 14);
  const opening = u.div(0.47).pow2().add(v.div(0.36).pow2()).smoothstep(0.86, 1.08).oneMinus();
  // Lids open early, so a hunter stares instead of squinting.
  const slope = angry.select(0.42, 0.2);
  const margin = mix(-0.34, 0.28, lid.mul(2.3).min(1)).sub(angry.select(0.15, 0.13)).add(u.mul(slope));
  const covered = v.sub(margin).smoothstep(-0.02, 0.03);
  const r = u.pow2().add(v.pow2()).sqrt().div(distant.mul(0.07).add(0.31));
  const disc = r.smoothstep(0.9, 1.05).oneMinus().max(irises.oneMinus());
  const pupil = r.smoothstep(0.24, 0.4).oneMinus().mul(distant.oneMinus()).mul(irises);
  const ring = r.sub(0.52).abs().smoothstep(0.02, 0.24).oneMinus();
  const rim = r.smoothstep(0.66, 0.96).mul(irises.mul(0.65).add(0.35));
  const threads = v.atan(u).mul(17).sin().mul(0.1).mul(distant.oneMinus());
  const glow = ring.mul(0.85).add(0.62).add(threads).mul(rim.mul(0.72).oneMinus()).mul(pupil.oneMinus());
  const spark = u.add(0.09).pow2().add(v.sub(0.11).pow2()).smoothstep(0.0012, 0.0035).oneMinus().mul(distant.oneMinus());
  const white = vec3(0.2, 0.034, 0.04).mul(v.smoothstep(-0.36, 0.3).mul(0.6).oneMinus());
  const lidSkin = vec3(0.105, 0.042, 0.055).mul(v.sub(margin).smoothstep(0, 0.09).mul(0.7).add(0.3));
  const ball = mix(mix(white, vec3(0.035, 0.002, 0.004), disc), vec3(0.9, 0.7, 0.62), spark);
  const intensity = angry.select(1.25, pose.equal(expression.drift).select(0.72, 1)).mul(distant.mul(0.6).add(1));
  const seen = opening.mul(covered.oneMinus());
  return vec4(mix(rgb, mix(ball, lidSkin, covered), opening), seen.mul(disc).mul(glow).mul(intensity));
}

/** Both crowd paths share this graph. Branch before evaluating detail for
 * resting instances and for fragments outside the front of the skull. */
export function infectedPortrait(packed: Node<'float'>, part: Node<'float'>, enabled: Node<'bool'>, skinned = true) {
  const frame = uniform(absent).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.frame ?? absent);
  const inverse = uniform(new Matrix4()).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.inverse ?? absent);
  const mouth = uniform(missing).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.mouth ?? missing);
  const sculpted = uniform(0).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.sculpted ?? 0);
  const manner = uniform(plain).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.manner ?? plain);
  const fade = uniform(new Vector2(1, 1)).onObjectUpdate(({ object }) => fits.get((object as Mesh).geometry)?.fade ?? whole);
  const code = packed.div(512).floor();
  const local = frame.mul(vec4(positionGeometry, 1)).xyz;
  const brute = mouth.w.lessThan(0);
  const shape = vec4(mouth.xyz, mouth.w.abs());
  const worn = code.greaterThan(0).and(mouth.y.greaterThan(0)).and(enabled);
  const active = worn.and(part.equal(3));
  // A negative mouth width marks a face whose atlas already paints its eyes and mouth: the jaw still works.
  const drawn = mouth.z.greaterThan(0);
  const position = (base: Node<'vec3'>) =>
    Fn(() => {
      const result = base.toVar();
      If(active, () => {
        const moved = inverse.mul(vec4(move(local, shape, sculpted, channels(code)), 1)).xyz;
        if (!skinned) result.assign(moved);
        else {
          // Long hair is cut off with the head but hangs on the chest: it stays there when the skull tilts,
          // or the lift for the overhead camera swings it through the back.
          const skin = attribute('_skin', 'vec4');
          const held = skin.y.add(skin.z).add(skin.w.fract()).oneMinus().smoothstep(0, 0.5);
          result.assign(mix(base, moved, held));
        }
      });
      return result;
    })();
  // One shared interpolator for the entire portrait. Every vertex of the figure carries its true face
  // coordinates: zeroing them off the head bent the triangles between the neck and the chest through the
  // face frame, which drew a strip of teeth along the collar. The paint bounds itself to the face.
  const moved = brute.select(drop(local, shape, code.mod(16).div(15)).hinge.mul(0.65), 0);
  const projected = varying(worn.select(vec4(local.x, local.y.sub(moved), local.z, code), vec4(0)));
  // Keep the atlas and iris in the material graph before shader compilation.
  const paint = Fn(([rgb, original]: [Node<'vec3'>, Node<'float'>]) => {
    const pos = projected.xyz.toVar();
    // Eyeballs of a self-painted face glow by themselves and go out with the body.
    // With a manner of their own they also have painted lids, and blink.
    const own = channels(projected.w.round());
    const blinking = manner.x.greaterThan(0).and(projected.w.greaterThan(0.5)).and(own.lid.lessThan(0.07));
    const slack = drawn.not().and(own.pose.equal(expression.slack));
    const eye = mouth.y.greaterThan(0).and(drawn.or(blinking.not())).select(original.mul(slack.select(own.lid, 1)), 0);
    const paintColor = rgb.toVar();
    const result = vec4(paintColor, eye).toVar();
    const shown = drawn
      .and(projected.w.greaterThan(0.5))
      .and(pos.x.greaterThan(manner.x.greaterThan(0).select(-0.95, -1.65)))
      .and(pos.z.abs().lessThan(2))
      .toVar();
    // Both branches read these. A node first used inside one branch stays unset in the other.
    const f = channels(projected.w.round());
    f.pose = f.pose.toVar();
    f.jaw = f.jaw.toVar();
    f.lid = f.lid.toVar();
    f.angry = f.angry.toVar();
    f.hurt = f.hurt.toVar();
    // Side by side, not nested: three.js sets up the body of an If twice, so each level of nesting doubles the build time.
    If(shown.and(sculpted.greaterThan(0.5)), () => {
      result.assign(sculptedEyes(paintColor, pos, f, fade.x));
    });
    If(shown.and(sculpted.lessThanEqual(0.5)), () => {
      result.assign(eyes(mouthPaint(paintColor, pos, shape, manner, f, brute, fade.y.lessThan(0).select(f.jaw.smoothstep(0.2, 0.42).oneMinus(), fade.y), fade.y.lessThan(-1), fade.y.lessThan(-2)), pos, manner, f, brute, fade.x));
    });
    return result;
  });
  return { position, paint, code: projected.w, eyeballs: drawn.not() };
}
