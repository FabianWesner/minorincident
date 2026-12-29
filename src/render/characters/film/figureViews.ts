import type { SimWorld } from '../../../sim/root/SimWorld';
import type { RoutineProps } from '../../npc/RoutineProps';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { ActionView } from '../../ActionView';
import type { CrowdView } from '../../CrowdView';
import type { BicycleView } from '../../BicycleView';
import type { StagedCourier } from '../../levelView';
import type { CharacterView } from '../CharacterView';

/**
 * What stands in for the scene's own views while film figures are on trial. The replacements extend the views they
 * replace, so everything they do not draw themselves stays as it is. Installed by QA builds only (`viewProbes.figures`).
 */
export interface CourierFrame {
  world: SimWorld;
  camera: import('three').PerspectiveCamera;
  alpha: number;
  streetEyes?: boolean;
  vehicles: import('../../VehicleView').VehicleView | null;
  car: ReturnType<typeof import('../carTransition').carTransitionPose>;
  gun?: import('three').Object3D;
  coach?: import('three').Object3D;
  mark?: { x: number; z: number; yaw: number };
}

export interface FigureViews {
  readonly CharacterView: typeof CharacterView;
  readonly CrowdView: typeof CrowdView;
  readonly ActionView: typeof ActionView;
  routines(world: SimWorld, props: RoutineProps): void;
  exchange(matrix: import('three').Matrix4): void;
  presentCourier(character: CharacterView, blocked: boolean, stage: StagedCourier | undefined, bicycle: BicycleView | null, frame: CourierFrame): void;
  /** A film figure draws this body, so the crowd leaves it out. */
  draws(entity: EntitySnapshot): boolean;
}
