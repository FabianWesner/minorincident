// @ts-nocheck
// One shading function per material class. Everything is in world space and in metres.
import { BufferAttribute, Color, DoubleSide, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import {
  Fn, abs, atan, attribute, cameraPosition, cos, cross, dFdx, dFdy, dot, exp, exp2, float, floor, fract, frontFacing, fwidth, inverseSqrt, length, luminance, max, min, mix,
  mx_noise_float, normalWorldGeometry, normalize, positionView, positionWorld, pow, reflect, refract, sign, sin, smoothstep, sqrt, step, tangentWorld, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { RigLight } from './light';
import type { Ball } from './prepare';
import { readWeaves, weaves, weaveTexture } from './weave';

export const classes = ['skin', 'hair', 'cloth', 'denim', 'leather', 'rubber', 'metal', 'teeth', 'eye', 'cornea', 'emissive', /* several classes in one mesh, named per vertex by `_surface` */ 'figure'] as const;
export type SurfaceClass = (typeof classes)[number];
export const classOf = (name: string): SurfaceClass => classes.find(c => new RegExp('^' + c + '([^a-z]|$)', 'i').test(name)) ?? 'cloth';

/** The class as a vertex attribute, for the crowd's single material. */
export const classed = (g, kind: string) => {
  const own = kind === 'figure' && g.attributes._surface;
  if (own) {
    const k = Array.from({ length: own.count }, (_, i) => classes[Math.round(own.getX(i)) % 16]).flatMap(c => [c === 'skin', c === 'hair', c === 'cloth' || c === 'denim', /eye|rubber|leather|metal/.test(c)].map(Number));
    return void g.setAttribute('_kind', new BufferAttribute(Float32Array.from(k), 4));
  }
  const k = [kind === 'skin', kind === 'hair', kind === 'cloth' || kind === 'denim', /eye|rubber|leather|metal/.test(kind)].map(Number);
  g.setAttribute('_kind', new BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 4 }, (_, i) => k[i & 3]), 4));
};
/** Roughness, reflectance at normal incidence, fuzz: what a class is without an ORM map. */
const defaults: Record<string, [number, number, number]> = {
  skin: [0.42, 0.034, 0.0],
  hair: [0.38, 0.046, 0.0],
  cloth: [0.86, 0.035, 0.55],
  denim: [0.8, 0.035, 0.4],
  leather: [0.44, 0.045, 0.05],
  rubber: [0.55, 0.04, 0.0],
  metal: [0.3, 0.9, 0.0],
  teeth: [0.2, 0.05, 0.0],
  figure: [0.8, 0.04, 1],
};
export type Maps = { /** The shared grain, for a packed figure (filmpack). */ fleck?: unknown; /** Which area a corner belongs to (crowd.ts), and the way from the colour of the picture to what the figure wears there. */ area?: () => unknown; wear?: (area: unknown) => unknown; /** Its corners know the way of the hair. */ grain?: boolean; /** For figures a hand high in the picture: one shader for all classes, see `distant`; 2: half as large again. */ far?: 0 | 1 | 2; /** Factor on the painted roughness, may exceed 1. */ roughen?: number; /** A sick eye, 0 to 1: red threads in the white, a milky veil over iris and pupil. */ veins?: number; cloud?: number; map?; normalMap?; ormMap?; color?: Color; vertexColors?: boolean; /** Bump taken from the painted colour, metres. */ paintBump?: number; /** Bright red paint shines (the game's painted zombie eyes). */ glow?: boolean; /** Colour from a node instead of a picture. */ paintNode?; /** The picture runs along the locks. */ locks?: boolean; /** Hair cards: the picture's alpha cuts the shape (glTF alphaMode MASK). */ cutout?: number; /** The material's own roughness where there is no ORM picture. */ rough?: number; /** Threads: see readWeaves. */ weaves?: string; /** Eyeballs at rest, for the wet line of the lids. */ balls?: Ball[]; /** Eyes: a soft round light instead of the window shape of the lamps. */ round?: boolean; /** Eyes: height of the upper lid over x, per eye: y = a + b x + c x x in eyeball radii. */ lids?: Vector3[]; /** Skin: colour that glowing eyes throw on the lids by night. */ shed?: Color; /** Eyes: light from inside the iris (0 = none). */ eyeGlow?: number; /** Eyes: tint of the white. */ eyeWhite?: Color; /** 0 to 1: how much a hit lights up the figure's own colours for a moment. */ flash?; /** Cloth at toy scale: width of one stitch in metres (denim: of one thread; material extras `knit`). */ knit?: number };
export type Shared = { light: RigLight; crowdHair?: boolean; ao: { value }; detail; /** Materials that all figures share. */ kept?: Map; /** Draws equal figures together. */ crowd?: import('./crowd').Crowd };

/** What only one figure's own pictures, colours and places make different: read at each draw from the material that is drawn. So figures whose
 * materials are otherwise the same share one shader and its node graph, which is a quarter of a second to build (`alike`, Crowd.twin). */
const mine = (maps: Maps, of: (m: Maps) => unknown) => uniform(of(maps)).onObjectUpdate(({ material }) => of(material.userData.maps ?? maps));
const picture = (maps: Maps, key: 'map' | 'normalMap' | 'ormMap', at = uv(), level?) => {
  const t = level === undefined ? texture(maps[key], at) : texture(maps[key], at, level), update = t.update;
  // Built, a picture calls itself still.
  Object.defineProperty(t, 'updateType', { get: () => 'object', set() {} });
  t.update = function ({ material }) { t.value = (material.userData.maps ?? maps)[key]; update.call(t); };
  return t;
};
const varied = ['knit', 'silk', 'paintBump', 'color', 'rough', 'roughen', 'shed', 'iris', 'irisColor', 'eyeGlow', 'eyeWhite', 'veins', 'cloud', 'lids', 'balls', 'pupil'];
/** The same text for all materials that may share a shader. */
export const alike = (kind: SurfaceClass, maps: Maps) => kind + JSON.stringify(Object.keys(maps).filter(k => k !== 'lamp').sort().map(k => {
  const x = maps[k];
  if (!x) return 0;
  if (x.isTexture) return [k, x.format, x.type, x.colorSpace, k === 'fleck' && x.uuid];
  return [k, varied.includes(k) ? x.length ?? 1 : typeof x === 'function' ? 1 : x.uuid ?? x];
}));

/** Karis' fit of the split-sum table. */
const reflectance = (f0, rough, nv) => {
  const r = vec4(-1, -0.0275, -0.572, 0.022).mul(rough).add(vec4(1, 0.0425, 1.04, -0.04));
  const a = min(r.x.mul(r.x), exp2(nv.mul(-9.28))).mul(r.x).add(r.y);
  return f0.mul(a.mul(-1.04).add(r.z)).add(a.mul(1.04).add(r.w));
};
/** The brightest that metal mirrors without being held back (1: white). */
const glare = 0.6;
/** Tilt a normal by a height in metres (Mikkelsen 2010). */
const bump = (n, height) => {
  const px = dFdx(positionWorld), py = dFdy(positionWorld);
  const a = cross(py, n), b = cross(n, px), det = dot(px, a);
  return normalize(abs(det).mul(n).sub(sign(det).mul(dFdx(height).mul(a).add(dFdy(height).mul(b)))));
};
/** Normal map without stored tangents, so tangents stay free for the hair direction and the axis of the eye. */
/** Only two parts of a slope are read, the third follows from them: packed pictures have no room for it (filmpack). `more`: finer slopes on top. */
const mapped = (n, maps: Maps, strength = 1, more = vec2(0)) => {
  const s = picture(maps, 'normalMap').xy.mul(2).sub(1).toVar(), m = vec3(s.add(more), sqrt(max(float(1).sub(dot(s, s)), 0))).toVar(), st = uv();
  const q0 = dFdx(positionWorld), q1 = dFdy(positionWorld), s0 = dFdx(st), s1 = dFdy(st);
  const a = cross(q1, n), b = cross(n, q0);
  const t = a.mul(s0.x).add(b.mul(s1.x)).toVar(), k = a.mul(s0.y).add(b.mul(s1.y)).toVar();
  const l = inverseSqrt(max(max(dot(t, t), dot(k, k)), 1e-20));
  return normalize(t.mul(m.x.mul(l).mul(strength)).add(k.mul(m.y.negate().mul(l).mul(strength))).add(n.mul(m.z)));
};
/** Occlusion that takes the colour of what surrounds it (Jimenez 2016). */
const bounce = (ao, albedo) => {
  const a = albedo.mul(2.0404).sub(0.3324), b = albedo.mul(-4.7951).add(0.6417), c = albedo.mul(2.7552).add(0.6903);
  return max(vec3(ao), a.mul(ao).add(b).mul(ao).add(c).mul(ao));
};
const wrap = (nl, w) => nl.add(w).div(w.add(1)).saturate().pow(w.mul(0.6).add(1));

/** How much each of the three rest planes counts (seen along x, y, z): by the smooth rest normal, so that a pattern melts from one plane into the next. */
const planes = power => {
  const nx = attribute('_info', 'vec4').z, ny = attribute('_info', 'vec4').w, n = vec3(nx, ny, sqrt(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)).max(0)));
  const k = pow(n.max(0.001), vec3(power)).toVar();
  k.divAssign(k.x.add(k.y).add(k.z));
  return k;
};
/** Metres of cloth under one pixel, by the smooth form. The derivative of the position is one value per flat triangle, so the threads ended at the edges of triangles. */
const footprint = () => {
  const z = positionView.z.abs(), s = positionView.x.div(z), V = normalize(cameraPosition.sub(positionWorld));
  return length(vec2(dFdx(s), dFdy(s))).mul(z).div(abs(dot(normalize(normalWorldGeometry), V)).max(0.35));
};
/** Yarn over and under, projected from three sides. Returns a height in metres, 0 when too small to see. `twill` is 0 or 1; both may differ per vertex. */
const woven = (twill, thread) => {
  const p = attribute('_rest', 'vec3'), k = planes(9), seen = smoothstep(0.2, 0.08, footprint().div(thread)).toVar();
  const side = plane => { // height, over
    const q = plane.div(thread).toVar(), cell = floor(q), f = fract(q).sub(0.5);
    const over = mix(fract(cell.x.add(cell.y).mul(0.5)).mul(2), step(2, fract(cell.x.add(cell.y).div(4)).mul(4)), twill);
    const across = mix(f.y, f.x, over), along = mix(f.x, f.y, over);
    return vec2(sqrt(max(float(1).sub(across.mul(across).mul(3.6)), 0)).mul(cos(along.mul(2.6))), over);
  };
  const t = side(p.zy).mul(k.x).add(side(p.xz).mul(k.y)).add(side(p.xy).mul(k.z)).toVar();
  return { height: t.x.mul(seen).mul(thread).mul(0.32), shade: mix(1, t.x.mul(0.5).add(0.66), seen), warp: t.y, seen };
};

/** Threads from the tiling texture, projected along the two axes the cloth faces most at rest. */
const threads = (N, albedo, spec: string) => {
  const list = readWeaves(spec), p = attribute('_rest', 'vec3');
  const layer = float(-1).toVar(), size = float(0.02).toVar(), strength = float(0).toVar();
  const take = (w, amount) => {
    const on = amount.greaterThan(strength);
    layer.assign(on.select(float(w.layer), layer));
    size.assign(on.select(float(w.size), size));
    strength.assign(on.select(amount, strength));
  };
  // The painted colour is the mask: hue and saturation decide, light and dirt hardly. Stitches and prints in another colour stay plain.
  const chroma = c => vec3(c).div(max(max(vec3(c).r, vec3(c).g), max(vec3(c).b, 0.02)));
  for (const { weave, color } of list) {
    const w = weaves[weave];
    if (!color) take(w, float(w.strength * 0.02));
    else {
      const key = new Color(color), top = Math.max(key.r, key.g, key.b, 0.02), bright = luminance(albedo).sub(luminance(vec3(key.r, key.g, key.b))).abs();
      const off = length(chroma(albedo).sub(vec3(key.r / top, key.g / top, key.b / top))).add(bright.mul(0.6));
      take(w, smoothstep(0.42, 0.2, off).mul(w.strength));
    }
  }
  const plain = list.find(l => !l.color);
  if (plain) strength.assign(max(strength, layer.equal(weaves[plain.weave].layer).select(weaves[plain.weave].strength, 0)));
  const nr = normalize(cross(dFdx(p), dFdy(p))).abs().toVar();
  const k = pow(nr, vec3(6)).toVar();
  k.divAssign(k.x.add(k.y).add(k.z));
  const read = q => texture(weaveTexture(), q.div(size)).depth(layer.max(0));
  const a = read(p.zy), b = read(p.xz), c = read(p.xy);
  const t = a.mul(k.x).add(b.mul(k.y)).add(c.mul(k.z)).toVar();
  // Slopes back to metres: along the rest axes, carried over to the posed surface by the derivatives of both positions.
  const sa = a.xy.sub(0.5).mul(2).mul(k.x), sb = b.xy.sub(0.5).mul(2).mul(k.y), sc = c.xy.sub(0.5).mul(2).mul(k.z);
  const g = vec3(sb.x.add(sc.x), sa.y.add(sc.y), sa.x.add(sb.y)).toVar();
  const seen = smoothstep(0.16, 0.03, length(fwidth(p)).div(size)).mul(strength).toVar();
  const px = dFdx(positionWorld), py = dFdy(positionWorld), u = cross(py, N), v = cross(N, px), det = dot(px, u);
  const hx = dot(g, dFdx(p)), hy = dot(g, dFdy(p));
  return { normal: normalize(abs(det).mul(N).sub(sign(det).mul(hx.mul(u).add(hy.mul(v))).mul(seen.mul(1.7)))), shade: mix(1, t.w.mul(2), seen.mul(0.8)), seen };
};
/** Knitted stitches: columns of little V, every stitch its own shade, projected from three sides that melt into each other by the smooth rest normal. */
const knitted = size => {
  const p = attribute('_rest', 'vec3'), wave = mx_noise_float(p.mul(float(0.16).div(size))).mul(0.7).toVar(); // no machine-straight columns
  const k = planes(9);
  const seen = smoothstep(0.26, 0.13, footprint().div(size).mul(1.13)).toVar(); // two legs to a stitch: gone before a leg is a pixel wide, or bands swim over the cloth
  const side = plane => {
    const q = plane.div(vec2(size, float(size).mul(0.9))).add(vec2(wave, 0)).toVar();
    const x = fract(q.x).sub(0.5), y = q.y.add(abs(x).mul(1.5)).toVar();
    const across = abs(x).sub(0.25).mul(4), along = fract(y).sub(0.5).mul(2);
    const h = max(float(1).sub(across.mul(across)), 0).mul(max(float(1).sub(along.mul(along)), 0));
    const own = fract(floor(q.x).mul(12.9898).add(floor(y).mul(78.233)).add(sign(x).mul(3.7)).sin().mul(43758.5453));
    return vec2(h, own);
  };
  const t = side(p.zy).mul(k.x).add(side(p.xz).mul(k.y)).add(side(p.xy).mul(k.z)).toVar();
  return { height: t.x.mul(seen).mul(size).mul(0.14), shade: mix(1, t.x.mul(0.45).add(0.76).mul(t.y.mul(0.3).add(0.85)), seen), warp: t.y.greaterThan(0.6).select(0, 1), seen };
};

/** `size`: the pupil's, where many are drawn at once and each brings its own. */
export function filmMaterial(kind: SurfaceClass, maps: Maps, shared: Shared, size?) {
  const m = new MeshBasicNodeMaterial();
  m.name = 'film_' + kind;
  m.userData.maps = maps;
  m.userData.alike = alike(kind, maps);
  m.side = DoubleSide;
  // Life opens and shrinks it per figure: userData.pupilSize.value.
  // Copies of a figure share the material; each eye mesh may carry its own size in userData.pupil.
  const pupil = size ?? uniform(maps.pupil ?? 0.42).onObjectUpdate(({ object }) => object.userData.pupil);
  if (kind === 'eye' || kind === 'emissive') { m.userData.pupilSize = pupil; m.colorNode = vec4(eyeball(kind, maps, shared, pupil)(), 1); }
  else m.colorNode = vec4(hit((maps.far ? distant : surface)(kind, maps, shared)(), maps), maps.cutout ? picture(maps, 'map').a : 1);
  // The iris is made by the shader of the eye, no picture has it.
  m.userData.again = (own, plain, wear, flash) => filmMaterial(kind, { ...maps, far: plain && kind !== 'eye' ? plain : maps.far, wear, flash }, shared, own);
  if (maps.cutout) {
    m.alphaTest = maps.cutout;
    m.userData.cut = { map: maps.map, at: maps.cutout };
    m.alphaToCoverage = true;
  }
  return m;
}
/** As the game's crowd shows a hit: the own colours light up, pale ones less, or they would burn out; dark cloth a little more than there, to be seen as well. */
const hit = (c, maps: Maps) => { if (!maps.flash) return c; const own = base(maps).toVar(); return c.add(own.add(0.004).mul(own.oneMinus().max(0)).mul(1.35).mul(maps.flash)); };
/** Class and stitch, without the number of the area. */
const classIn = s => vec2(s.x.add(0.5).mod(16).floor(), s.y);
const flip = n => normalize(n).mul(frontFacing.select(1, -1));

function base(maps: Maps) {
  if (maps.paintNode) return maps.paintNode;
  let c = vec3(1);
  if (maps.map) c = picture(maps, 'map').rgb;
  if (maps.color) c = c.mul(mine(maps, m => m.color));
  if (maps.vertexColors) c = c.mul(attribute('color', 'vec3'));
  if (!maps.wear || !maps.area) return c;
  // The picture is so much of the garment's own colour and a rest: folds and wear are more or less of that colour, dirt and prints are the
  // rest. Only the colour is exchanged. Without another colour the share is 0 and the picture stays what it is.
  const turn = maps.wear(maps.area()), paint = vec3(c).toVar(), share = luminance(paint).add(dim).mul(turn.w).toVar();
  // What is several times as light as the garment is none of its folds but something else, a pale heel or a print, and keeps its own colour.
  return paint.add(turn.xyz.mul(share.min(2.5)).mul(smoothstep(2.5, 4, share).oneMinus())).max(0);
}
/** Keeps very dark garments from flickering between black and bright when they turn into light ones. */
export const dim = 0.02;

const surface = (kind: SurfaceClass, maps: Maps, { light, ao, crowdHair }: Shared) => Fn(() => {
  const [rough0, f1, fuzz1] = defaults[kind];
  // Several classes in one mesh: whole numbers per triangle. Pictures and slopes are read everywhere, only what follows from them differs,
  // because the graphics card wants no derivatives inside a branch.
  const own = kind === 'figure' ? classIn(attribute('_surface', 'vec2')).toVar() : null, is = (name: SurfaceClass) => step(own.x.sub(classes.indexOf(name)).abs(), 0.5).toVar();
  const cloth = own && is('cloth'), denim = own && is('denim'), teeth = own && is('teeth'), leather = own && is('leather'), woolly = own && cloth.add(denim).toVar();
  const f0 = own ? float(0.04).sub(woolly.mul(0.005)).add(leather.mul(0.005)).add(teeth.mul(0.01)) : f1, fuzz = own ? cloth.mul(0.55).add(denim.mul(0.4)).add(leather.mul(0.05)) : fuzz1;
  // A packed picture is too small for the finest grain of cloth. One tile (512 x 96 of the 2048 pixels it was cut from) gives it back to everybody; how much stands above class and area.
  const fleck = own && maps.fleck ? texture(maps.fleck, uv().mul(vec2(4, 2048 / 96))).xyz.sub(0.5).mul(attribute('_surface', 'vec2').x.add(0.5).div(256).floor().mul(0.17)).mul(woolly).toVar() : null;
  const V = normalize(cameraPosition.sub(positionWorld)).toVar();
  const G = flip(normalWorldGeometry).toVar(); // smooth form
  const N = G.toVar(); // form with detail
  const info = attribute('_info', 'vec4'); // curvature 1/m, closeness to the eyeball, |x| and |y| of the rest normal
  const albedo = base(maps).toVar(), painted = maps.wear ? vec3(base({ ...maps, wear: undefined })).toVar() : albedo; // the thread belongs to the colour of the picture, whatever is worn
  const rough = (maps.rough === undefined ? float(rough0) : mine(maps, m => m.rough)).toVar(), metal = float(kind === 'metal' ? 1 : 0).toVar(), cavity = float(1).toVar();
  if (maps.ormMap) {
    const orm = picture(maps, 'ormMap');
    cavity.assign(orm.r);
    rough.assign((maps.roughen ? orm.g.mul(mine(maps, m => m.roughen)) : orm.g).clamp(0.08, 1));
    metal.assign(orm.b);
  }
  if (kind === 'teeth') rough.assign(max(rough, 0.34)); // enamel in a mouth, not chrome
  if (maps.normalMap) N.assign(mapped(N, maps, maps.silk ? 0.55 : 1, fleck?.xy)); // full depth looks like wood grain on hair close up
  if (own) rough.assign(max(rough, teeth.mul(0.34)));
  if (maps.paintBump) N.assign(bump(N, luminance(picture(maps, 'map', uv(), 1).rgb).sqrt().mul(mine(maps, m => m.paintBump))));
  if (fleck) albedo.mulAssign(fleck.z.mul(0.4).add(1));
  if (own && maps.weaves) {
    const t = threads(N, painted, maps.weaves);
    N.assign(normalize(mix(N, t.normal, woolly)));
    albedo.mulAssign(mix(1, t.shade, woolly));
  } else if (own) {
    const stitch = own.y.greaterThan(0).select(own.y, denim.greaterThan(0.5).select(0.0017, 0.0014)).toVar(), knit = cloth.mul(step(1e-5, own.y)).toVar();
    const a = knitted(stitch), b = woven(denim, stitch), noise = mx_noise_float(attribute('_rest', 'vec3').mul(420)).abs().mul(0.00035).mul(smoothstep(0.7, 0.2, length(fwidth(attribute('_rest', 'vec3').mul(420)))));
    N.assign(bump(N, mix(b.height, a.height, knit).mul(woolly).add(noise.mul(leather))));
    albedo.mulAssign(mix(1, mix(b.shade, a.shade, knit), woolly));
    albedo.assign(mix(albedo, albedo.mul(0.75).add(0.05), b.warp.oneMinus().mul(b.seen).mul(0.55).mul(denim)));
  } else if (maps.weaves && (kind === 'cloth' || kind === 'denim')) {
    const t = threads(N, painted, maps.weaves);
    N.assign(t.normal);
    albedo.mulAssign(t.shade);
  } else if (kind === 'cloth' || kind === 'denim') {
    const width = maps.knit ? mine(maps, m => m.knit) : undefined;
    const weave = width && kind === 'cloth' ? knitted(width) : woven(kind === 'denim' ? 1 : 0, kind === 'denim' ? (width ?? 0.0017) : 0.0014);
    N.assign(bump(N, weave.height));
    albedo.mulAssign(weave.shade);
    if (kind === 'denim') albedo.assign(mix(albedo, albedo.mul(0.75).add(0.05), weave.warp.oneMinus().mul(weave.seen).mul(0.55)));
  }
  if (kind === 'leather') {
    const p = attribute('_rest', 'vec3').mul(420), seen = smoothstep(0.7, 0.2, length(fwidth(p)));
    N.assign(bump(N, mx_noise_float(p).abs().mul(0.00035).mul(seen)));
  }
  let near; // distance to the closest eyeball in its radii
  if (kind === 'skin') {
    // Pores: only the highlight sees them.
    const p = attribute('_rest', 'vec3').mul(900), seen = smoothstep(0.9, 0.25, length(fwidth(p)));
    N.assign(bump(N, mx_noise_float(p).mul(0.00005).mul(seen)));
    // The tear line: a millimetre where the lid touches the ball, per pixel. Per vertex it smeared over whole triangles and polished the bags.
    const at = attribute('_rest', 'vec3'), wet = float(0).toVar(), balls = (maps.balls ?? []).map((_, i) => ({ centre: mine(maps, m => m.balls[i].centre), radius: mine(maps, m => m.balls[i].radius) }));
    near = float(9).toVar();
    for (const b of balls)
      wet.assign(max(wet, smoothstep(1.05, 1.015, length(at.sub(b.centre)).div(b.radius)).mul(step(b.centre.z, at.z))));
    for (const b of maps.shed ? balls : []) near.assign(min(near, length(at.sub(b.centre)).div(b.radius)));
    rough.assign(mix(rough, 0.2, wet));
    albedo.assign(mix(albedo, albedo.mul(vec3(1, 0.84, 0.82)), wet.mul(0.5)));
  }
  // Painted eyes: the only light in a dead face.
  const ember = maps.glow ? smoothstep(0.42, 0.75, albedo.r.sub(max(albedo.g, albedo.b).mul(1.6))).toVar() : null;
  // The glow of the eyes on the face around them, not on the lids: a lid drawn over the ball turned into a red mask.
  const shed = maps.shed && near ? mine(maps, m => m.shed).mul(exp(near.sub(1).max(0).mul(-3.4))).mul(light.ember.sub(1).max(0)).mul(albedo.mul(0.85).add(0.05)).mul(smoothstep(1.05, 1.35, near)) : null;
  const done = c => (ember ? c.add(albedo.mul(vec3(1, 0.5, 0.4)).mul(ember).mul(5)) : shed ? c.add(shed) : c);
  // Where the normal turns within a pixel the highlight widens instead of sparkling (Kaplanyan 2016): small figures, thick folds.
  const turnX = dFdx(N), turnY = dFdy(N);
  rough.assign(sqrt(sqrt(pow(rough, 4).add(dot(turnX, turnX).add(dot(turnY, turnY)).mul(0.5).min(0.18)).min(1))));
  const nv = dot(N, V).abs().clamp(0.02, 1).toVar();
  const occ = ao.value.mul(cavity).toVar();
  const K = light.keyDir, R = light.rimDir;
  const kl = dot(N, K).toVar(), rl = dot(N, R).toVar();
  const gk = dot(G, K).toVar(), gr = dot(G, R).toVar();
  // Soft materials: past the terminator the receiver moves towards the light, or the body's own shadow would cut the glow off.
  const reach = kind === 'skin' ? 0.03 : 0.012;
  const from = d => positionWorld.add(G.mul(dot(G, d).abs().oneMinus().mul(0.007).add(0.003))).add(d.mul(smoothstep(0.25, -0.2, dot(G, d)).mul(reach)));
  const sub = positionWorld.sub(G.mul(0.0015));
  const thin = kind === 'skin' || kind === 'hair' || kind === 'teeth';
  const ks = vec2(light.key.look(from(K), G), thin ? light.key.body(sub) : 0).toVar(), rs = vec2(light.rim.look(from(R), G, 10, 6), thin ? light.rim.body(sub) : 0).toVar();
  const out = vec3(0).toVar();
  const so = pow(nv.add(occ), exp2(rough.mul(-16).sub(1))).sub(1).add(occ).saturate().toVar();
  const horizon = smoothstep(-0.12, 0.12, gk), horizonR = smoothstep(-0.12, 0.12, gr);

  if (kind === 'hair') {
    // Two shifted lobes along the lock (after Scheuermann 2004): the first white, the second in the colour of the hair.
    const T0 = tangentWorld.toVar();
    const T = normalize(T0.sub(G.mul(dot(T0, G)))).toVar();
    const p = attribute('_rest', 'vec3');
    // Hair with painted flow has its picture laid out lock by lock, across in x and along in y: strands are columns there.
    const st = uv();
    const strand = (maps.silk && maps.map ? picture(maps, 'map').r.sub(0.69).mul(9).clamp(-1, 1) : maps.locks // the baked sheet knows its strands, noise would cost more
      ? mx_noise_float(vec2(st.x.mul(620), st.y.mul(5))).mul(0.6).add(mx_noise_float(vec2(st.x.mul(1500), st.y.mul(9).add(7))).mul(0.6))
      : mx_noise_float(vec3(dot(p, vec3(310, 90, 260)), dot(p, vec3(60, 22, -80)), dot(p, vec3(250, 60, -330))))).toVar();
    const seen = maps.silk ? float(1) : maps.locks ? smoothstep(1.1, 0.3, fwidth(st.x).add(fwidth(st.y).mul(0.02)).mul(900)) : smoothstep(0.012, 0.002, length(fwidth(p)));
    const fine = strand.mul(seen);
    const lobe = (d, shift, power) => {
      const t = normalize(T.add(N.mul(shift.add(fine.mul(0.09)))));
      const th = dot(t, normalize(V.add(d))), s = sqrt(max(float(1).sub(th.mul(th)), 0));
      return smoothstep(-1, 0, th).mul(pow(s, power));
    };
    // The strands of the sheet are painted on average 0.68 below its middle, so the numbers for silk keep the mean brightness; more contrast looks like wood grain.
    const tone = albedo.mul(fine.mul(maps.silk ? 0.05 : maps.locks ? 0.2 : 0.1).add(maps.silk ? 0.87 : 1)).toVar();
    // Only some strands of a lock catch the light.
    const glint = smoothstep(-0.55, 0.6, fine).mul(maps.silk ? 0.53 : 1.3).add(maps.silk ? 0.62 : 0.25);
    const sheen = sqrt(tone.max(1e-4)).mul(vec3(1.05, 0.97, 0.92));
    const lit = (d, c, nl, vis) => {
      const facing = smoothstep(-0.25, 0.55, nl);
      const through = pow(max(dot(V, d.negate()), 0), 3).mul(exp(vis.y.mul(-26))).mul(1.3);
      const diffuse = tone.mul(wrap(nl, vec3(0.42, 0.34, 0.28))).mul(vis.x);
      const first = mix(sheen, vec3(1), 0.18).mul(lobe(d, float(-0.09), 70).mul(0.24)).mul(glint), second = sheen.mul(lobe(d, float(0.13), 18).mul(0.3)).mul(tone.add(0.12).mul(1.7)).mul(glint.mul(0.5).add(0.5));
      if (maps.silk) {
        // Silk: one broad band across every lock, read from its round form, broken only slightly by the strands.
        const h = normalize(V.add(d)), t = normalize(T.add(G.mul(fine.mul(0.05).sub(0.06)))), th = dot(t, h), s = float(1).sub(th.mul(th)).max(0);
        const across = pow(dot(G, h).max(0), 2.5), band = pow(s, 14).mul(across).mul(glint).mul(mine(maps, m => m.silk));
        const core = pow(s, 60).mul(across).mul(glint.mul(glint)).mul(mine(maps, m => m.silk));
        return c.mul(diffuse.add(sheen.mul(tone.add(0.10)).mul(band).mul(1.5).add(mix(sheen, vec3(1), 0.12).mul(core).mul(0.20)).mul(facing).mul(vis.x)).add(tone.mul(through)));
      }
      return c.mul(diffuse.add(first.add(second).mul(facing).mul(vis.x)).add(tone.mul(through)));
    };
    out.addAssign(lit(K, light.keyColor, kl, ks)).addAssign(lit(R, light.rimColor.mul(light.rimHair), rl, rs));
    out.addAssign(tone.mul(light.figure(normalize(N.add(V.mul(0.2))))).mul(bounce(occ, tone)));
    if (crowdHair) {
      // Under a hat both lamps can be occluded. A broad reflection from
      // above the viewer still follows the normals and the painted strands,
      // even when a dark wardrobe tint has taken the diffuse down to zero.
      // Only hair that is itself nearly black, and in its own hue: on brown and red locks a white veil looks like ash.
      const most = max(tone.r, max(tone.g, tone.b));
      const own = mix(vec3(0.88, 0.93, 1), tone.add(0.004).div(most.add(0.004)), smoothstep(0.004, 0.03, most));
      const dark = smoothstep(0.012, 0.095, luminance(out)).oneMinus().mul(smoothstep(0.03, 0.12, most).oneMinus());
      const facing = dot(G, normalize(V.add(vec3(0, 0.65, 0)))).max(0);
      const soft = facing.mul(facing).mul(0.032).add(0.007);
      out.addAssign(own.mul(soft).mul(glint).mul(dark).mul(occ));
    }
    // Surroundings mirrored by a cylinder: the normal swings towards the eye around the strand.
    const cyl = normalize(mix(N, cross(T, cross(V, T)).normalize(), 0.55));
    const bent = normalize(cyl.add(T.mul(fine.mul(0.04))));
    out.addAssign(light.mirror(reflect(V.negate(), bent), float(0.55), float(0), float(0), so).mul(reflectance(vec3(f0), float(0.55), nv)).mul(sheen).mul(glint.mul(0.9)));
    return out;
  }
  if (kind === 'skin' || kind === 'teeth') {
    // Red travels furthest under skin: it sees the smooth form, blue sees every pore. Tight curves scatter around the terminator.
    const curve = info.x.max(0).mul(0.0085).clamp(0, 0.8);
    const warm = smoothstep(0.75, 1.5, albedo.r.div(max(albedo.g, 0.02))); // living skin reddens, dead skin does not
    const far = mix(vec3(0.75, 0.9, 0.5), vec3(1, 0.5, 0.38), warm).toVar();
    const w = far.mul(curve.mul(0.62).add(0.2)).toVar();
    const lit = (d, c, vis) => {
      const n = vec3(dot(normalize(mix(G, N, 0.2)), d), dot(normalize(mix(G, N, 0.5)), d), dot(normalize(mix(G, N, 0.8)), d));
      // A cast shadow bleeds red at its edge, for the same reason.
      const soft = vec3(pow(vis.x, mix(1, 0.82, warm)), pow(vis.x, 0.95), vis.x);
      const front = wrap(n, w).mul(soft);
      // Ears, nostrils, fingers: what a centimetre of flesh lets through.
      const back = exp(vis.y.negate().div(far.mul(0.009).add(0.0015))).mul(smoothstep(0.1, -0.55, dot(G, d)));
      return c.mul(albedo.mul(front).add(sqrt(albedo.max(1e-4)).mul(far).mul(back).mul(0.42)));
    };
    out.addAssign(lit(K, light.keyColor, ks)).addAssign(lit(R, light.rimColor, rs));
    const fillN = vec3(light.figure(G).r, light.figure(normalize(G.add(N))).g, light.figure(N).b);
    out.addAssign(albedo.mul(fillN).mul(bounce(occ, albedo.mul(mix(1, 1.08, warm)).min(0.95))));
    // A broad sheen everywhere; the tight gloss only where the roughness says oil (below 0.45). Coarse folds shine by their smooth form.
    const oil = smoothstep(0.5, 0.3, rough);
    const M = normalize(mix(G, N, mix(0.35, 1, oil))), r = reflect(V.negate(), M), wideR = rough.mul(1.2).min(1);
    const a = light.mirror(r, wideR, ks.x.mul(horizon), rs.x.mul(horizonR), so);
    out.addAssign(a.mul(reflectance(vec3(f0), wideR, nv)).mul(mix(0.62, 0.55, oil)));
    const b = light.mirror(r, rough.mul(0.7), ks.x.mul(horizon), rs.x.mul(horizonR), so);
    out.addAssign(b.mul(reflectance(vec3(f0), rough.mul(0.7), nv)).mul(oil.mul(0.24)));
    // Down on the skin catches light at the outline.
    out.addAssign(albedo.mul(light.figure(N)).mul(pow(nv.oneMinus(), 4).mul(0.35)).mul(occ));
    return done(out);
  }
  // Cloth, leather, rubber, metal.
  const soft = kind === 'cloth' || kind === 'denim';
  const w = own ? vec3(woolly.mul(0.11).add(0.03).add(teeth.mul(0.3))) : vec3(soft ? 0.14 : 0.03);
  const matte = albedo.mul(metal.oneMinus());
  out.addAssign(matte.mul(light.keyColor.mul(wrap(kl, w)).mul(ks.x).add(light.rimColor.mul(wrap(rl, w)).mul(rs.x)).add(light.figure(N).mul(bounce(occ, albedo)))));
  const F = mix(vec3(own ? f0 : f0 > 0.5 ? 0.04 : f0), albedo, metal);
  const shine = light.mirror(reflect(V.negate(), N), rough, ks.x.mul(horizon), rs.x.mul(horizonR), so).mul(reflectance(F, rough, nv)).toVar();
  // The flat side of a blade shows a whole lamp at once for a single picture of a swing: a white flash. Metal keeps its glints up to
  // `glare`; beyond it they grow ever slower, towards twice that.
  const peak = max(shine.r, max(shine.g, shine.b)).max(1e-3), over = peak.sub(glare).max(0);
  out.addAssign(shine.mul(mix(1, peak.min(glare).add(over.div(over.div(glare).add(1))).div(peak), metal)));
  if (fuzz) {
    // Fibre ends stand off the cloth and light up where it turns away (inverted Gaussian, after Estevez and Kulla 2017).
    const tint = mix(vec3(luminance(albedo)), albedo, 0.65).mul(0.8).add(0.05);
    const nap = (d, c, nl, vis) => {
      const h = normalize(V.add(d)), nh = dot(N, h).clamp(0, 1), s = sqrt(float(1).sub(nh.mul(nh)).max(0));
      return c.mul(pow(s, 3).mul(0.85).mul(wrap(nl, vec3(0.3))).mul(vis.x)).div(nl.max(0).add(nv).sub(nl.max(0).mul(nv)).mul(2.2).max(0.25));
    };
    out.addAssign(tint.mul(fuzz).mul(nap(K, light.keyColor, kl, ks).add(nap(R, light.rimColor, rl, rs)).add(light.figure(N).mul(pow(nv.oneMinus(), 2.5).mul(1.1)).mul(occ))));
  }
  return out;
});

/**
 * A figure that is small in the picture: the same light and the same terms as `surface`, all classes in one shader, without what no
 * pixel can show there (threads, pores, strands), no lamps mirrored, and with a few taps of the shadows instead of many. The class comes with each corner.
 */
const distant = (kind: SurfaceClass, maps: Maps, { light, ao }: Shared) => Fn(() => {
  const tiny = maps.far === 2;
  const own = kind === 'figure' ? classIn(attribute('_surface', 'vec2')).x.toVar() : null, is = (...names: SurfaceClass[]) => own ? names.map(n => step(own.sub(classes.indexOf(n)).abs(), 0.5)).reduce((a, b) => a.add(b)).toVar() : float(+names.includes(kind));
  const skin = is('skin'), hair = is('hair'), cloth = is('cloth'), denim = is('denim'), leather = is('leather'), teeth = is('teeth'), eye = is('eye'), burning = is('emissive'), woolly = cloth.add(denim);
  const V = normalize(cameraPosition.sub(positionWorld)).toVar(), G = flip(normalWorldGeometry).toVar(), N = G.toVar();
  const albedo = base(maps).toVar(), rough = (maps.rough === undefined ? float(defaults[kind]?.[0] ?? 0.5) : mine(maps, m => m.rough)).toVar(), metal = float(+(kind === 'metal')).toVar(), cavity = float(1).toVar();
  if (maps.ormMap) {
    const orm = picture(maps, 'ormMap');
    cavity.assign(orm.r); metal.assign(orm.b);
    rough.assign((maps.roughen ? orm.g.mul(mine(maps, m => m.roughen)) : orm.g).clamp(0.08, 1));
  }
  if (maps.normalMap) N.assign(mapped(N, maps));
  // Locks on the strand sheet, with the numbers of `surface`.
  const silk = maps.map && maps.locks ? maps.silk ?? (own ? 1.3 : 0) : 0, fine = silk ? picture(maps, 'map').r.sub(0.69).mul(9).clamp(-1, 1).toVar() : float(0);
  if (silk) albedo.mulAssign(mix(1, fine.mul(0.05).add(0.87), hair));
  rough.assign(mix(mix(max(rough, teeth.mul(0.34)), 0.55, hair), 0.2, eye));
  const turnX = dFdx(N), turnY = dFdy(N);
  rough.assign(sqrt(sqrt(pow(rough, 4).add(dot(turnX, turnX).add(dot(turnY, turnY)).mul(0.5).min(0.18)).min(1))));
  // The lids shade the ball, and the light on it is small: no white iris.
  albedo.mulAssign(mix(1, 0.9, eye));
  rough.assign(mix(rough, 0.12, eye));
  const nv = dot(N, V).abs().clamp(0.02, 1).toVar(), occ = ao.value.mul(cavity).toVar();
  const K = light.keyDir, R = light.rimDir, kl = dot(N, K).toVar(), rl = dot(N, R).toVar(), gk = dot(G, K).toVar(), gr = dot(G, R).toVar();
  const reach = skin.mul(0.018).add(0.012), from = (d, g) => positionWorld.add(G.mul(g.abs().oneMinus().mul(0.007).add(0.003))).add(d.mul(smoothstep(0.25, -0.2, g).mul(reach)));
  const ks = light.key.look(from(K, gk), G, ...(tiny ? [2, 1] : [4, 2])).toVar(), rs = light.rim.look(from(R, gr), G, ...(tiny ? [1, 1] : [2, 1])).toVar();
  const so = pow(nv.add(occ), exp2(rough.mul(-16).sub(1))).sub(1).add(occ).saturate().toVar();
  const warm = smoothstep(0.75, 1.5, albedo.r.div(max(albedo.g, 0.02)));
  const wide = mix(vec3(0.75, 0.9, 0.5), vec3(1, 0.5, 0.38), warm).mul(0.25);
  const w = wide.mul(skin).add(vec3(0.42, 0.34, 0.28).mul(hair)).add(woolly.mul(0.14)).add(teeth.mul(0.33)).add(eye.mul(0.42)).add(leather.mul(0.03)).add(0.01).toVar();
  const bent = mix(kl, gk, skin.mul(0.5)), bentR = mix(rl, gr, skin.mul(0.5)), body = albedo.mul(metal.oneMinus());
  const out = body.mul(light.keyColor.mul(wrap(bent, w)).mul(ks).add(light.rimColor.mul(mix(1, light.rimHair, hair)).mul(wrap(bentR, w)).mul(rs)).add(light.figure(N).mul(bounce(occ, albedo)))).toVar();
  // What the surroundings and the lamps leave on it.
  const f0 = float(0.04).sub(woolly.mul(0.005)).sub(skin.mul(0.006)).add(teeth.mul(0.01)).add(hair.mul(0.006));
  const sheen = sqrt(albedo.max(1e-4)), wet = light.mirror(reflect(V.negate(), N), rough, ks.mul(smoothstep(-0.12, 0.12, gk)).mul(hair.oneMinus()), rs.mul(smoothstep(-0.12, 0.12, gr)).mul(hair.oneMinus()), so, false);
  out.addAssign(wet.mul(reflectance(mix(vec3(f0), albedo, metal), rough, nv)).mul(mix(vec3(1), sheen, hair)).mul(mix(1, 0.62, skin)).mul(mix(1, 0.3, eye)));
  if (maps.grain) {
    const T = normalize(tangentWorld.sub(G.mul(dot(tangentWorld, G)))), glint = 0.9;
    const lobe = (d, shift, power) => { const th = dot(normalize(T.add(N.mul(shift))), normalize(V.add(d))); return smoothstep(-1, 0, th).mul(pow(sqrt(max(float(1).sub(th.mul(th)), 0)), power)); };
    const shine = smoothstep(-0.55, 0.6, fine).mul(0.53).add(0.62), t = normalize(T.add(G.mul(fine.mul(0.05).sub(0.06))));
    const lit = silk ? (d, c, nl, vis) => {
      const h = normalize(V.add(d)), th = dot(t, h), s = float(1).sub(th.mul(th)).max(0), across = pow(dot(G, h).max(0), 2.5).mul(shine).mul(maps.silk ? mine(maps, m => m.silk) : silk);
      return c.mul(sheen.mul(albedo.add(0.1)).mul(pow(s, 14)).mul(1.5).add(mix(sheen, vec3(1), 0.12).mul(pow(s, 60)).mul(shine).mul(0.2))).mul(across).mul(smoothstep(-0.25, 0.55, nl)).mul(vis);
    } : (d, c, nl, vis) => c.mul(mix(sheen, vec3(1), 0.18).mul(lobe(d, -0.09, 40).mul(0.13 * glint)).add(sheen.mul(lobe(d, 0.13, 16).mul(0.24)).mul(albedo.add(0.12).mul(1.7))).mul(smoothstep(-0.25, 0.55, nl)).mul(vis));
    out.addAssign(lit(K, light.keyColor, kl, ks).add(lit(R, light.rimColor.mul(light.rimHair), rl, rs)).mul(hair));
  }
  const fuzz = cloth.mul(0.55).add(denim.mul(0.4)).add(leather.mul(0.05)), tint = mix(vec3(luminance(albedo)), albedo, 0.65).mul(0.8).add(0.05);
  const nap = (d, c, nl, vis) => { const nh = dot(N, normalize(V.add(d))).clamp(0, 1); return c.mul(pow(sqrt(float(1).sub(nh.mul(nh)).max(0)), 3).mul(0.85).mul(wrap(nl, vec3(0.3))).mul(vis)).div(nl.max(0).add(nv).sub(nl.max(0).mul(nv)).mul(2.2).max(0.25)); };
  out.addAssign(tint.mul(fuzz).mul(nap(K, light.keyColor, kl, ks).add(nap(R, light.rimColor, rl, rs)).add(light.figure(N).mul(pow(nv.oneMinus(), 2.5).mul(1.1)).mul(occ))));
  out.addAssign(albedo.mul(light.figure(N)).mul(pow(nv.oneMinus(), 4).mul(0.35)).mul(occ).mul(skin));
  // Eyes that burn, by night more than by day; from afar the white takes the colour too, as in `eyeball`.
  const lamp = albedo.toVar();
  if (own && maps.shed) {
    const night = smoothstep(5, 18, length(cameraPosition.sub(positionWorld))).mul(light.ember.sub(1).max(0)).min(1).toVar();
    lamp.mulAssign(mix(vec3(1), mine(maps, m => (m.lamp ??= m.shed.clone().multiplyScalar(1 / Math.max(m.shed.r, m.shed.g, m.shed.b, 1e-3)))), night.mul(0.9)));
    out.assign(mix(out, mine(maps, m => m.shed).mul(2), night.mul(0.5).mul(burning)));
  }
  if (own || kind === 'emissive') out.addAssign(lamp.mul(light.ember).mul(burning).mul(2));
  return out;
});

/**
 * The whole eye in one opaque draw: the view ray is followed to an ideal eyeball with a bulging cornea, bent, and lands on
 * an iris that lies deeper. The mesh only gives the outline, so a sphere, a sculpted dish or a separate cornea shell all work.
 */
const brown = new Color('#7a4a22'), plainWhite = new Color(1, 1, 1), red = new Color(1, 0.05, 0.02);
const eyeball = (kind: SurfaceClass, maps: Maps, { light, ao }: Shared, pupil: ReturnType<typeof uniform<'float', number>>) => Fn(() => {
  const iris = mine(maps, m => m.iris ?? 0.5), tint = mine(maps, m => m.irisColor ?? brown);
  const V = normalize(cameraPosition.sub(positionWorld)).toVar();
  const o = attribute('_eye', 'vec3').toVar();
  // The skinned X axis and the skinned direction from the centre give back the axes of the posed eye.
  const X = normalize(tangentWorld).toVar(), D = normalize(normalWorldGeometry);
  const l = normalize(o), m = D.sub(X.mul(l.x)), W = cross(X, m), k = max(l.y.mul(l.y).add(l.z.mul(l.z)), 1e-4);
  const Y = normalize(m.mul(l.y).sub(W.mul(l.z)).div(k)).toVar(), Z = normalize(m.mul(l.z).add(W.mul(l.y)).div(k)).toVar();
  // Seen from the side the lids hide the iris and a big eye is only white. As drawn profiles do, the iris comes round a little there.
  const fi = atan(dot(V, X), dot(V, Z)).toVar(), round = max(abs(fi).sub(0.9), 0).mul(0.8).min(0.52).mul(sign(fi)).toVar(), cr = cos(round), sr = sin(round);
  const X0 = X.toVar(), o0 = o.toVar();
  X.assign(X0.mul(cr).sub(Z.mul(sr))); Z.assign(Z.mul(cr).add(X0.mul(sr)));
  o.assign(vec3(o0.x.mul(cr).sub(o0.z.mul(sr)), o0.y, o0.z.mul(cr).add(o0.x.mul(sr))));
  const local = v => vec3(dot(v, X), dot(v, Y), dot(v, Z)), world = v => normalize(X.mul(v.x).add(Y.mul(v.y)).add(Z.mul(v.z)));
  const d = local(V).negate().toVar();
  const b = dot(o, d), disc = b.mul(b).sub(dot(o, o)).add(1);
  const S = normalize(o.add(d.mul(b.negate().sub(sqrt(max(disc, 0)))))).toVar();
  const rho = length(S.xy).toVar(), front = smoothstep(-0.1, 0.1, S.z);
  const clear = smoothstep(iris.mul(1.06), iris.mul(0.93), rho).mul(front).toVar();
  const C = normalize(S.add(vec3(S.xy.mul(0.85), 0).mul(smoothstep(iris.mul(1.12), iris.mul(0.8), rho)))).toVar(); // cornea
  const bent = refract(d, C, 1 / 1.336).toVar();
  const plane = sqrt(iris.mul(iris).oneMinus()).sub(0.1);
  const I = S.add(bent.mul(plane.sub(S.z).div(min(bent.z, -0.2)))).toVar();
  const q = I.xy.div(iris).toVar(), r = length(q).toVar();

  const Kl = local(light.keyDir), Nw = world(S), Cw = world(C);
  const ks = vec2(light.key.look(positionWorld.add(Nw.mul(0.004)), Nw, 28, 12), 0).toVar(), rs = vec2(light.rim.look(positionWorld.add(Nw.mul(0.004)), Nw, 6, 4), 0).toVar();
  // The upper lid and its lashes throw a soft shadow on the ball. Its edge is measured on the mesh; without one a guess from above serves.
  const edge = maps.lids?.length === 2 ? mix(mine(maps, m => m.lids[1]), mine(maps, m => m.lids[0]), step(0, attribute('_side', 'float'))).toVar() : null;
  const above = edge ? edge.x.add(edge.y.mul(S.x)).add(edge.z.mul(S.x).mul(S.x)).toVar() : null;
  const lid = (edge ? smoothstep(above.add(0.02), above.sub(0.42), S.y) : smoothstep(0.72, 0.18, S.y)).mul(0.62).add(0.38).mul(smoothstep(-1, -0.45, S.y).mul(0.3).add(0.7)); // lids and lashes shade the ball
  const occ = ao.value.mul(lid).toVar();
  const fill = light.figure(Nw).mul(occ);

  // White: warm, redder towards the corners, light travels through it.
  const vein = mx_noise_float(vec3(S.xy.mul(vec2(3, 11)), 2)).abs().oneMinus().pow(9).mul(smoothstep(0.55, 0.95, abs(S.x)));
  const white = mix(vec3(0.83, 0.8, 0.77), vec3(0.8, 0.52, 0.46), smoothstep(0.55, 1, rho).mul(0.55).add(vein.mul(0.22)).saturate()).mul(mine(maps, m => m.eyeWhite ?? plainWhite));
  const bloodshot = maps.veins ? Fn(() => {
    // Threads run inwards from the rim, thickest at the corners, and fork by the way they are bent.
    const round = S.xy.div(max(rho, 0.05)), bend = mx_noise_float(vec3(S.xy.mul(5), 7)).mul(0.5);
    const p = vec3(round.mul(5).add(bend), rho.mul(1.6)).toVar();
    const thread = (n, k) => mx_noise_float(n).abs().oneMinus().pow(k);
    const threads = thread(p, 13).add(thread(p.mul(2.1).add(3.7), 11).mul(0.7)).min(1);
    const reach = smoothstep(iris.mul(1), iris.mul(1).add(0.22), rho).mul(smoothstep(0.1, 0.6, abs(S.x)).mul(0.5).add(0.5));
    return mix(white, vec3(0.42, 0.03, 0.03), threads.mul(0.95).add(smoothstep(0.75, 1, rho).mul(0.18)).mul(reach).mul(mine(maps, m => m.veins)).saturate());
  })() : white;
  const ball = bloodshot.mul(light.keyColor.mul(wrap(dot(Nw, light.keyDir), vec3(0.5, 0.4, 0.36))).mul(ks.x).mul(mix(lid, 1, 0.45)).add(light.figure(Nw).mul(mix(occ, 1, 0.35)).mul(1.3))).mul(1.12).toVar(); // brighter than life: a gray white looks ill

  // Iris: fibres, a collar around the pupil, a dark ring at the limbus.
  const a = atan(q.y, q.x);
  const ring = vec2(cos(a), sin(a));
  const fibre = mx_noise_float(vec3(ring.mul(9), r.mul(1.6))).mul(0.5).add(mx_noise_float(vec3(ring.mul(22), r.mul(2.4))).mul(0.5)).toVar();
  const collar = smoothstep(0.1, 0, abs(r.sub(pupil.add(0.17)).add(fibre.mul(0.07))));
  const paint = tint.mul(fibre.mul(0.85).add(1)).mul(mix(1.15, 0.8, r)).add(tint.mul(vec3(1.5, 1.15, 0.7)).mul(collar.mul(0.38))).max(0).toVar();
  paint.mulAssign(smoothstep(1.02, 0.66, r).mul(0.93).add(0.07));
  // The iris is a bowl under a lens: the far slope faces the light, the near one lies in the shadow of the rim.
  const slope = dot(q, Kl.xy.div(max(length(Kl.xy), 0.25))).toVar();
  paint.mulAssign(smoothstep(0.35, 1.05, slope).mul(-0.55).add(1));
  const hole = smoothstep(pupil.sub(0.045), pupil.add(0.035), r.add(fibre.mul(0.03)));
  // The cornea gathers light on the side opposite the lamp; the rim of the limbus shades the near side.
  const gather = dot(q, Kl.xy.div(max(length(Kl.xy), 0.25))).negate().mul(0.95).add(q.y.mul(-0.35)).add(0.75).clamp(0.1, 2.1);
  const depth = paint.mul(light.keyColor.mul(gather).mul(ks.x.mul(0.8).add(0.2)).mul(max(Kl.z.mul(0.6).add(0.4), 0.1)).mul(lid).add(fill.mul(1.15))).mul(hole).toVar();
  // Milk in front of iris and pupil, thicker in places.
  const milk = maps.cloud ? mx_noise_float(vec3(q.mul(1.5), 5)).mul(0.9).add(mx_noise_float(vec3(q.mul(4), 9)).mul(0.35)).add(0.5).saturate().mul(mine(maps, m => m.cloud)).mul(0.6).mul(smoothstep(1.1, 0.7, r)).toVar() : null;
  if (milk) depth.assign(mix(depth, ball.mul(vec3(0.5, 0.5, 0.46)), milk));
  // From the game's camera an eye is four pixels: by night it needs more to be seen.
  const burn = smoothstep(5, 18, length(cameraPosition.sub(positionWorld))).mul(light.ember.sub(1).max(0)).mul(kind === 'emissive' ? 0.35 : 2.2).add(1).toVar();
  if (kind === 'emissive') {
    const heat = mine(maps, m => m.color ?? red);
    const core = exp(rho.mul(rho).mul(-3.2)).mul(front);
    // Lit like a ball and glowing from inside, by night more than by day: in the sun it stays a red eye, not a lamp.
    ball.assign(heat.mul(ball.add(0.12)).mul(0.9).add(heat.mul(core.mul(3.4).add(0.35)).add(vec3(1, 0.42, 0.16).mul(exp(rho.mul(rho).mul(-16)).mul(front).mul(2.2))).mul(light.ember).mul(burn).mul(lid.mul(0.75).add(0.25))));
    clear.assign(0);
  }
  const out = mix(ball, depth, clear).toVar();
  // Dead eyes shine on their own: the iris from inside, a faint blush on the white around it. The lids still shade it.
  // From the side the bent ray misses the iris plane (r > 1) and would find it dark: there the lens itself is red.
  if (maps.eyeGlow) {
    const glow = mine(maps, m => m.eyeGlow).mul(light.ember).mul(burn);
    out.addAssign(tint.mul(glow).mul(mix(exp(rho.mul(-3.2)).mul(front).mul(0.16), smoothstep(1.02, 0.5, r).mul(hole).mul(fibre.mul(0.7).add(0.9)).max(smoothstep(0.95, 1.25, r).mul(2.2)), clear)).mul(lid).mul(milk ? milk.mul(0.6).oneMinus() : 1));
    // Far away by night the white takes the colour too, or three red pixels drown in it.
    out.assign(mix(out, tint.mul(mine(maps, m => m.eyeGlow * 5)).mul(front.mul(0.7).add(0.3)), burn.sub(1).mul(0.3).min(0.6).mul(lid)));
  }
  // Tear film: sharp on the cornea, slightly broken on the white.
  const nv = max(dot(Cw, V), 0.02), shine = mix(0.13, 0.035, clear);
  const r1 = reflect(V.negate(), normalize(mix(Nw, Cw, clear))).toVar();
  if (maps.round) {
    // The painter's highlight: one disc that sits on the ball at the upper edge of the pupil, on the key's side. It is not a mirror image:
    // a bent normal shows a lamp twice at the rim of the cornea, and somewhere on the white from the side. The distance is measured across
    // the view, so it stays round and of one size from everywhere, and goes when its place turns away.
    const Vl = d.negate(), h = iris.mul(pupil.clamp(0.36, 0.5)), sx = Kl.x.mul(2.2).clamp(-0.75, 0.75).mul(h), sy = h.mul(0.8);
    const P = vec3(sx, sy, sqrt(float(1).sub(sx.mul(sx)).sub(sy.mul(sy)))), e = S.sub(P), off = length(e.sub(Vl.mul(dot(e, Vl))));
    // A sick eye is no wet lamp: `cloud`, which the infection sets, makes the disc smaller, wide at the edge, dim and milky.
    const dull = mine(maps, m => Math.min(1, (m.cloud ?? 0) * 2)), spotSize = iris.mul(0.25).min(0.13).mul(dull.mul(-0.38).add(1)), pixel = max(length(dFdx(S)), length(dFdy(S))), blur = pixel.mul(0.8).max(0.012);
    // Smaller than a pixel it would twinkle with every step: it grows to the size of the pixel and pales as its area grows, so that the iris stays dark.
    const size = spotSize.mul(spotSize).add(blur.mul(blur).mul(1.9)).sqrt(), pale = spotSize.div(size).pow(2);
    const tone = mix(vec3(luminance(light.keyColor)), light.keyColor, 0.3).max(0.55);
    out.addAssign(light.mirror(r1, float(0.5), float(0), float(0), occ.mul(lid)).mul(pow(nv.oneMinus(), 5).mul(0.6).add(0.03)));
    // A lamp on a wet ball: bright in the middle, dimmer and soft towards the edge. Half of the edge lies outside, so the size stays.
    const soft = blur.max(size.mul(dull.mul(0.5).add(0.3))), core = mix(1.45, 0.5, smoothstep(size.mul(0.1), size.mul(1.1), off));
    const spot = smoothstep(size.add(soft), size.sub(soft), off).mul(smoothstep(0.25, 0.5, dot(P, Vl))).mul(front);
    const lamp = mix(tone.mul(ks.x.mul(0.3).add(0.7)).max(0.8).mul(core), tone.mul(vec3(0.52, 0.49, 0.42)), dull);
    out.assign(mix(out, lamp, spot.mul(pale).mul(dull.mul(-0.44).add(0.94))));
    return out;
  }
  const sky = light.mirror(r1, shine, ks.x, rs.x, occ.mul(lid));
  out.addAssign(sky.mul(pow(nv.oneMinus(), 5).mul(0.96).add(0.045)));
  return out;
});

/**
 * The crowd's version: one material and one draw for a whole figure. The class sits in a vertex attribute (`_kind`: skin, hair,
 * fuzz, gloss), the shadow takes four taps, the surroundings are two tones and the key's highlight.
 */
export function crowdMaterial(maps: Maps, { light }: Shared) {
  const m = new MeshBasicNodeMaterial();
  m.name = 'film_crowd';
  m.colorNode = Fn(() => {
    const kind = attribute('_kind', 'vec4');
    const V = normalize(cameraPosition.sub(positionWorld)), N = normalize(normalWorldGeometry).toVar();
    const albedo = base(maps).toVar();
    const nv = dot(N, V).clamp(0.02, 1), edge = nv.oneMinus();
    const kl = dot(N, light.keyDir), rl = dot(N, light.rimDir);
    const s = light.key.cheap(positionWorld.add(N.mul(0.012)));
    const w = vec3(0.12).add(kind.x.mul(vec3(0.34, 0.06, 0)));
    const key = light.keyColor.mul(wrap(kl, w)).mul(vec3(mix(s, sqrt(s), kind.x.mul(0.8)), s, s));
    const rim = light.rimColor.mul(max(rl, 0)).mul(edge.mul(0.7).add(0.3));
    const h = normalize(V.add(light.keyDir));
    const rough = mix(0.62, 0.42, kind.w.max(kind.x));
    const e = float(2).div(pow(rough, 4)).toVar();
    const gloss = light.keyColor.mul(pow(max(dot(N, h), 0), e).mul(e.add(2).mul(0.0065))).mul(s).mul(kind.z.oneMinus());
    const mirror = mix(light.horizon, light.sky, N.y.mul(0.5).add(0.5)).mul(pow(edge, 4).mul(0.5).add(0.03)).mul(kind.z.oneMinus());
    const nap = mix(vec3(luminance(albedo)), albedo, 0.65).mul(light.figure(N)).mul(pow(edge, 2.5)).mul(kind.z).mul(0.6);
    return vec4(albedo.mul(key.add(rim).add(light.figure(N).mul(N.y.mul(0.12).add(0.88)))).add(gloss).add(mirror).add(nap), 1);
  })();
  return m;
}
