/**
 * Level 8's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): its score (the sanctuary holds the calm
 * recording until the breach).
 */
import { waterHeight } from '../shallows';
import { levelEightDialogue } from '../dialogue';
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';

const beats: Readonly<Record<string, number>> = { sanctuary: 0, breach: 0.25 };

class SanctuaryAudio implements LevelAudioLayer {
  constructor(private readonly host: LevelAudioLayerHost) {}
  update(): void {}
  ambient(player: import('../../../sim/world/types').EntitySnapshot): void {
    const state = this.host.world.systems.missions?.state;
    if (state && !state.states.breached) this.host.loop('calm-bed', 'bed.zoo-animals', { position: player.transform, gain: 0.65 });
    else this.host.stopLoop('calm-bed');
  }
  dispose(): void {
    this.host.stopLoop('calm-bed');
  }
}

export const levelEightAudio: LevelAudio = {
  // The abandoned zoo at night: gates and sheds in the dark. No animal calls, those are warnings here.
  surroundings: [
    { cues: ['far.metal-door', 'far.metal-clank'], distanceM: [22, 38], weight: 2 },
    { cues: ['far.wood-creak'], distanceM: [16, 28] },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [36, 50] },
  ],
  event(event, host) {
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
