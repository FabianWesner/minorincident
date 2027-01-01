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
  /** The lens is at her head: she goes on as she is, only this picture leaves her out. */
  tooNear?: boolean;
  /** In a seat: how far she has turned her head, to the right and down. */
  glance?: { turn: number; down: number };
  /** How much of her own steps the lens takes on: 1 in her eyes, a trace behind her, 0 without camera shake. */
  steps: number;
  vehicles: import('../../VehicleView').VehicleView | null;
  car: ReturnType<typeof import('../carTransition').carTransitionPose>;
  gun?: import('../../MountedGunView').MountedGunView;
  coach?: import('three').Object3D;
  mark?: { x: number; z: number; yaw: number };
}

const calm = typeof matchMedia === 'undefined' ? undefined : matchMedia('(prefers-reduced-motion: reduce)');
/** How much of her steps the street lens takes on. The setting of the system for less motion switches it off, like the camera shake of the game. */
export const stepShare = (view: { eye?: unknown; behind?: unknown; cameraShake: boolean }): number =>
  !view.cameraShake || calm?.matches ? 0 : view.eye ? 1 : view.behind ? 0.3 : 0;

export interface FigureViews {
  brother?(world: SimWorld, mark?: import('three').Object3D): boolean;
  finishCast?(): Promise<void> | undefined;
  restoring?(world: SimWorld, active: boolean): void;
  prepare?(level: string): void;
  readonly CharacterView: typeof CharacterView;
  readonly CrowdView: typeof CrowdView;
  readonly ActionView: typeof ActionView;
  routines(world: SimWorld, props: RoutineProps): void;
  exchange(matrix: import('three').Matrix4): void;
  presentCourier(character: CharacterView, blocked: boolean, stage: StagedCourier | undefined, bicycle: BicycleView | null, frame: CourierFrame): void;
  /** Feet the drawn courier has set down so far, for the sound of her steps; nothing while she does not walk herself. */
  footfalls?(): number | undefined;
  /** How far her drawn body is from where the game has her, while she still gets out of something. The street lens stays with the body. */
  behind?(): { x: number; z: number } | undefined;
  /** She is on her way from a seat or a step to the ground: her feet have not landed yet. */
  leaving?(): boolean;
  /** Still resting on a seat or cot in the last picture, including the rise. */
  seated?(id: number): boolean;
  /** A brief free-hand reach seen from her eyes. */
  reach?(tick: number): void;
  /** The middle of the head of a film figure as last drawn, in the world; false: the crowd draws this body. */
  head?(id: number, out: import('three').Vector3): boolean;
  /** A film figure draws this body, so the crowd leaves it out. */
  draws(entity: EntitySnapshot): boolean;
}
