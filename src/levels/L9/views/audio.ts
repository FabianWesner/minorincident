import { playEngineLayers } from '../../../audio/vehicleEngine';
import { apcEngineStages } from '../../../audio/apcEngine';
import { levelNineDialogue } from '../dialogue';
import type { LevelAudio } from '../../../audio/levelAudio';

// Inside the hull, keep the low engine layer audible through the filter.
const driveStages = apcEngineStages.map(stage => ({ ...stage, cabinGain: 0.82 }));

export const levelNineAudio: LevelAudio = {
  event(event, host) {
    // Each damage stage cracks the windscreen further (windscreen.ts draws the web): a glass crack over the shared cue.
    if (event.type === 'vehicle.damage-stage' && host.world.entities.get(event.sourceId)?.vehicle?.floor && event.stage >= 2)
      host.play('lamp.break', { gain: 0.5, rate: 0.72, lowpass: 5200 }, event.sourceId);
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelNineDialogue, event.id)) return false;
    // The gate is on the radio. Passengers speak inside the cab.
    if (event.id === 'L9.gate') host.play('dialogue.radio', { gain: 0.42, lowpass: 2200 });
    host.caption(event.text, undefined, 3);
    return true;
  },
  vehicleEngine(event, host, context) {
    const { entity, source, position } = context;
    if (!entity?.vehicle?.floor) return false;
    const stage = Math.max(0, Math.min(4, entity.vehicle.stage ?? 0)),
      engine = driveStages[stage];
    const { cab, lowpass } = playEngineLayers(event, host, context, engine);
    if (stage > 0)
      host.loop(
        `vehicle:${source}:sputter`,
        'vehicle.sputter',
        {
          position,
          gain: engine.roughness * cab.gain,
          rate: engine.roughRate,
          lowpass,
        },
        source,
      );
    else host.stopLoop(`vehicle:${source}:sputter`);
    host.stopLoop(`vehicle:${source}:fire`);
    return true;
  },
  music: { streams: { calm: 'calm-L9', tension: 'tension-L9' } },
};
