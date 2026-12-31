/**
 * Level 4's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the cellar battle pulse and the score escalation of the collapse.
 */
import { lineVoices } from './lineVoices';
import type { LevelEventMap } from '../../../sim/missions/events';
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';
import { levelFourDialogue } from '../dialogue';
import { l4 } from '../data';

/** The cue each of the level's story events plays. */
const eventCues = {
  'l4.convoyStarted': 'ui.tick',
  'l4.convoyArrived': 'door.gate',
  'l4.gun': 'ui.tick',
  'l4.war': 'ui.tick',
  'l4.heliWithdrawn': 'ui.tick',
  'l4.descended': 'door.gate',
  'l4.doorBarred': 'door.gate',
  'l4.battle': 'ui.tick',
  'l4.key': 'ui.tick',
  'l4.siren': 'ui.switch',
  'l4.firstTurn': 'ui.tick',
  'l4.lineBreaks': 'ui.tick',
  'l4.beat': 'civilian.scream',
  'l4.wave': 'ui.tick',
  'l4.tankFire': 'ui.tick',
  'l4.heliPass': 'ui.tick',
  'l4.squad': 'ui.tick',
} satisfies Record<LevelEventMap['L4']['type'], string>;

/** Story floors per phase (E22): a calm bed through the ride and the plaza, the loudest mix from the turn, the cellar keeps
 * the tension low. */
const beats: Readonly<Record<string, number>> = { convoy: 0, plaza: 0, war: 0.5, collapse: 0.5, cellar: 0.25, done: 0.25, safe: 0 };

class ConvoyRadio implements LevelAudioLayer {
  constructor(private readonly host: LevelAudioLayerHost) {}
  update(player: import('../../../sim/world/types').EntitySnapshot): void {
    const s = this.host.world.systems.missions?.state.l4;
    const id = s?.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)];
    const bus = id === undefined ? undefined : this.host.world.entities.get(id);
    this.host.updateRadio(!!s && (s.phase === 'convoy' || s.phase === 'plaza'), !!s?.seated,
      bus ? Math.hypot(bus.transform.x - player.transform.x, bus.transform.z - player.transform.z) : Infinity, l4.radio);
  }
  dispose(): void {}
}

// The city's world tier: 0 and 1 are the peaceful hours, from 2 on it burns.
const standing = (_world: unknown, tier: number): boolean => tier < 2,
  fallen = (_world: unknown, tier: number): boolean => tier >= 2;
export const levelFourAudio: LevelAudio = {
  lineVoices,
  lines: levelFourDialogue,
  // The safe city sounds like peace until its lines fail.
  surroundings: [
    { cues: ['far.birds.0', 'far.birds.1', 'far.birds.2'], distanceM: [14, 26], gain: 1, weight: 2, when: standing },
    { cues: ['far.door', 'far.barn-door'], distanceM: [18, 32], gain: 1.4, when: standing },
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [28, 42], gain: 1.6, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true }, when: standing },
    { cues: ['far.gate-chain', 'far.metal-door'], distanceM: [14, 28], gain: 1.2, when: standing },
    { cues: ['far.siren'], distanceM: [28, 45], gain: 2.4, when: fallen },
    { cues: ['far.rubble', 'far.metal-clank'], distanceM: [20, 38], gain: 1.5, weight: 2, when: fallen },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] }, when: fallen },
  ],
  surroundingsGapS: [2, 5],
  alliedFireGain: 0.42,
  createLayer: host => new ConvoyRadio(host),
  eventCues,
  music: {
    streams: { calm: 'calm-L4', tension: 'tension-L4' },
    bpm: 96,
    beat: mission => {
      const beat = mission.l4?.phase ?? 'safe';
      return { beat, minimum: beats[beat] ?? 0 };
    },
  },
  event: (event, host, t) => {
    if (event.type === 'dialogue.line' && Object.hasOwn(levelFourDialogue, event.id)) {
      if (event.id === 'L4.fallback' || event.id === 'L4.break')
        host.play('ui.switch', { gain: 2, rate: 0.66 });
      host.caption(event.text, undefined, 4);
      return true;
    }
    if (event.type !== 'l4.battle' && event.type !== 'l4.doorBarred') return false;
    if (event.type === 'l4.doorBarred') host.play('door.gate', { lowpass: 1450, rate: 0.82 });
    // The cellar is a separate nav island, beyond the live plaza's
    // positional range. Its authored battle pulse must remain audible.
    for (let shot = 0; shot < 3; shot++)
      host.play('action.weapon.army-mg', { time: t + shot * 0.12, gain: 0.32, lowpass: 750, dry: true, priority: 110 });
    const world = host.world,
      barred = world.systems.missions?.state.l4?.barredAt ?? event.tick;
    if (Math.floor((event.tick - barred) / 75) % 3 === 0)
      host.play('explosion.boom', { gain: 0.22, lowpass: 500, dry: true, priority: 110 });
    return true;
  },
  // Each lost line escalates the score (the elite stinger over the combat bed).
  afterCue: (event, host) => {
    if (event.type === 'l4.beat') host.stinger('elite', host.level());
  },
};
