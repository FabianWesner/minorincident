import type { AudioCue } from '../data/audioCues';
import type { BaseAlarmTuning } from '../presentation/levelPresentation';
import type { AudioViewConfig } from '../presentation/levelViewConfig';
import type { GameEvent } from '../sim/world/types';
import type { AudioGraph, GraphVoice } from './AudioGraph';
import { klaxon } from './synthesis';

/**
 * A military base alarm (PO 2026-10-12, tuning from the level's `audio.baseAlarm`): starts on the first turn ("contact"), loops over the battle for `holdS` seconds, then fades
 * out under the fight music. Three positional loudspeaker voices plus one quiet non-positional bed, all through the normal graph (bus mix,
 * voice limiter, occlusion). A synthesised cue: it has no sprite entry, its buffer is built once from `klaxon`.
 */
export class BaseAlarm {
  readonly log: { cue: string; time: number; positional: boolean }[] = [];
  private voices: { voice: GraphVoice; base: number }[] = [];
  private startedAt = -1;
  private buffer: AudioBuffer | null = null;
  private cue: AudioCue | null = null;
  /** The tuning of the running alarm. */
  private tuning: BaseAlarmTuning | null = null;
  constructor(
    private readonly graph: AudioGraph,
    private readonly caption: (text: string) => void = () => {},
    /** The loaded level's alarm tuning; undefined = the level has no base alarm. */
    private readonly tuningOf: () => BaseAlarmTuning | undefined = () => undefined,
    /** Cue identity and caption (a level may run a second alarm, e.g. a slow air-raid siren, next to the base klaxon). */
    private readonly identity: { id: string; caption: string } = { id: 'base.klaxon', caption: 'Base alarm sounding' },
  ) {}
  private cueFor(a: BaseAlarmTuning): AudioCue {
    return (this.cue ??= {
      id: this.identity.id,
      category: 'synth',
      offset: 0,
      duration: a.periodS,
      bus: 'telegraph',
      // Above every authored combat, telegraph and Mega cue (max 150): the mission alarm/siren must not be stolen by the voice limiter mid-wail.
      priority: 160,
      gain: 0.3,
      antiSpam: 0,
      rateSpread: 0,
      loop: true,
      caption: this.identity.caption,
      frequency: a.lowHz,
      shape: 'tone',
      initial: false,
    });
  }
  get active(): boolean {
    return this.voices.length > 0;
  }
  /** The contact event starts it; returns true when the event was the alarm trigger. */
  onEvent(event: GameEvent, time: number): boolean {
    const tuning = this.tuningOf();
    if (!tuning || event.type !== tuning.trigger) return false;
    this.start(time);
    return true;
  }
  start(time: number): void {
    this.stop();
    const a = this.tuningOf();
    if (!a) return;
    const ctx = this.graph.context,
      cue = this.cueFor(a);
    this.tuning = a;
    this.buffer ??= (() => {
      const data = klaxon(ctx.sampleRate, a.periodS, a.lowHz, a.highHz),
        buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      return buffer;
    })();
    this.startedAt = time;
    for (const [i, [x, z]] of a.speakers.entries()) {
      // A slightly different rate per speaker, so the loudspeakers beat against each other like real ones.
      const voice = this.graph.play(cue, this.buffer, {
        position: { x, y: 6, z },
        gain: a.speakerGain,
        rate: 1 + i * 0.004,
        loop: true,
        time,
      });
      if (voice) {
        this.voices.push({ voice, base: voice.baseGain });
        this.log.push({ cue: cue.id, time, positional: true });
      }
    }
    const bed = this.graph.play(cue, this.buffer, { gain: a.bedGain, loop: true, lowpass: 1500, time });
    if (bed) {
      this.voices.push({ voice: bed, base: bed.baseGain });
      this.log.push({ cue: cue.id, time, positional: false });
    }
    if (this.voices.length) this.caption(cue.caption!);
  }
  /** Full level until `holdS`, then a linear fade to silence over `fadeS`, then the voices are released. */
  level(time: number): number {
    const a = this.tuning;
    if (this.startedAt < 0 || !a) return 0;
    const t = time - this.startedAt;
    return t < a.holdS ? 1 : Math.max(0, 1 - (t - a.holdS) / a.fadeS);
  }
  update(time: number): void {
    if (!this.voices.length) return;
    const f = this.level(time);
    if (f <= 0) {
      this.stop();
      return;
    }
    for (const { voice, base } of this.voices) {
      voice.baseGain = base * f;
      if (voice.position) this.graph.updateEmitter(voice, time);
      else voice.gain.gain.setValueAtTime(voice.baseGain, time);
    }
  }
  stop(): void {
    for (const { voice } of this.voices) voice.stop();
    this.voices = [];
    this.startedAt = -1;
  }
}

/**
 * A level's loudspeaker alarms: the base klaxon at the first turn and, when the level has one, a later siren with its own trigger and
 * sweep (PO 2026-12-17: a slow air-raid wail that starts only when the courier sounds it). Each starts on its own event.
 */
export class LevelAlarms {
  readonly alarm: BaseAlarm;
  readonly siren: BaseAlarm;
  constructor(graph: AudioGraph, caption: (text: string) => void, audio: () => AudioViewConfig) {
    this.alarm = new BaseAlarm(graph, caption, () => audio().baseAlarm);
    this.siren = new BaseAlarm(graph, caption, () => audio().siren, { id: 'base.siren', caption: 'Siren wailing' });
  }
  onEvent(event: GameEvent, time: number): boolean {
    return this.alarm.onEvent(event, time) || this.siren.onEvent(event, time);
  }
  update(time: number): void {
    this.alarm.update(time);
    this.siren.update(time);
  }
  stop(): void {
    this.alarm.stop();
    this.siren.stop();
  }
}
