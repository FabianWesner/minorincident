import {
  AmbientLight,
  Box3,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  SkinnedMesh,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Vector3,
  WebGPURenderer,
  type Object3D,
} from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Crowd } from './crowd';
import { AssetRegistry, type PlaceholderLog } from './registry';
import { PaletteMaterial } from '../render/PaletteMaterial';
import { anchorsFor } from '../data/placedLights';
import { footprint } from '../render/LightField';
import { Lighting } from '../render/Lighting';
import { Materials } from '../render/Materials';
import manifest from './manifest.json' with { type: 'json' };
import type { AssetDef } from './types';

export interface AssetViewerApi {
  ready: Promise<void>;
  lighting?(night: boolean, powered: boolean): Promise<void>;
  view(index: number, roll?: number): Promise<void>;
  /** Batch inspection reuses the renderer and releases the previous asset. */
  selectAsset?(id: string): Promise<void>;
  /** Fit the complete visible silhouette, supplied as normalized screen bounds. */
  frame?(bounds: [number, number, number, number]): void;
  visibility(name: string, visible: boolean): Promise<void>;
  inspectionView?(quality: 'high' | 'lod1' | 'lod2', azimuth: number, roofVisible?: boolean): Promise<void>;
  deliveryView?(quality: 'high' | 'lod1' | 'lod2', distance: number): Promise<void>;
  info(): { placeholder: boolean; drawCalls: number; triangles: number; nodes: string[]; events: PlaceholderLog[] };
  goreProbe?(
    limb: string,
  ): Promise<{ hiddenBefore: boolean; visibleAfter: boolean; capTriangles: number; jointError: number; removedTriangles: number }>;
  crowdProbe?(): Promise<{ instances: number; materials: number; drawCalls: number; poseError: number }>;
}
declare global {
  interface Window {
    __ASSET__?: AssetViewerApi;
  }
}

type ViewQuality = 'high' | 'lod1' | 'lod2';

/** The game WebGPU renderer (WebGL2 fallback), palette swap and golden-hour lights. */
export async function assetViewer(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const id = params.get('asset') ?? 'veh.fire-engine';
  const renderer = new WebGPURenderer({ antialias: true, forceWebGL: params.get('renderer') === 'webgl' });
  renderer.info.autoReset = false;
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  await renderer.init();
  document.querySelector('#stage')!.appendChild(renderer.domElement);
  const viewer = new AssetViewer(params, id, renderer);
  viewer.bindControls();
  const ready = viewer.load();
  if (import.meta.env.DEV || params.has('test')) window.__ASSET__ = viewer.api(ready);
  await ready;
  window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    viewer.camera.aspect = innerWidth / innerHeight;
    viewer.camera.updateProjectionMatrix();
    viewer.render();
  });
  window.addEventListener('pagehide', () => viewer.dispose(), { once: true });
}

/** One inspected asset in an orbit view: loading, camera poses, power, and the QA probes behind `window.__ASSET__`. */
class AssetViewer {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(25, innerWidth / innerHeight, 0.01, 500);
  readonly controls: OrbitControls;
  readonly events: PlaceholderLog[] = [];
  readonly inspectionLighting: Lighting;
  readonly inspectionMaterials: Materials;
  registry: AssetRegistry;
  readonly decay: HTMLSelectElement;
  object!: Object3D;
  extent = 1;
  powered = true;
  exploded = false;
  readonly center = new Vector3();
  readonly size = new Vector3();

  constructor(
    private readonly params: URLSearchParams,
    private id: string,
    private readonly renderer: WebGPURenderer,
  ) {
    const scene = this.scene;
    renderer.setClearColor('#2a2730');
    scene.add(new HemisphereLight('#ffe2b6', '#635078', 2), new AmbientLight('#ffe8c8', 0.3));
    const sun = new DirectionalLight('#ffd5a2', 3);
    sun.position.set(5, 8, 5);
    scene.add(sun);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.inspectionLighting = new Lighting(new Scene(), undefined, renderer);
    this.inspectionMaterials = new Materials(this.inspectionLighting);
    this.registry = this.createRegistry();
    this.decay = document.querySelector<HTMLSelectElement>('#decay')!;
    for (const name of this.registry.definition(id).decayVariants) {
      const option = new Option(name, name);
      this.decay.add(option);
    }
    this.decay.disabled = !this.registry.definition(id).decayVariants.length;
  }

  private createRegistry(): AssetRegistry {
    const { params, id } = this;
    return new AssetRegistry(
      event => {
        this.events.push(event);
        console.info(event.type, event.id, event.reason);
      },
      {
        renderer: this.renderer,
        materials: this.inspectionMaterials,
        // Explicit inspection shows pending source files without stale registration metadata.
        manifest:
          (import.meta.env.DEV || params.has('test')) && params.has('production')
            ? (manifest as AssetDef[]).map(def =>
                def.id === id
                  ? {
                      ...def,
                      status: 'integrated',
                      ...(params.has('inspection')
                        ? {
                            requiredNodes: [],
                            animatedNodes: [],
                            sockets: [],
                            dimensions: { ...def.dimensions, tolerance: Number.POSITIVE_INFINITY },
                          }
                        : {}),
                    }
                  : def,
              )
            : undefined,
      },
    );
  }

  render(): void {
    const { camera, controls, inspectionLighting, renderer } = this;
    // Isolated inspection follows the game's zoom-relative fog convention.
    // Large interiors need a distant camera to fit, without fog hiding their surfaces.
    const fogOffset = Math.max(0, camera.position.distanceTo(controls.target) - 19);
    inspectionLighting.fogNear.value = 55 + fogOffset;
    inspectionLighting.fogFar.value = 140 + fogOffset;
    inspectionLighting.field.update(this.center.x, this.center.z, 0);
    inspectionLighting.field.render(renderer);
    renderer.info.reset();
    renderer.render(this.scene, camera);
  }

  /** Places the camera on the orbit around the asset centre, compiles and renders twice. */
  private async orbit(angle: number, elevation: number, distance: number, roll?: number): Promise<void> {
    const { camera, controls, center } = this;
    camera.position.set(
      center.x + Math.cos(angle) * Math.cos(elevation) * distance,
      center.y + Math.sin(elevation) * distance,
      center.z + Math.sin(angle) * Math.cos(elevation) * distance,
    );
    controls.target.copy(center);
    controls.update();
    camera.lookAt(center);
    if (roll !== undefined) camera.rotateZ(roll);
    await this.renderer.compileAsync(this.scene, camera);
    this.render();
    this.render();
  }

  /** Camera distance that fits the asset bounds at this azimuth/elevation, scaled by `margin`. */
  private fitDistance(angle: number, elevation: number, margin: number): number {
    const { camera, size } = this;
    const width = Math.abs(Math.sin(angle)) * size.x + Math.abs(Math.cos(angle)) * size.z;
    const depth = Math.abs(Math.cos(angle)) * size.x + Math.abs(Math.sin(angle)) * size.z;
    const height = Math.cos(elevation) * size.y + Math.sin(elevation) * depth;
    return (Math.max(width / camera.aspect, height) / Math.tan((camera.fov * Math.PI) / 360)) * margin;
  }

  async view(index: number, roll?: number): Promise<void> {
    const angle = index === 4 ? Math.PI / 4 : (index * Math.PI) / 2;
    const elevation = index === 4 ? Math.PI * 0.2 : 0.32;
    await this.orbit(angle, elevation, this.fitDistance(angle, elevation, 0.6), roll);
  }

  applyAssetPower(): void {
    const powered = this.powered;
    this.inspectionLighting.field.setStatic(
      anchorsFor(this.id)
        .filter(a => a.pool)
        .map(anchor => ({ ...footprint(anchor), on: powered })),
    );
    this.object.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material])
        if (material instanceof PaletteMaterial) material.emissivePower.value = powered ? 1 : 0;
    });
  }

  async load(): Promise<void> {
    const { scene, registry, id } = this;
    if (this.object) {
      scene.remove(this.object);
      if (this.object instanceof Crowd) this.object.dispose();
      this.object.traverse(node => {
        if (node instanceof Mesh && node.geometry.userData.viewerGore) node.geometry.dispose();
      });
    }
    this.object =
      this.params.has('crowd') && this.params.has('test')
        ? new Crowd((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/assets/models/${id}.crowd.glb`)).scene, 100)
        : await registry.loadAsset(
            id,
            (document.querySelector<HTMLSelectElement>('#quality')?.value ?? 'high') as ViewQuality,
            this.decay.value || undefined,
          );
    const object = this.object;
    this.exploded = false;
    scene.add(object);
    this.applyAssetPower();
    const silhouette = registry.definition(id).crowdSkin ? (object.getObjectByName('skin_body') ?? object) : object;
    new Box3().setFromObject(silhouette).getCenter(this.center);
    new Box3().setFromObject(silhouette).getSize(this.size);
    this.extent = Math.max(this.size.x, this.size.y, this.size.z);
    await this.view(4);
    const picker = document.querySelector<HTMLSelectElement>('#nodes')!;
    picker.replaceChildren();
    object.traverse(node => {
      if (node.name) {
        const option = document.createElement('option');
        option.text = node.name;
        picker.add(option);
      }
    });
  }

  bindControls(): void {
    const { controls } = this;
    controls.addEventListener('change', () => this.render());
    document.querySelector('#quality')!.addEventListener('change', () => {
      void this.load();
    });
    this.decay.addEventListener('change', () => {
      void this.load();
    });
    document.querySelector('#wireframe')!.addEventListener('click', () => {
      this.object.traverse(node => {
        if (node instanceof Mesh)
          for (const material of Array.isArray(node.material) ? node.material : [node.material])
            if ('wireframe' in material) material.wireframe = !material.wireframe;
      });
      this.render();
    });
    document.querySelector('#explode')!.addEventListener('click', () => {
      this.exploded = !this.exploded;
      for (const name of this.registry.definition(this.id).animatedNodes) {
        const node = this.object.getObjectByName(name);
        if (node) node.position.y += (this.exploded ? 1 : -1) * this.extent * 0.15;
      }
      this.render();
    });
    document.querySelector('#nodes')!.addEventListener('change', event => {
      const node = this.object.getObjectByName((event.target as HTMLSelectElement).value);
      if (node) {
        node.getWorldPosition(controls.target);
        controls.update();
        this.render();
      }
    });
  }

  async deliveryView(quality: ViewQuality, distance: number): Promise<void> {
    document.querySelector<HTMLSelectElement>('#quality')!.value = quality;
    await this.load();
    const elevation = Math.PI * 0.2,
      angle = Math.PI / 4;
    await this.orbit(angle, elevation, distance);
  }

  async inspectionView(quality: ViewQuality, azimuth: number, roofVisible = true): Promise<void> {
    document.querySelector<HTMLSelectElement>('#quality')!.value = quality;
    await this.load();
    const roof = this.object.getObjectByName('roof');
    if (roof) roof.visible = roofVisible;
    const angle = (azimuth * Math.PI) / 180,
      elevation = Math.PI * 0.2;
    await this.orbit(angle, elevation, this.fitDistance(angle, elevation, 0.65));
  }

  async lighting(night: boolean, on: boolean): Promise<void> {
    this.powered = on;
    this.inspectionLighting.set(night ? 'night' : 'golden');
    this.applyAssetPower();
    this.inspectionLighting.applyLook();
    await this.view(4);
  }

  frame([left, top, right, bottom]: [number, number, number, number]): void {
    const { camera, controls } = this;
    const height = camera.position.distanceTo(controls.target) * 2 * Math.tan((camera.fov * Math.PI) / 360),
      before = camera.position.clone();
    camera.translateX(((left + right) / 2 - 0.5) * height * camera.aspect);
    camera.translateY((0.5 - (top + bottom) / 2) * height);
    controls.target.add(camera.position.clone().sub(before));
    camera.position
      .sub(controls.target)
      .multiplyScalar(Math.max(right - left, bottom - top) / 0.85)
      .add(controls.target);
    camera.updateMatrixWorld(true);
    this.render();
    this.render();
  }

  async selectAsset(next: string): Promise<void> {
    if (this.object) {
      this.scene.remove(this.object);
      if (this.object instanceof Crowd) this.object.dispose();
    }
    await this.registry.dispose();
    this.events.length = 0;
    this.id = next;
    this.registry = this.createRegistry();
    document.querySelector<HTMLSelectElement>('#quality')!.value = 'high';
    this.decay.replaceChildren(new Option('Base', ''));
    for (const name of this.registry.definition(this.id).decayVariants) this.decay.add(new Option(name, name));
    this.decay.disabled = !this.registry.definition(this.id).decayVariants.length;
    await this.load();
  }

  async visibility(name: string, visible: boolean): Promise<void> {
    const node = this.object.getObjectByName(name);
    if (!node) throw new Error(`Missing asset node ${name}`);
    node.visible = visible;
    await this.view(4);
  }

  info(): ReturnType<AssetViewerApi['info']> {
    const nodes: string[] = [];
    this.object.traverse(node => {
      if (node.name) nodes.push(node.name);
    });
    return {
      placeholder: !!this.object.userData.placeholder,
      drawCalls: this.renderer.info.render.drawCalls,
      triangles: this.renderer.info.render.triangles,
      nodes,
      events: this.events,
    };
  }

  async goreProbe(name: string): ReturnType<NonNullable<AssetViewerApi['goreProbe']>> {
    const object = this.object;
    const limb = object.getObjectByName(name),
      cap = object.getObjectByName(`stump_${name}`);
    if (!limb || !cap || cap.parent !== limb.parent) throw new Error(`Missing surviving-side cap for ${name}`);
    const hiddenBefore = !cap.visible,
      jointError = limb.getWorldPosition(new Vector3()).distanceTo(cap.getWorldPosition(new Vector3()));
    let capTriangles = 0;
    cap.traverse(node => {
      if (node instanceof Mesh) capTriangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
    });
    let removedTriangles = 0;
    if (this.registry.definition(this.id).crowdSkin) removedTriangles = removeSkinnedLimb(object, limb);
    else limb.removeFromParent();
    cap.visible = true;
    await this.renderer.compileAsync(this.scene, this.camera);
    this.render();
    this.render();
    return { hiddenBefore, visibleAfter: cap.visible, capTriangles, jointError, removedTriangles };
  }

  async crowdProbe(): ReturnType<NonNullable<AssetViewerApi['crowdProbe']>> {
    const { object, renderer } = this;
    if (!(object instanceof Crowd)) throw new Error('Not the crowd-bake probe');
    const { crowdPoseError } = await import('./crowdProbe');
    const poseError = await crowdPoseError(renderer, object.clip);
    // Count the asset pass directly; screen presentation can add a renderer pass.
    const target = new RenderTarget(innerWidth, innerHeight);
    object.setTime(0.25);
    renderer.setRenderTarget(target);
    this.render();
    const drawCalls = renderer.info.render.drawCalls;
    renderer.setRenderTarget(null);
    target.dispose();
    this.render();
    return { instances: object.instanceCount, materials: object.children.length, drawCalls, poseError };
  }

  api(ready: Promise<void>): AssetViewerApi {
    return {
      ready,
      view: (index, roll) => this.view(index, roll),
      lighting: (night, on) => this.lighting(night, on),
      frame: bounds => this.frame(bounds),
      deliveryView: (quality, distance) => this.deliveryView(quality, distance),
      inspectionView: (quality, azimuth, roofVisible) => this.inspectionView(quality, azimuth, roofVisible),
      selectAsset: next => this.selectAsset(next),
      visibility: (name, visible) => this.visibility(name, visible),
      info: () => this.info(),
      goreProbe: name => this.goreProbe(name),
      crowdProbe: () => this.crowdProbe(),
    };
  }

  dispose(): void {
    this.controls.dispose();
    if (this.object instanceof Crowd) this.object.dispose();
    void this.registry.dispose();
    this.inspectionMaterials.dispose();
    this.inspectionLighting.dispose();
    this.renderer.dispose();
  }
}

/** The body is one skin: keep its bones and remove the same owned triangles as the crowd shader. Returns the removed count. */
function removeSkinnedLimb(object: Object3D, limb: Object3D): number {
  let removedTriangles = 0;
  const removed = new Set<string>();
  limb.traverse(node => removed.add(node.name));
  object.traverse(node => {
    if (!(node instanceof SkinnedMesh) || !['skin_body', 'skin_eyes'].includes(node.name)) return;
    const original = node.geometry,
      geometry = original.clone(),
      semantic = geometry.getAttribute('_crowd_part'),
      joints = geometry.getAttribute('skinIndex'),
      weights = geometry.getAttribute('skinWeight'),
      index = geometry.index;
    const owner = (i: number) => {
      if (semantic) return semantic.getX(i);
      let major = 0;
      for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, major)) major = k;
      return joints.getComponent(i, major);
    };
    const kept: number[] = [];
    for (let t = 0; t < (index?.count ?? geometry.getAttribute('position').count); t += 3) {
      const triangle = [0, 1, 2].map(k => (index ? index.getX(t + k) : t + k));
      if (triangle.some(i => removed.has(node.skeleton.bones[owner(i)].name))) removedTriangles++;
      else kept.push(...triangle);
    }
    geometry.setIndex(kept);
    geometry.userData.viewerGore = true;
    node.geometry = geometry;
    if (!kept.length) node.visible = false;
    if (original.userData.viewerGore) original.dispose();
  });
  return removedTriangles;
}
