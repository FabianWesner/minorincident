/** The level-view host reads GameView services through getters, and every registered level builds every stage
 * (and its interaction-object factory) with a stub host, without WebGPU or a real GameView. */
import { describe, expect, test } from 'vitest';
import { Object3D } from 'three';
import type { PerspectiveCamera, Scene } from 'three/webgpu';
import { createLevelViewHost } from '../../src/render/game/levelViewHost';
import { LevelSceneViews } from '../../src/render/game/LevelSceneViews';
import type { SceneActors } from '../../src/render/game/SceneActors';
import type { SceneDistricts } from '../../src/render/game/SceneDistricts';
import type { SceneReveal } from '../../src/render/game/SceneReveal';
import type { SceneLightFrame } from '../../src/render/game/SceneLightFrame';
import type { CourierPresenter } from '../../src/render/characters/CourierPresenter';
import type { View } from '../../src/render/View';
import type { LevelViewRegistry } from '../../src/render/levelView';
import { levelViews } from '../../src/levels/views';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

function stubWorld(level: string): SimWorld {
  return {
    scenario: level,
    tick: 0,
    entities: { restoreEpoch: 0, values: () => [] },
    systems: { missions: { def: { id: level }, state: {} } },
  } as unknown as SimWorld;
}

/** A host built from mutable holders: the getters must read the current value, not a construction snapshot. */
function mutableHost(world: SimWorld) {
  const held = {
    actors: { character: { name: 'before' } } as unknown as SceneActors,
    districts: { materials: null, configurePostEffect() {} } as unknown as SceneDistricts,
    courier: { presentedStage: undefined } as unknown as CourierPresenter,
  };
  const host = createLevelViewHost({
    world,
    scene: { add() {} } as unknown as Scene,
    view: { framing: null } as unknown as View,
    camera: {} as PerspectiveCamera,
    wideFraming: () => undefined,
    quality: () => 'high',
    vfx: () => null,
    flashReduction: () => false,
    districts: () => held.districts,
    actors: () => held.actors,
    courier: () => held.courier,
    missionUI: () => null,
    hud: () => null,
    revealState: () => ({ courierOverlaysVisible: true }) as unknown as SceneReveal,
    lightFrame: () => ({ wornLamp: undefined }) as unknown as SceneLightFrame,
    warmHidden: async () => {},
    stageWarmup: () => {},
    prepareAround: () => {},
  });
  return { host, held };
}

describe('level view host', () => {
  test('reads actors, districts and courier through getters after construction', () => {
    const world = stubWorld('L6');
    const { host, held } = mutableHost(world);
    const firstCharacter = held.actors.character;
    expect(host.character()).toBe(firstCharacter);
    const nextActors = { character: { name: 'after' } } as unknown as SceneActors;
    held.actors = nextActors;
    expect(host.character()).toBe(nextActors.character);
    const nextMaterials = { name: 'next' };
    held.districts = { materials: nextMaterials } as unknown as SceneDistricts;
    expect(host.materials).toBe(nextMaterials);
    const nextCourier = { presentedStage: undefined } as unknown as CourierPresenter;
    held.courier = nextCourier;
    const stage = { pose: {} } as unknown as import('../../src/render/levelView').StagedCourier;
    host.presentCourierStage(stage);
    expect(nextCourier.presentedStage).toBe(stage);
  });

  test('every registered level builds its stage views and interaction factory with a stub host', async () => {
    const registry: LevelViewRegistry = levelViews;
    for (const level of Object.keys(registry)) {
      const world = stubWorld(level);
      const { host } = mutableHost(world);
      const scene = new LevelSceneViews(world, registry, host, () => 0);
      expect(() => scene.interactionObjectFactory()).not.toThrow();
      for (const stage of ['early', 'actors', 'setup'] as const) {
        await expect(scene.add(stage), `${level} ${stage}`).resolves.toBeUndefined();
      }
      // The damage model follows the hull's damage stage (L9's durability floor sets it) in every scenario (fixtures have none).
      const apc = { archetype: 'vehicle.military-apc', vehicle: { stage: 0 } } as unknown as EntitySnapshot;
      expect(!!scene.vehicleDamageModel(apc, new Object3D()), `${level} vehicle damage seam`).toBe(true);
      const plain = { archetype: 'vehicle.military-apc', vehicle: {} } as unknown as EntitySnapshot;
      expect(!!scene.vehicleDamageModel(plain, new Object3D()), `${level} no stage, no damage model`).toBe(false);
      // Setup views that read services through the host still see the current ones.
      expect(host.materials).toBeNull();
    }
  });
});
