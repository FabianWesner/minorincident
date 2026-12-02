/**
 * Encounter kit: death-loop relief. Checkpoints that wait for a calm moment, a per-checkpoint respawn counter and the
 * share of infected spared at a respawn, and an even, deterministic thinning of a list. Levels keep their own window
 * (which infected and queue entries are eligible) and their data (`lN.mercy`).
 */
import { dist } from '../../../core/maths';
import type { EntitySnapshot } from '../../world/types';
import type { SimWorld } from '../../root/SimWorld';

/** Respawns per checkpoint (a death loop is several deaths at the same checkpoint, not the level's death total). */
export class RespawnRelief {
  private readonly respawns: Record<string, number> = {};
  constructor(private readonly config: { readonly fromDeaths: number; readonly stepFrac: number; readonly maxFrac: number }) {}
  /** Count one respawn at `checkpoint` (called from the level's restore). */
  count(checkpoint: string): void {
    this.respawns[checkpoint] = (this.respawns[checkpoint] ?? 0) + 1;
  }
  /** Share spared at this respawn: grows by `stepFrac` per respawn from the `fromDeaths`-th on (`later` shifts the start). */
  fraction(checkpoint: string, later = 0): number {
    const m = this.config;
    return Math.max(0, Math.min(m.maxFrac, m.stepFrac * ((this.respawns[checkpoint] ?? 0) - m.fromDeaths - later + 1)));
  }
}

/** Remove an even share `f` of `items` in list order (deterministic: item i goes when floor((i+1)f) > floor(if)). */
export function thinEvenly<T>(f: number, items: T[], remove: (item: T) => void): void {
  items.forEach((item, i) => {
    if (Math.floor((i + 1) * f) > Math.floor(i * f)) remove(item);
  });
}

/**
 * Checkpoints waiting in `state.cpWait` are taken at the first calm moment (checked every 10 ticks): health at least
 * `calmHealth` of max and no living infected within `calmM`.
 */
export function takeCalmCheckpoints(
  world: SimWorld,
  state: { cpWait?: string[] },
  player: EntitySnapshot,
  calm: { calmM: number; calmHealth: number },
  request: (id: string) => void,
): void {
  if (!state.cpWait?.length || world.tick % 10 !== 0) return;
  const p = player.transform;
  if (
    player.health.current < player.health.max * calm.calmHealth ||
    world.systems.infected!.active.some(e => e.health.current > 0 && dist(e.transform, p) < calm.calmM)
  )
    return;
  const ids = state.cpWait;
  state.cpWait = [];
  for (const id of ids) request(id);
}
