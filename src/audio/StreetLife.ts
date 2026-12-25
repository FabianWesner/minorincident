import { Rng } from '../core/Rng';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import type { GraphVoice, PlayOptions } from './AudioGraph';
import { levelAudio } from './levelAudio';
import { QuietMoments } from './QuietMoments';
import { SmallTalk } from './SmallTalk';
import { Surroundings } from './Surroundings';

export interface StreetLifeHost {
  readonly world: SimWorld;
  play(id: string, options: PlayOptions, sourceId?: number): GraphVoice | null;
  loaded(category: string): boolean;
  groaning(id: number): boolean;
  /** The level or a spoken line wants silence. */
  silence(): boolean;
}
const pantRestS = [18, 40] as const;

/** What a quiet street sounds like: small talk, single distant sounds and the panting corgi. Reads the simulation only. */
export class StreetLife {
  private readonly quiet: QuietMoments;
  private readonly talk: SmallTalk;
  private readonly surroundings: Surroundings | null;
  private readonly rng: Rng;
  private pantAt: number;
  private running = 0;
  constructor(
    private readonly host: StreetLifeHost,
    level: string | undefined,
    seed: number,
    epoch: number,
  ) {
    this.quiet = new QuietMoments(host.world, () => host.silence());
    this.talk = new SmallTalk(host, this.quiet, seed, epoch);
    const own = levelAudio(level);
    this.surroundings = own?.surroundings ? new Surroundings(own.surroundings, seed, epoch, own.surroundingsGapS) : null;
    this.rng = new Rng(seed, 'audio-corgi-pant');
    this.pantAt = epoch + 8;
  }
  /** The level's own list of distant sounds replaces the shared ones of its world tier. */
  get ownSurroundings(): boolean {
    return !!this.surroundings;
  }
  isSpeaking(id: number): boolean {
    return this.talk.isSpeaking(id);
  }
  event(event: GameEvent, t: number): void {
    this.quiet.event(event, t);
    this.talk.event(event, t);
  }
  update(t: number, player: EntitySnapshot, tier: number, muted: boolean): void {
    const scan = this.host.world.tick % 12 === 0;
    if (scan) this.quiet.update(t, player);
    this.talk.update(t, player, scan);
    if (!scan) return;
    const calm = this.quiet.now === 'calm';
    this.pant(t, player, calm);
    const far = this.host.loaded('surroundings')
      ? this.surroundings?.update(t, calm && !muted && !this.talk.talkers, this.host.world, tier)
      : null;
    if (far)
      this.host.play(far.cue, {
        position: { x: player.transform.x + far.x, z: player.transform.z + far.z },
        gain: far.gain,
        lowpass: far.lowpass,
        leaveSlots: 4,
      });
  }
  /** After a run the corgi catches its breath next to the courier. Its short warning pants stay a sound of their own. */
  private pant(t: number, player: EntitySnapshot, calm: boolean): void {
    for (const e of this.host.world.entities.iterate()) {
      if (!e.companion) continue;
      const speed = Math.hypot(e.companion.velocity?.x ?? 0, e.companion.velocity?.z ?? 0);
      if (speed > 2.5) this.running = Math.min(20, this.running + 1);
      else if (this.running > 0 && speed > 0.3) this.running--;
      if (
        !calm ||
        t < this.pantAt ||
        this.running < 15 ||
        !this.host.loaded('recorded-fx') ||
        e.hidden ||
        e.health.current <= 0 ||
        this.talk.talkers
      )
        return;
      if (Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 8) return;
      if (!this.host.play('fx.corgi-pant', { position: { ...e.transform }, gain: 0.6, leaveSlots: 4, distanceCutoffM: 14 }, e.id)) return;
      this.pantAt = t + pantRestS[0] + this.rng.next() * (pantRestS[1] - pantRestS[0]);
      this.running = 0;
      return;
    }
  }
}
