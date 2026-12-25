import { synthesize } from './synthesis';
import { firstLevel } from '../sim/level/level';
// Registry, anti-spam, distance fade and rate variation adapted from Bruno Simon Audio.js (MIT, 41046b5).
import {
  proceduralBanks,
  infectedSound,
  audioCues,
  resolvedAudioCue,
  audioFile,
  categoryDuration,
  audioVariationPools,
  type AudioCue,
} from '../data/audioCues';
import { recordedTakes } from '../data/recordedCues';
import { Rng } from '../core/Rng';
import { assetUrl } from '../render/assets/assetUrl';
/** A sounding cue asks for a missing bank at most this often. */
const retryAfterS = 10;
/** Plain Web Audio loader (09 §9 escape hatch): Howler's private node graph would conflict with
 * our offline/live graph. Sprite metadata and native codec fallback stay in this small registry. */
export class AudioRegistry {
  private readonly loads = new Map<string, Promise<AudioBuffer>>();
  /** When a cue may ask again for its bank after a failed download (audio time). */
  private readonly retryAt = new Map<string, number>();
  readonly buffers = new Map<string, AudioBuffer>();
  private readonly last = new Map<string, number>();
  private readonly lastVariant = new Map<string, number>();
  private rng = new Rng(1, 'audio-variants');
  readonly errors: string[] = [];
  constructor(
    private readonly context: BaseAudioContext,
    private readonly read: (url: string) => Promise<ArrayBuffer> = async url => {
      const r = await fetch(assetUrl(url));
      if (!r.ok) throw new Error(`Audio request failed: ${url}`);
      return r.arrayBuffer();
    },
  ) {}
  private async buildBank(category: string, decoded?: AudioBuffer): Promise<AudioBuffer> {
    // Mono effects have no useful content above 12 kHz. Yield between slices on slower devices.
    const rate = decoded?.sampleRate ?? 24_000;
    const buffer = decoded ?? this.context.createBuffer(1, Math.ceil(categoryDuration(category) * rate), rate);

    const sliceBudgetMs = 5;
    let start = performance.now();
    for (const cue of Object.values(audioCues)) {
      if (cue.category !== category || (decoded && !infectedSound(cue))) continue;
      buffer.getChannelData(0).set(synthesize(cue, rate), Math.round(cue.offset * rate));
      if (performance.now() - start > sliceBudgetMs) {
        await new Promise(resolve => setTimeout(resolve, 0));
        start = performance.now();
      }
    }
    this.buffers.set(category, buffer);
    return buffer;
  }
  load(category: string): Promise<AudioBuffer> {
    if (!this.loads.has(category)) {
      const loading = (async () => {
        if (proceduralBanks.has(category)) return this.buildBank(category);
        const formats = ['webm', 'm4a'] as const;
        for (const [index, format] of formats.entries())
          try {
            const bytes = await this.read(audioFile(category, format)),
              buffer = await this.context.decodeAudioData(bytes);
            return this.buildBank(category, buffer);
          } catch (error) {
            if (index === formats.length - 1) throw error;
          }
        if (import.meta.env.DEV) console.error(`Missing audio bank: ${category} (no ${category}.webm or .m4a in public/assets/audio)`);
        throw new Error(`No supported audio format: ${category}`);
      })();
      this.loads.set(category, loading);
      // A failed download is forgotten, so the next request tries again.
      loading.catch(() => this.loads.delete(category));
    }
    return this.loads.get(category)!;
  }
  async prepare(level: string = firstLevel(), beds = true): Promise<void> {
    const categories = new Set(
      Object.values(audioCues)
        .filter(
          c =>
            // The campaign's first level's music is part of the initial set (the title and the first level start on it).
            ((c.initial || c.category === `music-${firstLevel()}`) &&
              (beds || (c.category !== 'ambience' && !c.category.startsWith('music-L')))) ||
            (beds && c.category === `music-${level}`),
        )
        .map(c => c.category),
    );
    for (const bank of proceduralBanks) categories.add(bank);
    await Promise.all([...categories].map(c => this.load(c)));
  }
  /** Background load of the lazy banks (props, vehicles, dialogue) one after another, so they never compete with level start. */
  async preloadLazy(): Promise<void> {
    for (const category of new Set(
      Object.values(audioCues)
        // Another level's score or spoken lines are never downloaded here.
        .filter(c => !c.initial && !/^(music-L|voice-)/.test(c.category))
        .map(c => c.category),
    ))
      await this.load(category).catch(() => {});
  }
  get(
    id: string,
    time: number,
    key = id,
    ignoreSpam = false,
  ): {
    cue: AudioCue;
    buffer: AudioBuffer;
    rate: number;
    gain: number;
    variant: string;
  } | null {
    const cue = resolvedAudioCue(id);
    if (!cue) {
      this.errors.push(`Missing cue: ${id}`);
      return null;
    }
    const buffer = this.buffers.get(cue.category);
    if (!buffer) {
      // Banks outside the initial set load on first use; this play is skipped, the next one sounds.
      if (!this.loads.has(cue.category) && time >= (this.retryAt.get(cue.category) ?? -Infinity)) {
        this.retryAt.set(cue.category, time + retryAfterS);
        this.load(cue.category).catch(() => {
          this.errors.push(`Unloaded cue: ${id}`);
        });
      }
      return null;
    }
    if (!ignoreSpam && time - (this.last.get(key) ?? -Infinity) < cue.antiSpam) return null;
    this.last.set(key, time);
    const take = audioCues[recordedTakes[id]],
      recording = take && this.buffers.get(take.category);
    if (recording)
      return {
        cue: { ...cue, offset: take.offset, duration: take.duration, gain: take.gain },
        buffer: recording,
        variant: take.id,
        gain: 1,
        rate: 1 + (this.rng.next() - 0.5) * take.rateSpread,
      };
    const pool = audioVariationPools[id];
    let selected = cue;
    if (pool) {
      const previous = this.lastVariant.get(id);
      const draw = Math.floor(this.rng.next() * (pool.length - (previous === undefined ? 0 : 1)));
      const index = previous !== undefined && draw >= previous ? draw + 1 : draw;
      this.lastVariant.set(id, index);
      selected = audioCues[pool[index]];
    }
    return {
      cue: { ...selected, id },
      buffer,
      variant: selected.id,
      // Telegraph levels are information: keep the authored +3dB offscreen relation exact.
      gain: pool && cue.bus !== 'telegraph' ? 10 ** ((this.rng.next() * 2 - 1) / 20) : 1,
      rate: 1 + (this.rng.next() - 0.5) * cue.rateSpread,
    };
  }
  reset(seed: number): void {
    this.last.clear();
    this.lastVariant.clear();
    this.rng = new Rng(seed, 'audio-variants');
    this.errors.length = 0;
  }
}
