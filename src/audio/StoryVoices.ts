import { audioCues } from '../data/audioCues';
import type { SoundPosition } from '../data/audioEvents';
import type { LineVoice, ReadableLines, SpokenLine, VoicedLine } from '../ui/readableLines';
import type { AudioGraph, GraphVoice, PlayOptions } from './AudioGraph';
import { lineVoiceCue } from './levelAudio';

export interface StoryVoiceHost {
  readonly world: { readonly tick: number };
  /** The clock the story runs by, if it is not the tick: a film goes on while the simulation stands still. */
  clock?(): number;
  readonly context: Pick<BaseAudioContext, 'currentTime'>;
  readonly graph: Pick<AudioGraph, 'duck' | 'endRadio'>;
  available(): boolean;
  loaded(category: string): boolean;
  play(id: string, options: PlayOptions): GraphVoice | null;
  /** The line's place is behind the courier (`LevelAudio.leftScene`). */
  left(lineId: string): boolean;
  /** See `LevelAudio.lines`. */
  lineOf?(text: string): string | undefined;
  /** See `LevelAudio.recording`. */
  recording?(lineId: string, speaker?: number): string | undefined;
  /** Audio time at which a line had been heard to its end; several voices may share it. */
  readonly heardAt?: Map<string, number>;
  /** Nobody else is speaking a story line: two are never heard at once. */
  free?(): boolean;
  /** The game has cut these words short: the player pressed on. */
  cut?(text: string): boolean;
  /** See `LineVoice.forget`. */
  forgotten?(): void;
  /** After every change of what is heard: the mouths. */
  moved?(): void;
  /** Where the voice of this figure comes from now. */
  place?(speaker: number): SoundPosition | undefined;
  /** How loud the recording is at this second, 0 to 1. */
  loudness?(cue: string, second: number): number;
}

/** A line whose recording cannot start within this time of its subtitle stays silent: a voice never trails its text. */
const startWithinTicks = 60;
/** So long it waits for somebody else to finish. */
const waitsForOtherTicks = 240;
/** The game stands still (menu, dialog) when no tick ran for this long; a loading hitch is shorter. */
const pausedAfterMs = 350;
/** How long a broken-off line may wait for the sound to come back once the game runs again. */
const giveUpTicks = 60;
/** After an interruption the voice picks up slightly before the point where it broke off. */
const rewindS = 0.25;
const cutFadeS = 0.12;
/** The same words are heard once in this time, however often the story puts them up. */
const repeatAfterS = 10;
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
  private line?: VoicedLine;
  /** The recording of the line on screen has begun. */
  private sounded = false;
  private readonly heardAt: Map<string, number>;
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
  ) {
    this.heardAt = host.heardAt ?? new Map();
  }

  has(lineId: string): boolean {
    return !!this.cueOf(lineId);
  }
  private cueOf(lineId: string, speaker?: number): string | undefined {
    const { host } = this,
      id = host.recording ? host.recording(lineId, speaker) : lineId,
      cue = id === undefined ? undefined : audioCues[lineVoiceCue(id)];
    return cue && host.loaded(cue.category) ? cue.id : undefined;
  }
  lineOf(text: string): string | undefined {
    return this.host.lineOf?.(text);
  }
  forget(): void {
    this.stop();
    this.heardAt.clear();
    this.host.forgotten?.();
  }
  hush(text: string): void {
    if (!this.line || this.line.text !== text) return;
    this.heardAt.set(this.line.id, this.host.context.currentTime);
    const { key } = this;
    this.stop();
    this.key = key;
  }
  get speaking(): boolean {
    return this.state === 'speaking' || this.state === 'held';
  }
  /** Bubbles said before a retry stay silent if they are still up. */
  private since = -Infinity;
  retried(): void {
    this.stop();
    this.since = this.host.world.tick;
  }
  /** Whose mouth moves, and how far the recording opens it (0 to 1); a radio has none. */
  get mouth(): { speaker: number; open: number } | undefined {
    const speaker = this.line?.speaker;
    if (speaker === undefined || !this.sounded) return undefined;
    // His text may stay a little longer than his voice: the mouth is shut then.
    return { speaker, open: this.state === 'speaking' && !this.voice!.stopped ? (this.host.loudness?.(this.cue, this.heard()) ?? 0) : 0 };
  }
  left(lineId: string): boolean {
    return this.host.left(lineId);
  }
  /** A story line is on screen, spoken or not. */
  get showing(): boolean {
    return this.key !== '';
  }
  speak(line: VoicedLine | undefined): number {
    const until = this.follow(line);
    this.host.moved?.();
    return until;
  }
  bubble(lines: ReadableLines, say: SpokenLine | undefined, drawn: boolean, filmed: boolean): void {
    if (!say || filmed || (say.at < this.since && this.host.world.tick >= this.since)) this.speak(undefined);
    else lines.hold(this.speak(drawn ? { ...say, id: this.lineOf(say.text) ?? '', speaker: say.id > 1 ? say.id : undefined } : undefined));
  }
  private follow(line: VoicedLine | undefined): number {
    if (line && this.host.cut?.(line.text)) this.hush(line.text);
    const key = line ? `${line.id}|${line.at}` : '',
      now = this.host.world.tick,
      tick = this.host.clock?.() ?? now;
    if (this.state !== 'none' && this.host.left(this.lineId)) this.leave();
    // The film and the mission may both put up one line, each at its own time: the voice goes on.
    if (key !== this.key && line && this.state !== 'none' && line.id === this.lineId) this.key = key;
    this.line = line;
    if (key !== this.key) {
      this.stop();
      this.key = key;
      this.firstTick = tick;
      this.offset = 0;
      this.sounded = false;
      const cue = line && this.cueOf(line.id, line.speaker);
      if (cue && !this.host.left(line.id) && !(this.host.context.currentTime - this.heardAt.get(line.id)! < repeatAfterS)) {
        this.lineId = line.id;
        this.cue = cue;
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
      if (this.state === 'waiting' && tick - this.firstTick > (this.host.free?.() === false ? waitsForOtherTicks : startWithinTicks)) this.state = 'none';
    }
    if (this.state === 'held') return now + giveUpTicks;
    if (this.state !== 'speaking') return 0;
    if (this.voice!.stopped) {
      this.breakOff();
      if ((this.state as string) !== 'held') return 0;
      this.start();
      if ((this.state as string) === 'held') return now + giveUpTicks;
    }
    this.stand();
    const duration = audioCues[this.cue].duration;
    return now + Math.ceil((duration - Math.min(this.heard(), duration)) * 60) + 10;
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
    if (ended) {
      this.heardAt.set(this.lineId, this.host.context.currentTime);
      return this.finish();
    }
    this.host.graph.endRadio();
    this.offset = Math.max(0, heard - rewindS);
    this.state = 'held';
    this.heldTick = this.host.clock?.() ?? this.host.world.tick;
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
    if (!this.host.available() || this.host.free?.() === false) return;
    const position = this.placed(),
      voice = this.host.play(this.cue, { from: this.offset, fadeOut: cutFadeS, ...(position ? { position } : {}) });
    if (!voice) return;
    this.voice = voice;
    this.state = 'speaking';
    this.sounded = true;
    this.startedAt = this.host.context.currentTime;
    this.host.graph.duck('radio', this.startedAt, audioCues[this.cue].duration - this.offset);
    this.timer ??= setInterval(this.watch, 100);
  }
  private placed(): SoundPosition | undefined {
    const { line } = this;
    return line?.speaker === undefined || line.film ? undefined : this.host.place?.(line.speaker);
  }
  /** The voice goes with him who speaks. */
  private stand(): void {
    const at = this.voice?.position && this.placed();
    if (at) Object.assign(this.voice!.position!, at);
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
    this.host.moved?.();
  }
}
