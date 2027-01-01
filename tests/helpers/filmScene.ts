import { MeshBasicMaterial } from 'three';
import { vi } from 'vitest';
import type { LevelViewHost } from '../../src/render/levelView';
import { View } from '../../src/render/View';
import { unloadedCast } from './unloadedCast';
import type { SimWorld } from '../../src/sim/root/SimWorld';

/** What a film scene needs of the renderer, round a real world: the camera, and a browser window that keys can be pressed in. */
export function filmHost(world: SimWorld) {
  const listeners = new Map<string, Set<(event: Event) => void>>();
  vi.stubGlobal('KeyboardEvent', class {});
  vi.stubGlobal('window', {
    addEventListener: (type: string, go: (event: Event) => void) => {
      let all = listeners.get(type);
      if (!all) listeners.set(type, (all = new Set()));
      all.add(go);
    },
    removeEventListener: (type: string, go: (event: Event) => void) => listeners.get(type)?.delete(go),
  });
  const view = new View();
  view.reset(world.entities.get(1)!.transform);
  const cast = unloadedCast(world, view);
  const material = new MeshBasicMaterial(),
    none = () => undefined;
  const host = {
    world,
    view,
    scene: { add: none },
    materials: { fromColor: () => material, get: () => material },
    camera: view.camera,
    postEffect: none,
    districts: none,
    vehicles: none,
    npcs: none,
    character: none,
    lighting: none,
    vfx: none,
    presentCourierStage: none,
    presentHeroStages: none,
    presentCourierOccupantVehicle: none,
  } as unknown as LevelViewHost;
  return {
    host,
    view,
    /** Who was not loaded and has been drawn all the same. */
    drawnByCrowd: cast.drawnByCrowd,
    /** Any key. */
    press: () => listeners.get('keydown')?.forEach(go => go({} as Event)),
    waiting: () => [...listeners.values()].reduce((n, all) => n + all.size, 0),
  };
}
