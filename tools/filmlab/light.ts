// @ts-nocheck
// Light shared by every material: rig uniforms, analytic softbox reflections, contact-hardening shadow maps.
import { Color, DepthTexture, FloatType, Matrix4, OrthographicCamera, RenderTarget, Vector2, Vector3, NearestFilter } from 'three/webgpu';
import { If, Loop, Fn, abs, cos, dot, float, fract, int, max, mix, screenCoordinate, sin, smoothstep, sqrt, texture, dFdx, dFdy, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { harmonics, type Rig } from './rigs';

const BOXES = 6; // four fill boxes, then key and rim
const v3 = (n: number) => Array.from({ length: n }, () => new Vector3());
export class RigLight {
  sky = uniform(new Color());
  horizon = uniform(new Color());
  ground = uniform(new Color());
  keyDir = uniform(new Vector3(0, 1, 0));
  keyColor = uniform(new Color());
  rimDir = uniform(new Vector3(0, 1, 0));
  rimColor = uniform(new Color());
  faceDir = uniform(new Vector3(0, 0, 1));
  faceColor = uniform(new Color());
  /** Rim light on hair, and how brightly dead eyes burn. */
  rimHair = uniform(1);
  ember = uniform(1);
  sh = uniformArray(v3(9), 'vec3');
  dir = uniformArray(v3(BOXES), 'vec3');
  right = uniformArray(v3(BOXES), 'vec3');
  up = uniformArray(v3(BOXES), 'vec3');
  /** half width, half height, softness */
  size = uniformArray(v3(BOXES), 'vec3');
  color = uniformArray(v3(BOXES), 'vec3');
  key = new ShadowMap(2048);
  rim = new ShadowMap(1024);
  rig?: Rig;
  dispose() { this.key.dispose(); this.rim.dispose(); }
  set(r: Rig) {
    this.rig = r;
    this.sky.value.copy(r.sky);
    this.horizon.value.copy(r.horizon);
    this.ground.value.copy(r.ground);
    this.keyDir.value.copy(r.key.dir);
    this.keyColor.value.copy(r.key.color);
    this.rimDir.value.copy(r.rim.dir);
    this.rimColor.value.copy(r.rim.color);
    this.faceDir.value.copy(r.face.dir);
    this.faceColor.value.copy(r.face.color);
    this.rimHair.value = r.rimHair ?? 1;
    this.ember.value = r.ember ?? 1;
    harmonics(r).forEach((v, i) => this.sh.array[i].copy(v));
    const lamp = l => ({ dir: l.dir, w: l.w, h: l.h, soft: Math.min(l.w, l.h) * 0.12, color: l.color.clone().multiplyScalar(Math.PI / (4 * l.w * l.h)) });
    const none = { dir: new Vector3(0, 1, 0), w: 0.1, h: 0.1, soft: 0.1, color: new Color(0) };
    const all = [0, 1, 2, 3].map(i => r.boxes[i] ?? none).concat([lamp(r.key), lamp(r.rim)]);
    all.forEach((b, i) => {
      const right = new Vector3().crossVectors(Math.abs(b.dir.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0), b.dir).normalize();
      this.dir.array[i].copy(b.dir);
      this.right.array[i].copy(right);
      this.up.array[i].crossVectors(b.dir, right);
      this.size.array[i].set(b.w, b.h, b.soft);
      this.color.array[i].set(b.color.r, b.color.g, b.color.b);
    });
    this.key.spread.value = r.key.spread;
    this.rim.spread.value = r.rim.spread;
  }
  /** Fill arriving at a matte surface. */
  fill(n) {
    const s = this.sh, e = i => s.element(int(i));
    return e(0).mul(0.282095)
      .add(e(1).mul(n.y).add(e(2).mul(n.z)).add(e(3).mul(n.x)).mul(0.488603))
      .add(e(4).mul(n.x.mul(n.y)).add(e(5).mul(n.y.mul(n.z))).add(e(7).mul(n.x.mul(n.z))).mul(1.092548))
      .add(e(6).mul(n.z.mul(n.z).mul(3).sub(1)).mul(0.315392))
      .add(e(8).mul(n.x.mul(n.x).sub(n.y.mul(n.y))).mul(0.546274))
      .max(0);
  }
  /** Fill for figures: the surroundings and the soft light at the camera. */
  figure(n) {
    const w = dot(n, this.faceDir).add(0.45).div(1.45).max(0);
    return this.fill(n).add(this.faceColor.mul(w.mul(w)));
  }
  /** What a surface of this roughness mirrors in direction r. Boxes widen and dim with roughness, so energy stays about the same. `boxes`: false for figures too small to show them. */
  mirror(r, rough, keyVis, rimVis, occlusion = float(1), boxes = true) {
    const a = rough.mul(rough).mul(1.15).toVar();
    const base = mix(mix(this.ground, this.horizon, smoothstep(a.mul(-0.7).sub(0.12), a.mul(0.3).add(0.05), r.y)), this.sky, smoothstep(a.mul(-0.4), a.mul(0.4).add(0.6), r.y));
    if (!boxes) return base.mul(occlusion);
    const sum = base.mul(occlusion).toVar();
    // Four boxes, then key and rim lamp.
    const at = r.toVar(), all = vec3(occlusion, keyVis, rimVis).toVar();
    Loop(BOXES, ({ i }) => {
      const vis = i.lessThan(4).select(all.x, i.equal(4).select(all.y, all.z)), f = dot(at, this.dir.element(i)).toVar(), d = max(f, 0.04);
      const z = this.size.element(i).toVar();
      const s = z.z.add(a).toVar();
      const u = abs(dot(at, this.right.element(i))).div(d), v = abs(dot(at, this.up.element(i))).div(d);
      const cover = smoothstep(z.x.add(s), z.x.sub(s), u).mul(smoothstep(z.y.add(s), z.y.sub(s), v));
      const gain = z.x.div(max(z.x, s)).mul(z.y.div(max(z.y, s)));
      sum.addAssign(this.color.element(i).mul(cover.mul(gain).mul(smoothstep(0.02, 0.15, f)).mul(vis)));
    });
    return sum;
  }
}
/** three r186 forgets the `.x` in the GLSL for a depth texture read at a given level; WGSL needs the level inside branches. */
export const backend = { gl: false };
export const depthAt = (t, uv) => (backend.gl ? texture(t, uv) : texture(t, uv).level(0)).r;
/** Interleaved gradient noise (Jimenez 2014). */
export const grain = () => fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));

/**
 * The graphics card shades pixels in groups of two by two. `place`: which of the four this one is, 0 or 1 each way. Where the groups
 * begin depends on the backend and the height of the picture, so it is read from how the parity changes inside the group.
 */
const foursome = () => {
  const odd = screenCoordinate.xy.floor().mod(2).toVar();
  return vec2(dFdx(odd.x).greaterThan(0).select(odd.x, odd.x.oneMinus()), dFdy(odd.y).lessThan(0).select(odd.y, odd.y.oneMinus())).toVar();
};
/** Mean of a value over the group. Not inside branches. */
const shared = (v, place) => {
  const row = v.add(dFdx(v).mul(place.x.oneMinus().sub(0.5))).toVar();
  return row.sub(dFdy(row).mul(place.y.oneMinus().sub(0.5)));
};

/** An own depth map rather than three's: the shader needs raw depths, for the width of the penumbra and for how thick an ear is. */
export class ShadowMap {
  camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  target: RenderTarget;
  depth: DepthTexture;
  matrix = uniform(new Matrix4());
  extent = uniform(1);
  range = uniform(1);
  /** How much of its shadow is laid on. At 0 nobody reads the map, so it need not be drawn. */
  on = uniform(1);
  spread = uniform(0.1);
  /** WebGL clip depth runs from -1 to 1. */
  zScale = uniform(new Vector2(1, 0));
  dir = new Vector3();
  /** World axes of the map, for the slope of the receiver. */
  axisX = uniform(new Vector3(1, 0, 0));
  axisY = uniform(new Vector3(0, 1, 0));
  axisZ = uniform(new Vector3(0, 0, 1));
  constructor(readonly px: number) {
    this.depth = new DepthTexture(px, px, FloatType);
    this.depth.minFilter = this.depth.magFilter = NearestFilter;
    this.target = new RenderTarget(px, px, { depthTexture: this.depth });
  }
  /** Fit the map to a ball. */
  aim(dir: Vector3, centre: Vector3, radius: number) {
    const c = this.camera;
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.near = 0;
    c.far = radius * 9; // a low sun throws the shadow far behind the ball
    c.position.copy(centre).addScaledVector(dir, radius * 2);
    c.up.set(0, 1, 0);
    c.lookAt(centre);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    this.extent.value = radius;
    this.range.value = radius * 9;
    this.dir.copy(dir);
    this.axisX.value.setFromMatrixColumn(c.matrixWorld, 0);
    this.axisY.value.setFromMatrixColumn(c.matrixWorld, 1);
    this.axisZ.value.setFromMatrixColumn(c.matrixWorld, 2);
  }
  dispose() { this.target.dispose(); this.depth.dispose(); }
  render(renderer, scene) {
    const c = this.camera;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, c);
    renderer.setRenderTarget(null);
    this.matrix.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }
  /**
   * Share of the light that arrives. `n`: the smooth normal. The receiver is taken as a plane, so tight curves do not shade themselves.
   * The search for blockers fades instead of counting: a yes-or-no count made the width of the penumbra jump from pixel to pixel,
   * which showed as dots under noses. The four pixels of a group take the taps that lie between those of the others and share the result:
   * four times the taps, and no noise that could show as a screen of dots.
   */
  look(p, n = null, taps = 24, search = 12) {
    if (typeof n === 'number') [n, taps, search] = [null, n, taps]; // look(p, taps, search)
    return Fn(() => {
      const seen = float(1).toVar();
      If(this.on.greaterThan(0), () => {
        const place = foursome(), which = place.x.add(place.y.mul(2)).toVar();
        const q = this.matrix.mul(vec4(p, 1)).toVar();
        const uv = vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)).toVar();
        const z = q.z.mul(this.zScale.x).add(this.zScale.y).toVar();
        const metre = float(0.5).div(this.extent).toVar();
        const slope = n ? vec2(dot(n, this.axisX), dot(n, this.axisY).negate()).div(max(dot(n, this.axisZ), 0.4)).toVar() : vec2(0);
        const texel = this.extent.mul(2 / this.px).toVar();
        // A sunflower: tap k at the angle k * 2.4, each step on turns by four of them. Real loops, and no sine per tap: written out, the
        // taps were most of every shader, and WebGL holds the page for as long as the graphics driver chews on one.
        const spin = (n, tap) => {
          const a = which.mul(2.399963), c = Math.cos(4 * 2.399963), s = Math.sin(4 * 2.399963), to = vec2(cos(a), sin(a)).toVar();
          Loop(n, ({ i }) => {
            tap(to.mul(sqrt(which.add(float(i).mul(4)).add(0.5).div(n * 4))));
            to.assign(vec2(to.x.mul(c).sub(to.y.mul(s)), to.x.mul(s).add(to.y.mul(c))));
          });
        };
        /** Metres from the receiver up to what the map saw there. */
        const gap = o => z.sub(depthAt(this.depth, uv.add(o.mul(metre)))).mul(this.range).add(dot(o, slope).clamp(-0.03, 0.03));
        const near = float(0).toVar(), hits = float(0).toVar();
        const wide = this.spread.mul(0.3).clamp(0.012, 0.09);
        spin(search, o => {
          const g = gap(o.mul(wide)).toVar(), hit = smoothstep(texel.add(0.001), texel.add(0.012), g).toVar();
          near.addAssign(g.mul(hit));
          hits.addAssign(hit);
        });
        const thick = shared(near, place).div(max(shared(hits, place), 0.05));
        const radius = max(thick.mul(this.spread), max(texel.mul(1.5), 0.0025)).min(0.12).toVar();
        const open = float(0).toVar();
        const low = texel.add(0.001);
        spin(taps, tap => {
          const o = tap.mul(radius).toVar();
          open.addAssign(smoothstep(low.add(0.009), low, gap(o).sub(o.length().mul(0.12))));
        });
        const inside = z.lessThan(1).and(uv.x.greaterThan(0)).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
        seen.assign(mix(1, shared(inside.select(open.div(taps), 1).toVar(), place), this.on));
      });
      return seen;
    })();
  }
  /** Metres of body between a point on the skin and the light. The same taps for every pixel: noise here glows red. */
  body(p) {
    return Fn(() => {
      const q = this.matrix.mul(vec4(p, 1)).toVar();
      const uv = vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)).toVar(), z = q.z.mul(this.zScale.x).add(this.zScale.y).toVar();
      const step = max(this.extent.mul(2 / this.px).mul(1.5), 0.0025).mul(float(0.5).div(this.extent)).toVar();
      const tap = o => max(z.sub(depthAt(this.depth, uv.add(o.mul(step)))).mul(this.range), 0);
      // The middle, and two rings of four that turn by a quarter.
      const sum = tap(vec2(0)).toVar(), inner = vec2(1, 0.3).toVar(), outer = vec2(1.3, 1.6).toVar();
      Loop(4, () => {
        sum.addAssign(tap(inner).add(tap(outer)));
        inner.assign(vec2(inner.y.negate(), inner.x)); outer.assign(vec2(outer.y.negate(), outer.x));
      });
      return sum.div(9);
    })();
  }
  /** Four taps, for the crowd. */
  cheap(p) {
    const q = this.matrix.mul(vec4(p, 1));
    const uv = vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)).toVar(), t = 1.2 / this.px;
    let s = float(0);
    for (const [x, y] of [[-0.6, -1], [1, -0.6], [0.6, 1], [-1, 0.6]])
      s = s.add(smoothstep(0.02, 0.006, q.z.mul(this.zScale.x).add(this.zScale.y).sub(depthAt(this.depth, uv.add(vec2(x * t, y * t)))).mul(this.range)));
    return s.mul(0.25);
  }
}
