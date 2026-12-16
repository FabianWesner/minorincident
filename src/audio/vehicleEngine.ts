import type { GameEvent } from '../sim/world/types';
import type { SimWorld } from '../sim/root/SimWorld';
import type { AudioEventHost } from './AudioEventMapper';
import type { VehicleAudioContext } from './levelAudio';
import { defaultMaxDistance } from './AudioGraph';

// A passenger's continuous engine should survive bursts and yield to directed warnings.
const cabinPriority = 100;
// Leave room for an attack warning and an impact before starting traffic loops.
const trafficHeadroom = 2;
type VehicleSound = Extract<GameEvent, { type: 'vehicle.sound' }>;

export function engineOutOfRange(event: VehicleSound, host: AudioEventHost): boolean {
  if (event.phase !== 'engine' || event.inCar) return false;
  const { x, z } = host.graph.listener;
  return Math.hypot(event.position.x - x, event.position.z - z) > defaultMaxDistance;
}

/** Diesel drivetrain the audio side derives from road speed (the sim only reports speed): idle, gears and shift points. */
export const drivetrain = {
  idleRpm: 750,
  /** Gear top speeds (m/s); the RPM climbs through each gear and drops at the shift. */
  gears: [4.5, 9, 13.5, 24] as const,
  shiftLowRpm: 1250,
  shiftHighRpm: 2350,
  /** RPM of the loops' recorded firing rate (32 Hz, four cylinders: two pulses per revolution). */
  loopRpm: 960,
};

/** Engine RPM and gear for a road speed (m/s). Each gear sweeps shiftLow..shiftHigh; first gear starts at idle. */
export function engineRpm(speed: number): { rpm: number; gear: number } {
  const v = Math.max(0, Math.abs(speed)),
    gears = drivetrain.gears;
  let gear = gears.findIndex(top => v <= top);
  if (gear < 0) gear = gears.length - 1;
  const from = gear ? gears[gear - 1]! : 0,
    span = gears[gear]! - from,
    t = Math.min(1, (v - from) / span);
  const low = gear ? drivetrain.shiftLowRpm : drivetrain.idleRpm;
  return { rpm: low + (drivetrain.shiftHighRpm - low) * t, gear };
}

/** Mixer settings for the two diesel loops: playback rate from RPM, the bright load layer and overall level rising
 * with RPM and acceleration (`load` 0..1), a short dip right after an upshift. */
export function engineMix(speed: number, load: number, shiftDip = 0): { rate: number; idle: number; drive: number; gear: number } {
  const { rpm, gear } = engineRpm(speed);
  const rev = (rpm - drivetrain.idleRpm) / (drivetrain.shiftHighRpm - drivetrain.idleRpm),
    l = Math.max(0, Math.min(1, load));
  const level = (0.62 + 0.22 * rev + 0.3 * l) * (1 - 0.35 * Math.max(0, Math.min(1, shiftDip)));
  const bright = Math.max(0, Math.min(1, 0.1 + 0.45 * rev + 0.6 * l));
  return { rate: rpm / drivetrain.loopRpm, idle: level * (1 - bright), drive: level * bright, gear };
}

/** Per-vehicle presentation state: smoothed acceleration, last gear, shift dip timer (seconds of engine events). */
interface EngineState {
  speed: number;
  tick: number;
  load: number;
  gear: number;
  dipUntil: number;
}
const engines = new Map<number, EngineState>();
const shiftDipTicks = 12;

function engineState(event: VehicleSound, source: number) {
  let state = engines.get(source);
  const fresh = !state || event.tick < state.tick || event.tick - state.tick > 120;
  if (!state || fresh) {
    state = { speed: event.speed, tick: event.tick, load: 0, gear: engineRpm(event.speed).gear, dipUntil: 0 };
    engines.set(source, state);
    if (engines.size > 64) engines.delete(engines.keys().next().value!);
  }
  const dt = Math.max(1, event.tick - state.tick) / 60;
  const accel = (event.speed - state.speed) / dt;
  // ~1.5 m/s² reads as full throttle on a heavy vehicle; ease towards it so single bumps don't pump the level.
  state.load += (Math.max(0, Math.min(1, accel / 1.5)) - state.load) * Math.min(1, dt * 4);
  const gear = engineRpm(event.speed).gear;
  if (gear > state.gear) state.dipUntil = event.tick + shiftDipTicks;
  state.gear = gear;
  state.speed = event.speed;
  state.tick = event.tick;
  return { state, fresh };
}

/** Forget a stopped vehicle; true when it was running (so the caller can play the shutdown). */
export function engineStopped(source: number | undefined): boolean {
  return source !== undefined && engines.delete(source);
}

/** The shared diesel layer step; authored stages supply physical rate/filter tuning (damage: slower, duller). */
export function playEngineLayers(
  event: VehicleSound,
  host: AudioEventHost,
  { source, position }: VehicleAudioContext,
  engine: { rate: number; lowpass: number; cabinGain?: number },
) {
  // The cab muffles the highs but the hull carries the diesel: keep enough band for the clatter to read.
  const cab = event.inCar ? { lowpass: 1500, gain: engine.cabinGain ?? 0.55 } : { gain: 1, lowpass: 20000 };
  const admission = event.inCar ? { priority: cabinPriority } : { leaveSlots: trafficHeadroom };
  const lowpass = Math.min(cab.lowpass, engine.lowpass);
  const key = source ?? -1;
  const { state, fresh } = engineState(event, key);
  if (fresh && event.inCar) host.play('vehicle.diesel-start', { position, gain: cab.gain, lowpass, ...admission }, source);
  const mix = engineMix(event.speed, state.load, state.dipUntil > event.tick ? (state.dipUntil - event.tick) / shiftDipTicks : 0);
  const rate = mix.rate * engine.rate;
  host.loop(`vehicle:${source}:low`, 'vehicle.diesel-idle', { position, ...admission, velocity: event.velocity, rate, gain: mix.idle * cab.gain, lowpass }, source);
  host.loop(`vehicle:${source}:high`, 'vehicle.diesel-load', { position, ...admission, velocity: event.velocity, rate, gain: mix.drive * cab.gain, lowpass }, source);
  return { cab, lowpass };
}

/** Any car the courier drives runs the diesel, also where its level authors no engine cadence: read-only from the car's
 * state every 6 ticks, fed through the same engine path. An authored engine report for that car takes precedence. */
export class DrivenEngine {
  private running: number | null = null;
  update(world: SimWorld, mapper: { readonly engineHeard: Map<number, number>; event(event: GameEvent): void }): void {
    const vehicles = world.systems?.vehicles,
      id = vehicles?.active ?? null,
      car = id === null ? undefined : vehicles!.cars.get(id);
    const authored = id !== null && world.tick - (mapper.engineHeard.get(id) ?? -Infinity) <= 12;
    if (this.running !== null && (this.running !== id || authored || !car)) {
      const was = this.running,
        gone = world.entities.get(was);
      this.running = null;
      // Hand over to an authored report silently; leaving or switching cars stops the loops.
      if (!authored || was !== id)
        mapper.event({
          type: 'vehicle.sound',
          tick: world.tick,
          sourceId: was,
          phase: 'stop',
          position: { x: gone?.transform.x ?? 0, z: gone?.transform.z ?? 0 },
          velocity: { x: 0, z: 0 },
          rpm: 0,
          speed: 0,
          health: 1,
        });
    }
    if (!car || authored || car.entity.health.current <= 0) return;
    const { x, y, z, yaw } = car.entity.transform,
      speed = car.physics.speed;
    this.running = id;
    mapper.event({
      type: 'vehicle.sound',
      tick: world.tick,
      sourceId: id!,
      phase: 'engine',
      position: { x, y, z },
      velocity: { x: Math.cos(yaw) * speed, z: -Math.sin(yaw) * speed },
      rpm: 0,
      speed,
      health: car.entity.health.current / Math.max(1, car.entity.health.max),
      inCar: true,
    });
    // This report is ours, not the level's: keep the authored check honest.
    mapper.engineHeard.delete(id!);
  }
}
