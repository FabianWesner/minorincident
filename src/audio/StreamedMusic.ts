import { assetUrl } from '../assets/assetUrl';
import type { MusicState } from './MusicDirector';

const PEAK_GAIN = 0.78;
interface Deck {
  media: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  retire: number;
  file: string;
}
/** Level-specific recordings replace a state's shared score (`score-<file>`). PO 11-10: the shared rock `score-combat` plays only in L1
 * (L2-L9 keep their tension recording through combat, see playedState); aftermath stays shared; each level L1-L9 has its own calm and tension recording. L1 calm is the coffee-shop jazz. */
export const levelStreams: Record<string, Partial<Record<MusicState, string>>> = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => `L${i + 1}`).map(level => [level, { calm: `calm-${level}`, tension: `tension-${level}` }]),
);
/** L10 uses the licensed Zombie Hoodoo recording (already imported for L5 tension) as its sparse ambient bed. */
levelStreams.L10 = { calm: 'calm-L10', tension: 'tension-L10', combat: 'combat-L10' };
/** The shared rock recording plays through combat only where a level names it (L1). */
levelStreams.L1 = { ...levelStreams.L1, combat: 'combat' };
/** Recordings a level's finale plays instead (L10: the L7 tension recording through combat and aftermath). */
const finaleStreams: Record<string, Partial<Record<MusicState, string>>> = { L10: { combat: 'tension-L7', aftermath: 'tension-L7' } };
/** Levels with their own streamed score (L1-L9 and the L10 finale). Single source for AudioService's level gate. */
export const scoredLevels: ReadonlySet<string> = new Set(Object.keys(levelStreams));
/** Score file stem (without `score-` and extension) a level plays in a state. */
export const scoreFile = (level: string, state: MusicState, finale = false): string =>
  (finale ? finaleStreams[level]?.[state] : undefined) ?? levelStreams[level]?.[state] ?? state;
/** Long recordings stay in the browser's streaming media cache, never decodeAudioData at boot.
 * All decks feed the existing music bus, so twist silence, ducking, mono and limiting still apply.
 * Keep the outgoing recording audible until its replacement actually starts, then fade on a bar.
 */
export class StreamedMusic {
  private readonly decks = new Map<MusicState, Deck>();
  private generation = 0;
  private suspended = false;
  private requested: MusicState | null = null;
  private target: { state: MusicState; requested: number; epoch: number; bar: number; immediate: boolean } | null = null;
  state: MusicState | null = null;
  /** Dense fight: the combat recording plays louder (PEAK_GAIN) until the director releases the peak. */
  peak = false;
  /** Mission level; set before the first transition of a world. */
  level = '';
  private finale = false;
  setFinale(value: boolean): boolean {
    if (value === this.finale) return false;
    this.finale = value;
    this.requested = null;
    return true;
  }
  readonly errors: string[] = [];
  readonly transitions: { state: MusicState; requested: number; time: number }[] = [];
  constructor(
    private readonly context: AudioContext,
    private readonly bus: AudioNode,
  ) {}
  private deck(state: MusicState): Deck {
    const file = scoreFile(this.level, state, this.finale);
    const format = (media: HTMLAudioElement) => (media.canPlayType('audio/webm; codecs="opus"') ? 'webm' : 'm4a');
    let deck = this.decks.get(state);
    // One deck per state: a level switch (only after reset, all decks paused) repoints its source.
    if (deck && deck.file !== file) {
      deck.media.src = assetUrl(`/assets/audio/score-${file}.${format(deck.media)}`);
      deck.file = file;
    }
    if (deck) return deck;
    const media = new Audio(),
      src = `/assets/audio/score-${file}`;
    if (import.meta.env.DEV) media.onerror = () => console.error(`Missing score recording: ${src}.* (level ${this.level}, ${state})`);
    // Decks are created lazily on their first state request. Keep that stream
    // buffering across an immediate pause; preload=none aborts its first
    // request in Chromium when the mission intro or pause menu opens.
    media.preload = 'auto';
    media.loop = true;
    media.src = assetUrl(`${src}.${format(media)}`);
    const source = this.context.createMediaElementSource(media),
      gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.bus);
    deck = { media, source, gain, retire: Infinity, file };
    this.decks.set(state, deck);
    return deck;
  }
  /** PO 2026-11-10: "rock music when Zombies are fighting … only in L1; on all other levels we just keep the regular music playing."
   * L2-L9 stay on their tension recording through combat (no switch); L10 keeps its own combat recording. */
  private playedState(state: MusicState): MusicState {
    return state === 'combat' && !levelStreams[this.level]?.combat ? 'tension' : state;
  }
  prepareDanger(): void {
    this.deck(this.playedState('combat'));
  }
  async transition(stateIn: MusicState, requested: number, epoch: number, bar: number, immediate = false): Promise<void> {
    const state = this.playedState(stateIn);
    this.target = { state, requested, epoch, bar, immediate };
    if (state === this.requested || this.suspended) return;
    this.requested = state;
    const generation = ++this.generation,
      incoming = this.deck(state);
    incoming.retire = Infinity;
    try {
      await incoming.media.play();
    } catch {
      if (generation === this.generation) {
        this.requested = null;
        this.errors.push(`Music playback failed: ${state}`);
      }
      return;
    }
    if (generation !== this.generation || this.suspended) {
      if (this.requested !== state) incoming.media.pause();
      return;
    }
    const now = this.context.currentTime;
    const fade = immediate ? 0.8 : 2;
    const at = immediate ? now : epoch + Math.ceil((Math.max(now, requested) - epoch) / bar) * bar;
    for (const [key, deck] of this.decks) {
      const gain = deck.gain.gain;
      gain.cancelAndHoldAtTime(now);
      gain.setValueAtTime(gain.value, at);
      // Source normalized to -18 LUFS. Master is +6 dB; this trim preserves headroom.
      gain.linearRampToValueAtTime(key === state ? this.deckGain(state, immediate) : 0, at + fade);
      deck.retire = key === state ? Infinity : at + fade;
    }
    this.state = state;
    this.transitions.push({ state, requested, time: at });
  }
  private deckGain(state: MusicState, immediate: boolean): number {
    return state === 'combat' && this.peak ? PEAK_GAIN : immediate && state === 'combat' ? 0.6 : 0.5;
  }
  /** Escalate or release the dense-fight boost on the playing combat recording. */
  setPeak(peak: boolean): void {
    if (peak === this.peak) return;
    this.peak = peak;
    const deck = this.state === 'combat' ? this.decks.get('combat') : undefined;
    if (!deck || this.suspended) return;
    const now = this.context.currentTime;
    deck.gain.gain.cancelAndHoldAtTime(now);
    deck.gain.gain.linearRampToValueAtTime(this.deckGain('combat', true), now + 1.2);
  }
  update(): void {
    for (const deck of this.decks.values())
      if (deck.retire <= this.context.currentTime) {
        deck.media.pause();
        deck.retire = Infinity;
      }
  }
  get voices(): number {
    return [...this.decks.values()].filter(deck => !deck.media.paused).length;
  }
  pause(): void {
    this.suspended = true;
    ++this.generation;
    this.requested = null;
    for (const deck of this.decks.values()) deck.media.pause();
  }
  async resume(): Promise<void> {
    this.suspended = false;
    // Restore both sides of a frozen crossfade, preserving their playback positions.
    const generation = this.generation;
    for (const [state, deck] of this.decks)
      if (state === this.state || deck.retire < Infinity) {
        try {
          await deck.media.play();
        } catch {
          /* A later gesture retries playback. */
        }
        if (generation !== this.generation || this.suspended) deck.media.pause();
      }
    if (generation !== this.generation || this.suspended) return;
    this.requested = this.state;
    // A blur can interrupt the first play() before it has become the active state.
    // Keep the last musical request so returning focus can retry that incoming deck.
    const target = this.target;
    if (target && target.state !== this.state)
      await this.transition(target.state, target.requested, target.epoch, target.bar, target.immediate);
  }
  snapshot() {
    return {
      state: this.state,
      peak: this.peak,
      transitions: [...this.transitions],
      decks: [...this.decks].map(([state, d]) => ({
        state,
        file: d.file,
        paused: d.media.paused,
        position: d.media.currentTime,
        gain: d.gain.gain.value,
      })),
    };
  }
  reset(): void {
    ++this.generation;
    // Keep at most four cached decks across world loads. Removing src aborts an
    // in-flight range request and discards a usable recording on every reload.
    for (const deck of this.decks.values()) {
      deck.media.pause();
      deck.media.currentTime = 0;
      deck.retire = Infinity;
      deck.gain.gain.cancelScheduledValues(0);
      deck.gain.gain.value = 0;
    }
    this.finale = false;
    this.state = null;
    this.peak = false;
    this.requested = null;
    this.target = null;
    this.errors.length = 0;
    this.transitions.length = 0;
  }
  dispose(): void {
    this.reset();
    for (const deck of this.decks.values()) {
      deck.source.disconnect();
      deck.gain.disconnect();
    }
    this.decks.clear();
  }
}
