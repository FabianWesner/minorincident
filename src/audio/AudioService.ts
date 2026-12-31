import { firstLevel } from '../sim/level/level';
import { levelMinigun } from '../sim/combat/VehicleGun';
import type { AudioSettings, CueLog, AudioHost } from './types';
import { AudioFeedback } from './AudioFeedback';
import { AudioEventMapper, animalVoice, infectedPitch } from './AudioEventMapper';
import type { Lifecycle } from '../core/Lifecycle';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import type { SoundPosition } from '../data/audioEvents';
import { cabMuffled, audioCues, eventCues, ambienceTiers, pickupFanfare, resolvedAudioCue } from '../data/audioCues';
import { AudioGraph, type GraphVoice, type PlayOptions } from './AudioGraph';
import { AudioRegistry } from './AudioRegistry';
import { fromDistricts, surfaceAt, zoneAt, dbGain } from './acoustics';
import { MusicDirector, type MusicIntensity, type MusicTransition } from './MusicDirector';
import { HordeClusters, type HordePoint } from './HordeClusters';
import { AmbienceSchedule } from './AmbienceSchedule';
import { StreamedMusic } from './StreamedMusic';
import { LineVoices } from './LineVoices';
import { StreetLife } from './StreetLife';
import { isLineVoiceBank, lineVoiceBank, levelAudio, levelMusic, storyBeat, type LevelMusic, type LevelAudioLayer } from './levelAudio';
import { collectMusicThreats } from './MusicThreat';
import type { SoundArc } from '../presentation/soundArc';
import type { LevelViewRegistry } from '../render/levelView';
import { isLevelId } from '../sim/level/levelRegistry';
import { LevelAlarms } from './BaseAlarm';
import { EntityCache } from '../render/EntityCache';
import { VehicleRideAudio, type RideAudioHost } from './vehicleRideAudio';
import { BusRadio } from './BusRadio';
import { type AudioViewConfig, viewConfigOf, levelConfig } from '../presentation/levelPresentation';
import { viewProbes } from '../presentation/ViewQa';
import { storyShot } from '../sim/missions/story';
/** Banks a level loads before play: its own banks plus the banks holding the shared cues it plays. */
function levelLoadBanks(audio: AudioViewConfig, level: string): string[] {
  const banks = new Set(audio.levelBanks);
  if (Object.keys(levelAudio(level)?.lineVoices ?? {}).length) banks.add(lineVoiceBank(level));
  for (const cue of audio.levelCues ?? []) {
    // Unresolved only without installed level audio (headless views); play() then reports the missing cue.
    const category = resolvedAudioCue(cue)?.category;
    if (category) banks.add(category);
  }
  return [...banks];
}
/** E16 ownership: one context/graph for the game, rebind after sim resets, no simulation decisions.
 * Background behavior ports Bruno setMute, extending it to suspend/pagehide/freeze/interrupted. */
export class AudioService implements Lifecycle {
  readonly settings: AudioSettings = {
    muted: false,
    captions: false,
    noiseRings: false,
    mono: false,
    haptics: true,
    tinnitus: true,
    gore: 'Full',
  };
  private readonly eventMapper: AudioEventMapper;
  readonly context: AudioContext;
  readonly graph: AudioGraph;
  readonly registry: AudioRegistry;
  readonly score: StreamedMusic;
  private levelAudioLayer: LevelAudioLayer | null = null;
  readonly log: CueLog[] = [];
  readonly horde = new HordeClusters();
  music = new MusicDirector(firstLevel());
  private readonly feedback = new AudioFeedback({
    settings: this.settings,
    time: () => this.context.currentTime,
    available: () => this.available(),
    project: position => this.host.project(position),
    set: patch => this.set(patch),
    background: () => this.background,
    resume: () => this.host.resume(),
  });
  readonly captions = this.feedback.captions;
  private readonly unsubscribers: (() => void)[] = [];
  private readonly loops = new Map<string, GraphVoice>();
  private fieldFireIds = new Set<string>();
  private fieldFireWhooshAt = 0;
  /** The military base alarm at a level's first turn (PO 2026-10-12) and a level's later siren (PO 2026-12-17). */
  readonly alarms: LevelAlarms;
  /** The convoy bus radio (PO 2026-10-12). */
  readonly radio: BusRadio;
  /** One idle vocal per nearby infected (owner key: archetype); a restored or reused id stops its old voice. */
  private readonly individualVocals = new EntityCache<GraphVoice>(
    () => this.world.entities.restoreEpoch,
    voice => voice.stop(),
  );
  private ambientOneShotsMuted = false;
  private readonly footsteps = new Map<
    number,
    {
      x: number;
      z: number;
      distance: number;
      fall?: number; // landings of her drawn feet heard so far
    }
  >();
  private readonly points: HordePoint[] = [];
  private readonly pointPool: HordePoint[] = [];
  private ambience = new AmbienceSchedule(0, 1);
  arc: SoundArc | null = null;
  /** Recorded story lines, spoken with their subtitle (MissionUI drives it). */
  readonly voices: LineVoices;
  /** Small talk, single distant sounds and the panting corgi of a quiet street. */
  private life: StreetLife | null = null;
  private generation = 0;
  private level: string = firstLevel();
  private tier = 0;
  private loaded = false;
  private unlocked = false;
  private focused = true;
  private pageAway = false;
  private frozen = false;
  private interrupted = false;
  private background = false;
  private disposed = false;
  private musicEpoch = 0;
  private started = false;
  private starting = false;
  private quietMusicUntil = 0;
  private lastPeakStinger = -Infinity;
  private scheduledTransition: MusicTransition | null = null;
  /** A story-gated score (`LevelMusic.ready`) plays: ambience until the story opens it, then the calm recording. */
  private storyScore = false;
  constructor(
    private readonly world: SimWorld,
    private readonly host: AudioHost,
    params: URLSearchParams,
    /** Every level's views by id (src/levels/views.ts): the level's sound arc comes from there. */
    private readonly levelViews: LevelViewRegistry = {},
  ) {
    this.context = new AudioContext({ latencyHint: 'interactive' });
    // At most four streaming decks can overlap during rapid state changes.
    this.graph = new AudioGraph(
      this.context,
      params.get('quality') === 'low' || navigator.maxTouchPoints > 0 ? 'low' : 'high',
      params.get('audio') === 'muted',
      4,
    );
    this.registry = new AudioRegistry(this.context);
    this.alarms = new LevelAlarms(this.graph, text => this.feedback.caption(text, undefined, 4), () => viewConfigOf(this.world).audio);
    // The score runs through its own trim node so the in-bus radio can lower it while it plays.
    const scoreTrim = this.context.createGain();
    let trimTarget = 1;
    scoreTrim.connect(this.graph.buses.music);
    this.score = new StreamedMusic(this.context, scoreTrim);
    this.radio = new BusRadio(this.context, this.graph.buses.vehicles, (factor, time) => {
      if (factor !== trimTarget) {
        trimTarget = factor;
        scoreTrim.gain.setTargetAtTime(factor, time, 0.5);
      }
    });
    this.voices = new LineVoices({ world, context: this.context, graph: this.graph, available: () => this.available(), play: (id, options) => this.play(id, options) }, this.registry, () => this.level);
    this.eventMapper = new AudioEventMapper({
      spoken: id => this.voices.story.has(id),
      said: text => this.voices.says(text),
      world,
      context: this.context,
      graph: this.graph,
      alarm: this.alarms,
      settings: this.settings,
      arc: () => this.arc,
      level: () => this.level,
      storyScore: () => this.storyScore,
      available: () => this.available(),
      offscreen: position => host.offscreen(position),
      play: (id, options, sourceId) => this.play(id, options, sourceId),
      loop: (key, id, options, sourceId) => this.loop(key, id, options, sourceId),
      stopLoop: key => this.stopLoop(key),
      caption: (text, position, duration) => this.feedback.caption(text, position, duration),
      ring: (position, radius) => this.feedback.ring(position, radius),
      haptic: kind => this.haptic(kind),
      musicIntensity: input => this.musicIntensity(input),
      stinger: kind => this.stinger(kind),
      pickupFanfare: actionId => this.pickupFanfare(actionId),
    });
    try {
      const stored = localStorage.getItem('minor-incident.audio');
      if (stored) this.set(JSON.parse(stored));
    } catch {
      /* Storage disabled or an older settings record. */
    }
    this.graph.master.gain.value = 0;
  }
  async init(): Promise<void> {
    document.addEventListener('pointerdown', this.gesture);
    document.addEventListener('keydown', this.gesture);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('blur', this.blur);
    window.addEventListener('focus', this.focus);
    window.addEventListener('pagehide', this.pagehide);
    window.addEventListener('pageshow', this.pageshow);
    document.addEventListener('freeze', this.freeze);
    document.addEventListener('resume', this.thaw);
    this.context.addEventListener('statechange', this.statechange);
    this.feedback.mount();
    await this.registry.prepare(firstLevel(), false);
    if (this.context.state === 'running' && !this.unlocked) await this.context.suspend();
    if (document.hidden || !document.hasFocus()) await this.away();
  }
  /** Start the level's bounded audio preparation tasks while its view loads. */
  prefetchLevelBanks(): void {
    const scenario = this.world.level?.id, audio = viewConfigOf(this.world).audio;
    if (!scenario) return;
    const tasks = [() => this.registry.prepare(scenario, false), ...levelLoadBanks(audio, scenario).map(bank => () => this.registry.load(bank))];
    void Promise.all(tasks.slice(0, audio.prefetchTaskBudget).map(task => task())).catch(() => {});
  }
  /** The audio choices of the scored level (the default score's for worlds without their own). */
  private get audio(): AudioViewConfig {
    return levelConfig(this.world.level).audio;
  }
  /** The score of the scored level (undefined before any package audio is installed). */
  private get levelScore(): LevelMusic | undefined {
    return levelMusic(this.level);
  }
  /** The scored level's score waits for its story (`LevelMusic.ready`). */
  private get storyGated(): boolean {
    return !!this.levelScore?.ready;
  }
  /** Called after each sim load because EventBus.reset removes listeners. No retained old-world references. */
  async load(): Promise<void> {
    this.reset();
    if (!this.world.scenario) return;
    const level = this.world.level?.id;
    this.level = levelMusic(level) ? level! : firstLevel();
    this.score.level = this.level;
    this.tier = this.world.systems.districts?.composition.tier ?? 0;
    this.graph.map = fromDistricts(this.world.systems.districts);
    this.registry.reset(this.world.seed);
    const generation = this.generation;
    await this.registry.prepare(this.level, false);
    // Lazy banks a level needs from its first action (a pickup fanfare, a launch, an animal tell): decoding them on
    // demand can hitch that action or drop the tell while the background bank queue still runs.
    const audio = this.audio;
    const banks = levelLoadBanks(audio, this.level);
    // The level does not wait for voices: a line whose recording is not there yet is text.
    for (const bank of banks) if (isLineVoiceBank(bank)) void this.registry.load(bank).catch(() => null);
    await Promise.all(banks.filter(bank => !isLineVoiceBank(bank)).map(bank => this.registry.load(bank)));
    // reset() or dispose() ran while the banks were loading: this world is gone, bind nothing.
    if (generation !== this.generation || this.disposed || !this.world.entities.get(1)) return;
    this.loaded = true;
    this.musicEpoch = this.context.currentTime + 0.02;
    this.music = new MusicDirector(this.level, this.musicEpoch);
    this.ambience = new AmbienceSchedule(this.tier, this.world.seed, this.musicEpoch);
    this.arc = (isLevelId(this.level) && this.levelViews[this.level]?.soundArc?.(this.world.seed, this.musicEpoch)) || null;
    this.levelAudioLayer = levelAudio(this.level)?.createLayer?.({
      world: this.world, context: this.context, musicBus: this.graph.buses.music,
      play: (id, options) => this.play(id, options),
      loop: (key, id, options) => this.loop(key, id, options),
      stopLoop: key => this.stopLoop(key),
      updateRadio: (wanted, cab, distance, tuning) => this.radio.update(wanted, cab, distance, tuning),
      muteAmbientOneShots: () => { this.ambientOneShotsMuted = true; },
    }) ?? null;
    this.life = new StreetLife({
      world: this.world, loaded: category => this.registry.buffers.has(category), play: (id, options, sourceId) => this.play(id, options, sourceId),
      groaning: id => this.individualVocals.get(id)?.stopped === false,
      silence: () => this.voices.showing || (this.storyGated && !this.storyScore),
    }, this.level, this.world.seed, this.musicEpoch);
    this.eventMapper.beginLevel();
    for (const type of Object.keys(eventCues) as GameEvent['type'][])
      this.unsubscribers.push(this.world.events.on(type, e => this.event(e), 10));
    this.graph.setListener(this.world.entities.get(1)!.transform);
    this.startBedsAndMusic();
    if (this.background) this.host.pause();
  }
  /** Decay rebuilds presentation/acoustics in the same world; keep mission cues and score. */
  refreshAcoustics(): void {
    this.graph.map = fromDistricts(this.world.systems.districts);
    const tier = this.world.systems.districts?.composition.tier ?? 0;
    if (tier === this.tier) return;
    this.tier = tier;
    this.ambience = new AmbienceSchedule(tier, this.world.seed, this.context.currentTime);
    const beds = new Set(ambienceTiers[tier].beds.map(id => `bed:${id}`));
    for (const key of this.loops.keys()) if (key.startsWith('bed:') && !beds.has(key)) this.stopLoop(key);
    for (const bed of ambienceTiers[tier].beds) this.loop(`bed:${bed}`, `bed.${bed}`, { gain: tier === 5 ? dbGain(-16) : 1 });
  }
  private get hasScore(): boolean {
    return !!levelMusic(this.world.level?.id);
  }
  set(patch: Partial<AudioSettings>, persist = true): void {
    const accepted: Partial<AudioSettings> = {};
    for (const key of ['muted', 'captions', 'noiseRings', 'mono', 'haptics', 'tinnitus'] as const)
      if (typeof patch[key] === 'boolean') accepted[key] = patch[key];
    if (patch.gore && ['Off', 'Reduced', 'Full'].includes(patch.gore)) accepted.gore = patch.gore;
    if (persist) this.host.settingsChanged?.(accepted);
    for (const key of ['muted', 'captions', 'noiseRings', 'mono', 'haptics', 'tinnitus'] as const)
      if (typeof patch[key] === 'boolean') this.settings[key] = patch[key]!;
    if (patch.gore && ['Off', 'Reduced', 'Full'].includes(patch.gore)) this.settings.gore = patch.gore;
    if (patch.mono !== undefined) this.graph.setMono(this.settings.mono);
    for (const input of this.feedback.controls.querySelectorAll<HTMLInputElement>('input'))
      input.checked = this.settings[input.name as keyof AudioSettings] === true;
    if (!this.settings.captions) {
      this.feedback.captions.length = 0;
      this.feedback.captionElement.hidden = true;
    }
    if (!this.settings.noiseRings) this.feedback.clearRings();
    try {
      if (persist) localStorage.setItem('minor-incident.audio', JSON.stringify(this.settings));
    } catch {
      /* Settings still work without persistence. */
    }
    if (patch.tinnitus === false) {
      const f = this.graph.tinnitusFilter.frequency;
      f.cancelScheduledValues(this.context.currentTime);
      f.setValueAtTime(20000, this.context.currentTime);
      for (const v of this.graph.active.values()) if (v.cue === 'tinnitus') v.stop();
    }
    if (patch.muted === undefined) return;
    if (this.settings.muted) {
      this.score.pause();
      this.radio.pause();
      this.graph.master.gain.cancelScheduledValues(0);
      this.graph.master.gain.value = 0;
      void this.context.suspend();
    } else if (this.unlocked && !this.background) void this.return();
  }
  private readonly gesture = (): void => {
    if (!document.hidden && document.hasFocus() && !this.pageAway && !this.frozen) {
      this.focused = true;
      this.interrupted = false;
    }
    void this.unlock();
  };
  async unlock(): Promise<void> {
    this.unlocked = true;
    if (this.context.state !== 'running' || this.background) await this.return();
    this.startBedsAndMusic();
  }
  private readonly visibility = (): void => {
    if (document.hidden) void this.away();
    else void this.return();
  };
  private readonly blur = (): void => {
    this.focused = false;
    void this.away();
  };
  private readonly focus = (): void => {
    this.focused = true;
    this.interrupted = false;
    void this.return();
  };
  private readonly pagehide = (): void => {
    this.pageAway = true;
    void this.away();
  };
  private readonly pageshow = (): void => {
    this.pageAway = false;
    this.focused = document.hasFocus();
    void this.return();
  };
  private readonly freeze = (): void => {
    this.frozen = true;
    void this.away();
  };
  private readonly thaw = (): void => {
    this.frozen = false;
    void this.return();
  };
  private readonly statechange = (): void => {
    if ((this.context.state as string) === 'interrupted') {
      this.interrupted = true;
      void this.away();
    }
  };
  private async away(): Promise<void> {
    if (this.disposed) return;
    this.background = true;
    this.score.pause();
    this.radio.pause();
    this.host.pause();
    this.host.release();
    this.feedback.pauseElement.hidden = false;
    const gain = this.graph.master.gain;
    // Remove the entire envelope: a suspended context cannot advance an old ramp.
    gain.cancelScheduledValues(0);
    gain.value = 0;
    this.voices.breakOff();
    for (const v of this.graph.active.values()) if (!v.source.loop) v.stop();
    this.feedback.captions.length = 0;
    this.feedback.captionElement.hidden = true;
    this.feedback.clearRings();
    if (this.context.state !== 'closed') await this.context.suspend().catch(() => {});
  }
  private async return(): Promise<void> {
    if (this.disposed || document.hidden || !this.focused || this.pageAway || this.frozen || this.interrupted) return;
    this.background = false;
    if (!this.unlocked || this.settings.muted) return;
    try {
      await this.context.resume();
    } catch {
      return;
    }
    // A new blur may arrive while resume() is pending.
    if (this.background || this.settings.muted) {
      await this.away();
      return;
    }
    const t = this.context.currentTime;
    this.graph.master.gain.cancelScheduledValues(t);
    this.graph.master.gain.setValueAtTime(0, t);
    this.graph.master.gain.linearRampToValueAtTime(2, t + 0.3);
    await this.score.resume();
    await this.radio.resume();
  }
  private available(): boolean {
    return this.loaded && this.unlocked && !this.background && !this.settings.muted && this.context.state === 'running';
  }
  play(id: string, options: PlayOptions = {}, sourceId?: number): GraphVoice | null {
    if (!this.available()) return null;
    const proximity = this.horde.voiceGain(audioCues[id], options, this.graph.listener);
    const t = options.time ?? this.context.currentTime,
      result = proximity && this.registry.get(id, t, `${id}:${sourceId ?? 0}`, options.loop);
    if (!result) return null;
    if (this.storyGated && result.cue.bus === 'music' && !this.levelScore?.ready?.(this.world)) return null;
    if (result.cue.bus === 'gore' && this.settings.gore === 'Off') return null;
    const gain = proximity * (options.gain ?? 1) * result.gain * (result.cue.bus === 'gore' && this.settings.gore === 'Reduced' ? 0.4 : 1);
    if (cabMuffled(result.cue) && options.position && this.world.systems?.vehicles?.active != null)
      options = { ...options, zone: 'interior-small', lowpass: Math.min(options.lowpass ?? Infinity, 2450) };
    const v = this.graph.play(result.cue, result.buffer, { ...options, gain, rate: (options.rate ?? 1) * result.rate });
    if (!v) return null;
    this.log.push({
      cue: id,
      variant: result.variant,
      time: t,
      tick: this.world.tick,
      sourceId,
      position: options.position ? { ...options.position } : undefined,
      gain: v.gain.gain.value,
      rate: v.source.playbackRate.value,
      lowpass: v.filter.frequency.value,
      voice: v.id,
    });
    if (this.log.length > 10000) this.log.splice(0, 1000);
    if (result.cue.caption) this.feedback.caption(result.cue.caption, options.position, Math.min(4, result.cue.duration + 1));
    return v;
  }
  private readonly equipped = new WeakMap<object, string>();
  private readonly reloading = new WeakMap<object, number>();
  private loop(key: string, id: string, options: PlayOptions, sourceId?: number): GraphVoice | null {
    let voice = this.loops.get(key);
    if (voice?.stopped) {
      this.loops.delete(key);
      voice = undefined;
    }
    if (voice && voice.cue !== id) {
      voice.stop();
      this.loops.delete(key);
      voice = undefined;
    }
    if (!voice) {
      voice = this.play(id, { ...options, loop: true }, sourceId) ?? undefined;
      if (voice) this.loops.set(key, voice);
    } else {
      if (options.position && voice.position) Object.assign(voice.position, options.position);
      if (options.velocity) voice.velocity = { ...options.velocity };
      voice.baseGain = audioCues[id].gain * (options.gain ?? 1);
      voice.rate = options.rate ?? 1;
      if (options.fadeOut !== undefined) voice.fadeOut = options.fadeOut;
      if (options.smooth !== undefined) voice.smooth = options.smooth;
      if (!voice.position) {
        voice.gain.gain.setTargetAtTime(voice.baseGain, this.context.currentTime, voice.smooth);
        voice.source.playbackRate.setTargetAtTime(voice.rate, this.context.currentTime, voice.smooth);
      }
      if (options.lowpass !== undefined) voice.cutoff = options.lowpass;
      this.graph.updateEmitter(voice);
    }
    return voice ?? null;
  }
  private stopLoop(key: string): void {
    this.loops.get(key)?.stop();
    this.loops.delete(key);
  }
  private haptic(kind: 'hit' | 'explosion' | 'crash'): void {
    if (this.settings.haptics && navigator.vibrate)
      navigator.vibrate(kind === 'explosion' ? [40, 30, 80] : kind === 'crash' ? [60, 20, 40] : 35);
  }
  private startBedsAndMusic(): void {
    if (!this.available() || this.started || this.starting || this.host.readyForBackground?.() === false) return;
    if (!this.registry.buffers.has('ambience')) {
      this.starting = true;
      const generation = this.generation;
      void this.registry.load('ambience')
        .then(() => {
          if (generation !== this.generation || this.disposed) return;
          this.starting = false;
          this.startBedsAndMusic();
        })
        .catch(error => {
          if (generation === this.generation) {
            this.starting = false;
            this.registry.errors.push(String(error));
          }
        });
      return;
    }
    this.started = true;
    this.musicEpoch = this.context.currentTime + 0.02;
    this.music = new MusicDirector(this.level, this.musicEpoch);
    // Long recordings and unused SFX banks must not compete with the level download.
    const generation = this.generation;
    setTimeout(() => {
      if (generation === this.generation && !this.disposed) void this.registry.preloadLazy();
    }, 300);
    const audio = this.audio,
      gated = this.storyGated;
    if (this.hasScore && !gated) this.score.prepareDanger();
    if (this.hasScore && !gated) void this.score.transition('calm', this.musicEpoch, this.musicEpoch, this.music.bar);
    for (const bed of audio.beds ?? ambienceTiers[this.tier].beds)
      this.loop(`bed:${bed}`, `bed.${bed}`, { gain: this.tier === 5 ? dbGain(-16) : 1 });
  }
  /** A story-gated score follows the saved story state, so retries and checkpoint restores obey the same rule. */
  private followStoryScore(): void {
    if (!this.started) return;
    if (!this.levelScore?.ready?.(this.world)) {
      if (this.storyScore) {
        this.score.reset();
        for (const voice of this.graph.active.values()) if (audioCues[voice.cue]?.bus === 'music') voice.stop();
      }
      this.storyScore = false;
      return;
    }
    if (this.storyScore) {
      this.score.update();
      return;
    }
    this.storyScore = true;
    // An event cue must start now, rather than waiting for the next musical bar.
    if (this.hasScore) void this.score.transition('calm', this.context.currentTime, this.musicEpoch, this.music.bar, true);
  }
  private musicIntensity(input: MusicIntensity): void {
    if (!this.started) return;
    const score = this.levelScore;
    if (score?.ready) return;
    const t = this.context.currentTime;
    this.score.update();
    const mission = this.world.systems.missions?.state;
    const story = storyBeat(this.level, mission);
    const hunt = score?.pursuit,
      hunter = !!hunt && !!story.hunted;
    const sanctuary = !!hunt?.sanctuary?.(this.world);
    const band = sanctuary ? null : levelMusic(this.world.level?.id)?.pursuit?.band?.(this.world);
    if (hunt) {
      if (this.score.setFinale(!!story.finale)) this.scheduledTransition = null;
      if (hunt.heartbeat && !sanctuary && !story.over && (input.danger || band === 'near' || band === 'approaching'))
        this.loop('pursuit-heartbeat', hunt.heartbeat, { gain: 0.65 });
      else this.stopLoop('pursuit-heartbeat');
    }
    const storyMinimum = hunter ? (story.reveal ? 0.5 : band === 'near' ? 0.5 : band === 'approaching' ? 0.25 : 0) : story.minimum;
    const minimum = Math.max(
      storyMinimum,
      input.minimum ?? 0,
      band === 'near' ? 0.5 : band && band !== 'distant' ? 0.25 : 0,
      input.phase === 'boss' ? 0.5 : input.phase === 'defend' || input.phase === 'timer' ? 0.25 : 0,
    );
    this.music.update(t, {
      ...input,
      ...(input.danger !== undefined || storyMinimum > 0 || band ? { minimum } : {}),
      ...(hunter ? { dangerHoldS: 4 } : {}),
      ...(sanctuary ? { alerted: 0, danger: false, minimum: 0 } : {}),
      incident: !sanctuary && this.eventMapper.incident,
      complete:
        sanctuary ||
        this.eventMapper.complete ||
        input.complete ||
        !!storyShot(this.world)?.ending ||
        (!!mission && !!levelMusic(mission.id)?.released?.(mission)),
    });
    // A dense fight escalates within the combat state (also when a story floor already holds it there).
    if (this.music.peak !== this.score.peak) {
      this.score.setPeak(this.music.peak);
      if (this.music.peak && t - this.lastPeakStinger > 20) {
        this.lastPeakStinger = t;
        this.stinger('elite');
      }
    }
    const transition = this.music.pending ??
      this.music.transitions.at(-1) ?? { time: t, state: this.music.state };
    // A transient alert can cancel the first pending change before its bar.
    // Restore the committed state even when the director has no history yet.
    if (!this.scheduledTransition || transition.state !== this.scheduledTransition.state) {
      this.scheduledTransition = transition;
      if (this.hasScore)
        void this.score.transition(transition.state, transition.time, this.musicEpoch, this.music.bar, transition.immediate);
    }
  }
  private stinger(kind: string): void {
    if (this.storyGated && !this.storyScore) return;
    const t = this.context.currentTime;
    if (kind === 'twist') {
      const at = this.graph.twist(t);
      this.quietMusicUntil = at;
      this.play('stinger.twist', { time: at });
    } else if (kind === 'scare') {
      const scares = levelConfig(this.world.level).audio.scareCues;
      if (!scares?.length) return;
      const at = this.graph.twist(t);
      this.quietMusicUntil = at;
      this.play(scares[Math.floor(this.world.tick / 60) % scares.length], { time: at });
    } else
      this.play(
        kind === 'extraction' ? (levelConfig(this.world.level).audio.extractionStinger ?? 'stinger.complete') : `stinger.${kind}`,
      );
  }
  /** PO 10-13: a short per-weapon fanfare (data table pickupFanfareByAction), the score ducked under it. One shared key, so quick double pickups do not pile up. */
  private pickupFanfare(actionId: string): void {
    if (this.storyGated && !this.storyScore) {
      this.play('ui.pickup');
      return;
    }
    const id = `pickup.fanfare.${pickupFanfare(actionId)}`,
      voice = this.play(id, {}, 0);
    if (voice) this.graph.duckMusic(this.context.currentTime, Math.max(0.4, audioCues[id].duration - 0.6));
  }
  /** Event → cue adapter shared by producer events and lab tests. */
  event(event: GameEvent): void {
    if (event.type === 'sim.tick') {
      if (this.available()) this.update();
    } else {
      this.eventMapper.event(event);
      if (this.available()) this.life?.event(event, this.context.currentTime);
    }
  }
  update(): void {
    if (!this.available()) return;
    this.eventMapper.advance();
    this.startBedsAndMusic();
    this.alarms.update(this.context.currentTime);
    if (this.storyGated) this.followStoryScore();
    const player = this.world.entities.get(1);
    if (!player) return;
    const t = this.context.currentTime;
    this.cullDistantVoices(player, t);
    this.fieldFireAudio(player, t);
    this.levelAudioLayer?.update(player);
    this.weatherAudio(player);
    this.minigunWhir();
    this.rideAudio.update(this.world, this.rideHost);
    this.reloadSounds(player);
    if (this.world.tick % 6 === 0) this.spatialPoll(player);
    this.hordeAndMusic(player, t);
    this.survivorFootsteps();
    if (this.arc) this.updateArc(player.transform, t);
    this.levelBeds(player, t);
    this.life?.update(t, player, this.tier, !!this.arc && this.arc.phase !== 'calm');
    this.feedback.expireCaptions(t);
    if (this.feedback.rings.length) this.feedback.updateRings();
    this.graph.lowHealth(player.health.current / player.health.max < 0.25);
    if (player.health.current / player.health.max < 0.25 && t >= this.quietMusicUntil) {
      this.loop('heartbeat', 'stinger.low-hp', { gain: 0.3 });
    } else this.stopLoop('heartbeat');
  }
  // Hearing boundaries apply on every sim tick, including the five ticks
  // between spatial-audio polls. Retire the voice so its radar note ends too.
  private cullDistantVoices(player: EntitySnapshot, t: number): void {
    for (const voice of this.graph.active.values())
      if (
        voice.position &&
        voice.distanceCutoffM !== undefined &&
        Math.hypot(voice.position.x - player.transform.x, voice.position.z - player.transform.z) > voice.distanceCutoffM
      )
        voice.stop(t);
  }
  /** Field fire: one roaring loop at the nearest burning cell and a whoosh when a new cell catches. */
  private fieldFireAudio(player: EntitySnapshot, t: number): void {
    const burning = (this.world.systems.hazards?.fieldFire?.cells ?? []).filter(
      cell => cell.state === 'burning' && Math.hypot(cell.x - player.transform.x, cell.z - player.transform.z) < 50,
    );
    if (burning.length) {
      const nearest = burning.reduce((a, b) =>
        Math.hypot(a.x - player.transform.x, a.z - player.transform.z) < Math.hypot(b.x - player.transform.x, b.z - player.transform.z)
          ? a
          : b,
      );
      const position = { x: nearest.x, y: 0, z: nearest.z };
      this.loop('field:fire', 'weapon.flame-loop', { position, gain: Math.min(0.6, 0.15 + burning.length * 0.04) });
      const caught = burning.find(cell => !this.fieldFireIds.has(cell.id));
      if (caught && t >= this.fieldFireWhooshAt) {
        this.play('weapon.flame-ignite', { position: { x: caught.x, y: 0, z: caught.z }, gain: 0.6 });
        this.fieldFireWhooshAt = t + 0.4;
      }
    } else this.stopLoop('field:fire');
    this.fieldFireIds = new Set(burning.map(cell => cell.id));
  }
  private weatherAudio(player: EntitySnapshot): void {
    const weather = this.world.systems.weather;
    if (weather) {
      this.graph.setWeather(weather.kind);
      if (weather.rain > 0) this.loop('weather:rain', 'weather.rain', { gain: weather.rain });
      else this.stopLoop('weather:rain');
      let nearest: { x: number; y: number; z: number } | null = null,
        distance = 15;
      if (weather.rain)
        for (const car of this.world.systems.vehicles?.cars.values() ?? []) {
          const at = car.entity.transform,
            d = Math.hypot(at.x - player.transform.x, at.z - player.transform.z);
          if (d < distance) {
            distance = d;
            nearest = at;
          }
        }
      if (nearest) this.loop('weather:rain-metal', 'weather.rain-metal', { position: nearest, gain: weather.rain });
      else this.stopLoop('weather:rain-metal');
    }
  }
  private readonly rideAudio = new VehicleRideAudio();
  private readonly rideHost: RideAudioHost = { play: (...a) => this.play(...a), loop: (...a) => this.loop(...a), stopLoop: k => this.stopLoop(k), haptic: k => this.haptic(k) };
  private minigunWhir(): void {
    const gun = levelMinigun(this.world);
    if (gun && gun.gun.spin > 0.02) {
      const whir = this.loop('minigun:whir', 'weapon.minigun-whir', { position: gun.at, gain: 0.3 + gun.gun.spin * 0.7 });
      if (whir) {
        whir.rate = 0.45 + gun.gun.spin * 1.35;
        whir.gain.gain.value = 0.15 + gun.gun.spin * 0.85;
      }
    } else this.stopLoop('minigun:whir');
  }
  /** A hand change can equip a different item without either rack moving. */
  private reloadSounds(player: EntitySnapshot): void {
    const loadout = player.weapons;
    if (!loadout) return;
    const hand = loadout[loadout.selectedSide];
    const current = (hand.index === -1 ? hand.unarmed : hand.rack[hand.index])?.id;
    const previous = this.equipped.get(player);
    if (current && previous && previous !== current) {
      const id = `weapon.equip.${current.split('.').at(-1)}`;
      if (audioCues[id]) this.play(id, { position: player.transform }, 1);
    }
    if (current) this.equipped.set(player, current);
    for (const side of [loadout.LEFT, loadout.RIGHT]) {
      for (const slot of side.rack) {
        const was = this.reloading.get(slot) ?? 0;
        if (slot.reloadUntil && !was) {
          const ownCue = `weapon.reload.${slot.id.split('.').at(-1)}`;
          this.play(
            audioCues[ownCue] ? ownCue : /rifle|machine-gun|army-mg|smg/.test(slot.id) ? 'weapon.reload-rifle' : 'weapon.reload',
            { position: player.transform, gain: 0.8 },
            1,
          );
        }
        this.reloading.set(slot, slot.reloadUntil);
      }
    }
  }
  /** Listener and emitter positions, rocket whooshes (every sixth tick). */
  private spatialPoll(player: EntitySnapshot): void {
    const previous = this.world.previousPlayer;
    if (previous) {
      this.graph.listenerVelocity.x = (player.transform.x - previous.x) * 60;
      this.graph.listenerVelocity.z = (player.transform.z - previous.z) * 60;
    }
    this.graph.setListener(player.transform);
    for (const v of this.graph.active.values()) this.graph.updateEmitter(v);
    for (const p of this.world.systems.combat?.projectiles ?? [])
      if (p.attack.def.rocket)
        this.loop(
          `rocket:${p.attack.id}`,
          'weapon.rocket-whoosh',
          {
            position: p,
            velocity: { x: p.attack.aim.x * p.attack.def.projectile!.speed, z: p.attack.aim.z * p.attack.def.projectile!.speed },
          },
          p.attack.id,
        );
    for (const key of this.loops.keys())
      if (key.startsWith('rocket:') && !this.world.systems.combat?.projectiles.some(p => key === `rocket:${p.attack.id}`))
        this.stopLoop(key);
  }
  /** Horde clusters, nearby individual vocals and the music intensity (every twelfth tick). */
  private hordeAndMusic(player: EntitySnapshot, t: number): void {
    let alerted = 0,
      danger = t < this.eventMapper.attackMusicUntil;
    if (this.world.tick % 12 === 0) {
      alerted = collectMusicThreats(this.world, player, this.points, this.pointPool, p => this.host.offscreen(p));
      danger ||= alerted > 0;
      let visible = 0;
      for (const point of this.points) {
        const body = this.world.entities.get(point.id);
        if (!body?.hidden && !body?.infected?.hidden) this.points[visible++] = point;
      }
      this.points.length = visible;
      this.horde.update(this.points, player.transform);
      const crowd = this.horde.swell(t);
      if (crowd) this.play('infected.horde', { position: crowd, gain: this.horde.gain(), lowpass: 1500 });
      for (const [id, v] of this.individualVocals)
        if (v.stopped || !this.horde.nearby.some(p => p.id === id)) {
          v.stop();
          this.individualVocals.delete(id);
        }
      for (const p of this.horde.nearby) {
        const body = this.world.entities.get(p.id);
        if (!body?.infected || body.infected.state === 'attack' || this.life?.isSpeaking(p.id)) continue;
        const archetype = body.archetype;
        if (!this.individualVocals.has(p.id, archetype) && this.individualVocals.size < 4) {
          const animal = animalVoice(archetype);
          const chase = body.infected.state === 'chase';
          const cue = animal ? `animal.${animal}.${chase ? 'chase' : 'idle'}` : chase ? 'infected.chase' : 'infected.vocal';
          const v = this.play(cue, { position: body.transform, rate: infectedPitch(body), gain: this.horde.breathGain() }, p.id);
          if (v) this.individualVocals.set(p.id, v, archetype);
        }
      }
      this.musicIntensity(
        this.eventMapper.externalIntensity
          ? { ...this.eventMapper.externalIntensity, ...(danger ? { danger: true } : {}) }
          : { alerted, danger },
      );
    }
  }
  private survivorFootsteps(): void {
    for (const e of this.world.entities.iterate())
      if (e.survivor && e.health.current > 0) {
        const p = e.transform;
        let prev = this.footsteps.get(e.id);
        if (!prev) {
          prev = { x: p.x, z: p.z, distance: 0 };
          this.footsteps.set(e.id, prev);
        }
        const d = Math.hypot(p.x - prev.x, p.z - prev.z);
        prev.x = p.x;
        prev.z = p.z;
        const bike = e.riding === undefined ? undefined : this.world.entities.get(e.riding)?.bicycle;
        if (e.hidden || e.passengerOf !== undefined || (e.id === 1 && this.world.systems.vehicles?.active != null) || bike?.motorbike) {
          prev.distance = 0;
          continue;
        }
        if (d < 1) prev.distance += d;
        if (bike) {
          const rollDistance = 1.4;
          if (prev.distance >= rollDistance) {
            prev.distance %= rollDistance;
            this.play(`footstep.tires.${surfaceAt(this.graph.map, p)}`, { position: p, gain: 0.45 }, e.id);
          }
          continue;
        }
        // Where her drawn feet are seen or felt, the step is heard as the foot lands.
        const fall = e.id === 1 ? viewProbes.figures?.footfalls?.() : undefined;
        const lands = fall !== undefined && prev.fall !== undefined ? fall > prev.fall : prev.distance >= 0.85;
        prev.fall = fall;
        if (lands) {
          prev.distance %= 0.85;
          this.event({ type: 'footstep', tick: this.world.tick, sourceId: e.id, position: p, actor: 'survivor' });
        }
      }
  }
  /** Level ambience and the shared ambient one-shots. */
  private levelBeds(player: EntitySnapshot, t: number): void {
    this.ambientOneShotsMuted = false;
    this.levelAudioLayer?.ambient?.(player);
    const ambient = this.life?.ownSurroundings || this.ambientOneShotsMuted || (this.arc && this.arc.phase !== 'calm') ? null : this.ambience.update(t);
    if (ambient)
      this.play(ambient.cue, {
        position: { x: player.transform.x + ambient.x, z: player.transform.z + ambient.z },
        gain: this.audio.quietDb !== undefined ? dbGain(this.audio.quietDb) : 1,
      });
  }
  /** Sound arc: calm beds fade (-12 dB in 3 s) after the blast, chaos layer follows the infected count. */
  private updateArc(listener: SoundPosition, t: number): void {
    const arc = this.arc!,
      zone = zoneAt(this.graph.map, listener);
    const frame = arc.update(t, this.points.length, zone.startsWith('interior') && arc.phase === 'chaos');
    if (arc.phase !== 'calm') this.eventMapper.markIncident();
    const bedScale = frame.calmGain;
    this.loop('arc:chatter', arc.beds.calm, { gain: bedScale });
    for (const bed of ambienceTiers[this.tier].beds) {
      const v = this.loops.get(`bed:${bed}`);
      if (v && !v.stopped) {
        v.baseGain = audioCues[v.cue].gain * (this.tier === 5 ? dbGain(-16) : 1) * bedScale;
        this.graph.updateEmitter(v);
        v.gain.gain.setValueAtTime(v.baseGain, t);
      }
    }
    const chatter = this.loops.get('arc:chatter');
    if (chatter) chatter.gain.gain.setValueAtTime(audioCues[arc.beds.calm].gain * bedScale, t);
    if (frame.chaosGain > 0.02) {
      const v = this.loop('arc:panic', arc.beds.chaos, { gain: frame.chaosGain });
      if (v) v.gain.gain.setValueAtTime(audioCues[arc.beds.chaos].gain * frame.chaosGain, t);
    } else this.stopLoop('arc:panic');
    if (frame.muffled) this.loop('arc:hush', arc.beds.interior, {});
    else this.stopLoop('arc:hush');
    this.graph.ambienceFilter.frequency.setTargetAtTime(frame.muffled ? 900 : 20000, t, 0.3);
    if (frame.ringing)
      // Spec beat 5: ~1.2 s ringing + low-pass for everyone; the tinnitus setting only makes it longer/stronger.
      this.graph.tinnitus(t, this.settings.tinnitus);
    for (const p of frame.plays) {
      let position: SoundPosition | undefined;
      if (p.bearing !== undefined && p.distance !== undefined)
        position = { x: listener.x + Math.cos(p.bearing) * p.distance, z: listener.z + Math.sin(p.bearing) * p.distance };
      this.play(p.cue, { position, gain: p.gain, rate: p.rate, lowpass: p.lowpass });
      if (p.haptic) this.haptic(p.haptic);
    }
  }
  snapshot() {
    return {
      state: this.context.state,
      unlocked: this.unlocked,
      background: this.background,
      muted: this.settings.muted,
      master: this.graph.master.gain.value,
      output: this.graph.output.gain.value,
      voices: this.graph.active.size + this.score.voices,
      voiceLimit: this.graph.limiter.limit,
      music: {
        level: this.level,
        story: storyBeat(this.level, this.world.systems.missions?.state),
        state: this.music.state,
        streamed: this.score.snapshot(),
        radio: { level: this.radio.level, playing: this.radio.playing },
        paused: this.context.state !== 'running',
        position: this.started ? Math.max(0, this.context.currentTime - this.musicEpoch) : 0,
        score: this.music.score,
        transitions: this.music.transitions,
      },
      buses: Object.fromEntries(Object.entries(this.graph.buses).map(([k, v]) => [k, v.gain.value])),
      errors: [...this.registry.errors, ...this.score.errors],
      cues: [...this.log],
      clusters: this.horde.clusters.map(c => ({ ...c })),
      captions: this.feedback.captions.map(c => c.text),
    };
  }
  reset(): void {
    this.voices.stop();
    this.life = null;
    this.fieldFireIds.clear();
    this.fieldFireWhooshAt = 0;
    this.generation++;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.alarms.stop();
    this.graph.reset();
    this.levelAudioLayer?.dispose();
    this.levelAudioLayer = null;
    this.score.reset();
    this.radio.reset();
    this.loops.clear();
    this.individualVocals.clear();
    this.ambientOneShotsMuted = false;
    this.footsteps.clear();
    this.log.length = 0;
    this.feedback.captions.length = 0;
    this.feedback.clearRings();
    this.feedback.captionElement.hidden = true;
    this.started = false;
    this.starting = false;
    this.loaded = false;
    this.scheduledTransition = null;
    this.eventMapper.reset();
    this.quietMusicUntil = 0;
    this.lastPeakStinger = -Infinity;
    this.storyScore = false;
  }
  dispose(): void {
    this.disposed = true;
    this.reset();
    this.score.dispose();
    this.radio.dispose();
    document.removeEventListener('pointerdown', this.gesture);
    document.removeEventListener('keydown', this.gesture);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('blur', this.blur);
    window.removeEventListener('focus', this.focus);
    window.removeEventListener('pagehide', this.pagehide);
    window.removeEventListener('pageshow', this.pageshow);
    document.removeEventListener('freeze', this.freeze);
    document.removeEventListener('resume', this.thaw);
    this.context.removeEventListener('statechange', this.statechange);
    this.graph.dispose();
    void this.context.close();
    this.feedback.captionElement.remove();
    this.feedback.captionStyle.remove();
    this.feedback.ringElement.remove();
    this.feedback.controls.remove();
    this.feedback.pauseElement.remove();
  }
}
