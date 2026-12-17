/**
 * Road sounds of the vehicle the courier drives (PO 2026-12-17, L9: "there have to be matching sounds"): a landing after a jump is a
 * layered crash (chassis bang, low thump, metal clank, loose debris), a kerb / ramp lip / rail a thud with a clank, and rumble strips
 * or rough ground a low drone that follows the speed. Same `RideDetector` as the drawn hull and the cab camera (presentation only).
 */
import { RideDetector } from '../render/vehicles/vehicleRide';
import type { SimWorld } from '../sim/root/SimWorld';
import type { GraphVoice, PlayOptions } from './AudioGraph';
import type { PropMaterial, SoundPosition } from '../data/audioEvents';
import type { GameEvent } from '../sim/world/types';

/** Layers of a vehicle ramming a prop, by material: [cue, gain at impulse 40, rate]. */
export const propCrashLayers: Readonly<Record<PropMaterial, readonly (readonly [string, number, number])[]>> = {
  wood: [
    ['prop.break', 1.1, 0.9],
    ['impact.thump', 1, 0.8],
    ['vehicle.crash', 0.55, 1.1],
  ],
  metal: [
    ['vehicle.crash', 1, 1],
    ['impact.body.metal', 1.1, 0.85],
    ['impact.thump', 0.8, 0.8],
  ],
  plastic: [
    ['impact.thump', 0.9, 1],
    ['prop.break', 0.6, 1.3],
    ['vehicle.crash', 0.4, 1.2],
  ],
  glass: [
    ['lamp.break', 1.2, 0.85],
    ['vehicle.crash', 0.7, 1],
    ['impact.thump', 0.7, 0.9],
  ],
  rubber: [
    ['impact.thump', 1, 1.1],
    ['vehicle.crash', 0.35, 1.3],
  ],
  sandbag: [
    ['impact.thump', 1.3, 0.7],
    ['vehicle.crash', 0.4, 0.9],
  ],
};
/** A flung prop coming down: a thud under its material knock. */
const propLandingLayers = [['impact.thump', 1.4, 0.9]] as const;

/**
 * l9-impact-feel (PO 2026-12-17: "when I knock things over ... it of course has to bang loudly"): over the material knock
 * (`prop.<material>`), a vehicle ram (impulse 20 + 2 x speed) layers a chassis bang, a low thump and the material's own break;
 * a flung prop landing (impulse 8) a thud.
 */
export function propCrash(
  host: { play(id: string, options: PlayOptions, sourceId?: number): unknown; haptic(kind: 'crash'): void },
  event: Extract<GameEvent, { type: 'prop.impact' }>,
  position: SoundPosition | undefined,
  source: number | undefined,
): void {
  const ram = event.impulse >= 20,
    layers = ram ? propCrashLayers[event.material] : event.impulse >= 6 ? propLandingLayers : [],
    scale = Math.max(0.5, Math.min(1.6, event.impulse / 40));
  for (const [cue, gain, rate] of layers) host.play(cue, { position, gain: Math.min(2, gain * scale), rate }, source);
  if (ram) host.haptic('crash');
}

export interface RideAudioHost {
  play(id: string, options: PlayOptions, sourceId?: number): GraphVoice | null;
  loop(key: string, id: string, options: PlayOptions, sourceId?: number): GraphVoice | null;
  stopLoop(key: string): void;
  haptic(kind: 'crash'): void;
}

/** Layer gains at strength 1; the landing reaches ~2x a prop crash at the cap (strength 1.6). */
export const rideSounds = {
  landing: [
    ['vehicle.crash', 0.9, 0.8],
    ['impact.thump', 1.3, 0.6],
    ['impact.body.metal', 0.8, 0.7],
    ['explosion.debris', 0.3, 1.3],
  ],
  impact: [
    ['vehicle.crash', 1.2, 0.9],
    ['impact.body.metal', 1, 0.8],
    ['impact.thump', 1, 0.75],
    ['explosion.debris', 0.25, 1.4],
  ],
  kerb: [
    ['impact.thump', 0.75, 0.85],
    ['impact.body.metal', 0.4, 0.75],
  ],
} as const satisfies Record<string, readonly (readonly [string, number, number])[]>;
const droneKey = 'vehicle:ride:rumble';

export class VehicleRideAudio {
  private readonly ride = new RideDetector();
  private car: number | null = null;
  /** Once per sim tick. */
  update(world: SimWorld, host: RideAudioHost): void {
    const id = world.systems.vehicles?.active ?? null;
    if (id !== this.car) {
      if (this.car !== null) this.ride.forget(this.car);
      this.car = id;
      host.stopLoop(droneKey);
    }
    const car = id === null ? undefined : world.systems.vehicles!.cars.get(id);
    if (id === null || !car) return;
    const jolt = this.ride.step(world, id),
      position = car.entity.transform;
    if (jolt) {
      for (const [cue, gain, rate] of rideSounds[jolt.kind])
        host.play(cue, { position, gain: Math.min(2, gain * jolt.strength), rate }, id);
      if (jolt.kind !== 'kerb') host.haptic('crash');
    }
    const rumble = this.ride.rumble(id);
    if (rumble > 0.02) {
      const drone = host.loop(droneKey, 'prop.roll', { position, gain: rumble, rate: 0.6, lowpass: 1400 }, id);
      if (drone) {
        // The tyres hammer the strips faster with speed: the drone climbs from a growl to a buzz.
        drone.rate = 0.55 + Math.min(0.9, Math.abs(car.physics.speed) / 25);
        drone.gain.gain.value = 0.35 + rumble * 0.9;
      }
    } else host.stopLoop(droneKey);
  }
  dispose(host: RideAudioHost): void {
    host.stopLoop(droneKey);
    this.ride.clear();
    this.car = null;
  }
}
