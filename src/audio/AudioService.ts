import { CureHymn } from './CureHymn';
import { AudioEventMapper, animalVoice } from './AudioEventMapper';
import { isMega } from '../data/megaPresentation';
import type { Lifecycle } from '../core/Lifecycle';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import type { SoundPosition } from '../data/audioEvents';
import { audioCues, eventCues, ambienceTiers, musicLayers, pickupFanfare, defaultScoreLevel } from '../data/audioCues';
import { AudioGraph, type GraphVoice, type PlayOptions } from './AudioGraph';
import { AudioRegistry } from './AudioRegistry';
import { fromDistricts, surfaceAt, zoneAt, dbGain } from './acoustics';
import { MusicDirector, type MusicIntensity, type MusicTransition } from './MusicDirector';
import { HordeClusters, type HordePoint } from './HordeClusters';
import { AmbienceSchedule } from './AmbienceSchedule';
import { StreamedMusic } from './StreamedMusic';
import { levelMusic, stemBank, storyBeat, type LevelMusic } from './levelAudio';
import { isMusicThreat } from './MusicThreat';
import type { SoundArc } from '../presentation/soundArc';
import type { LevelViewRegistry } from '../render/levelView';
import { isLevelId, levelPackage } from '../sim/level/levelRegistry';
import { BaseAlarm } from './BaseAlarm';
import { EntityCache } from '../render/EntityCache';
import { BusRadio } from './BusRadio';
import { type AudioViewConfig, presentationOf, viewConfigOf, levelConfig } from '../presentation/levelPresentation';
import { storyShot } from '../sim/missions/story';
export interface AudioSettings {
  muted: boolean;
  captions: boolean;
  noiseRings: boolean;
  mono: boolean;
  haptics: boolean;
  tinnitus: boolean;
  gore: 'Off' | 'Reduced' | 'Full';
}
export interface CueLog {
  cue: string;
  time: number;
  tick: number;
  sourceId?: number;
  position?: SoundPosition;
  gain: number;
  rate: number;
  voice: number;
  variant: string;
  lowpass: number;
}
interface AudioHost {
  readyForBackground?(): boolean;
  settingsChanged?(patch: Partial<AudioSettings>): void;
  pause(): void;
  resume(): void;
  release(): void;
  offscreen(position: SoundPosition): boolean;
  project(position: SoundPosition): {
    x: number;
    y: number;
  };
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
  private hymn: CureHymn | null = null;
  readonly log: CueLog[] = [];
  readonly horde = new HordeClusters();
  music = new MusicDirector(defaultScoreLevel);
  readonly captions: {
    text: string;
    expires: number;
  }[] = [];
  private readonly unsubscribers: (() => void)[] = [];
  private readonly loops = new Map<string, GraphVoice>();
  private fieldFireIds = new Set<string>();
  private fieldFireWhooshAt = 0;
  /** The military base alarm at a level's first turn (PO 2026-10-12). */
  readonly alarm: BaseAlarm;
  /** The convoy bus radio (PO 2026-10-12). */
  readonly radio: BusRadio;
  /** One idle vocal per nearby infected (owner key: archetype); a restored or reused id stops its old voice. */
  private readonly individualVocals = new EntityCache<GraphVoice>(
    () => this.world.entities.restoreEpoch,
    voice => voice.stop(),
  );
  private readonly stemVoices = new Map<string, GraphVoice>();
  private shelterRadioAt = -600;
  private sirenAt = -2700;
  private readonly footsteps = new Map<
    number,
    {
      x: number;
      z: number;
      distance: number;
    }
  >();
  private readonly points: HordePoint[] = [];
  private readonly pointPool: HordePoint[] = [];
  private ambience = new AmbienceSchedule(0, 1);
  arc: SoundArc | null = null;
  private generation = 0;
  private level: string = defaultScoreLevel;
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
  private readonly captionElement = document.createElement('output');
  private readonly captionStyle = document.createElement('style');
  private readonly ringElement = document.createElement('div');
  private readonly controls = document.createElement('details');
  private readonly pauseElement = document.createElement('div');
  private readonly rings: {
    position: SoundPosition;
    radius: number;
    expires: number;
    element: HTMLElement;
  }[] = [];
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
    this.alarm = new BaseAlarm(
      this.graph,
      text => this.caption(text, undefined, 4),
      () => viewConfigOf(this.world).audio.baseAlarm,
    );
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
    this.eventMapper = new AudioEventMapper({
      world,
      context: this.context,
      graph: this.graph,
      alarm: this.alarm,
      settings: this.settings,
      arc: () => this.arc,
      level: () => this.level,
      storyScore: () => this.storyScore,
      available: () => this.available(),
      offscreen: position => host.offscreen(position),
      play: (id, options, sourceId) => this.play(id, options, sourceId),
      loop: (key, id, options, sourceId) => this.loop(key, id, options, sourceId),
      stopLoop: key => this.stopLoop(key),
      caption: (text, position, duration) => this.caption(text, position, duration),
      ring: (position, radius) => this.ring(position, radius),
      haptic: kind => this.haptic(kind),
      musicIntensity: input => this.musicIntensity(input),
      stinger: (kind, level) => this.stinger(kind, level),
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
    this.mount();
    await this.registry.prepare(defaultScoreLevel, false);
    if (this.context.state === 'running' && !this.unlocked) await this.context.suspend();
    if (document.hidden || !document.hasFocus()) await this.away();
  }
  /** Start decoding the banks load() will await when the level asks for it (audio.prefetchBanks; r23-l7l10perf: ~55 ms
   * after the warm-up). Touches only the registry's cached bank loads, no world or graph state, so load() later finds
   * them ready. */
  prefetchLevelBanks(): void {
    const scenario = this.world.scenario,
      audio = viewConfigOf(this.world).audio;
    if (!scenario || !audio.prefetchBanks) return;
    void Promise.all([this.registry.prepare(scenario, false), ...audio.levelBanks.map(bank => this.registry.load(bank))]).catch(() => {});
  }
  /** The audio choices of the scored level (the default score's for worlds without their own). */
  private get audio(): AudioViewConfig {
    return levelConfig(levelPackage(this.level)).audio;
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
    this.level = levelMusic(this.world.scenario) ? this.world.scenario : defaultScoreLevel;
    this.score.level = this.level;
    this.tier = this.world.districts?.composition.tier ?? 0;
    this.graph.map = fromDistricts(this.world.districts);
    this.registry.reset(this.world.seed);
    const generation = this.generation;
    await this.registry.prepare(this.level, false);
    // Lazy banks a level needs from its first action (a pickup fanfare, a launch, an animal tell): decoding them on
    // demand can hitch that action or drop the tell while the background bank queue still runs.
    const audio = this.audio;
    if (audio.levelBanks.length) await Promise.all(audio.levelBanks.map(bank => this.registry.load(bank)));
    if (!this.levelScore?.pursuit && this.world.megaPursuit)
      await Promise.all(['telegraph', 'music-L6'].map(bank => this.registry.load(bank)));
    // reset() or dispose() ran while the banks were loading: this world is gone, bind nothing.
    if (generation !== this.generation || this.disposed || !this.world.entities.get(1)) return;
    this.loaded = true;
    this.musicEpoch = this.context.currentTime + 0.02;
    this.music = new MusicDirector(this.level, this.musicEpoch);
    this.ambience = new AmbienceSchedule(this.tier, this.world.seed, this.musicEpoch);
    this.arc = (isLevelId(this.level) && this.levelViews[this.level]?.soundArc?.(this.world.seed, this.musicEpoch)) || null;
    this.eventMapper.beginLevel();
    for (const type of Object.keys(eventCues) as GameEvent['type'][])
      this.unsubscribers.push(this.world.events.on(type, e => this.event(e), 10));
    this.graph.setListener(this.world.entities.get(1)!.transform);
    this.startBedsAndMusic();
    if (this.background) this.host.pause();
  }
  /** Decay rebuilds presentation/acoustics in the same world; keep mission cues and score. */
  refreshAcoustics(): void {
    this.graph.map = fromDistricts(this.world.districts);
    const tier = this.world.districts?.composition.tier ?? 0;
    if (tier === this.tier) return;
    this.tier = tier;
    this.ambience = new AmbienceSchedule(tier, this.world.seed, this.context.currentTime);
    const beds = new Set(ambienceTiers[tier].beds.map(id => `bed:${id}`));
    for (const key of this.loops.keys()) if (key.startsWith('bed:') && !beds.has(key)) this.stopLoop(key);
    for (const bed of ambienceTiers[tier].beds) this.loop(`bed:${bed}`, `bed.${bed}`, { gain: tier === 5 ? dbGain(-16) : 1 });
  }
  private get hasScore(): boolean {
    return !!levelMusic(this.world.scenario);
  }
  private mount(): void {
    this.captionElement.dataset.audioCaptions = '';
    this.captionElement.setAttribute('role', 'status');
    this.captionElement.setAttribute('aria-live', 'polite');
    this.captionElement.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);color:#fff;background:#182333eb;padding:10px;border-radius:8px;font:16px sans-serif;pointer-events:none;white-space:pre-line';
    this.captionElement.hidden = true;
    this.captionStyle.textContent = `[data-audio-captions]{bottom:max(104px,var(--mission-caption-bottom,0px));width:max-content;max-width:90vw;box-sizing:border-box}
            @media(pointer:coarse){[data-audio-captions]{bottom:max(168px,var(--mission-caption-bottom,0px))}}
            @media(pointer:coarse) and (orientation:landscape){[data-audio-captions]{bottom:max(12px,var(--mission-caption-bottom,0px));max-width:calc(100vw - 360px)}}`;
    document.head.append(this.captionStyle);
    this.ringElement.dataset.noiseRings = '';
    this.ringElement.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    if (__QA_HOOKS__) {
      this.controls.hidden = !new URLSearchParams(location.search).has('debug');
      this.controls.dataset.audioControls = '';
      this.controls.style.cssText =
        'position:fixed;top:96px;left:12px;background:#182333;color:white;padding:8px;font:14px sans-serif;max-width:250px';
      const summary = document.createElement('summary');
      summary.textContent = 'Sound';
      this.controls.append(summary);
      for (const [key, label] of [
        ['muted', 'Mute'],
        ['captions', 'Sound captions'],
        ['noiseRings', 'Noise rings'],
        ['mono', 'Mono audio'],
        ['haptics', 'Haptics'],
        ['tinnitus', 'Tinnitus effect'],
      ] as const) {
        const row = document.createElement('label'),
          input = document.createElement('input');
        row.style.display = 'block';
        input.type = 'checkbox';
        input.name = key;
        input.checked = this.settings[key];
        input.addEventListener('change', () => this.set({ [key]: input.checked }));
        row.append(input, label);
        this.controls.append(row);
      }
      document.body.append(this.controls);
    }
    this.pauseElement.dataset.audioPause = '';
    this.pauseElement.hidden = true;
    this.pauseElement.style.cssText =
      'position:fixed;inset:35% 20%;padding:24px;background:#182333ef;color:white;text-align:center;font:20px sans-serif;border-radius:12px';
    const text = document.createElement('p');
    text.textContent = 'Game paused';
    const button = document.createElement('button');
    button.textContent = 'Resume';
    button.addEventListener('click', () => {
      if (!this.background) {
        this.host.resume();
        this.pauseElement.hidden = true;
      }
    });
    this.pauseElement.append(text, button);
    document.body.append(this.ringElement, this.captionElement, this.pauseElement);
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
    for (const input of this.controls.querySelectorAll<HTMLInputElement>('input'))
      input.checked = this.settings[input.name as keyof AudioSettings] === true;
    if (!this.settings.captions) {
      this.captions.length = 0;
      this.captionElement.hidden = true;
    }
    if (!this.settings.noiseRings) this.clearRings();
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
    this.pauseElement.hidden = false;
    const gain = this.graph.master.gain;
    // Remove the entire envelope: a suspended context cannot advance an old ramp.
    gain.cancelScheduledValues(0);
    gain.value = 0;
    for (const v of this.graph.active.values()) if (!v.source.loop) v.stop();
    this.captions.length = 0;
    this.captionElement.hidden = true;
    this.clearRings();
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
  /** A convoy bus plays its radio from the ride until the outbreak alarm (LevelPresentation.busRadio). */
  private busRadio(): void {
    const tuning = viewConfigOf(this.world).audio.vehicleRadio;
    if (!tuning) return;
    const s = presentationOf(this.world).audio?.vehicleRadio?.(this.world),
      id = s?.busId,
      bus = id === undefined ? undefined : this.world.entities.get(id),
      me = this.world.entities.get(1);
    this.radio.update(
      !!s?.on,
      !!s?.seated,
      bus && me ? Math.hypot(bus.transform.x - me.transform.x, bus.transform.z - me.transform.z) : Infinity,
      tuning,
    );
  }
  private available(): boolean {
    return this.loaded && this.unlocked && !this.background && !this.settings.muted && this.context.state === 'running';
  }
  play(id: string, options: PlayOptions = {}, sourceId?: number): GraphVoice | null {
    if (!this.available()) return null;
    const t = options.time ?? this.context.currentTime,
      result = this.registry.get(id, t, `${id}:${sourceId ?? 0}`, options.loop);
    if (!result) return null;
    if (this.storyGated && result.cue.bus === 'music' && !this.levelScore?.ready?.(this.world)) return null;
    if (result.cue.bus === 'gore' && this.settings.gore === 'Off') return null;
    const gain = (options.gain ?? 1) * result.gain * (result.cue.bus === 'gore' && this.settings.gore === 'Reduced' ? 0.4 : 1);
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
    if (result.cue.caption) this.caption(result.cue.caption, options.position, Math.min(4, result.cue.duration + 1));
    return v;
  }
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
      if (!voice.position) {
        voice.gain.gain.setValueAtTime(voice.baseGain, this.context.currentTime);
        voice.source.playbackRate.setValueAtTime(voice.rate, this.context.currentTime);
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
  private caption(text: string, position?: SoundPosition, duration = 2): void {
    if (!this.settings.captions || !this.available()) return;
    let direction = '';
    if (position) {
      const p = this.host.project(position);
      direction = p.x < 0.4 ? 'left' : p.x > 0.6 ? 'right' : p.y < 0.4 ? 'ahead' : 'behind';
    }
    this.captions.push({ text: `[${text}${direction ? `, ${direction}` : ''}]`, expires: this.context.currentTime + duration });
    if (this.captions.length > 4) this.captions.shift();
    this.showCaptions();
  }
  private showCaptions(): void {
    this.captionElement.textContent = this.captions.map(c => c.text).join('\n');
    this.captionElement.hidden = !this.settings.captions || !this.captions.length;
  }
  private ring(position: SoundPosition, radius: number): void {
    if (!this.settings.noiseRings) return;
    const element = document.createElement('div');
    element.dataset.noiseRing = '';
    element.style.cssText =
      'position:absolute;border:2px solid #ffd670;border-radius:50%;transform:translate(-50%,-50%);box-sizing:border-box';
    this.ringElement.append(element);
    this.rings.push({ position: { ...position, y: 0 }, radius, expires: this.context.currentTime + 0.8, element });
    this.updateRings();
  }
  private updateRings(): void {
    const t = this.context.currentTime;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (t >= r.expires) {
        r.element.remove();
        this.rings.splice(i, 1);
        continue;
      }
      const p = this.host.project(r.position),
        edge = this.host.project({ x: r.position.x + r.radius, z: r.position.z - r.radius });
      const size = Math.abs(edge.x - p.x) * innerWidth * 2;
      r.element.style.left = `${p.x * innerWidth}px`;
      r.element.style.top = `${p.y * innerHeight}px`;
      r.element.style.width = `${size}px`;
      r.element.style.height = `${size * 0.5}px`;
      r.element.style.opacity = String((r.expires - t) / 0.8);
    }
  }
  private clearRings(): void {
    for (const r of this.rings) r.element.remove();
    this.rings.length = 0;
  }
  private haptic(kind: 'hit' | 'explosion' | 'crash'): void {
    if (this.settings.haptics && navigator.vibrate)
      navigator.vibrate(kind === 'explosion' ? [40, 30, 80] : kind === 'crash' ? [60, 20, 40] : 35);
  }
  private startBedsAndMusic(): void {
    if (!this.available() || this.started || this.starting || this.host.readyForBackground?.() === false) return;
    const bank = stemBank(this.level);
    if (!this.registry.buffers.has('ambience') || (bank && !this.registry.buffers.has(bank))) {
      this.starting = true;
      const generation = this.generation;
      void Promise.all(['ambience', ...(bank ? [bank] : [])].map(category => this.registry.load(category)))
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
    // A story-gated score has no stems: no layered music (the calm score starts when the story opens it, see followStoryScore).
    for (const layer of gated || !stemBank(this.level) ? [] : musicLayers) {
      const v = this.play(`music.${this.level}.${layer}`, {
        time: this.musicEpoch,
        gain: 0,
        rate: 1,
        loop: true,
      });
      if (v) this.stemVoices.set(layer, v);
    }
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
    const mission = this.world.missions?.state;
    const story = storyBeat(this.level, mission);
    const hunt = score?.pursuit,
      hunter = !!hunt && !!story.hunted;
    const sanctuary = !!hunt?.sanctuary?.(this.world);
    const band = sanctuary ? null : this.world.megaPursuit?.band();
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
        this.stinger('elite', this.level);
      }
    }
    const transition = this.music.pending ??
      this.music.transitions.at(-1) ?? { time: t, state: this.music.state, layers: this.music.layers };
    // A transient alert can cancel the first pending change before its bar.
    // Restore the committed state even when the director has no history yet.
    if (
      !this.scheduledTransition ||
      transition.state !== this.scheduledTransition.state ||
      transition.layers.join() !== this.scheduledTransition.layers.join()
    ) {
      this.scheduledTransition = transition;
      if (this.hasScore)
        void this.score.transition(transition.state, transition.time, this.musicEpoch, this.music.bar, transition.immediate);
      for (const [layer, v] of this.stemVoices) {
        const at = Math.max(t, transition.time);
        v.gain.gain.cancelScheduledValues(at);
        v.gain.gain.setValueAtTime(v.gain.gain.value, at);
        // The recording carries the theme. Add filtered recorded rhythm/dread accents only.
        v.gain.gain.linearRampToValueAtTime(
          layer !== 'base' && transition.layers.includes(layer as (typeof musicLayers)[number])
            ? audioCues[v.cue].gain * (this.music.peak ? 0.5 : 0.18)
            : 0,
          at + (hunter ? 1 : transition.immediate ? 0.8 : 2),
        );
      }
    }
  }
  private stinger(kind: string, level: string): void {
    if (this.storyGated && !this.storyScore) return;
    const t = this.context.currentTime;
    if (kind === 'twist') {
      const at = this.graph.twist(t);
      this.quietMusicUntil = at;
      this.play('stinger.twist', { time: at });
    } else if (kind === 'scare') {
      const scares = levelConfig(levelPackage(level)).audio.scareCues;
      if (!scares?.length) return;
      const at = this.graph.twist(t);
      this.quietMusicUntil = at;
      this.play(scares[Math.floor(this.world.tick / 60) % scares.length], { time: at });
    } else
      this.play(
        kind === 'extraction' ? (levelConfig(levelPackage(level)).audio.extractionStinger ?? 'stinger.complete') : `stinger.${kind}`,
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
    } else this.eventMapper.event(event);
  }
  update(): void {
    if (!this.available()) return;
    this.eventMapper.advance();
    this.startBedsAndMusic();
    this.alarm.update(this.context.currentTime);
    this.busRadio();
    if (this.storyGated) this.followStoryScore();
    const player = this.world.entities.get(1);
    if (!player) return;
    const t = this.context.currentTime;
    this.cullDistantVoices(player, t);
    this.fieldFireAudio(player, t);
    const front = this.world.missions?.state.cureFront;
    this.cureAudio(front);
    this.weatherAudio(player);
    this.minigunWhir();
    this.reloadSounds(player);
    if (this.world.tick % 6 === 0) this.spatialPoll(player);
    this.hordeAndMusic(player, t);
    this.survivorFootsteps();
    if (this.arc) this.updateArc(player.transform, t);
    this.levelBeds(player, t, front);
    this.expireCaptions(t);
    if (this.rings.length) this.updateRings();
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
    const burning = (this.world.hazards?.fieldFire?.cells ?? []).filter(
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
  private cureAudio(front: NonNullable<SimWorld['missions']>['state']['cureFront']): void {
    if (front && this.levelScore?.cureHymn) {
      this.hymn ??= new CureHymn(this.context, this.graph.buses.music);
      this.hymn.update(front.elapsed / 60);
    }
    if (front) this.loop('cure:ventilation', 'generator.idle', { position: { ...front.fronts[0], y: 2 }, gain: 0.55, lowpass: 1800 });
    else this.stopLoop('cure:ventilation');
  }
  private weatherAudio(player: EntitySnapshot): void {
    const weather = this.world.weather;
    if (weather) {
      this.graph.setWeather(weather.kind);
      if (weather.rain > 0) this.loop('weather:rain', 'weather.rain', { gain: weather.rain });
      else this.stopLoop('weather:rain');
      let nearest: { x: number; y: number; z: number } | null = null,
        distance = 15;
      if (weather.rain)
        for (const car of this.world.vehicles?.cars.values() ?? []) {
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
  // Mounted minigun: the barrel whir follows the live spin, so spin-up and spin-down are heard (0.5 s up, 1.2 s down).
  private minigunWhir(): void {
    const gun = this.world.mountedGun;
    if (gun && gun.gun.spin > 0.02) {
      const whir = this.loop('minigun:whir', 'weapon.minigun-whir', { position: gun.placement, gain: 0.3 + gun.gun.spin * 0.7 });
      if (whir) {
        whir.rate = 0.45 + gun.gun.spin * 1.35;
        whir.gain.gain.value = 0.15 + gun.gun.spin * 0.85;
      }
    } else this.stopLoop('minigun:whir');
  }
  // Reload: the player's slot starts its reload this tick -> magazine sound (rifles, SMGs and MGs use the long rifle reload).
  private reloadSounds(player: EntitySnapshot): void {
    for (const side of player.weapons ? [player.weapons.LEFT, player.weapons.RIGHT] : [])
      for (const slot of side.rack) {
        const was = this.reloading.get(slot) ?? 0;
        if (slot.reloadUntil && !was) {
          const ownCue = `weapon.reload.${slot.id.replace(/^weapon\./, '')}`;
          this.play(
            audioCues[ownCue] ? ownCue : /rifle|machine-gun|army-mg|smg/.test(slot.id) ? 'weapon.reload-rifle' : 'weapon.reload',
            { position: player.transform, gain: 0.8 },
            1,
          );
        }
        this.reloading.set(slot, slot.reloadUntil);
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
    for (const p of this.world.combat?.projectiles ?? [])
      if (p.attack.def.id === 'weapon.rocket-launcher')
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
      if (key.startsWith('rocket:') && !this.world.combat?.projectiles.some(p => key === `rocket:${p.attack.id}`)) this.stopLoop(key);
  }
  /** Horde clusters, nearby individual vocals and the music intensity (every twelfth tick). */
  private hordeAndMusic(player: EntitySnapshot, t: number): void {
    let alerted = 0,
      danger = t < this.eventMapper.attackMusicUntil;
    if (this.world.tick % 12 === 0) {
      this.points.length = 0;
      let index = 0;
      for (const e of this.world.entities.iterate())
        if (e.infected && !isMega(e) && e.health.current > 0) {
          let p = this.pointPool[index];
          if (!p) {
            p = { id: 0, x: 0, z: 0 };
            this.pointPool[index] = p;
          }
          index++;
          p.id = e.id;
          p.x = e.transform.x;
          p.z = e.transform.z;
          this.points.push(p);
          if (
            isMusicThreat(
              e,
              player.transform,
              p => !this.host.offscreen(p),
              (a, b) => this.world.infected?.humanPerception?.lineOfSight(a, b) ?? this.world.combat?.query.visible(a, b) ?? true,
            )
          ) {
            danger = true;
            alerted++;
          }
        }
      this.horde.update(this.points, player.transform);
      let audibleCount = 0;
      for (const c of this.horde.clusters) audibleCount += c.count;
      for (const c of this.horde.clusters)
        this.loop(
          `horde:${c.id}`,
          `horde.loop.${surfaceAt(this.graph.map, c)}`,
          { position: c, gain: this.horde.gain(audibleCount) },
          c.id + 100000,
        );
      for (const key of this.loops.keys())
        if (key.startsWith('horde:') && !this.horde.clusters.some(c => key === `horde:${c.id}`)) this.stopLoop(key);
      for (const [id, v] of this.individualVocals)
        if (v.stopped || !this.horde.nearby.some(p => p.id === id)) {
          v.stop();
          this.individualVocals.delete(id);
        }
      for (const p of this.horde.nearby) {
        const archetype = this.world.entities.get(p.id)?.archetype;
        if (!this.individualVocals.has(p.id, archetype) && this.individualVocals.size < 4) {
          const animal = animalVoice(archetype);
          const v = this.play(animal ? `animal.${animal}.idle` : 'infected.vocal', { position: p }, p.id);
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
        if (d < 1) prev.distance += d;
        if (prev.distance >= 0.85) {
          prev.distance %= 0.85;
          this.event({ type: 'footstep', tick: this.world.tick, sourceId: e.id, position: p, actor: 'survivor' });
        }
      }
  }
  /** Shelter radio, calm bed, the road siren and the ambience one-shots. */
  private levelBeds(player: EntitySnapshot, t: number, front: NonNullable<SimWorld['missions']>['state']['cureFront']): void {
    const underground = presentationOf(this.world).audio?.underground?.(this.world);
    if (underground?.shelterRadio && this.world.tick - this.shelterRadioAt >= 600) {
      this.shelterRadioAt = this.world.tick;
      this.play('dialogue.radio', { position: { x: -4, z: 2 }, gain: 0.15, lowpass: 1800 });
    }
    const calmBed = presentationOf(this.world).audio?.calmBed?.(this.world);
    if (calmBed) this.loop('calm-bed', calmBed.cue, { position: player.transform, gain: calmBed.gain });
    else this.stopLoop('calm-bed');
    // A distant, intermittent warning on a stretch of road (audio.sirenRoad). Leave its quiet gap
    // (an underpass) silent; this uses the recorded one-shot, never a bed loop.
    const x = player.transform.x,
      siren = this.audio.sirenRoad;
    if (
      siren &&
      !front &&
      x >= siren.fromX &&
      x <= siren.toX &&
      (x < siren.quiet[0] || x > siren.quiet[1]) &&
      this.world.tick - this.sirenAt >= siren.everyTicks &&
      this.play('ambient.siren', { position: { x: x + 28, z: player.transform.z - 18 }, gain: 0.55, lowpass: 1200 })
    )
      this.sirenAt = this.world.tick;
    const ambient = underground || (this.arc && this.arc.phase !== 'calm') ? null : this.ambience.update(t);
    if (ambient)
      this.play(ambient.cue, {
        position: { x: player.transform.x + ambient.x, z: player.transform.z + ambient.z },
        gain: this.audio.quietDb !== undefined ? dbGain(this.audio.quietDb) : 1,
      });
  }
  private expireCaptions(t: number): void {
    let changed = false;
    for (let i = this.captions.length - 1; i >= 0; i--)
      if (this.captions[i].expires <= t) {
        this.captions.splice(i, 1);
        changed = true;
      }
    if (changed) this.showCaptions();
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
        story: storyBeat(this.level, this.world.missions?.state),
        state: this.music.state,
        streamed: this.score.snapshot(),
        radio: { level: this.radio.level, playing: this.radio.playing },
        paused: this.context.state !== 'running',
        position: this.started ? Math.max(0, this.context.currentTime - this.musicEpoch) : 0,
        layers: this.music.layers,
        score: this.music.score,
        transitions: this.music.transitions,
      },
      buses: Object.fromEntries(Object.entries(this.graph.buses).map(([k, v]) => [k, v.gain.value])),
      errors: [...this.registry.errors, ...this.score.errors],
      cues: [...this.log],
      clusters: this.horde.clusters.map(c => ({ ...c })),
      captions: this.captions.map(c => c.text),
    };
  }
  reset(): void {
    this.fieldFireIds.clear();
    this.fieldFireWhooshAt = 0;
    this.generation++;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.alarm.stop();
    this.graph.reset();
    this.hymn?.dispose();
    this.hymn = null;
    this.score.reset();
    this.radio.reset();
    this.loops.clear();
    this.stemVoices.clear();
    this.individualVocals.clear();
    this.shelterRadioAt = -600;
    this.sirenAt = -2700;
    this.footsteps.clear();
    this.log.length = 0;
    this.captions.length = 0;
    this.clearRings();
    this.captionElement.hidden = true;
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
    this.captionElement.remove();
    this.captionStyle.remove();
    this.ringElement.remove();
    this.controls.remove();
    this.pauseElement.remove();
  }
}
