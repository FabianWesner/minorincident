/**
 * The released cure's mist: a vent column at the dispersal origin feeds a low tide of mist over the cured ground around the
 * camera, emitted into the shared smoke puff pool (`Blasts.addPuffSource`); during the playable epilogue the bank is drawn as a
 * feathered ground plane.
 */
import { releasedFor } from './releaseScene';
import { Rng } from '../../../core/Rng';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Blasts } from '../../../render/vfx/Blasts';
import { cureReached } from '../CureFront';
import { epiloguePull } from '../LevelTenEpilogue';

export class CureMist implements LevelView {
  /** Its own stream: the shared one is consumed by every visible fire column, so ambient fires changed the mist. */
  private readonly rng: Rng;
  private blasts: Blasts | undefined;
  private remove: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {
    this.rng = new Rng(host.world.seed, 'blasts-cure-mist');
  }
  update(): void {
    const blasts = this.host.vfx()?.blasts;
    if (blasts !== this.blasts) {
      this.remove?.();
      this.blasts = blasts;
      this.remove = blasts?.addPuffSource(now => this.emit(blasts, now));
    }
    blasts?.softGroundMist(this.host.world.systems.missions?.state.epilogue?.phase === 'playable');
  }
  dispose(): void {
    this.remove?.();
    this.blasts?.softGroundMist(false);
  }
  /** Only the local camera neighbourhood is sampled. */
  private emit(blasts: Blasts, now: number): void {
    const world = this.host.world,
      state = world.systems.missions?.state,
      front = state?.cureFront;
    if (!front || releasedFor(front.elapsed / 60) < 0) return;
    const low = blasts.quality === 'low';
    if (front.elapsed < 8 * 60) {
      const origin = front.fronts[0],
        ground = world.systems.districts?.groundHeight(origin.x, origin.z) ?? 0;
      // The opening vent column feeds the low tide.
      if (blasts.sourceVisible(origin.x, origin.z, 10))
        for (let i = 0; i < (low ? 2 : 4); i++)
          blasts.puff(
            origin.x + (this.rng.next() - 0.5) * 1.5,
            ground + 1 + this.rng.next() * 3,
            origin.z + (this.rng.next() - 0.5) * 1.5,
            0.15,
            0.7,
            0.1,
            3,
            0.6,
            2.8,
            -1.4,
            0.8,
            now,
          );
    }
    const focus = blasts.focus();
    const ending = state.epilogue?.phase;
    // The playable cure spread keeps its deliberately sparse low-tier mist, so bodies
    // remain legible. Title and credits get denser coverage after gameplay has ended.
    const count = low ? (ending === 'title' || ending === 'credits' ? 16 : 8) : 24;
    const pull = epiloguePull(state.counters['epilogue-ticks'] ?? 0);
    for (let i = 0; i < count; i++) {
      const angle = this.rng.next() * Math.PI * 2,
        distance = Math.sqrt(this.rng.next()) * Math.max(1, Math.min(48 + 96 * pull, front.radius));
      const x = focus.x + Math.cos(angle) * distance,
        z = focus.z + Math.sin(angle) * distance;
      if (!cureReached(front, { x, z }) || !blasts.sourceVisible(x, z, 6)) continue;
      const ground = world.systems.districts?.groundHeight(x, z) ?? 0;
      blasts.puff(x, ground + 0.3, z, 0.3, 0.08, 0.15, 3, 2.2 + 6 * pull, 4 + 12 * pull, -2, 0.75, now);
    }
  }
}
