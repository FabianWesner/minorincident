import type { GameEvent } from '../sim/world/types';
import type { AudioEventHost } from './AudioEventMapper';
import type { VehicleAudioContext } from './levelAudio';
/** The shared low/high engine layer step; authored stages supply physical rate/filter tuning. */
export function playEngineLayers(
  event: Extract<GameEvent, { type: 'vehicle.sound' }>, host: AudioEventHost,
  { source, position }: VehicleAudioContext, engine: { rate: number; lowpass: number },
) {
  const rpm = Math.max(0, Math.min(1, event.rpm / 7000));
  const cab = event.inCar ? { lowpass: 700, gain: 0.55 } : { gain: 1, lowpass: 20000 };
  const lowpass = Math.min(cab.lowpass, engine.lowpass);
        host.loop(
          `vehicle:${source}:low`,
          'vehicle.engine-low',
          { position, velocity: event.velocity, rate: (0.6 + rpm) * engine.rate, gain: (1 - rpm) * cab.gain, lowpass },
          source,
        );
        host.loop(
          `vehicle:${source}:high`,
          'vehicle.engine-high',
          { position, velocity: event.velocity, rate: (0.6 + rpm) * engine.rate, gain: rpm * cab.gain, lowpass },
          source,
        );
  return { cab, lowpass };
}
