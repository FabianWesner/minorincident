/**
 * Level 8's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): its score (the sanctuary holds the calm
 * recording until the breach).
 */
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
  event(event, host) {
    if (event.type !== 'dialogue.line' || !Object.hasOwn(levelEightDialogue, event.id)) return false;
    if (event.id === 'L8.broadcast') host.play('dialogue.radio', { gain: 0.42, lowpass: 1800 });
    else if (event.id === 'L8.departure') host.play('vehicle.engine-high', { loop: false, gain: 0.62 });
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
