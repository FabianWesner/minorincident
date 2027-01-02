/**
 * Level 6's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the shelter breach warnings.
 */
import type { SimWorld } from '../../../sim/root/SimWorld';
import { lineVoices } from './lineVoices';
import { l6InjuryLines } from '../data';
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l6.breach1': 'civilian.scream',
  'l6.breach2': 'civilian.scream',
  'l6.abandon': 'civilian.hey',
  'l6.exit': 'ui.tick',
  'l6.straggler': 'civilian.hey',
  'l6.hatch-broken': 'door.gate',
  'l6.collected': 'ui.tick',
  'l6.rejoined': 'ui.tick',
  'l6.gate-closed': 'door.gate',
  'l6.gate-broken': 'door.gate',
  'l6.bang': 'door.wood',
} satisfies Record<LevelEventMap['L6']['type'], string>;

class ShelterAudio implements LevelAudioLayer {
  private static readonly interval = 600;
  private nextSound = 214;
  private groan = false;
  private radioAt = -ShelterAudio.interval;
  constructor(private readonly host: LevelAudioLayerHost) {}
  update(): void {}
  ambient(): void {
    const { world } = this.host, metro = world.systems.missions?.state.l6;
    if (!metro) return;
    this.host.muteAmbientOneShots();
    if (world.tick >= this.nextSound) {
      const groan = this.groan;
      this.nextSound = world.tick + (groan ? 474 : 493);
      this.groan = !groan;
      this.host.play(groan ? 'infected.vocal' : 'ui.tick', {
        position: { x: metro.leaderX + (groan ? 8 : -3), z: metro.phase === 'shelter' ? -9 : 17 },
        gain: groan ? 0.21 : 0.13, rate: groan ? 0.76 : 0.59, lowpass: groan ? 670 : 2300,
      });
    }
    if (metro.phase !== 'shelter' || world.tick - this.radioAt < ShelterAudio.interval) return;
    const position = { x: -4, z: 2 };
    // After the first transmission only the receiver switch clicks in the quiet hall.
    if (this.radioAt < 0) this.host.play('dialogue.radio', { position, gain: 0.15, lowpass: 1800 });
    else this.host.play('ui.switch', { position, gain: 0.9, rate: 0.58, lowpass: 1400 });
    this.radioAt = world.tick;
  }
  dispose(): void {}
}

/** Whose voice was recorded. */
function recording(id: string, world: SimWorld, speaker?: number) {
  // Marcus keeps his station slot key on the walk out. A stand-in speaks without his recording.
  if (id === 'L6.tunnel' && (!speaker || !world.entities.get(speaker)?.civilian?.model?.startsWith('npc.marcus'))) return;
  if (id === 'L6.injury.treatment' && world.systems.missions?.state.l6?.survivors.find(row => row.id === speaker)?.key !== 'rosa') return;
  return id;
}

export const levelSixAudio: LevelAudio = {
  lineVoices,
  lines: { 'L6.injury.treatment': l6InjuryLines.treatment, 'L6.injury.patient': l6InjuryLines.patient, 'L6.tunnel': l6InjuryLines.tunnel },
  // Whoever else is up there says it without a voice.
  recording,
  // Under the city: water drops in small groups, and metal, rails and rubble moving somewhere down the line.
  surroundings: [
    { cues: ['far.drip.0', 'far.drip.1'], distanceM: [5, 12], gain: 0.8, weight: 4, burst: { count: [2, 4], everyS: [0.6, 1.1] } },
    { cues: ['far.tunnel-clang.0', 'far.tunnel-clang.1'], distanceM: [20, 38], gain: 1.5, weight: 2 },
    { cues: ['far.rail-ping'], distanceM: [14, 28], gain: 1.2, weight: 2 },
    { cues: ['far.tunnel-groan'], distanceM: [24, 40], gain: 1.6 },
    { cues: ['far.tunnel-rubble'], distanceM: [10, 22], gain: 1 },
    { cues: ['far.metal-door'], distanceM: [24, 40], gain: 1.6 },
  ],
  surroundingsGapS: [2, 5],
  createLayer: host => new ShelterAudio(host),
  eventCues,
  music: { streams: { calm: 'calm-L6', tension: 'tension-L6' }, bpm: 120 },
  event: (event, host) => {
    if (event.type === 'l6.gate-closed') {
      const position = host.world.entities.get(event.id)?.transform;
      host.play(eventCues[event.type], { position, rate: 0.8, lowpass: 1900 });
      host.play('prop.metal', { position, gain: 0.55, rate: 0.72 });
      return true;
    }
    if (event.type === 'l6.gate-broken') {
      // The shutter tears out of its bulkhead: heavier and lower than the close.
      const position = host.world.entities.get(event.id)?.transform;
      host.play(eventCues[event.type], { position, gain: 1, rate: 0.55, lowpass: 1400, priority: 110 });
      host.play('prop.metal', { position, gain: 0.9, rate: 0.5 });
      return true;
    }
    if (event.type !== 'l6.bang') return false;
    // A breach warning must survive the weapon/impact voices of the shelter fight.
    host.play('door.wood', { position: event.position, gain: 1, lowpass: 1800, priority: 110 });
    return true;
  },
};
