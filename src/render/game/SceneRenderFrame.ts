/** Frame submission, panorama actor visibility, projected heat haze and the post-processing health-bar pass. */
import {
  Vector3,
  NoToneMapping,
  ColorManagement,
  type Scene,
  type RenderTarget,
  type PerspectiveCamera,
  type Object3D,
} from 'three/webgpu';
import { viewProbes } from '../../presentation/ViewQa';
import type { LevelView } from '../levelView';
import type { Renderer } from '../Renderer';
import type { View } from '../View';
import type { SceneActors } from './SceneActors';
import type { SceneDistricts } from './SceneDistricts';
import type { Vfx } from '../vfx/Vfx';
import type { RenderProbes } from '../RenderProbes';
import type { PostFx } from '../PostFx';
import type { incrementalPreRender } from '../PreRenderer';
interface RenderFrameHost {
  readonly background: boolean;
  readonly warming: Promise<void> | null;
  update(alpha: number): void;
  readonly renderer: Renderer;
  readonly scene: Scene;
  readonly view: View;
  readonly camera: PerspectiveCamera;
  readonly actors: SceneActors;
  readonly districtScene: SceneDistricts;
  readonly vfx: Vfx | null;
  readonly probes: RenderProbes | null;
  readonly barScene: Scene;
  readonly panoramaWarmup: ReturnType<typeof incrementalPreRender> | undefined;
  readonly stats: { renderedFrames: number; updateCpuMs: number; renderCpuMs: number };
}
export class SceneRenderFrame {
  readonly panoramaHidden = new Map<Object3D, boolean>();
  constructor(private readonly host: RenderFrameHost) {}
  private readonly heatPoint = new Vector3();
  private readonly heatEdge = new Vector3();
  private readonly heatRight = new Vector3();
  /** High-tier heat haze: project the Blasts heat sources (fires, fresh blasts) to UV discs for the PostFx shimmer. */
  private updateHeatHaze(postFx: PostFx): void {
    if (!postFx.haze) return;
    const sources = this.host.vfx?.visible ? this.host.vfx.blasts.heatSources() : [];
    postFx.heatTime.value = this.host.vfx?.time ?? 0;
    postFx.heatAspect.value = this.host.camera.aspect;
    this.heatRight.setFromMatrixColumn(this.host.camera.matrixWorld, 0);
    let n = 0;
    for (const s of sources) {
      if (n >= postFx.heat.length) break;
      this.heatPoint.set(s.x, s.y, s.z).project(this.host.camera);
      if (this.heatPoint.z > 1 || Math.abs(this.heatPoint.x) > 1.4 || Math.abs(this.heatPoint.y) > 1.4) continue;
      this.heatEdge.set(s.x, s.y, s.z).addScaledVector(this.heatRight, s.radius).project(this.host.camera);
      // UV height units: half the NDC distance, scaled by aspect because NDC x spans the width.
      const radius = Math.abs(this.heatEdge.x - this.heatPoint.x) * 0.5 * this.host.camera.aspect;
      // Three's post quad UV has a top-left origin on both backends (GLSL flips render-target reads to match).
      postFx.heat[n++].set(this.heatPoint.x * 0.5 + 0.5, 0.5 - this.heatPoint.y * 0.5, radius, s.strength);
    }
    for (let i = n; i < postFx.heat.length; i++) postFx.heat[i].w = 0;
  }
  private readonly captures = new WeakMap<RenderTarget, boolean>();
  private readonly capture = (camera: PerspectiveCamera, target: RenderTarget): void => {
    const { renderer, scene } = this.host;
    if (viewProbes.figures && renderer.selectedBackend === 'webgpu') {
      const ready = this.captures.get(target);
      if (ready === false) return;
      if (ready === undefined) {
        this.captures.set(target, false);
        renderer.paceGraphs();
        // Collect the actual visible set while the monitor and depth effects
        // are hidden. Keep the empty target until the pipelines are linked.
        const start = performance.now();
        const warm = intoCaptureTarget(renderer, target, () => renderer.compileAsync(scene, camera));
        void warm.catch(error => console.warn('Capture warm-up failed', error)).finally(() => {
          performance.measure('view:capture', { start });
          this.captures.set(target, true);
        });
        return;
      }
    }
    intoCaptureTarget(renderer, target, () => renderer.render(scene, camera));
  };
  /** Panorama hiding, the production (or QA probe) render and the bar overlay. */
  draw(profileStart: number, views: readonly LevelView[]): void {
    // A teleport snap can follow another render in the same browser frame (checkpoint/test teleports render at once).
    // FRAME-updated nodes, such as the PostFx scene pass, would keep that earlier camera's image: draw this pose.
    if (this.host.view.consumeSnap()) this.host.renderer.nextNodeFrame();
    // We own RAF, so reset counters per render rather than relying on setAnimationLoop.
    this.host.panoramaWarmup?.step();
    this.host.renderer.info.reset();
    this.host.stats.renderedFrames++;
    this.host.renderer.beginProfile(this.host.camera);
    const renderStart = profileStart ? performance.now() : 0;
    if (profileStart) this.host.stats.updateCpuMs = renderStart - profileStart;
    this.host.probes?.applyVisibility();
    if (this.host.districtScene.districts?.overview && this.host.camera.position.distanceTo(this.host.view.cameraTarget) > 400) {
      for (const group of [
        this.host.actors.character,
        this.host.actors.npcs,
        this.host.actors.crowd,
        this.host.actors.accessories,
        this.host.actors.interactions,
        this.host.actors.vehicles,
        this.host.actors.bicycle,
        this.host.actors.entityAssets,
        this.host.actors.contactShadows,
      ])
        if (group) {
          if (!this.panoramaHidden.has(group)) this.panoramaHidden.set(group, group.visible);
          group.visible = false;
        }
    } else if (this.panoramaHidden.size) {
      for (const [group, visible] of this.panoramaHidden) group.visible = visible;
      this.panoramaHidden.clear();
    }
    // A QA probe pass (id/mask/weather) replaces the production frame.
    if (!this.host.probes?.render()) {
      for (const view of views) view.capture?.(this.capture);
      if (this.host.districtScene.postFx) {
        this.updateHeatHaze(this.host.districtScene.postFx);
        this.host.districtScene.postFx.render();
      } else this.host.renderer.render(this.host.scene, this.host.camera);
    }
    // Health bars keep their CSS size and contrast through DOF, bloom and vignette.
    if (this.host.actors.healthBars?.count && !this.host.view.showingFilm && !this.host.probes?.suppressBars) {
      this.renderBars();
    }
    if (profileStart) this.host.stats.renderCpuMs = performance.now() - renderStart;
  }
  renderBars(): void {
    this.host.actors.healthBars?.setCourierMask(this.host.districtScene.postFx?.sceneColor);
    const renderer = this.host.renderer,
      autoClear = renderer.autoClear,
      tone = renderer.toneMapping,
      color = renderer.outputColorSpace;
    try {
      // The material performs its own color conversion, like RenderPipeline's output quad.
      renderer.autoClear = false;
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      renderer.renderOverlay(this.host.barScene, this.host.camera);
    } finally {
      renderer.autoClear = autoClear;
      renderer.toneMapping = tone;
      renderer.outputColorSpace = color;
    }
  }
  frozenFrame: HTMLCanvasElement | null = null;
  frozenUpdates = false;
  /** Show a still copy of the current frame (e.g. the title backdrop) over the canvas while a level
   * loads and warms up behind the menus/briefing; drawing is suspended until unfreeze(). */
  freeze(keepUpdates = false): void {
    if (this.frozenFrame) return;
    this.frozenUpdates = keepUpdates;
    const source = this.host.renderer.domElement,
      copy = document.createElement('canvas');
    copy.width = source.width;
    copy.height = source.height;
    copy.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
    try {
      this.host.update(1);
      copy.getContext('2d')?.drawImage(source, 0, 0);
    } catch {
      /* best effort */
    }
    source.after(copy);
    this.frozenFrame = copy;
  }
  unfreeze(): void {
    this.frozenFrame?.remove();
    this.frozenFrame = null;
    this.frozenUpdates = false;
    if (!this.host.warming) this.host.update(1);
  }
  get frozen(): boolean {
    return this.frozenFrame !== null;
  }
  private loadingPresentedAt = -Infinity;
  /** Keep the compositor presenting during every handover's opaque loading card.
   * A cheap canvas submission avoids Chrome's no-draw RAF pacing (~100 ms),
   * including handovers that do not use a frozen copy of the outgoing picture. */
  presentLoading(): void {
    if (this.host.background) return;
    const now = performance.now();
    if (now - this.loadingPresentedAt < 1000 / 60) return;
    this.loadingPresentedAt = now;
    const target = this.host.renderer.getRenderTarget();
    try {
      this.host.renderer.setRenderTarget(null);
      this.host.renderer.clear();
    } finally {
      this.host.renderer.setRenderTarget(target);
    }
  }
}

/** Run `draw` against a level capture target exactly as the capture pass draws (its render context): renderer sample
 * count, that target bound, the previous target restored. SceneWarmup compiles hidden batches the same way. */
export function intoCaptureTarget<T>(renderer: Renderer, target: RenderTarget, draw: () => T): T {
  const previous = renderer.getRenderTarget();
  try {
    // Scene materials sampling depth share a pipeline with the main pass.
    target.samples = renderer.samples;
    renderer.setRenderTarget(target);
    return draw();
  } finally {
    renderer.setRenderTarget(previous);
  }
}
