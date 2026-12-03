/** Defines generic vehicle preparation, observations, recovery fixtures and coverage steps. */
import type { Game } from '../../../../src/game/Game';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
type World = Game['world'];
type Api = NonNullable<Window['__SS__']>;
export interface VehicleCapturePolicy {
  level: string;
  prepare(api: Api, w: World, fixture: string): Promise<number | undefined>;
  progress(w: World): object;
  contact(w: World, e: EntitySnapshot): object;
  contexts(w: World, level: string): { context: string; contexts: string[] };
  collide(ctx: {
    w: World;
    api: Api;
    frameCount: number;
    startTick: number;
    collisionFixture: { id: number; at: { x: number; y: number; z: number }; dx: number; dz: number; tick: number }[];
  }): void;
}
export type VehicleCaptureFactory = (ordinary: VehicleCapturePolicy) => VehicleCapturePolicy;
export const ordinaryVehicleCapture = (): VehicleCapturePolicy => ({
  level: '',
  async prepare() {
    return undefined;
  },
  progress: () => ({}),
  contact: () => ({}),
  contexts: (_w, level) => ({ context: level, contexts: [level] }),
  collide() {},
});
