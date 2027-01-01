/**
 * Level 8's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): its score (the sanctuary holds the calm
 * recording until the breach).
 */
import { lineVoices } from './lineVoices';
import { waterHeight } from '../shallows';
import { levelEightDialogue } from '../dialogue';
import { l8Of } from '../access';
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';

const beats: Readonly<Record<string, number>> = { sanctuary: 0, breach: 0.25 };

const alarmBell = { x: 7, y: 4, z: 84 };

class SanctuaryAudio implements LevelAudioLayer {
  constructor(private readonly host: LevelAudioLayerHost) {}
  update(): void {}
  ambient(player: import('../../../sim/world/types').EntitySnapshot): void {
    const state = this.host.world.systems.missions?.state;
    if (state && !state.states.breached) this.host.loop('calm-bed', 'bed.zoo-animals', { position: player.transform, gain: 0.65 });
    else this.host.stopLoop('calm-bed');
    // The alarm of the entrance house rings until the breach is sealed.
    if (l8Of(this.host.world.systems.missions)?.protecting()) this.host.play('facility.alarm-bell', { position: alarmBell, gain: 1.6 });
  }
  dispose(): void {
    this.host.stopLoop('calm-bed');
  }
}

export const levelEightAudio: LevelAudio = {
  lineVoices,
  lines: levelEightDialogue,
  // The abandoned zoo at night: gates and sheds in the dark. No animal calls, those are warnings here.
  surroundings: [
    { cues: ['far.metal-door', 'far.metal-clank'], distanceM: [22, 38], gain: 1.5, weight: 2 },
    { cues: ['far.wood-creak', 'far.barn-creak'], distanceM: [12, 26], gain: 1, weight: 2 },
    { cues: ['far.gate-chain'], distanceM: [10, 22], gain: 0.9 },
    { cues: ['far.fence-knock'], distanceM: [14, 26], gain: 1.1, burst: { count: [2, 3], everyS: [0.6, 1.1] } },
    { cues: ['far.night-bird'], distanceM: [16, 32], gain: 1.2, weight: 2 },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [34, 48], gain: 1.8, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true } },
  ],
  surroundingsGapS: [2, 5],
  event(event, host) {
    // The gates give way: heard at each of them, over the usual creak.
    if (event.type === 'barricade.sound' && event.phase === 'break')
      host.play('vehicle.crash', { position: event.position, gain: 2, rate: 0.7 }, event.sourceId);
    if (event.type === 'footstep' && event.actor !== 'infected' && host.world.scenario === 'L8') {
      const { x, z } = event.position;
      if (!waterHeight(x, z)) return false;
      host.play(`footstep.${event.actor}.water`, { position: event.position }, event.sourceId);
      return true;
    }
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelEightDialogue, event.id)) return false;
    if (event.id === 'L8.broadcast') host.play('dialogue.radio', { gain: 0.42, lowpass: 1800 });
    host.caption(event.text, undefined, 4);
    return true;
  },
  createLayer: host => new SanctuaryAudio(host),
  music: {
    streams: { calm: 'calm-L8', tension: 'tension-L8' },
    beat: mission => {
      const beat = mission.states.breached ? 'breach' : 'sanctuary';
      return { beat, minimum: beats[beat] };
    },
  },
};
