// @ts-nocheck
// Renderer, floor and backdrop, ambient occlusion, bloom and the tone curve.
import {
  Color, DepthTexture, DoubleSide, FloatType, HalfFloatType, Mesh, MeshBasicNodeMaterial, NodeMaterial, NoToneMapping, PerspectiveCamera, PlaneGeometry, QuadMesh,
  RenderPipeline, RenderTarget, Scene, Vector2, Vector3, WebGPURenderer, WebGPUCoordinateSystem, SphereGeometry, BackSide, NearestFilter, Matrix4,
} from 'three/webgpu';
import {
  Discard, Fn, abs, cos, dot, float, getViewPosition, length, max, min, mix, mx_noise_float, normalView, normalize, positionWorld, screenUV, sin,
  smoothstep, sqrt, texture, uniform, uniformArray, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { cameraFraming } from '../../src/data/cameraFraming';
import { layers } from './crowd';
import { RigLight, backend, depthAt, grain } from './light';
import { rigs, type RigName } from './rigs';
import type { Shared } from './surfaces';

export class Stage {
  scene = new Scene();
  camera = new PerspectiveCamera(cameraFraming.fovDeg, 1, 0.05, 80);
  light = new RigLight();
  /** Seen through: they throw their shadow, but no dark into corners. */
  ghosts: Set<{ visible: boolean }> = new Set();
  aoOn = uniform(1);
  exposure = uniform(1);
  glow = uniform(0.1);
  /** Feet, hip, chest: balls that keep the sky off the floor. */
  balls = uniformArray(Array.from({ length: 6 }, () => new Vector3(0, -9, 0)), 'vec3');
  ballSize = uniformArray([0.075, 0.075, 0.16, 0.2, 0.06, 0.06], 'float');
  shared: Shared;
  private pre: RenderTarget;
  private ao: RenderTarget;
  private aoSoft: RenderTarget;
  hdr: RenderTarget;
  private aoQuad = new QuadMesh();
  private softQuad = new QuadMesh();
  private pipeline: RenderPipeline;
  private depthOnly = new MeshBasicNodeMaterial({ side: DoubleSide });
  private normals = new NodeMaterial();
  /** The two above for cut-out hair: without the cut the whole card would darken and shade the skin behind it, as bars with blunt ends. */
  private cards = new Map<unknown, WeakMap<object, NodeMaterial>>([[this.depthOnly, new WeakMap()], [this.normals, new WeakMap()]]);
  private inverse = uniform(new Matrix4());
  private projection = uniform(new Matrix4());
  private floor: Mesh;
  private back: Mesh;
  private floorColor = uniform(new Color());
  private near = uniform(new Color());
  private far = uniform(new Color());
  private sweep = uniform(1);
  private rimFloor = uniform(0);
  /** Bars on the floor, metres apart (0: none), and how far the figure has come: shows whether feet slide. */
  bars = uniform(0);
  travel = uniform(0);
  heading = uniform(0);
  /** For walks without end: the place of the world that lies at the middle of the picture, and tiles a metre wide (0: none). */
  origin = uniform(new Vector3());
  tiles = uniform(0);
  private centre = new Vector3(0, 0.7, 0);
  private radius = 1;
  constructor(readonly renderer: WebGPURenderer) {
    renderer.toneMapping = NoToneMapping;
    backend.gl = renderer.coordinateSystem !== WebGPUCoordinateSystem;
    const rt = (o = {}) => new RenderTarget(4, 4, { type: HalfFloatType, ...o });
    this.pre = rt({ depthTexture: new DepthTexture(4, 4, FloatType) });
    this.pre.depthTexture.minFilter = this.pre.depthTexture.magFilter = NearestFilter;
    this.ao = rt({ depthBuffer: false });
    this.aoSoft = rt({ depthBuffer: false });
    this.hdr = rt({ samples: 4 });
    this.normals.side = DoubleSide;
    this.normals.fragmentNode = vec4(normalize(normalView).mul(0.5).add(0.5), 1);
    this.shared = { light: this.light, ao: { value: mix(1, texture(this.aoSoft.texture, screenUV).r, this.aoOn) } };
    this.aoQuad.material = new NodeMaterial();
    this.aoQuad.material.fragmentNode = this.occlusion(14);
    this.softQuad.material = new NodeMaterial();
    this.softQuad.material.fragmentNode = this.soften();
    const zScale = renderer.coordinateSystem === WebGPUCoordinateSystem ? [1, 0] : [0.5, 0.5];
    for (const s of [this.light.key, this.light.rim]) s.camera.layers.enable(layers.shade);
    this.camera.layers.enable(layers.picture);
    for (const s of [this.light.key, this.light.rim]) s.zScale.value.set(...zScale);
    this.room();
    this.pipeline = new RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    const picture = texture(this.hdr.texture);
    const haze = bloom(picture, 1, 0.55, 0.85);
    this.pipeline.outputNode = this.develop(picture.rgb.add(haze.rgb.mul(this.glow)));
  }
  use(name: RigName) {
    const r = rigs[name]();
    this.light.set(r);
    this.exposure.value = r.exposure;
    this.glow.value = r.bloom;
    this.floorColor.value.copy(r.floor);
    this.near.value.copy(r.backdrop[0]);
    this.far.value.copy(r.backdrop[1]);
    this.rimFloor.value = r.rimFloor;
    this.sweep.value = r.cyclorama ? 1 : 0;
    return r;
  }
  /** The ball the shadow maps have to cover. */
  cover(centre: Vector3, radius: number) {
    this.centre.copy(centre);
    this.radius = radius;
  }
  size(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new Vector2());
    for (const t of [this.pre, this.ao, this.aoSoft, this.hdr]) t.setSize(s.x, s.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  /** Share of the sky that the body leaves to a point of the ground, of a step or of a wall. */
  sky(p, n) {
    const open = float(1).toVar();
    for (let i = 0; i < 6; i++) {
      const d = this.balls.element(i).sub(p), l = max(length(d), 0.001), s = this.ballSize.element(i);
      open.mulAssign(float(1).sub(max(dot(d, n), 0).div(l).mul(s.mul(s)).div(l.mul(l)).mul(1.5).min(0.82)));
    }
    return open;
  }
  private room() {
    const { light } = this;
    const floor = new MeshBasicNodeMaterial();
    floor.colorNode = Fn(() => {
      const p = positionWorld, n = vec3(0, 1, 0);
      const ks = light.key.look(p.add(vec3(0, 0.003, 0)), n, 24, 10), rs = light.rim.look(p.add(vec3(0, 0.003, 0)), n, 8, 5);
      const ao = this.shared.ao.value.mul(this.sky(p, n));
      const g = p.add(this.origin);
      const spots = mx_noise_float(g.mul(vec3(38, 1, 38))).mul(0.5).add(mx_noise_float(g.mul(vec3(140, 1, 140))).mul(0.5));
      const c = this.floorColor.mul(mix(spots.mul(0.22).add(1), 1, this.sweep)).toVar();
      const turned = p.z.mul(cos(this.heading)).add(p.x.mul(sin(this.heading))).add(this.travel).div(max(this.bars, 0.01));
      const edge = turned.fract().sub(0.5).abs().mul(this.bars);
      c.assign(c.mul(mix(1, 0.45, this.bars.greaterThan(0.01).select(smoothstep(0.014, 0.008, edge), 0))));
      const joint = min(g.x.sub(0.5).fract().sub(0.5).abs(), g.z.sub(0.5).fract().sub(0.5).abs()), check = g.x.floor().add(g.z.floor()).mul(0.5).fract().mul(2);
      c.assign(c.mul(mix(1, mix(0.62, 1, smoothstep(0.004, 0.011, joint)).mul(check.mul(0.1).add(0.95)), this.tiles)));
      const lit = c.mul(light.keyColor.mul(max(light.keyDir.y, 0)).mul(ks).add(light.rimColor.mul(this.rimFloor).mul(max(light.rimDir.y, 0)).mul(rs)).add(light.fill(n).mul(ao)));
      const away = smoothstep(1.2, 6.5, length(p.xz));
      const wall = mix(this.near, this.far, screenUV.sub(vec2(0.5, 0.45)).length().mul(1.35).saturate());
      return vec4(mix(lit, wall, away), 1);
    })();
    this.floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), floor);
    const back = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
    back.colorNode = vec4(mix(this.near, this.far, screenUV.sub(vec2(0.5, 0.45)).length().mul(1.35).saturate()), 1);
    this.back = new Mesh(new SphereGeometry(40, 16, 8), back);
    this.scene.add(this.floor, this.back);
  }
  private at(st) {
    const z = depthAt(this.pre.depthTexture, st);
    return getViewPosition(st, z, this.inverse);
  }
  /** Obscurance over the half sphere above each point (after Alchemy AO, McGuire 2011), wide enough for armpits and chins. */
  private occlusion(taps: number) {
    return Fn(() => {
      const st = uv(), p = this.at(st).toVar();
      const n = texture(this.pre.texture, st).xyz.mul(2).sub(1).toVar();
      const turn = grain().mul(6.2832).toVar();
      const scale = vec2(this.projection.element(0).x, this.projection.element(1).y).mul(0.5).div(p.z.negate());
      const sum = float(0).toVar();
      for (let i = 0; i < taps; i++) {
        const r = Math.pow((i + 0.5) / taps, 1.6) * 0.2 + 0.003, a = float(i * 2.399963).add(turn);
        const q = this.at(st.add(vec2(cos(a), sin(a)).mul(r).mul(scale)));
        const d = q.sub(p), l2 = dot(d, d);
        const lift = max(dot(d, n).sub(0.0012).sub(p.z.negate().mul(0.0004)), 0).div(sqrt(l2).add(0.0008));
        sum.addAssign(lift.mul(smoothstep(0.075, 0.01, l2)));
      }
      const open = float(1).sub(sum.div(taps).mul(1.9)).clamp(0, 1);
      return vec4(open.pow(1.25), p.z.negate(), 0, 1);
    })();
  }
  private soften() {
    return Fn(() => {
      const st = uv(), px = uniform(new Vector2()).onRenderUpdate(() => new Vector2(1 / this.ao.width, 1 / this.ao.height));
      const c = texture(this.ao.texture, st), sum = c.x.toVar(), w = float(1).toVar();
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++) {
          if (!x && !y) continue;
          const s = texture(this.ao.texture, st.add(px.mul(vec2(x, y))));
          const k = smoothstep(0.03, 0.004, abs(s.y.sub(c.y)));
          sum.addAssign(s.x.mul(k));
          w.addAssign(k);
        }
      return vec4(sum.div(w), 0, 0, 1);
    })();
  }
  /** Toe and shoulder on the brightest channel keep the hue; a share of the per-channel curve lets highlights go white like film. */
  private develop(c) {
    return Fn(() => {
      const x = max(c, 0).mul(this.exposure).toVar();
      const curve = v => {
        // Narkowicz' fit of the ACES curve, scaled so that middle grey stays middle grey.
        const u = v.mul(0.72), m = u.mul(u.mul(2.51).add(0.03)).div(u.mul(u.mul(2.43).add(0.59)).add(0.14));
        return m.min(1);
      };
      const top = max(max(x.r, x.g), max(x.b, 1e-4)).toVar();
      const hue = x.div(top).mul(curve(top));
      const film = vec3(curve(x.r), curve(x.g), curve(x.b));
      const o = mix(hue, film, smoothstep(0.5, 3, top).mul(0.6).add(0.18)).toVar();
      const s = mix(o.mul(12.92), o.max(1e-5).pow(1 / 2.4).mul(1.055).sub(0.055), smoothstep(0.0031, 0.0032, o));
      return vec4(s.add(grain().sub(0.5).div(255)), 1);
    })();
  }
  /** `run` with one material for everything; what is cut out of a card stays cut out. */
  private plainly(material, root, run) {
    const { scene } = this, twins = this.cards.get(material), was = [];
    if (twins) root.traverse(o => {
      const cut = o.isMesh && o.material.userData?.cut;
      if (!cut) return;
      let twin = twins.get(o.material);
      if (!twin) {
        twins.set(o.material, (twin = new NodeMaterial()));
        twin.positionNode = o.material.positionNode;
        twin.side = DoubleSide;
        twin.allowOverride = false;
        twin.fragmentNode = Fn(() => (Discard(texture(cut.map, uv()).a.lessThan(cut.at)), vec4(normalize(normalView).mul(0.5).add(0.5), 1)))();
      }
      was.push([o, o.material]);
      o.material = twin;
    });
    scene.overrideMaterial = material;
    try { run(); } finally {
      scene.overrideMaterial = null;
      for (const [o, own] of was) o.material = own;
    }
  }
  private with(material, target, run) {
    const gone = target === this.pre ? [...this.ghosts].filter(o => o.visible) : [];
    for (const o of gone) o.visible = false;
    this.floor.visible = target === this.pre;
    this.back.visible = false;
    this.plainly(material, this.scene, run);
    for (const o of gone) o.visible = true;
    this.floor.visible = this.back.visible = true;
  }
  /** Builds the shaders of `one`, for its shadow, its slope and itself, without holding up the page. */
  async compile(root, one) {
    const { renderer, scene, camera, light } = this;
    for (const [material, target, c] of [[this.depthOnly, light.key.target, light.key.camera], [this.normals, this.pre, camera], [null, this.hdr, camera]]) {
      let done;
      this.alone(root, one, () => this.plainly(material, one, () => {
        renderer.setRenderTarget(target);
        done = renderer.compileAsync(root, c, scene);
        renderer.setRenderTarget(null);
      }));
      await done;
    }
  }
  /** Draws `one` once into every map where nobody sees it: corners, pictures and pipelines are then on the graphics card.
   * `part` 1 to 3 does a third of it: shadow, slope, picture; each may hold the graphics card for a while. */
  prime(root, one, part = 0) {
    const { renderer, scene, camera, light } = this;
    this.alone(root, one, () => {
      const draw = (material, target, c) => this.plainly(material, one, () => (renderer.setRenderTarget(target), renderer.render(scene, c)));
      if (part < 2) { draw(this.depthOnly, light.key.target, light.key.camera); draw(this.depthOnly, light.rim.target, light.rim.camera); }
      if (!part || part === 2) draw(this.normals, this.pre, camera);
      if (!part || part === 3) draw(null, this.hdr, camera);
      renderer.setRenderTarget(null);
    });
  }
  private alone(root, one, run) {
    const shown = new Map(), hide = o => (shown.set(o, o.visible), (o.visible = false));
    this.scene.children.forEach(hide);
    root.traverse(o => o.isMesh && hide(o));
    one.visible = true;
    this.scene.add(root);
    root.updateMatrixWorld(true);
    try { run(); } finally {
      this.scene.remove(root);
      for (const [o, was] of shown) o.visible = was;
    }
  }
  render(occlusion = true) {
    const { renderer, scene, camera, light } = this;
    camera.updateMatrixWorld(true);
    light.key.aim(light.keyDir.value, this.centre, this.radius);
    light.rim.aim(light.rimDir.value, this.centre, this.radius);
    this.with(this.depthOnly, null, () => {
      light.key.render(renderer, scene);
      light.rim.render(renderer, scene);
    });
    this.aoOn.value = occlusion ? 1 : 0;
    if (occlusion) {
      this.inverse.value.copy(camera.projectionMatrixInverse);
      this.projection.value.copy(camera.projectionMatrix);
      renderer.setRenderTarget(this.pre);
      camera.layers.enable(layers.shade); camera.layers.disable(layers.picture);
      this.with(this.normals, this.pre, () => renderer.render(scene, camera));
      camera.layers.enable(layers.picture); camera.layers.disable(layers.shade);
      renderer.setRenderTarget(this.ao);
      this.aoQuad.render(renderer);
      renderer.setRenderTarget(this.aoSoft);
      this.softQuad.render(renderer);
    }
    renderer.setRenderTarget(this.hdr);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    this.pipeline.render();
  }
}
