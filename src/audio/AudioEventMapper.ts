import { impactProfile } from '../presentation/impactProfile';
import { DrivenEngine, engineOutOfRange, engineStopped, playEngineLayers } from './vehicleEngine';
import { propCrash } from './vehicleRideAudio';
import { VehicleHitPacer } from './vehicleHitPacing';
import { megaBands, isMega } from '../data/megaPresentation';
import { apcEngineStages, apcDamageCaptions } from './apcEngine';
import { action, actionTraits, silentHitSources } from '../data/actions/catalog';
import type { SimWorld } from '../sim/root/SimWorld';
import type { GameEvent } from '../sim/world/types';
import type { SoundPosition } from '../data/audioEvents';
import { audioCues, noiseCues, eventCues, telegraphCues, megaCueRates } from '../data/audioCues';
import type { AudioGraph, GraphVoice, PlayOptions } from './AudioGraph';
import { surfaceAt, zoneAt, dbGain } from './acoustics';
import type { MusicIntensity } from './MusicDirector';
import { campaignTuning } from '../data/campaignTuning';

import type { SoundArc } from '../presentation/soundArc';
import type { LevelAlarms } from './BaseAlarm';
import { levelAudio, levelAudios, levelMusic } from './levelAudio';
import { presentationOf, levelConfig } from '../presentation/levelPresentation';

/** What every cue handler of one event shares: the audio clock, the source entity and the sound position. */
interface CueContext {
  readonly t: number;
  readonly source: number | undefined;
  readonly entity: ReturnType<SimWorld['entities']['get']>;
  readonly position: SoundPosition | undefined;
}

/** Playback stays with AudioService; this adapter owns event reactions and their policy state. */
export interface AudioEventHost {
  readonly world: SimWorld;
  readonly context: AudioContext;
  readonly graph: AudioGraph;
  readonly alarm: LevelAlarms;
  arc(): SoundArc | null;
  level(): string;
  /** A story-gated score (`LevelMusic.ready`) is playing. */
  storyScore(): boolean;
  readonly settings: { tinnitus: boolean };
  /** This line has a recording: it speaks with its subtitle, so the radio cue stays silent. */
  spoken?(lineId: string): boolean;
  /** The same for the words of a speech bubble. */
  said?(text: string): boolean;
  available(): boolean;
  offscreen(position: SoundPosition): boolean;
  play(id: string, options?: PlayOptions, sourceId?: number): GraphVoice | null;
  loop(key: string, id: string, options: PlayOptions, sourceId?: number): GraphVoice | null;
  stopLoop(key: string): void;
  caption(text: string, position?: SoundPosition, duration?: number): void;
  ring(position: SoundPosition, radius: number): void;
  haptic(kind: 'hit' | 'explosion' | 'crash'): void;
  musicIntensity(input: MusicIntensity): void;
  stinger(kind: string, level: string): void;
  pickupFanfare(actionId: string): void;
}

const pitchByRole: Record<string, number> = {
  crawler: .77, brute: .65, sprinter: 1.21, screamer: 1.53, bloated: .69, firefighter: .84,
  riot: .9, hazmat: 1.08, armored: .72, butcher: .61, nurse: 1.35, alpha: .68, armoured: .68, thrower: .79, leaper: 1.14, lioness: 1.16,
};
const pitchByVariant: Record<string, number> = {
  'inf.teen-skater': 1.24, 'inf.college-student': 1.16, 'inf.bbq-dad': .87,
  'inf.suburban-mom': 1.18, 'inf.common-worker': .94, 'inf.dog-k9': .91,
};
export function infectedPitch(body: CueContext['entity']): number {
  const role = body?.infected?.legLost ? 'crawler' : body?.infected?.alphaType ?? body?.archetype.split('.')[1] ?? '';
  return isMega(body) ? .52 : (pitchByRole[role] ?? pitchByVariant[body?.infected?.variant ?? ''] ?? 1);
}
export const animalVoice = (archetype?: string): string | undefined => {
  const name = archetype?.replace(/^infected\./, '');
  return name === 'lioness' ? 'lion' : name && audioCues[`animal.${name}.idle`] ? name : undefined;
};
/** Maps the real producer events and lab events through the same ordered cue path. */
export class AudioEventMapper {
  /** Last tick each vehicle reported its engine (driven cars without an authored engine cadence get one from AudioService). */
  readonly engineHeard = new Map<number, number>();
  private readonly drivenEngine = new DrivenEngine();
  private rescueAt = -Infinity;
  private static readonly rescueGapS = 2;
  // combat.hit arrives before the simulation assigns its flinch or fall.
  private readonly reactions = new Map<number, number>();
  private readonly throws = new Map<number, string>();
  private readonly vehicleHits = new VehicleHitPacer();
  private ambienceDuckUntil = 0;
  private readonly corgiWarnAt = new Map<string, number>();
  private attackUntil = 0;
  private flameUntil = 0;
  private readonly diegeticMusic = new Set<string>();
  private diegeticDuckUntil = 0;
  private flameSource = 0;
  private external: MusicIntensity | null = null;
  private incidentSeen = false;
  private completed = false;
  constructor(private readonly host: AudioEventHost) {}
  /** Music policy the service feeds the director: read-only views of what the events decided. */
  get attackMusicUntil(): number {
    return this.attackUntil;
  }
  get externalIntensity(): MusicIntensity | null {
    return this.external;
  }
  get incident(): boolean {
    return this.incidentSeen;
  }
  get complete(): boolean {
    return this.completed;
  }
  /** The arc left its calm phase. */
  markIncident(): void {
    this.incidentSeen = true;
  }
  /** A new level's events are bound: forget the previous level's rate-limit clocks. */
  beginLevel(): void {
    this.throws.clear();
    this.reactions.clear();
    this.corgiWarnAt.clear();
    this.vehicleHits.reset();
    this.rescueAt = -Infinity;
  }
  /** Level change or teardown: the music policy starts over (a pending ambience duck still expires in `advance`). */
  reset(): void {
    this.throws.clear();
    this.reactions.clear();
    if (this.flameUntil) this.host.stopLoop(`flame:${this.flameSource}`);
    this.flameUntil = 0;
    this.external = null;
    this.incidentSeen = false;
    this.completed = false;
    this.attackUntil = 0;
    this.diegeticMusic.clear();
    this.diegeticDuckUntil = 0;
  }
  /** Per service update: the combat duck of the ambience bus lasts 0.5 s, then it recovers. */
  advance(): void {
    if (this.host.world.tick % 6 === 0) this.drivenEngine.update(this.host.world, this);
    for (const [id, tick] of this.reactions) {
      const body = this.host.world.entities.get(id);
      if (!body?.infected || body.health.current <= 0) continue;
      const reaction = body.combat?.reaction;
      const state = reaction?.started === tick && reaction.heavy ? 'down' :
        (body.combat?.staggerUntil ?? 0) > tick ? 'stagger' : 'hurt';
      this.host.play(`infected.${state}`, { position: body.transform, rate: infectedPitch(body) }, id);
    }
    this.reactions.clear();
    if (this.flameUntil && this.host.context.currentTime > this.flameUntil) {
      this.host.stopLoop(`flame:${this.flameSource}`);
      this.host.play('weapon.flame-stop', { position: this.host.world.entities.get(this.flameSource)?.transform }, this.flameSource);
      this.flameUntil = 0;
    }
    if (this.ambienceDuckUntil && this.host.context.currentTime > this.ambienceDuckUntil) {
      this.ambienceDuckUntil = 0;
      this.host.graph.buses.ambience.gain.setTargetAtTime(1, this.host.context.currentTime, 0.25); // combat ducks ambience 3 dB, then it recovers
    }
    if (this.diegeticMusic.size && this.host.context.currentTime >= this.diegeticDuckUntil - 0.5)
      this.duckDiegeticMusic(this.host.context.currentTime);
  }
  /** Diegetic music lowers the streamed score in every level (the bus radio trims it through ScoreTrim as well). */
  private duckDiegeticMusic(time: number): void {
    this.host.graph.duck('radio', time, 1);
    this.diegeticDuckUntil = time + 1;
  }
  /** Event → cue adapter. Real producer events and lab tests go through this identical path. */
  event(event: GameEvent): void {
    if ((event.type === 'combat.hit' || event.type === 'combat.kill') && silentHitSources.has(event.actionId)) return;
    if (event.type === 'weather.lightning') return; // Thunder follows the sim distance delay.
    if (!this.host.available()) return;
    if (event.type === 'vehicle.infected-hit') {
      const pace = this.vehicleHits.next(this.host.context.currentTime);
      if (!pace) return;
      this.host.play(
        event.runOver ? 'vehicle.zombie-runover' : 'vehicle.zombie-hit',
        { position: event.position, gain: pace.gain, rate: pace.rate },
        event.targetId,
      );
      return;
    }
    const t = this.host.context.currentTime;
    const source = 'sourceId' in event ? event.sourceId : 'id' in event && typeof event.id === 'number' ? event.id : undefined;
    const entity = source === undefined ? undefined : this.host.world.entities.get(source);
    const position = 'position' in event ? event.position : entity?.transform;
    // A line with a recording is heard itself: no radio crackle, no buzz of the phone.
    if (event.type === 'dialogue.line' && this.host.spoken?.(event.id)) return this.host.caption(event.text, position, 3);
    if (event.type === 'story.say' && this.host.said?.(event.text)) return;
    // The levels' own events and lines (each package answers only for its own).
    for (const audio of levelAudios()) if (audio.event?.(event, this.host, t)) return;
    if (this.host.alarm.onEvent(event, t)) return;
    if (event.type === 'combat.exploded') this.throws.delete(event.attackId);
    const cue: CueContext = { t, source, entity, position };
    if (this.actorCue(event, cue)) return;
    if (this.actionCue(event, cue)) return;
    if (this.worldCue(event, cue)) return;
    if (this.vehicleCue(event, cue)) return;
    if (this.storyCue(event, cue)) return;
    if (this.hitCue(event, cue)) return;
    if (this.alertCue(event, cue)) return;
    const id = eventCues[event.type];
    if (!id) return; // a level event whose package audio is not installed (headless tests)
    if (levelMusic(this.host.level())?.ready && id.startsWith('stinger.') && !this.host.storyScore()) return;
    if (event.type === 'civilian.saved' || event.type === 'escort.revived') {
      // A group reaching shelter together should produce one acknowledgement.
      if (t - this.rescueAt < AudioEventMapper.rescueGapS) return;
      this.rescueAt = t;
    }
    if (id !== 'ui.tick') this.host.play(id, { position }, source);
    for (const audio of levelAudios()) audio.afterCue?.(event, this.host);
  }
  /** Survivor and civilian reactions, the Mega and the animals, telegraphs. True when the event is handled. */
  private actorCue(event: GameEvent, { source, entity, position }: CueContext): boolean {
    if (event.type === 'survivor.wait') {
      this.host.play('civilian.hey', { position, gain: 0.7, rate: 0.9 }, source);
      return true;
    }
    if (event.type === 'civilian.state') {
      if (event.state === 'bitten') this.host.play('civilian.scream', { position, gain: 0.4 }, source);
      if (event.state === 'down') this.host.play('bark.female.hurt', { position, gain: 0.4 }, source);
      if (event.state === 'rising') this.host.play('civilian.transform', { position, gain: 0.45 }, source);
      return true; // One-shots only: keep the collapse quiet between state reactions.
    }
    if (event.type === 'barricade.damaged') return true; // The paired barricade.sound event owns the impact cue.
    if (event.type === 'mega.cue') {
      const cue = `mega.${event.kind}`;
      this.host.play(cue, { gain: megaBands[event.band].gain, rate: megaCueRates[cue], lowpass: 900, dry: true }, event.sourceId);
      return true;
    }
    if (event.type === 'infected.prop-thrown' && isMega(entity)) {
      this.host.play('mega.throw-whoosh', { gain: 1, rate: megaCueRates['mega.throw-whoosh'], priority: 150, dry: true }, source);
      return true;
    }
    if (event.type === 'mega.move-impact') {
      this.host.play(
        'mega.impact',
        { position: event.position, gain: 1, rate: megaCueRates['mega.impact'], priority: 150, dry: true },
        source,
      );
      return true;
    }
    if (event.type === 'infected.special' && event.stage === 'active') {
      const animal = animalVoice(entity?.archetype);
      if (animal) {
        this.host.play(`animal.${animal}.attack`, { position }, source);
        return true;
      }
    }
    if (event.type === 'telegraph') {
      if (isMega(entity) && 'special' in event) {
        const cue =
          presentationOf(this.host.world).actor?.telegraphSound?.(entity!, event) ??
          (event.special === 'alpha.charge'
            ? 'mega.charge'
            : event.special === 'alpha.ground-slam'
              ? 'mega.slam'
              : event.special === 'alpha.grab-throw'
                ? 'mega.rip'
                : event.special === 'alpha.living-missile'
                  ? 'mega.zombie-throw'
                  : event.special === 'alpha.pounce'
                    ? 'mega.leap'
                    : 'mega.roar');
        this.host.play(cue, { position, gain: 1, rate: megaCueRates[cue], priority: 150 }, source);
        // The concrete breaks under the warning, never instead of it.
        if (cue === 'mega.rip') this.host.play('fx.debris-rip', { position }, source);
        return true;
      }
      const special = 'special' in event ? event.special : event.kind;
      const animal = animalVoice(entity?.archetype);
      const priority = 'target' in event && event.target?.id === 1 ? 112 : 90;
      const offscreen = position ? this.host.offscreen(position) : false;
      if (animal) {
        const caption = audioCues[telegraphCues[special] ?? telegraphCues[entity?.archetype ?? '']]?.caption;
        if (caption) this.host.caption(caption, position, 'duration' in event ? event.duration : undefined);
        this.host.play(`animal.${animal}.tell`, { position, rate: infectedPitch(entity), priority, offscreen }, source);
        // The species voice carries the snort/hoot; these movement
        // cues add the hoofbeat or chest drum promised by the tell.
        if (special === 'zebra.stampede' || special === 'gorilla.roar')
          this.host.play(telegraphCues[special], { position, offscreen: position ? this.host.offscreen(position) : false }, source);
        return true;
      }
      const id =
        telegraphCues[special] ?? telegraphCues[entity?.infected?.legLost ? 'infected.crawler' : entity?.archetype ?? ''] ?? telegraphCues[`infected.${special}`] ?? eventCues.telegraph;
      if ('duration' in event && (special === 'alpha.charge' || special === 'alpha.ground-slam'))
        this.host.caption(
          special === 'alpha.charge' ? 'Alpha charging: clear the marked path' : 'Alpha ground slam: leave the marked circle',
          position,
          event.duration,
        );
      const alphaCaption: Record<string, string> = {
        'alpha.grab-human': 'Alpha reaching: dodge away or shoot its arm',
        'alpha.living-missile': 'Infected missile: dodge the landing marker',
        'alpha.barrage': 'Debris barrage: take cover',
        'alpha.pounce': 'Alpha crouching to pounce: dodge sideways',
        'alpha.shield-bash': 'Alpha raising its arm: step back',
      };
      if (alphaCaption[special] && 'duration' in event) this.host.caption(alphaCaption[special], position, event.duration);
      this.host.play(id, { position, priority, offscreen }, source);
      return true;
    }
    return false;
  }
  /** Noises, attack swings and footsteps. True when the event is handled. */
  private actionCue(event: GameEvent, { t, source, position }: CueContext): boolean {
    if (event.type === 'combat.landed') {
      const cue = this.throws.get(event.attackId);
      this.throws.delete(event.attackId);
      if (cue) this.host.play(cue, { position: event.position }, source);
      return true;
    }
    if (event.type === 'combat.empty') {
      const dry = `weapon.dry.${event.actionId.split('.').at(-1)}`;
      this.host.play(audioCues[dry] ? dry : 'weapon.dry', { position: event.position }, source);
      return true;
    }
    if (event.type === 'noise') {
      const def = actionTraits(event.actionId);
      // A kill or fuse can emit a second hearing signal well after the original swing or toss.
      if (def?.category === 'melee' || def?.category === 'throwable') {
        if (source === 1) this.host.ring(event.position, event.radius);
        return true;
      }
      const sound = def?.sound;
      if (sound?.flameLoop && source !== undefined) {
        if (!this.flameUntil) this.host.play('weapon.flame-ignite', { position: event.position }, source);
        this.flameSource = source;
        this.flameUntil = t + 0.18;
        this.host.loop(`flame:${source}`, 'weapon.flame-loop', { position: event.position }, source);
        if (source === 1) this.host.ring(event.position, event.radius);
        return true;
      }
      const id = audioCues[`action.${event.actionId}`]
        ? `action.${event.actionId}`
        : (noiseCues[event.kind as keyof typeof noiseCues] ?? `action.${event.actionId}`);
      this.host.play(
        id,
        {
          position: event.position,
          gain: event.loudness,
          offscreen: audioCues[id]?.bus === 'telegraph' && this.host.offscreen(event.position),
        },
        source,
      );
      const zone = zoneAt(this.host.graph.map, event.position);
      if (sound?.pumpAfterS !== undefined)
        this.host.play('weapon.pump', { position: event.position, time: this.host.context.currentTime + sound.pumpAfterS }, source);
      if (event.kind === 'ranged' && !sound?.noRoomTail)
        this.host.play(
          `tail.${source === 1 && this.host.world.systems?.vehicles?.active != null ? 'cab' : zone.startsWith('interior') || zone === 'tunnel' ? 'interior' : zone === 'park' || zone === 'suburb-open' ? 'open' : 'street'}`,
          { position: event.position, ...(sound?.tailPriority !== undefined ? { priority: sound.tailPriority } : {}) },
          source,
        );
      if (source === 1) this.host.ring(event.position, event.radius);
      return true;
    }
    if (event.type === 'combat.attack') {
      if (source === 1) {
        this.attackUntil = t + 0.2;
        this.host.musicIntensity({ alerted: 0, danger: true });
      }
      const category = action(event.actionId).category;
      if (category === 'throwable') this.throws.set(event.attackId, `weapon.impact.${event.actionId.split('.').at(-1)}.hard`);
      if (category !== 'ranged')
        this.host.play(
          `action.${event.actionId}`,
          {
            position,
            rate: event.style === 'roundhouse' ? 0.62 : (actionTraits(event.actionId)?.sound?.swingRate ?? 1.15),
          },
          source,
        );
      return true;
    }
    if (event.type === 'footstep') {
      if (event.actor === 'infected') return true;
      const surface = event.surface ?? surfaceAt(this.host.graph.map, event.position);
      const weatherStep =
        this.host.world.systems.weather?.kind === 'snow'
          ? 'weather.footstep.snow'
          : this.host.world.systems.weather?.rain
            ? 'weather.footstep.wet'
            : `footstep.${event.actor}.${surface}`;
      this.host.play(weatherStep, { position: event.position }, source);
      return true;
    }
    return false;
  }
  /** Lights, props, barricades and explosion beats. True when the event is handled. */
  private worldCue(event: GameEvent, { t, source, position }: CueContext): boolean {
    if (event.type === 'light.generator') {
      if (event.phase === 'stop') this.host.stopLoop(`generator:${source}`);
      else if (event.phase === 'idle') this.host.loop(`generator:${source}`, 'generator.idle', { position }, source);
      else this.host.play(`generator.${event.phase}`, { position }, source);
      return true;
    }
    if (event.type === 'light.lamp') {
      if (event.phase === 'off' || event.phase === 'break') this.host.stopLoop(`lamp:${source}`);
      if (event.phase === 'hum') this.host.loop(`lamp:${source}`, 'lamp.hum', { position }, source);
      else if (event.phase !== 'off') this.host.play(`lamp.${event.phase}`, { position }, source);
      return true;
    }
    if (event.type === 'light.power') {
      this.host.play(`lamp.power-${event.on ? 'on' : 'off'}`, { position }, source);
      return true;
    }
    if (event.type === 'prop.impact') {
      this.host.play(`prop.${event.material}`, { position, gain: Math.min(2, Math.max(0.08, event.impulse / 20)) }, source);
      propCrash(this.host, event, position, source);
      return true;
    }
    if (event.type === 'prop.motion') {
      if (event.mode === 'stop') {
        this.host.stopLoop(`prop:${source}`);
      } else
        this.host.loop(
          `prop:${source}`,
          `prop.${event.mode}`,
          { position, gain: Math.min(1, event.speed / 3), rate: 0.7 + Math.min(1, event.speed / 8) },
          source,
        );
      return true;
    }
    if (event.type === 'barricade.sound') {
      if (event.phase === 'brace' && this.host.play('fx.barricade-brace', { position }, source)) return true;
      this.host.play(
        `prop.${event.phase === 'hit' ? 'creak' : event.phase}`,
        { position, rate: event.phase === 'hit' ? 1 + Math.max(0, 1 - event.hp / Math.max(1, event.maxHp)) * 0.7 : 1 },
        source,
      );
      return true;
    }
    if (event.type === 'barricade.repaired') {
      this.host.play('fx.barricade-brace', { position: position ?? this.host.world.entities.get(event.id)?.transform, gain: 0.7, rate: 1.08 }, source);
      return true;
    }
    if (event.type === 'explosion.beat') {
      this.host.play(`explosion.${event.beat}`, { position, gain: { small: 0.5, medium: 0.75, large: 1, mega: 1.4 }[event.size] }, source);
      if (event.beat === 'crack') {
        this.host.haptic('explosion');
        if (event.size === 'mega' || event.size === 'large') this.host.graph.duck('mega', t, 0.8);
        if (
          this.host.settings.tinnitus &&
          position &&
          Math.hypot(position.x - this.host.graph.listener.x, position.z - this.host.graph.listener.z) < 4
        ) {
          this.host.graph.tinnitus(t);
          this.host.play('tinnitus');
        }
      }
      return true;
    }
    return false;
  }
  /** Vehicle damage stages, engines, tyres and sirens. True when the event is handled. */
  private vehicleCue(event: GameEvent, { source, entity, position }: CueContext): boolean {
    if (event.type === 'vehicle.damage-stage') {
      this.host.play('vehicle.sputter', { position, loop: false, gain: 0.35, rate: apcEngineStages[event.stage]?.roughRate ?? 1 }, source);
      this.host.caption(apcDamageCaptions[event.stage as 1 | 2 | 3 | 4] ?? 'Vehicle damaged', position, 3);
      return true;
    }
    if (event.type === 'vehicle.sound') {
      if (event.phase === 'stop' || engineOutOfRange(event, this.host)) {
        for (const suffix of ['low', 'high', 'sputter', 'fire', 'tires']) this.host.stopLoop(`vehicle:${source}:${suffix}`);
        if (event.phase === 'stop') this.host.stopLoop(`siren:${source}`);
        // The vehicle the courier rides runs down audibly; distant traffic just fades.
        const { x, z } = this.host.graph.listener;
        if (engineStopped(source) && event.phase === 'stop' && Math.hypot(event.position.x - x, event.position.z - z) < 8)
          this.host.play('vehicle.diesel-stop', { position, lowpass: 1500, gain: 0.55 }, source);
        return true;
      }
      if (event.phase === 'engine') {
        if (source !== undefined) this.engineHeard.set(source, event.tick);
        const context = { source, entity, position };
        if (!levelAudios().some(audio => audio.vehicleEngine?.(event, this.host, context))) {
          playEngineLayers(event, this.host, context, apcEngineStages[0]);
          if (event.health < 0.4) this.host.loop(`vehicle:${source}:sputter`, 'vehicle.sputter', { position, gain: 1, rate: 1, lowpass: 20000 }, source);
          else this.host.stopLoop(`vehicle:${source}:sputter`);
          if (event.health < 0.15) this.host.loop(`vehicle:${source}:fire`, 'vehicle.fire', { position }, source);
          else this.host.stopLoop(`vehicle:${source}:fire`);
        }
        if (event.speed > 0.2)
          this.host.loop(
            `vehicle:${source}:tires`,
            `footstep.tires.${event.surface ?? surfaceAt(this.host.graph.map, event.position)}`,
            { position, gain: Math.min(1, event.speed / 15) * (event.inCar ? 0.5 : 1), lowpass: event.inCar ? 900 : undefined },
            source,
          );
        else this.host.stopLoop(`vehicle:${source}:tires`);
      } else if (event.phase === 'siren') this.host.loop(`siren:${source}`, 'vehicle.siren', { position }, source);
      else {
        this.host.play(
          `vehicle.${event.phase}`,
          { position, gain: event.phase === 'crash' ? Math.min(2, (event.impulse ?? 20) / 20) : 1 },
          source,
        );
        if (event.phase === 'crash') this.host.haptic('crash');
      }
      return true;
    }
    return false;
  }
  /** Diegetic loops; musical sources also duck the streamed score while they sound. */
  private diegeticCue(
    event: Extract<GameEvent, { type: 'diegetic' }>,
    { t, source, position }: Pick<CueContext, 't' | 'source' | 'position'>,
  ): true {
    const key = `diegetic:${source}`;
    if (event.stop) {
      this.diegeticMusic.delete(key);
      this.host.stopLoop(key);
      return true;
    }
    if (event.kind === 'emergency') {
      this.host.graph.duck('radio', t, 3);
      this.host.play('dialogue.radio', { position, lowpass: event.inCar ? 2400 : 20000 }, source);
      return true;
    }
    const warped = levelConfig(this.host.world.level).audio.warpedDiegetics.includes(event.kind);
    if (event.kind === 'jukebox' || event.kind === 'ice-cream' || event.kind === 'car-radio') {
      this.diegeticMusic.add(key);
      this.duckDiegeticMusic(t);
    }
    this.host.loop(
      key,
      `diegetic.${event.kind}${warped ? '.warped' : ''}`,
      { position, lowpass: event.inCar ? 2400 : 20000, rate: warped ? 0.92 : 1 },
      source,
    );
    return true;
  }
  /** Diegetic loops, dialogue, music, the corgi, barks, gore, player damage, explosions and the level result. True when the event is handled. */
  private storyCue(event: GameEvent, { t, source, position }: CueContext): boolean {
    if (event.type === 'diegetic') return this.diegeticCue(event, { t, source, position });
    if (event.type === 'dialogue' || event.type === 'dialogue.line') {
      const duration = 'duration' in event ? (event.duration ?? 3) : 3;
      this.host.graph.duck('radio', t, duration);
      const quietDb = levelConfig(this.host.world.level).audio.quietDb;
      this.host.play('dialogue.radio', { position, gain: quietDb !== undefined ? dbGain(quietDb) : 1 });
      this.host.caption(event.text, position, duration);
      return true;
    }
    if (event.type === 'music.intensity') {
      this.external = event;
      this.host.musicIntensity(event);
      return true;
    }
    if (event.type === 'music.stinger') {
      this.host.stinger(event.kind, event.level);
      return true;
    }
    if (event.type === 'corgi.warn') {
      // Stages come rate-limited from the sim (bark every campaignTuning.corgi.barkIntervalS); keep a matching audio-side floor.
      const stage = event.stage,
        gap = stage === 'bark' ? campaignTuning.corgi.barkIntervalS - 0.2 : 1,
        last = this.corgiWarnAt.get(stage) ?? -Infinity;
      if (t - last < gap) return true;
      this.corgiWarnAt.set(stage, t);
      const [cue, gain, rate] =
        stage === 'bark'
          ? ['corgi.warning', 1, 1]
          : stage === 'growl'
            ? ['corgi.warning', 0.7, 0.62]
            : stage === 'stiffen'
              ? ['corgi.pant', 0.6, 0.8]
              : (['corgi.pant', 0.5, 1] as const);
      this.host.play(cue, { position, gain, rate }, source);
      return true;
    }
    if (event.type === 'corgi.bite') {
      // PO 12-17 corgi vs dogs: a low snarling bark on every bite (alternating pitch so a fight never sounds looped).
      this.host.play('corgi.warning', { position, gain: 0.85, rate: event.tick % 2 ? 0.7 : 0.82 }, source);
      return true;
    }
    if (event.type === 'corgi.sound') {
      this.host.play(`corgi.${event.kind}`, { position }, source);
      return true;
    }
    if (event.type === 'survivor.bark') {
      this.host.play(`bark.${event.variant}.${event.kind}`, { position }, source);
      return true;
    }
    if (event.type === 'gore.sound') {
      this.host.play(`gore.${event.kind}`, { position });
      return true;
    }
    if (event.type === 'player.damaged') {
      const p = this.host.world.entities.get(event.id);
      this.host.play(`bark.${p?.survivor?.variant ?? 'female'}.hurt`);
      if (event.amount >= 20) this.host.haptic('hit');
      return true;
    }
    if (event.type === 'combat.exploded') {
      this.host.haptic('explosion');
      if (
        this.host.settings.tinnitus &&
        position &&
        Math.hypot(position.x - this.host.graph.listener.x, position.z - this.host.graph.listener.z) < 4
      ) {
        this.host.play('tinnitus');
        this.host.graph.tinnitus();
      }
    }
    if (event.type === 'level.completed') {
      this.completed = true;
      this.host.musicIntensity({ alerted: 0 });
      this.host.stinger('extraction', event.id);
      return true;
    }
    return false;
  }
  /** Hits, kills and infected attacks. True when the event is handled. */
  private hitCue(event: GameEvent, { source, entity, position }: CueContext): boolean {
    if (event.type === 'combat.hit' || event.type === 'combat.kill') {
      const target = this.host.world.entities.get(event.targetId);
      const sound = actionTraits(event.actionId)?.sound;
      if (event.type === 'combat.hit' && event.amount > 0 && !event.blocked && !event.shieldGlance) {
        const surface = target?.vehicle ? '.car' : target?.faction === 'environment' || event.cause === 'prop' ? '.hard' : '';
        const impact = `weapon.impact.${event.actionId.split('.').at(-1)}${surface}`;
        if (audioCues[impact])
          this.host.play(impact, { position: event.position ?? target?.transform, gain: sound?.heavyMelee ? 1.15 : 1, rate: impactProfile(event).rate }, source);
      }
      if (target?.faction === 'environment' || target?.vehicle) return true;
      if (event.type === 'combat.hit' && event.blocked) {
        this.host.play('impact.body.metal', { position: target?.transform ?? position, gain: 1.1 }, target?.id);
        return true;
      }
      if (event.type === 'combat.hit' && event.shieldGlance)
        this.host.play('impact.body.metal', { position: target?.transform ?? position, gain: event.shieldBreak ? 1.3 : 0.85 }, target?.id);
      const animal = animalVoice(target?.archetype);
      if (target?.infected && animal && (event.type === 'combat.kill' || (event.amount > 0 && target.health.current > 0)))
        this.host.play(`animal.${animal}.${event.type === 'combat.kill' ? 'death' : 'hurt'}`, { position: target.transform }, target.id);
      if (target?.infected && !animal) {
        if (event.type === 'combat.kill') {
          this.reactions.delete(target.id);
          this.host.play('infected.death', { position: target.transform, rate: infectedPitch(target) }, target.id);
        } else if (event.amount > 0 && target.health.current > 0) this.reactions.set(target.id, event.tick);
      }
      if (event.type === 'combat.hit' && event.amount > 0 && event.damageType === 'melee') {
        this.host.graph.buses.ambience.gain.setTargetAtTime(0.7, this.host.context.currentTime, 0.02);
        this.ambienceDuckUntil = this.host.context.currentTime + 0.5;
      }
    }
    if (event.type === 'infected.attack') {
      const animal = animalVoice(entity?.archetype);
      if (animal) {
        if (!entity?.infected?.specialAttack) this.host.play(`animal.${animal}.attack`, { position }, source);
        return true;
      }
      if (entity?.infected && !['prop-throw', 'explode', 'scream'].includes(event.special))
        this.host.play('infected.attack', { position, rate: infectedPitch(entity) }, source);
      if (event.amount > 0 && !['barricade', 'prop-throw', 'explode'].includes(event.special))
        this.host.play('infected.bite', { position: this.host.world.entities.get(event.targetId)?.transform ?? position }, source);
      return true;
    }
    return false;
  }
  /** Ally attacks, groans, alerts, objective starts and pickups. True when the event is handled. */
  private alertCue(event: GameEvent, { source }: CueContext): boolean {
    if (event.type === 'ally.attack' && !event.from && event.role === 'firefighter') {
      this.host.play('action.weapon.fire-axe', { position: this.host.world.entities.get(event.sourceId)?.transform }, source);
      return true;
    }
    if (event.type === 'ally.attack' && event.from) {
      // An armed officer, soldier or civilian (allied fighters v2/v3): a gunshot at the shooter, not a fist swing. The HMG and the door gun are
      // machine guns, the soldiers' rifles assault rifles; the tank's round has its own explosion beats.
      if (event.role === 'tank') return true;
      const machine = event.weapon === 'hmg' || event.weapon === 'door-gun';
      this.host.play(
        machine
          ? 'weapon.hmg'
          : event.weapon === 'shotgun'
            ? 'action.weapon.shotgun'
            : event.weapon === 'rifle'
              ? 'action.weapon.assault-rifle'
              : event.weapon === 'hunting-rifle'
                ? 'action.weapon.hunting-rifle'
                : 'action.weapon.pistol',
        { position: event.from, gain: (machine ? 0.85 : 0.8) * (levelAudio(this.host.level())?.alliedFireGain ?? 1) },
        source,
      );
      return true;
    }
    if (event.type === 'infected.groan' || event.type === 'infected.recovered') {
      const body = this.host.world.entities.get(event.sourceId);
      if (body?.infected && !animalVoice(body.archetype))
        this.host.play(eventCues[event.type], { position: body.transform, rate: infectedPitch(body), gain: event.type === 'infected.groan' ? 0.7 : 1 }, body.id);
      return true;
    }
    if (event.type === 'ai.alerted') {
      const body = this.host.world.entities.get(event.targetId);
      const animal = animalVoice(body?.archetype);
      // One shared key per species keeps a street-wide alert bounded.
      if (body?.infected)
        this.host.play(animal ? `animal.${animal}.alert` : 'infected.alert', { position: body.transform, rate: infectedPitch(body) });
      return true;
    }
    if (event.type === 'objective.started' && event.id !== 'breakfast') {
      // A level opens with a calm morning: its objectives are not an incident until the arc leaves calm.
      if (!this.host.arc() || this.host.arc()?.phase !== 'calm') this.incidentSeen = true;
      this.host.musicIntensity({ alerted: event.id === 'store-fight' ? 10 : 0 });
      if (event.id === 'escape') this.host.stinger('elite', this.host.level());
    }
    if (event.type === 'pickup.collected' && 'actionId' in event) {
      // A weapon or ability: its own fanfare replaces the generic pickup tick and the old score stinger (they never stack). The silent city keeps the quiet tick.
      this.host.pickupFanfare(event.actionId);
      return true;
    }
    return false;
  }
}
