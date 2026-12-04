import { playEngineLayers } from '../../../audio/vehicleEngine';
import { apcEngineStages } from '../../../audio/apcEngine';
/**
 * Level 9's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): its score.
 */
import type { LevelAudio } from '../../../audio/levelAudio';

export const levelNineAudio: LevelAudio = {
  vehicleEngine(event, host, context) {
    const { entity, source, position } = context;
    if (!entity?.vehicle?.floor) return false;
    const stage = Math.max(0, Math.min(4, entity.vehicle.stage ?? 0)), engine = apcEngineStages[stage];
    const { cab, lowpass } = playEngineLayers(event, host, context, engine);
    if (stage > 0) host.loop(`vehicle:${source}:sputter`, 'vehicle.sputter', {
      position, gain: engine.roughness * cab.gain, rate: engine.roughRate, lowpass,
    }, source);
    else host.stopLoop(`vehicle:${source}:sputter`);
    host.stopLoop(`vehicle:${source}:fire`);
    return true;
  }, music: { streams: { calm: 'calm-L9', tension: 'tension-L9' } } };
