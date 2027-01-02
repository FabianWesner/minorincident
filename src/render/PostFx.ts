import { contactLight, streetFocus } from './lighting/surfaceLight';
import { qualityBudgets, type QualityTier } from '../core/Quality';
// Adapted from folio-2025 Rendering.js / Passes/cheapDOF.js by Bruno Simon (MIT), commit 41046b5.
import {
  DepthTexture,
  DepthStencilFormat,
  UnsignedInt248Type,
  ColorManagement,
  NoToneMapping,
  RenderPipeline,
  Vector2,
  Vector4,
  type Node,
  type Camera,
  type Scene,
  type WebGPURenderer,
  type RenderTarget,
  type Object3D,
} from 'three/webgpu';
import { pass, uv, uniform, uniformArray, mix, vec2, vec3, vec4, rtt, float, sin, luminance, max, min, getViewPosition } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { hashBlur } from 'three/addons/tsl/display/hashBlur.js';
import { LookUniforms } from './LookUniforms';
import { WetReflections } from './lighting/WetReflections';

let nextDiagnosticId = 0;
/** Screen-space heat haze slots (vfx-stunning-3): fires and fresh blasts, high tier only. */
export const HEAT_SOURCES = 8;

/** HDR bloom, soft vignette and optional miniature blur; central 40% stays sharp. */
export class PostFx {
  private readonly diagnosticId = ++nextDiagnosticId;
  private disposed = false;
  private compiling = 0;
  private readonly targetDisposals = new Map<RenderTarget, number>();
  readonly pipeline: RenderPipeline;
  readonly bloomEnabled = uniform(1);
  /** Eased world-space cellar mask; HUD overlays remain outside the scene composite. */
  readonly cellarMask = uniform(0);
  // Let the broken joists recede into shadow beyond the cellar footprint.
  private readonly cutawayFadeM = 3.8;
  /** World X/Z centre and half extents from the cellar placement's authored bounds. */
  readonly cellarBounds = uniform(new Vector4());
  private readonly sharpOutput;
  private readonly blurredOutput;
  private readonly scenePass;
  private readonly lowBlur;
  private readonly bloomPass;
  private readonly wetReflections;
  private readonly contact;
  /** Heat haze sources in UV space: x, y (0..1), radius (UV height units), strength 0..1. Empty slots have strength 0. */
  readonly heat = Array.from({ length: HEAT_SOURCES }, () => new Vector4());
  readonly heatTime = uniform(0);
  readonly heatAspect = uniform(16 / 9);
  readonly haze: boolean;
  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    camera: Camera,
    tier: QualityTier = 'high',
    readonly look = new LookUniforms(),
    cellarScene = false,
    contactPairs = 0,
  ) {
    const depthTexture = new DepthTexture(1, 1, UnsignedInt248Type);
    depthTexture.format = DepthStencilFormat;
    this.scenePass = pass(scene, camera, { stencilBuffer: true, depthTexture });
    // compileAsync allocates the pass attachments before PassNode.updateBefore.
    // Match its first draw so resize doesn't destroy a compiled 1×1 output and depth.
    const size = renderer.getDrawingBufferSize(new Vector2());
    this.scenePass.setSize(size.width, size.height);
    const scene0 = this.scenePass.getTextureNode('output');
    // Heat haze: one dependent fetch of the scene colour with a small rippling UV offset inside each source's disc.
    // Low tier builds no haze node at all. Bloom keeps reading the undistorted scene.
    this.haze = tier === 'high';
    this.wetReflections = tier === 'high' ? new WetReflections(scene0, this.scenePass.getTextureNode('depth'), camera) : null;
    const baseSource = this.haze ? scene0.sample(uv().add(this.hazeOffset())) : scene0;
    const source = this.wetReflections ? vec4(baseSource.rgb.add(this.wetReflections.contribution), baseSource.a) : baseSource;
    // One broken pixel (NaN) of any material would be blurred into large black blocks.
    const glowing = vec4(scene0.rgb.max(0).min(1000), 1);
    this.bloomPass = bloom(glowing, look.values.bloomStrength, look.values.bloomRadius, look.values.bloomThreshold);
    // Bind level defaults directly so mission lighting changes update the existing pass.
    this.bloomPass.strength = look.nodes.bloomStrength;
    this.bloomPass.radius = look.nodes.bloomRadius;
    this.bloomPass.threshold = look.nodes.bloomThreshold;
    this.tier = tier;
    (this.bloomPass as typeof this.bloomPass & { _nMips: number })._nMips = qualityBudgets[tier].bloomMips;
    // Current Three composites all five texture slots; inactive mips contribute zero.
    this.bloomPass.bloomTintColors.forEach((color, i) => color.setScalar(i < qualityBudgets[tier].bloomMips ? 1 : 0));
    const protectedArea = uv().sub(0.5).div(vec2(0.18, 0.35)).length().smoothstep(1, 1.3);
    const strength = uv().y.sub(0.5).abs().smoothstep(look.nodes.dofStart, look.nodes.dofEnd).mul(protectedArea);
    const blur = hashBlur(source, strength.mul(look.nodes.dofAmount), {
      repeats: tier === 'high' ? look.nodes.dofRepeats : look.nodes.dofRepeatsLow,
      premultipliedAlpha: true,
    });
    this.lowBlur = tier === 'low' ? rtt(blur, null, null, { resolutionScale: 0.5 }) : null;
    const vignette = uv().sub(0.5).length().smoothstep(0.25, 0.7).mul(look.nodes.vignette).oneMinus();
    // Reuse WetReflections' depth reconstruction: the mask follows the actual room footprint at any camera zoom.
    // Applying it after bloom/blur also removes exterior light spill and weather without changing interior lighting.
    let cellar: Node<'float'> = float(0);
    if (cellarScene) {
      const worldPosition = uniform(camera.matrixWorld).mul(
        vec4(getViewPosition(uv(), this.scenePass.getTextureNode('depth').r, uniform(camera.projectionMatrixInverse)), 1),
      );
      const edge = worldPosition.xz.sub(this.cellarBounds.xy).abs().sub(this.cellarBounds.zw);
      cellar = max(edge.x, edge.y).smoothstep(0, this.cutawayFadeM).mul(this.cellarMask);
    }
    const depth = this.scenePass.getTextureNode('depth');
    this.contact = contactPairs > 0 ? contactLight(depth, camera, contactPairs) : null;
    const contact = this.contact?.light;
    // Resolve focus at full resolution, even when the blur buffer is half size.
    const blend = strength.mul(streetFocus(depth, camera));
    const present = (input: Node<'vec4'>) => {
      if (!contact) return cellarScene ? vec4(input.rgb.mul(cellar.oneMinus()), 1) : input;
      // Soft highlight shoulder keeps detail in the painted trim in full sun.
      const rgb = input.rgb.mul(contact).max(0);
      const over = rgb.sub(0.64).max(0);
      return vec4(rgb.min(0.64).add(over.div(over.mul(2.4).add(1))), 1);
    };
    this.sharpOutput = present(vec4(this.grade(source).add(this.bloomPass.mul(this.bloomEnabled)).mul(vignette).rgb, 1));
    this.blurredOutput = present(
      vec4(
        this.grade(mix(source, this.lowBlur ?? blur, blend))
          .add(this.bloomPass.mul(this.bloomEnabled))
          .mul(vignette).rgb,
        1,
      ),
    );
    this.pipeline = new RenderPipeline(renderer, this.sharpOutput);
    for (const target of this.diagnosticTargets()) {
      this.targetDisposals.set(target, 0);
      target.addEventListener('dispose', () => this.targetDisposals.set(target, (this.targetDisposals.get(target) ?? 0) + 1));
    }
  }
  /** Atmosphere 2 per-level grade in the existing composite (no extra pass, both tiers): luminance-preserving
   * split toning (shadow -> highlight tint), hue-preserving contrast around mid grey and saturation.
   * Strongly saturated or HDR pixels (courier identity colours, infected eyes, practicals) keep most of their colour.
   * Scene alpha carries courier grade protection (0 on opaque night courier pixels);
   * the final composite restores opaque canvas alpha. Bloom is added after the grade. gradeAmount 0 is an exact pass-through.
   * About 25 ALU ops per pixel on both tiers; the low tier still skips the heat-haze fetch. */
  private grade(input: Node<'vec4'>): Node<'vec4'> {
    const n = this.look.nodes,
      c = input.rgb,
      l = luminance(c).max(1e-4);
    // Near-white paint (road markings, white vehicles) rolls back towards neutral so it stays white.
    const tone = mix(mix(n.gradeShadow, n.gradeHighlight, l.smoothstep(0.02, 0.55)), vec3(1), l.smoothstep(0.4, 0.9).mul(0.65));
    const toned = c.mul(tone.div(luminance(tone).max(1e-3)));
    const contrasted = toned.mul(l.div(0.18).pow(n.gradeContrast.sub(1)));
    const saturated = mix(vec3(luminance(contrasted)), contrasted, n.gradeSaturation);
    // Channels via dot products: chained swizzles of the sampled colour trip a Tint lowering bug on WebGPU/Metal
    // ("swizzle view instruction still has usages after lowering").
    const r = c.dot(vec3(1, 0, 0)),
      g = c.dot(vec3(0, 1, 0)),
      b = c.dot(vec3(0, 0, 1));
    const top = max(max(r, g), b),
      chroma = top.sub(min(min(r, g), b)).div(top.max(1e-4));
    const protect = max(chroma.smoothstep(0.62, 0.9), l.smoothstep(0.9, 1.6)).mul(0.75);
    return vec4(mix(c, saturated, n.gradeAmount.mul(protect.oneMinus()).mul(input.a)), input.a);
  }
  private hazeOffset(): Node<'vec2'> {
    const sources = uniformArray<'vec4'>(this.heat, 'vec4'),
      p = uv(),
      t = this.heatTime;
    // Per source only a disc mask (cheap); the ripple is evaluated once, at the mask-weighted source scale.
    let weight: Node<'float'> = float(0),
      scaled: Node<'float'> = float(0);
    for (let i = 0; i < HEAT_SOURCES; i++) {
      const h = sources.element(i),
        radius = h.z.max(0.0001);
      const mask = float(1)
        .sub(p.sub(h.xy).mul(vec2(this.heatAspect, 1)).div(radius).length().smoothstep(0.25, 1))
        .mul(h.w);
      weight = weight.add(mask);
      scaled = scaled.add(mask.mul(radius));
    }
    const radius = scaled.div(weight.max(0.0001)).max(0.0001),
      local = p.mul(vec2(this.heatAspect, 1)).div(radius);
    // Rising shimmer: two crossed ripples scaled to the source size, so the cells keep their look at every zoom.
    const wave = sin(
      local.y
        .mul(11)
        .sub(t.mul(7.5))
        .add(sin(local.x.mul(7).add(t.mul(2.3))).mul(1.6)),
    );
    const sway = sin(local.x.mul(9).add(t.mul(5.1)).add(local.y.mul(4)));
    return vec2(wave.mul(0.6), sway.mul(0.4).add(wave.mul(0.3)))
      .mul(weight.min(1))
      .mul(radius.mul(0.035));
  }
  /** Resolved scene alpha contains the courier silhouette for the world-bar overlay. */
  get sceneColor() {
    return this.scenePass.renderTarget.texture;
  }
  private diagnosticTargets(): RenderTarget[] {
    const bloom = this.bloomPass as typeof this.bloomPass & {
      _renderTargetBright: RenderTarget;
      _renderTargetsHorizontal: RenderTarget[];
      _renderTargetsVertical: RenderTarget[];
    };
    return [this.scenePass.renderTarget, bloom._renderTargetBright, ...bloom._renderTargetsHorizontal, ...bloom._renderTargetsVertical];
  }
  /** Disposal events include target reallocations on resize, not only final teardown. */
  diagnostics() {
    return {
      id: this.diagnosticId,
      disposed: this.disposed,
      ...this.snapshot(),
      targets: this.diagnosticTargets().map(target => ({
        id: target.texture.uuid,
        name: target.texture.name,
        width: target.width,
        height: target.height,
        samples: target.samples,
        disposalEvents: this.targetDisposals.get(target) ?? 0,
      })),
    };
  }
  applyLook(): void {
    this.bloomPass.strength.value = this.look.values.bloomStrength;
    this.bloomPass.radius.value = this.look.values.bloomRadius;
    this.bloomPass.threshold.value = this.look.values.bloomThreshold;
  }
  private tier: QualityTier = 'high';
  setDof(enabled: boolean): void {
    const output = enabled ? this.blurredOutput : this.sharpOutput;
    // A film may start with the sharp graph already warm. Rebuilding it also recompiles bloom.
    if (this.pipeline.outputNode === output) return;
    this.pipeline.outputNode = output;
    this.pipeline.needsUpdate = true;
  }
  setCellarMask(amount: number, bounds: Vector4): void {
    this.cellarMask.value = amount;
    this.cellarBounds.value.copy(bounds);
  }
  snapshot() {
    return {
      bloomMips: qualityBudgets[this.tier].bloomMips,
      dof: this.pipeline.outputNode === this.blurredOutput,
      dofRepeats: this.tier === 'high' ? this.look.nodes.dofRepeats.value : this.look.nodes.dofRepeatsLow.value,
      dofResolution: this.tier === 'high' ? 1 : 0.5,
      bloomStrength: this.bloomPass.strength.value,
      haze: this.haze,
      heatSources: this.heat.filter(h => h.w > 0).length,
      cellar: { amount: this.cellarMask.value, bounds: this.cellarBounds.value.toArray() },
      ssr: this.wetReflections?.snapshot() ?? null,
    };
  }
  /** Compile in the gameplay HDR/MSAA target. `root` warms a streamed subtree with the scene's lights. */
  async compile(partitions?: (() => void)[], root?: Object3D): Promise<void> {
    if (this.disposed) return;
    const renderer = this.renderer,
      target = renderer.getRenderTarget(),
      mrt = renderer.getMRT();
    const tone = renderer.toneMapping,
      color = renderer.outputColorSpace;
    this.scenePass.renderTarget.samples = renderer.samples;
    this.scenePass.renderTarget.texture.type = renderer.getOutputBufferType();
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = ColorManagement.workingColorSpace;
    // r186 compileAsync omits render call depth. The scene pass renders inside the
    // pipeline quad (depth 1); depth 0 creates different render objects and node graphs.
    const contexts = (renderer as unknown as { _renderContexts: { get(target: unknown, mrt: unknown, depth?: number): unknown } })
      ._renderContexts;
    const getContext = contexts.get;
    // Three captures the depth attachment synchronously, then yields between
    // objects. Keep it alive until every lane has finished, even on failure.
    const compile = async (object: Object3D) => {
      this.compiling++;
      try {
        await collect(object);
      } finally {
        if (--this.compiling === 0 && this.disposed) this.releaseTargets();
      }
    };
    const collect = (object: Object3D) => {
      contexts.get = (target, mrt, depth = 0) => getContext.call(contexts, target, mrt, depth + 1);
      try {
        return renderer.compileAsync(object, this.scenePass.camera, this.scenePass.scene as Scene);
      } finally {
        contexts.get = getContext;
      }
    };
    try {
      renderer.setRenderTarget(this.scenePass.renderTarget);
      renderer.setMRT(this.scenePass.getMRT());
      // Streamed batches must release the target before the next game draw.
      // Full-scene warm-up needs the MSAA target through async node building.
      if (root) return compile(root);
      if (!partitions) await compile(this.scenePass.scene);
      else {
        await Promise.all(partitions.map(apply => {
          apply();
          return compile(this.scenePass.scene);
        }));
      }
    } finally {
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      renderer.toneMapping = tone;
      renderer.outputColorSpace = color;
    }
  }
  render(): void {
    this.wetReflections?.update();
    this.pipeline.render();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.compiling) this.releaseTargets();
  }
  private releaseTargets(): void {
    this.wetReflections?.dispose();
    // r186's RTTNode has dispose(), currently missing from @types/three.
    (this.contact?.raw as { dispose(): void } | undefined)?.dispose();
    if (this.lowBlur) (this.lowBlur as typeof this.lowBlur & { dispose(): void }).dispose();
    this.pipeline.dispose();
    this.bloomPass.dispose();
    this.scenePass.dispose();
    // Bloom's fixed five-slot composite samples inactive low-tier textures. Those targets
    // are never rendered, so they have no target-dispose listener; release their sampled textures.
    const targets = (this.bloomPass as typeof this.bloomPass & { _renderTargetsVertical: RenderTarget[] })._renderTargetsVertical;
    for (let i = qualityBudgets[this.tier].bloomMips; i < targets.length; i++) targets[i].texture.dispose();
  }
}
