import { assetUrl } from '../render/assets/assetUrl';
import type { MusicState } from './MusicDirector';
import { levelMusic } from './levelAudio';

const BASE_GAIN = 0.5;
/** Dense fight: the playing recording is raised slightly (non-combat recordings; combat recordings keep their higher trim). */
const PEAK_GAIN = 0.62;
const COMBAT_IMMEDIATE_GAIN = 0.6;
const COMBAT_PEAK_GAIN = 0.78;
interface Deck {
  media: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  retire: number;
  file: string;
  /** Non-peak target of the latest transition; used when the dense-fight peak releases. */
  baseGain: number;
  /** Scheduled gain-ramp window (both -Infinity when settled). */
  rampStart: number;
  rampEnd: number;
}
/** Score file stem (without `score-` and extension) a level plays in a state: the level's recording (`LevelMusic.streams`,
 * its finale recordings while the finale plays), else the shared recording of that state. */
const scoreFile = (level: string, state: MusicState, finale: boolean): string => {
  const music = levelMusic(level);
  return (finale ? music?.finaleStreams?.[state] : undefined) ?? music?.streams[state] ?? state;
};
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
    deck = { media, source, gain, retire: Infinity, file, baseGain: 0, rampStart: -Infinity, rampEnd: -Infinity };
    this.decks.set(state, deck);
    return deck;
  }
  /** PO 2026-11-10: "rock music when Zombies are fighting … only in some levels; on all other levels we just keep the regular music playing."
   * Levels without a combat recording stay on their tension recording through combat (no switch). */
  private playedState(state: MusicState): MusicState {
    return state === 'combat' && !levelMusic(this.level)?.streams.combat ? 'tension' : state;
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
    // L6: retreating mid-fade can bring back the outgoing track. Waiting for the
    // next bar would hold both gains above zero until then. Reverse in place.
    const reversing = incoming.rampStart <= now && now < incoming.rampEnd && incoming.baseGain === 0;
    const at = immediate || reversing ? now : epoch + Math.ceil((Math.max(now, requested) - epoch) / bar) * bar;
    const end = reversing ? Math.min(at + fade, incoming.rampEnd) : at + fade;
    for (const [key, deck] of this.decks) {
      const gain = deck.gain.gain;
      if (key === state) {
        const base = this.deckBaseGain(state, immediate);
        gain.cancelAndHoldAtTime(now);
        gain.setValueAtTime(gain.value, at);
        // Source normalized to -18 LUFS. Master is +6 dB; this trim preserves headroom.
        gain.linearRampToValueAtTime(this.deckGain(state, immediate), end);
        deck.baseGain = base;
        deck.rampStart = at;
        deck.rampEnd = end;
        deck.retire = Infinity;
      } else if (deck.retire === Infinity && deck.media.paused) {
        // Idle deck: keep it silent without scheduling a fade and a later resume.
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(0, now);
        deck.baseGain = 0;
        deck.rampStart = deck.rampEnd = -Infinity;
      } else if (deck.retire < Infinity && deck.retire <= end) {
        // Already fading out to zero and done no later than this crossfade: let it finish on its own.
      } else {
        gain.cancelAndHoldAtTime(now);
        gain.setValueAtTime(gain.value, at);
        gain.linearRampToValueAtTime(0, end);
        deck.baseGain = 0;
        deck.rampStart = at;
        deck.rampEnd = end;
        deck.retire = end;
      }
    }
    this.state = state;
    this.transitions.push({ state, requested, time: at });
  }
  private deckBaseGain(state: MusicState, immediate: boolean): number {
    return immediate && state === 'combat' ? COMBAT_IMMEDIATE_GAIN : BASE_GAIN;
  }
  private deckGain(state: MusicState, immediate: boolean): number {
    const base = this.deckBaseGain(state, immediate);
    return this.peak ? (state === 'combat' ? COMBAT_PEAK_GAIN : PEAK_GAIN) : base;
  }
  /** Escalate or release the dense-fight boost on the playing recording. */
  setPeak(peak: boolean): void {
    if (peak === this.peak) return;
    this.peak = peak;
    this.applyActiveGain();
  }
  /** Retune the playing deck in place, preserving an in-flight crossfade's fade window. */
  private applyActiveGain(): void {
    if (this.suspended || !this.state) return;
    const deck = this.decks.get(this.state);
    if (!deck || deck.retire < Infinity || deck.media.paused) return;
    const target = this.peak ? this.deckGain(this.state, false) : deck.baseGain;
    const now = this.context.currentTime;
    const gain = deck.gain.gain;
    if (deck.rampEnd > now) {
      const at = Math.max(now, deck.rampStart);
      gain.cancelAndHoldAtTime(now);
      gain.setValueAtTime(gain.value, at);
      gain.linearRampToValueAtTime(target, deck.rampEnd);
      return;
    }
    gain.cancelAndHoldAtTime(now);
    gain.linearRampToValueAtTime(target, now + 1.2);
  }
  update(): void {
    for (const deck of this.decks.values())
      if (deck.retire <= this.context.currentTime) {
        deck.media.pause();
        deck.retire = Infinity;
        deck.baseGain = 0;
        deck.rampStart = deck.rampEnd = -Infinity;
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
    this.applyActiveGain();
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
      deck.baseGain = 0;
      deck.rampStart = deck.rampEnd = -Infinity;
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
