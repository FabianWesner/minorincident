import { audioCues } from '../data/audioCues';
import type { LineVoice, SpokenLine } from '../ui/readableLines';
import type { AudioGraph, GraphVoice, PlayOptions } from './AudioGraph';
import { lineVoiceCue } from './levelAudio';

export interface StoryVoiceHost {
  readonly world: { readonly tick: number };
  readonly context: Pick<BaseAudioContext, 'currentTime'>;
  readonly graph: Pick<AudioGraph, 'duck' | 'endRadio'>;
  available(): boolean;
  loaded(category: string): boolean;
  play(id: string, options: PlayOptions): GraphVoice | null;
}

/** A line whose recording cannot start within this time of its subtitle stays silent: a voice never trails its text. */
const startWithinTicks = 60;
/** The game stands still (menu, dialog) when no tick ran for this long; a loading hitch is shorter. */
const pausedAfterMs = 350;
/** How long a broken-off line may wait for the sound to come back once the game runs again. */
const giveUpTicks = 60;
/** After an interruption the voice picks up slightly before the point where it broke off. */
const rewindS = 0.25;
const cutFadeS = 0.12;

/**
 * Speaks the story lines that have a recording (`LevelAudio.lineVoices`), driven by the subtitle on screen: a voice starts
 * with its text, ends with it, and the text stays for as long as the voice needs. The score ducks as for any dialogue.
 */
export class StoryVoices implements LineVoice {
  private key = '';
  private cue = '';
  private state: 'none' | 'waiting' | 'speaking' | 'held' = 'none';
  private voice: GraphVoice | null = null;
  private firstTick = 0;
  /** Seconds of the recording heard when the current voice started, and the audio time of that start. */
  private offset = 0;
  private startedAt = 0;
  private heldTick = 0;
  private lastTick = -1;
  private lastTickMs = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  constructor(private readonly host: StoryVoiceHost, private readonly nowMs: () => number = () => performance.now()) {}

  has(lineId: string): boolean {
    const cue = audioCues[lineVoiceCue(lineId)];
    return !!cue && this.host.loaded(cue.category);
  }
  /** A recorded line is being spoken (or waits for the game to go on). */
  get speaking(): boolean {
    return this.state === 'speaking' || this.state === 'held';
  }
  speak(line: SpokenLine<string> | undefined): number {
    const key = line ? `${line.id}|${line.at}` : '',
      tick = this.host.world.tick;
    if (key !== this.key) {
      this.stop();
      this.key = key;
      this.firstTick = tick;
      this.offset = 0;
      if (line && this.has(line.id)) {
        this.cue = lineVoiceCue(line.id);
        this.state = 'waiting';
      }
    }
    if (tick !== this.lastTick) {
      this.lastTick = tick;
      this.lastTickMs = this.nowMs();
      if (this.state === 'held') this.start();
      // The game runs again but the sound does not (muted meanwhile): the text must not wait for it.
      if (this.state === 'held' && tick - this.heldTick > giveUpTicks) this.finish();
    }
    if (this.state === 'waiting') {
      this.start();
      if (this.state === 'waiting' && tick - this.firstTick > startWithinTicks) this.state = 'none';
    }
    if (this.state === 'held') return tick + giveUpTicks;
    if (this.state !== 'speaking') return 0;
    const duration = audioCues[this.cue].duration,
      heard = this.heard();
    if (this.voice!.stopped) {
      if (heard >= duration - rewindS) {
        this.finish();
        return 0;
      }
      // The window lost focus: every one-shot was stopped. The line goes on where it broke off.
      this.offset = Math.max(0, heard - rewindS);
      this.hold();
      this.start();
    }
    return tick + Math.ceil((duration - Math.min(heard, duration)) * 60) + 10;
  }
  /** Level change, lost line or teardown. */
  stop(): void {
    if (this.voice && !this.voice.stopped) {
      this.voice.stop();
      this.host.graph.endRadio();
    }
    this.finish();
  }
  private heard(): number {
    return this.offset + Math.max(0, this.host.context.currentTime - this.startedAt);
  }
  private start(): void {
    if (!this.host.available()) return;
    const voice = this.host.play(this.cue, { from: this.offset, fadeOut: cutFadeS });
    if (!voice) return;
    this.voice = voice;
    this.state = 'speaking';
    this.startedAt = this.host.context.currentTime;
    this.host.graph.duck('radio', this.startedAt, audioCues[this.cue].duration - this.offset);
    this.timer ??= setInterval(this.watch, 100);
  }
  /** No frame reports a pause, so the voice watches the clock itself: ticks stopped = the game is paused. */
  private readonly watch = (): void => {
    if (this.state !== 'speaking' || !this.voice || this.voice.stopped || this.nowMs() - this.lastTickMs < pausedAfterMs) return;
    this.offset = Math.max(0, this.heard() - rewindS);
    this.voice.stop();
    this.host.graph.endRadio();
    this.hold();
  };
  private hold(): void {
    this.state = 'held';
    this.heldTick = this.host.world.tick;
  }
  private finish(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.voice = null;
    this.state = 'none';
  }
}
