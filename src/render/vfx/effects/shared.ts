/** Visual effect event definitions, shared settings, telegraph rules and flash constants. */
import type { EntitySnapshot } from '../../../sim/world/types';
import { type Node } from 'three/webgpu';
import type { ActionDef } from '../../../data/actions/schema';
import { catalog, mountedActions } from '../../../data/actions/catalog';
import type { TelegraphKind, GameEvent } from '../../../sim/world/types';
import type { VehicleFeedbackEvent } from '../VehicleFeedback';

import type { VfxTelegraphs } from './VfxTelegraphs';

export const actions: Readonly<Record<string, ActionDef>> = { ...catalog, ...mountedActions };

export type Gore = 'Full' | 'Reduced' | 'Off';
export type { EffectKind, TelegraphKind } from '../../../sim/world/types';
export interface VfxSettings {
  vfx?: boolean;
  gore?: Gore;
  flashReduction?: boolean;
  colorblind?: boolean;
  quality?: 'high' | 'low';
  slowMotion?: boolean;
}
export interface VfxTargets {
  streetLevel?(): boolean;
  sight?(): import('three').Camera | undefined;
  camera?(): import('three').Camera;
  /** Mounted shots wait for this frame's saddle and hand transforms. */
  riderShot?(direction: { x: number; y?: number; z: number }, launch: (muzzle: import('three').Vector3) => void): void;
  /** Resolve and pose the rendered gun synchronously at the shot tick. */
  muzzle?(id: number, direction: { x: number; y?: number; z: number }): { x: number; y: number; z: number } | null;
  /** Already drawn gun socket, without reposing the interpolated character. */
  drawnMuzzle?(id: number): { x: number; y: number; z: number } | null;
  /** Drawn spout of a pouring watering can (gardener routine), null when none. */
  spout?(id: number): { x: number; y: number; z: number } | null;
  flash(id: number, strength: number): void;
  detach(id: number, limb: number): { x: number; y: number; z: number } | void;
  blood(coverage: number): void;
  vehicle?(event: VehicleFeedbackEvent, bloodEnabled: boolean): void;
  vehicleBloodEnabled?(enabled: boolean): void;
  clearGore(): void;
  shake(strength: number): void;
  /** E27 camera roll kick (Bruno View.roll.kick) and the follow focus used for distance falloff. */
  roll?(strength: number): void;
  focus?(): { x: number; z: number };
  /** E25 light field transient pools (fires, blast flashes, mega tint). */
  light?: import('../blasts/shared').BlastLight;
  /** Shared practical-light radiance for smoke, including powered strobes. */
  field?: import('../../LightField').LightField;
  ambient?: Node<'float'>;
  sunDirection?(): { x: number; y: number; z: number };
}
export const eventTypes = [
  'ally.attack',
  'combat.hit',
  'combat.resolved',
  'combat.kill',
  'combat.attack',
  'combat.exploded',
  'combat.effect',
  'combat.hit-stop',
  'telegraph',
  'infected.special',
  'attack.resolved',
  'vfx.effect',
  'mega.move-impact',
  'vehicle.feedback',
  'vehicle.infected-hit',
  'vehicle.durability-hit',
  'hazard.exploded',
  'hazard.electrified',
  'prop.ignited',
  'prop.impact',
  'vehicle.exploded',
  'noise',
  'pickup.collected',
  'explosion',
  'explosion.slowmo',
  'outbreak.infection',
] as const;
export const limbs = 5;
export const telegraphShapes = { lunge: 1, charge: 2, splash: 1, bloated: 4 } as const;
export const angle0 = (area: { dx: number; dz: number }) => Math.atan2(area.dz, area.dx);
export type TelegraphEvent = Extract<GameEvent, { type: 'telegraph' }>;
export type SpecialAttack = NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>;
export const effectColors = {
  fire: 0xff923a,
  smoke: 0x665f73,
  toxic: 0x96d354,
  objective: 0xffe18e,
  pickup: 0x84e7ff,
  ash: 0xbcb0c8,
  'vehicle-smoke': 0x535360,
  'vehicle-fire': 0xff8c32,
} as const;
/** Seconds between two hit flashes on one target: a 0.1 s pulse, then at least 0.25 s in its own colours. */
export const hitFlashRest = 0.35;
/** The first hit of a burst flashes at full strength, every further pulse of the
 * same sustained fire (another pulse due within hitFlashStreak) at about half, so a near-black Alpha shot by the MG and several
 * allies keeps its own look instead of strobing slate-grey three times a second. */
/** An arena boss takes 0.6x outside its exposed windows and has no stagger, so every damaging hit gets a
 * stronger, longer flash (render-only). Strengths above 1 mark a boss flash for the crowd shader; this is the amplitude on top. */
// Rest 0.12 s < flash 0.18 s kept a boss under machine-gun fire permanently lit (flat pale cut-out). The rest now
// leaves a visible dark gap between pulses, peaks are lower, and a sustained streak pulses at half strength.
export const bossHitFlashSeconds = 0.18,
  bossHitFlashRest = 0.32,
  bossHitFlashChip = 0.35,
  bossHitFlashExposed = 0.6,
  bossHitFlashReduced = 0.2,
  bossHitFlashStreak = 0.5;
export const hitFlashPeak = 0.45,
  hitFlashRepeat = 0.25,
  hitFlashStreak = hitFlashRest * 3;
export function telegraphKind(event: TelegraphEvent): TelegraphKind {
  return 'kind' in event
      ? event.kind
      : event.special === 'explode'
        ? 'bloated'
        : event.special === 'charge' ||
            event.special === 'pin' ||
            event.special === 'alpha.grab-throw' ||
            event.special === 'gorilla.grab-throw' ||
            event.special === 'elephant.charge' ||
            event.special === 'zebra.stampede'
          ? 'charge'
          : event.special === 'aura' ||
              event.special === 'alpha.roar' ||
              event.special === 'gorilla.roar' ||
              event.special === 'gorilla.pound' ||
              event.special === 'flamingo.dive'
            ? 'splash'
            : 'lunge';
}
export function tellPosition(event: TelegraphEvent, source: EntitySnapshot | undefined, lane: ReturnType<VfxTelegraphs['tellLane']>) {
  const { arenaThrow, throwing, target, area, move, length, directional } = lane;
  const flight = arenaThrow ? source?.infected?.specialAttack?.projectile : undefined;
  const landing = flight
    ? { x: flight.x + flight.dx * flight.range, z: flight.z + flight.dz * flight.range }
    : throwing && target && area
      ? {
          x: area.x + area.dx * Math.max(0, length - (move === 'alpha.living-missile' ? 1.8 : 0)),
          z: area.z + area.dz * Math.max(0, length - (move === 'alpha.living-missile' ? 1.8 : 0)),
        }
      : arenaThrow
        ? target
        : undefined;
  const position =
    landing ??
    (directional && area
      ? { x: area.x + (area.dx * length) / 2, z: area.z + (area.dz * length) / 2 }
      : 'position' in event
        ? event.position
        : (area ?? source?.transform));
  return position;
}
