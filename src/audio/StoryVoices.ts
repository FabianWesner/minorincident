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
  /** The line's place is behind the courier (`LevelAudio.leftScene`). */
  left(lineId: string): boolean;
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
/** A voice left behind fades instead of breaking off. */
const leaveFadeS = 0.5;

/**
 * Speaks the story lines that have a recording (`LevelAudio.lineVoices`), driven by the subtitle on screen: a voice starts
 * with its text, ends with it, and the text stays for as long as the voice needs. The score ducks as for any dialogue.
 */
export class StoryVoices implements LineVoice {
  private key = '';
  private cue = '';
  private lineId = '';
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
  constructor(
    private readonly host: StoryVoiceHost,
    private readonly nowMs: () => number = () => performance.now(),
  ) {}

  has(lineId: string): boolean {
    const cue = audioCues[lineVoiceCue(lineId)];
    return !!cue && this.host.loaded(cue.category);
  }
  left(lineId: string): boolean {
    return this.host.left(lineId);
  }
  /** A story line is on screen, spoken or not. */
  get showing(): boolean {
    return this.key !== '';
  }
  speak(line: SpokenLine<string> | undefined): number {
    const key = line ? `${line.id}|${line.at}` : '',
      tick = this.host.world.tick;
    if (this.state !== 'none' && this.host.left(this.lineId)) this.leave();
    if (key !== this.key) {
      this.stop();
      this.key = key;
      this.firstTick = tick;
      this.offset = 0;
      if (line && this.has(line.id) && !this.host.left(line.id)) {
        this.lineId = line.id;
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
    if (this.voice!.stopped) {
      this.breakOff();
      if ((this.state as string) !== 'held') return 0;
      this.start();
      if ((this.state as string) === 'held') return tick + giveUpTicks;
    }
    const duration = audioCues[this.cue].duration;
    return tick + Math.ceil((duration - Math.min(this.heard(), duration)) * 60) + 10;
  }
  /**
   * The sound stops here (lost window, pause): what was heard is settled now, because the audio clock may run on before the
   * game does. The line goes on from there.
   */
  breakOff(): void {
    if (this.state !== 'speaking') return;
    const heard = this.heard(),
      ended = heard >= audioCues[this.cue].duration - rewindS;
    if (!this.voice!.stopped) this.voice!.stop();
    if (ended) return this.finish();
    this.host.graph.endRadio();
    this.offset = Math.max(0, heard - rewindS);
    this.state = 'held';
    this.heldTick = this.host.world.tick;
  }
  private leave(): void {
    if (this.voice && !this.voice.stopped) {
      this.voice.fadeOut = leaveFadeS;
      this.voice.stop();
      this.host.graph.endRadio(this.host.context.currentTime + leaveFadeS);
    }
    this.finish();
  }
  /** Level change, lost line or teardown. */
  stop(): void {
    if (this.voice && !this.voice.stopped) {
      this.voice.stop();
      this.host.graph.endRadio();
    }
    this.finish();
    this.key = '';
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
    if (this.state === 'speaking' && (this.voice!.stopped || this.nowMs() - this.lastTickMs >= pausedAfterMs)) this.breakOff();
  };
  private finish(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.voice = null;
    this.state = 'none';
  }
}
