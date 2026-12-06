/**
 * Builds the QA switches and probe factories of GameView, Renderer and GameUI (presentation/ViewQa) from the page parameters.
 * Only QA builds construct it (Game, motion lab); it owns the render probes, the lookdev scene, the physics wireframe
 * and the renderer's draw and node-build profiles.
 */
import type { Camera, Object3D } from 'three/webgpu';
import { photoSpots } from './scenarios/lookdev';
import { worldAssets } from '../content/assets/worldDefinitions';
import { Lookdev } from './Lookdev';
import { PhysicsWireframe } from '../render/PhysicsWireframe';
import { RenderProbes } from '../render/RenderProbes';
import type { Renderer } from '../render/Renderer';
import { viewProbes, type RendererQa, type ViewQa } from '../presentation/ViewQa';
import { attribute } from '../ui/dom';
import { debugFlagEnabled } from '../ui/debugFlag';
import { holdsReviewCamera, labScene, qaSpot } from './qaSpots';

/** Install the lightweight observers before either the game or motion lab starts. */
export function installViewProbes(params: URLSearchParams): void {
  const test = params.has('test');
  viewProbes.healthBars = test;
  viewProbes.routineHands = test;
  viewProbes.workerCpuRate = Number(params.get('workerCpu') ?? 1);
  viewProbes.mapPin = (pin, x, z) => {
    attribute(pin, 'data-world-x', String(x));
    attribute(pin, 'data-world-z', String(z));
  };
}

export function createViewQa(params: URLSearchParams): ViewQa {
  const testMode = params.get('test') === '1';
  const dpr = params.get('dpr');
  const wideFraming = params.get('cameraFrame')?.split(',').map(Number);
  return {
    testMode,
    dpr: dpr === null ? null : Number(dpr),
    aimCone: params.has('debug') || params.get('aimcone') === '1',
    physicsDebug: params.get('debug') === 'physics',
    idPass: params.get('idpass') === '1',
    doorsFrozen: params.get('doors') === '0',
    skinnedCourier: params.get('skin') === '1' || !params.has('skin'),
    wideFraming,
    renderer: createRendererQa(params),
    ui: {
      fullUi: !testMode || params.get('ui') === '1',
      debugClass: params.has('debug'),
      unlockLevels: debugFlagEnabled(params),
    },
    probes: targets => new RenderProbes(targets),
    lookdev: (materials, occlusion, characters) => new Lookdev(materials, occlusion, characters),
    photoSpot: name => photoSpots[name as keyof typeof photoSpots],
    labScene,
    holdsReviewCamera,
    fixtureSpot: qaSpot,
    wireframe: physics => new PhysicsWireframe(physics),
  };
}

export function createRendererQa(params: URLSearchParams): RendererQa {
  const tone = params.get('test') === '1' && params.has('tone') ? (params.get('tone') === 'agx' ? 'agx' : 'aces') : null;
  const loadProfile = params.get('loadProfile');
  return {
    forceWebGL: params.get('renderer') === 'webgl',
    toneMapping: tone,
    profile: params.has('profile'),
    afterInit: renderer => {
      if (renderer.profile) installDrawProfile(renderer);
    },
    onNodeBuild: (renderer, object) => {
      if (loadProfile !== null) countNodeBuild(renderer, object, loadProfile === '2');
    },
  };
}

/** Per-category (crowd, buildings, props, shadows, other) and per-asset draw calls and triangles of the profiled frame. */
function installDrawProfile(renderer: Renderer): void {
  const categories = new WeakMap<Object3D, string>();
  const assets = new WeakMap<Object3D, string>();
  const backend = renderer.backend as unknown as {
    draw(object: { object: Object3D; camera: Camera }, info: Renderer['info']): void;
  };
  const draw = backend.draw.bind(backend);
  backend.draw = (renderObject, info) => {
    const calls = info.render.drawCalls,
      triangles = info.render.triangles;
    draw(renderObject, info);
    let category = categories.get(renderObject.object);
    if (!category) {
      category = 'other';
      for (let node: Object3D | null = renderObject.object; node; node = node.parent) {
        if (node.name === 'infected-crowd' || node.name === 'civilian-crowd') {
          category = 'crowd';
          break;
        }
        if (node.name.startsWith('inst:')) {
          const id = node.name.slice(5);
          assets.set(renderObject.object, id);
          category = worldAssets[id]?.category === 'building' ? 'buildings' : 'props';
          break;
        }
      }
      // Uncategorised draws are attributed to their top-level scene group.
      if (category === 'other') {
        let top: Object3D = renderObject.object;
        while (top.parent && top.parent.parent) top = top.parent;
        assets.set(renderObject.object, `other/${top.name || top.type}/${renderObject.object.name || renderObject.object.type}`);
      }
      categories.set(renderObject.object, category);
    }
    if (renderObject.camera !== renderer.profileCamera) category = 'shadows';
    const total = (renderer.profile![category] ??= { drawCalls: 0, triangles: 0 });
    total.drawCalls += info.render.drawCalls - calls;
    total.triangles += info.render.triangles - triangles;
    const asset = assets.get(renderObject.object);
    if (asset) {
      const total = (renderer.profileAssets![`${category === 'shadows' ? 'shadow' : 'view'}:${asset}`] ??= { drawCalls: 0, triangles: 0 });
      total.drawCalls += info.render.drawCalls - calls;
      total.triangles += info.render.triangles - triangles;
    }
  };
}

/** loadProfile=2 separates the builds of one material by material instance, render context and object, which tells
 * per-object (InstancedMesh uuid) and per-context rebuilds from genuinely different graphs. */
function countNodeBuild(renderer: Renderer, object: unknown, detailed: boolean): void {
  const draw = object as {
    material: { name: string; type: string; id: number };
    object: { name: string; type: string; id: number; parent?: { name: string }; userData: Record<string, unknown> };
  };
  const detail = detailed ? `:m${draw.material.id}:c${(object as { context: { id: number } }).context.id}:o${draw.object.id}` : '';
  let scope: string | undefined;
  for (let node = draw.object as unknown as Object3D | null; node && !scope; node = node.parent) {
    scope = node.userData.nodeBuildScope as string | undefined;
    if (!scope && (node.userData.assetId as string | undefined)?.startsWith('veh.')) scope = 'vehicle';
  }
  const name = draw.material.name || draw.material.type;
  const key = `${scope && !/^(character|action-held|vehicle):/.test(name) ? `${scope}:` : ''}${name}:${draw.object.userData.staticInstanceAttributes ? 'static' : draw.object.name || draw.object.parent?.name || draw.object.type}${detail}`;
  renderer.nodeBuildMaterials[key] = (renderer.nodeBuildMaterials[key] ?? 0) + 1;
}
