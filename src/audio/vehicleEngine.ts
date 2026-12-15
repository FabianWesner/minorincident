import type { GameEvent } from '../sim/world/types';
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

/** The shared low/high engine layer step; authored stages supply physical rate/filter tuning. */
export function playEngineLayers(
  event: VehicleSound,
  host: AudioEventHost,
  { source, position }: VehicleAudioContext,
  engine: { rate: number; lowpass: number; cabinGain?: number },
) {
  const rpm = Math.max(0, Math.min(1, event.rpm / 7000));
  const cab = event.inCar ? { lowpass: 700, gain: engine.cabinGain ?? 0.55 } : { gain: 1, lowpass: 20000 };
  const admission = event.inCar ? { priority: cabinPriority } : { leaveSlots: trafficHeadroom };
  const lowpass = Math.min(cab.lowpass, engine.lowpass);
  host.loop(
    `vehicle:${source}:low`,
    'vehicle.engine-low',
    { position, ...admission, velocity: event.velocity, rate: (0.6 + rpm) * engine.rate, gain: (1 - rpm) * cab.gain, lowpass },
    source,
  );
  host.loop(
    `vehicle:${source}:high`,
    'vehicle.engine-high',
    { position, ...admission, velocity: event.velocity, rate: (0.6 + rpm) * engine.rate, gain: rpm * cab.gain, lowpass },
    source,
  );
  return { cab, lowpass };
}
