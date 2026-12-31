import type { SimWorld } from '../../../sim/root/SimWorld';
import { lineVoices } from './lineVoices';
import { playEngineLayers } from '../../../audio/vehicleEngine';
import { apcEngineStages } from '../../../audio/apcEngine';
import { levelNineDialogue } from '../dialogue';
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';
import type { EntitySnapshot } from '../../../sim/world/types';
import { rideSounds } from '../../../audio/vehicleRideAudio';
import { l9Of } from '../access';
import { railCrossings, trainCars, trainNear, trainTuning } from '../driving/trainLoop';

/**
 * l9-train: the burning train is heard long before it is seen. A low diesel drone and the fire's crackle ride on the nearest car,
 * the crossing bells ring at every crossing it approaches, the horn blows as the nose closes on a crossing near the courier, and a
 * hit lands as the heaviest crash layer stack in the level (the shared prop.impact metal crash plays under it).
 */
class TrainAudio implements LevelAudioLayer {
  private hits = -1;
  private hornAt = -Infinity;
  private bellAt = -Infinity;
  constructor(private readonly host: LevelAudioLayerHost) {}
  update(player: EntitySnapshot): void {
    const { host } = this,
      world = host.world;
    if (world.scenario !== 'L9') return this.dispose();
    const tick = world.tick,
      cars = trainCars(tick),
      p = player.transform;
    let near = cars[0],
      best = Infinity;
    for (const c of cars) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < best) [best, near] = [d, c];
    }
    const position = { x: near.x, y: 1.5, z: near.z },
      reach = Math.max(0, 1 - best / 260);
    host.loop('l9-train:rumble', 'vehicle.diesel-load', { position, gain: 0.9 * reach + 0.05, rate: 0.42, lowpass: 900 });
    host.loop('l9-train:fire', 'explosion.crackle', { position, gain: 0.6 * reach, rate: 0.8 });
    const seconds = tick / 60;
    for (const c of railCrossings) {
      if (!c.line || Math.hypot(c.x - p.x, c.z - p.z) > 160 || !trainNear(tick, c.s, trainTuning.warnSeconds, 4)) continue;
      if (seconds - this.bellAt >= 0.42) {
        this.bellAt = seconds;
        host.play('bike.bell', { position: { x: c.x, y: 2, z: c.z }, gain: 0.7, rate: 0.62 });
      }
      // The horn: two long blasts as the nose closes on a crossing near her.
      const nose = cars[0];
      if (seconds - this.hornAt >= 4 && Math.hypot(nose.x - c.x, nose.z - c.z) < 110) {
        this.hornAt = seconds;
        for (const [delay, rate] of [
          [0, 0.5],
          [0.9, 0.47],
        ] as const)
          host.play('vehicle.horn', { position: { x: nose.x, y: 3, z: nose.z }, gain: 1.4, rate, time: host.context.currentTime + delay });
      }
    }
    const hits = l9Of(world.systems.missions)?.driving.state.trainHits ?? [];
    if (this.hits < 0 || this.hits > hits.length) this.hits = hits.length;
    for (let i = this.hits; i < hits.length; i++) {
      const hit = hits[i],
        at = { x: hit.x, y: 1, z: hit.z };
      for (const [cue, gain, rate] of rideSounds.impact) host.play(cue, { position: at, gain: Math.min(2, gain * 1.7), rate: rate * 0.85 });
      host.play('vehicle.crash', { position: at, gain: 2, rate: 0.6 });
    }
    this.hits = hits.length;
  }
  dispose(): void {
    this.host.stopLoop('l9-train:rumble');
    this.host.stopLoop('l9-train:fire');
  }
}

// Inside the hull, keep the low engine layer audible through the filter.
const driveStages = apcEngineStages.map(stage => ({ ...stage, cabinGain: 0.82 }));

/** Sam's lines are said by whoever stands in for him; each has a voice of his own, and the dead have none. */
const guardLines = new Set(['L9.briefing', 'L9.zoo-stampede', 'L9.mega-drive', 'L9.bus.warning', 'L9.sam-stays', 'L9.mega-survived']);
function recording(id: string, world: SimWorld): string | undefined {
  // Dale answers the warning about the bus: without its recording the whole exchange is text.
  if (id.startsWith('L9.bus.dale') && !(recording('L9.bus.warning', world)! in lineVoices)) return undefined;
  if (!guardLines.has(id)) return id;
  const guard = world.entities.get(l9Of(world.systems.missions)?.driving.state.samId ?? 0),
    key = guard?.civilian?.survivor?.key;
  return key === 'sam' ? id : key === 'reyes' ? `${id}.reyes` : undefined;
}

export const levelNineAudio: LevelAudio = {
  lineVoices,
  lines: levelNineDialogue,
  recording,
  // The valley road at night.
  surroundings: [
    { cues: ['far.siren'], distanceM: [38, 54], gain: 2.4 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [30, 46], gain: 1.7, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true } },
    { cues: ['far.rubble', 'far.metal-clank'], distanceM: [24, 42], gain: 1.6, weight: 2 },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] } },
    { cues: ['far.gate-chain'], distanceM: [12, 24], gain: 1 },
    { cues: ['far.wood-creak', 'far.barn-creak'], distanceM: [14, 26], gain: 1.1 },
  ],
  surroundingsGapS: [2, 5],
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
  createLayer: host => new TrainAudio(host),
  music: { streams: { calm: 'calm-L9', tension: 'tension-L9' } },
};
