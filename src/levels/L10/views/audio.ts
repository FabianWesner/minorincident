import { lineVoices } from './lineVoices';
import { scoreRecordings } from '../../../content/scoreRecordings';
import { l10PursuitOf } from '../services';
/**
 * Level 10's part of the shared audio (`LevelAudio`, src/audio/levelAudio.ts): the farm-scare and pursuit-heartbeat bank and the research recording.
 */
import type { LevelAudio, LevelAudioLayer, LevelAudioLayerHost } from '../../../audio/levelAudio';
import type { AudioEventHost } from '../../../audio/AudioEventMapper';
import { cureRecordingText, levelTenDialogue } from '../dialogue';
import { heartbeatOptions, type CueSpec } from '../../../data/audioCues';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { MissionState } from '../../../sim/missions/types';
import { cureHangarConversation, insideCureHangar } from '../data/story';
import { CureHymn } from './CureHymn';
import { synthesizeFarmAudio } from './synthesis';
import { signalMill } from '../signalMill';
import { boardFallS, roadSights, sightTick, type RoadSight } from './roadSights';

/** Farm scares (caption copied from docs/design/story-script.md, L10 chapter 1) and the hunt's heartbeat. */
const cues: readonly CueSpec[] = [
  ...[0, 1, 2, 3, 4].map(
    (i): CueSpec => [
      `l10.scare.${i}`,
      'telegraph',
      'noise',
      0.8,
      100 + i * 110,
      { category: 'music-L10-fx', gain: 0.6, rateSpread: 0, antiSpam: 1, initial: false, caption: 'Things move in the rows.' },
    ],
  ),
  [
    'l10.heartbeat',
    'music',
    'tone',
    2,
    56,
    { category: 'music-L10-fx', gain: 0.25, ...heartbeatOptions, initial: false, loop: true },
  ],
];

/** Story floors per beat: the walk is ambient, the hunter, the chase and the finale play dramatic rock. */
const beats: Readonly<Record<string, number>> = { walk: 0, hunter: 0.5, chase: 0.5, finale: 0.5, released: 0 };
const dawnFadeTicks = 8 * 60;
const released = (mission: MissionState): boolean => !!mission.states['cure-released'];

/** The cure recording (the research line): the radio ducks under it for its length. */
function playCureRecording(host: AudioEventHost, t: number, text: string): void {
  host.graph.duck('radio', t, 14);
  host.play('cure.recording', { gain: 0.3, lowpass: 2400, dry: true });
  host.caption(text || cureRecordingText, undefined, 14);
}

const cureReleased = (world: SimWorld): boolean => (world.systems.missions?.state.cureFront?.elapsed ?? 0) > 0;
const beforeCure = (world: SimWorld): boolean => !cureReleased(world);

/** What the sights along the crash road sound like: seconds after they begin, cue, level. */
const sightSounds: Readonly<Record<RoadSight, readonly (readonly [atS: number, cue: string, gain: number])[]>> = {
  crows: [[0, 'far.night-bird', 1.1], [0.7, 'far.night-bird', 0.8]],
  patrol: [[0, 'ambient.siren', 0.45]],
  board: [[0, 'prop.creak', 0.9], [boardFallS, 'prop.break', 1], [boardFallS + 0.3, 'prop.wood', 0.7]],
};

/** Cure vent, release music and the distant road siren. */
class CureAudioLayer implements LevelAudioLayer {
  private hymn: CureHymn | undefined;
  private sirenAt = -2700;
  private readonly heard = new Set<string>();
  constructor(private readonly host: LevelAudioLayerHost) {}
  private crashRoad(player: EntitySnapshot): void {
    const { world } = this.host;
    if (Math.hypot(player.transform.x - signalMill.x, player.transform.z - signalMill.z) < 45)
      this.host.loop('mill:fire', 'explosion.crackle', { position: { x: signalMill.x, y: 5, z: signalMill.z }, gain: 0.55, rate: 0.8 });
    else this.host.stopLoop('mill:fire');
    for (const id of Object.keys(sightSounds) as RoadSight[]) {
      const from = sightTick(world, id);
      if (from === undefined) continue;
      for (const [atS, cue, gain] of sightSounds[id]) {
        const late = (world.tick - from) / 60 - atS, key = `${id}:${atS}`;
        if (late < 0 || late > 0.5 || this.heard.has(key)) continue;
        this.heard.add(key);
        this.host.play(cue, { position: { x: roadSights[id].x, y: 1, z: roadSights[id].z }, gain });
      }
    }
  }
  update(player: EntitySnapshot): void {
    this.crashRoad(player);
    const { world } = this.host, front = world.systems.missions?.state.cureFront;
    if (front) {
      this.hymn ??= new CureHymn(this.host.context, this.host.musicBus);
      this.hymn.update(front.elapsed / 60);
      this.host.loop('tide:vent', 'generator.idle', { position: { ...front.fronts[0], y: 2 }, gain: 0.55, lowpass: 1800 });
    } else this.host.stopLoop('tide:vent');
  }
  ambient(player: EntitySnapshot): void {
    const world = this.host.world, front = world.systems.missions?.state.cureFront;
    // The district uses the residential tier. Its sprinkler and lawnmower
    // have no source here, and the first birds belong to the return journey.
    this.host.muteAmbientOneShots();
    if (front && front.elapsed > 0) {
      const morning = Math.min(1, front.elapsed / dawnFadeTicks);
      this.host.loop('dawn:birds', 'bed.birds', { gain: morning * 0.76 });
    } else this.host.stopLoop('dawn:birds');
    const x = player.transform.x;
    if (!front && x >= 1148 && x <= 1373 && (x < 1284 || x > 1331) && world.tick - this.sirenAt >= 2700 &&
      this.host.play('ambient.siren', { position: { x: x + 28, z: player.transform.z - 18 }, gain: 0.55, lowpass: 1200 }))
      this.sirenAt = world.tick;
  }
  dispose(): void { this.hymn?.dispose(); }
}

// In-person dialogue and the courier's own observations have no radio carrier.
const hangarLines = new Set<string>([...cureHangarConversation.map(([id]) => id), 'L10.sam-coming.reyes', 'L10.sam-delivery.reyes']);
/** Behind the door, not on its sill (m). */
const hangarLeftM = 1;
const localLines = new Set<string>([
  ...hangarLines, 'L10.hangar-handover',
  'L10.crash', 'L10.briefing', 'L10.mega-roar', 'L10.finale-3', 'L10.finale-6', 'L10.epilogue-rosa', 'L10.twist-bravo',
]);

export const levelTenAudio: LevelAudio = {
  // Farms before dawn: dogs answering each other, a night bird, loose wood and tin. The first birds belong to the cure.
  surroundings: [
    { cues: ['far.dog.0', 'far.dog.1'], distanceM: [28, 42], gain: 1.6, weight: 2, burst: { count: [2, 4], everyS: [1.1, 1.9], answered: true }, when: beforeCure },
    { cues: ['far.night-bird'], distanceM: [16, 34], gain: 1.2, weight: 2, when: beforeCure },
    { cues: ['far.barn-creak', 'far.wood-creak'], distanceM: [10, 24], gain: 1, weight: 2 },
    { cues: ['far.barn-door', 'far.door'], distanceM: [20, 34], gain: 1.4 },
    { cues: ['far.gate-chain'], distanceM: [10, 22], gain: 0.9 },
    { cues: ['far.tin-roof'], distanceM: [18, 32], gain: 1.3, burst: { count: [1, 3], everyS: [0.7, 1.4] } },
    { cues: ['far.fence-knock'], distanceM: [12, 26], gain: 1.1, burst: { count: [2, 3], everyS: [0.6, 1.1] } },
    { cues: ['far.birds.0', 'far.birds.1', 'far.birds.2'], distanceM: [10, 22], gain: 0.9, weight: 8, when: cureReleased },
  ],
  surroundingsGapS: [2, 5],
  synthesis: { 'music-L10-fx': { sourcePath: new URL('./synthesis.ts', import.meta.url).pathname.split('/').slice(-5).join('/'), synthesize: synthesizeFarmAudio } },
  createLayer: host => new CureAudioLayer(host),
  cues,
  // Voss speaks in the hangar; the others are heard over the courier's radio (recorded that way).
  lineVoices,
  lines: levelTenDialogue,
  // Voss answers whoever comes: without the recording of Reyes that exchange is text.
  recording: (id, world) =>
    id === 'L10.voss-stay' && !world.systems.missions?.state.states['sam-alive'] && !('L10.sam-coming.reyes' in lineVoices) ? undefined : id,
  leftScene: (id, world) => hangarLines.has(id) && !insideCureHangar(world.entities.get(1)!.transform, -hangarLeftM),
  // The licensed Zombie Hoodoo recording is the sparse ambient bed; the finale plays the tension recording through combat
  // and aftermath.
  music: {
    streams: { calm: 'calm-L10', tension: 'tension-L10', combat: 'combat-L10' },
    finaleStreams: { combat: scoreRecordings.metalmania, aftermath: scoreRecordings.metalmania },
    beat: mission => {
      const beat = released(mission)
        ? 'released'
        : mission.states['charge-active'] && !mission.states['mega-dead']
          ? 'finale'
          : mission.steps['research-exit']?.status === 'active'
            ? 'chase'
            : mission.states['mega-reveal-seen']
              ? 'hunter'
              : 'walk';
      return {
        beat,
        minimum: beats[beat],
        finale: beat === 'finale' || beat === 'released',
        hunted: beat === 'hunter',
        reveal: beat === 'hunter' && !!mission.states['mega-reveal-active'],
        over: beat === 'released',
      };
    },
    released,
    pursuit: { band: world => l10PursuitOf(world)?.band(), heartbeat: 'l10.heartbeat', sanctuary: world => insideCureHangar(world.entities.get(1)!.transform) },
  },
  event: (event, host, t) => {
    if (event.type !== 'dialogue.line') return false;
    if (localLines.has(event.id)) {
      host.caption(event.text, undefined, 3);
      return true;
    }
    if (event.id !== 'L10.research') return false;
    playCureRecording(host, t, event.text);
    return true;
  },
};
