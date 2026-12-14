/**
 * g-l8-uat: stage L8 at one animal arena (breach done, plaza sealed, earlier arenas cleared) for isolated arena probes.
 * The opening waves are off unless `waves` is set; the courier is invulnerable unless `mortal` is set.
 */
import { loadLevel } from '../../../../sim-runner/load';
import { startCampaign } from '../../../../../src/sim/progression/Campaign';
import { l8Of } from '../../../../../src/levels/L8/access';
import { l8Route, type L8BossId } from '../../../../../src/levels/L8/data/bosses';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { emptyInput } from '../../../../../src/core/InputFrame';

export interface StageOptions {
  seed?: number;
  waves?: boolean;
  mortal?: boolean;
}

export async function loadL8(seed = 1): Promise<SimWorld> {
  const campaign = startCampaign('L8', seed);
  campaign.seed = seed;
  campaign.settings.quality = 'high';
  return loadLevel('L8', seed, campaign);
}

export function step(w: SimWorld, ticks: number, each?: (w: SimWorld) => boolean | void): void {
  for (let i = 0; i < ticks; i++) {
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
    if (each?.(w)) return;
  }
}

/** Breach, end the 30 s hold, seal the plaza with the group inside. */
export function breachAndSeal(w: SimWorld, opts: StageOptions = {}): void {
  const zoo = l8Of(w.systems.missions!)!,
    player = w.entities.get(1)!;
  if (!opts.mortal) w.systems.combat!.damage.god = true;
  zoo.advance();
  // The breach schedules the next perimeter release; push it out after the breach has run.
  if (!opts.waves) zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
  zoo.state.breachedAt = w.tick - 30 * 60;
  w.solids.relocate(player, { x: 0, z: 0, y: player.transform.y }, 'fixture.uat', 20, false);
  zoo
    .followers()
    .forEach((e, n) =>
      w.solids.relocate(e, { x: ((n % 6) - 2.5) * 1.5, z: 2 + Math.floor(n / 6) * 1.5, y: e.transform.y }, 'fixture.uat', 20, false),
    );
  step(w, 400, () => !!zoo.state.sealedAt);
  const mission = w.systems.missions!;
  if (mission.state.steps.sanctuary) mission.state.steps.sanctuary.status = 'completed';
  if (mission.state.steps.escape) mission.state.steps.escape.status = 'active';
}

/** Clear the arenas before `id` (animals dead, phase 3), put courier and group just outside `id`'s entry gate. */
export function stageArena(w: SimWorld, id: L8BossId, opts: StageOptions = {}): void {
  breachAndSeal(w, opts);
  const zoo = l8Of(w.systems.missions!)!,
    player = w.entities.get(1)!;
  const index = l8Route.findIndex(r => r.id === id);
  for (const arena of zoo.state.arenas.slice(0, index)) {
    for (const aid of arena.ids) {
      const e = w.entities.get(aid);
      if (e) e.health.current = 0;
    }
    arena.phase = 3;
    arena.endedAt = w.tick;
  }
  zoo.bosses.updateGates();
  // The bull is moved to its yard pocket once it has turned and the courier is far away.
  if (id === 'elephant') step(w, 3600, () => !!zoo.state.arenas.find(a => a.id === 'elephant')!.housed);
  const stage = l8Route[index]!,
    approach = stage.nodes.at(-2) ?? stage.nodes[0];
  w.solids.relocate(player, { x: approach.x, z: approach.z, y: player.transform.y }, 'fixture.uat', 20, false);
  zoo
    .followers()
    .forEach((e, n) =>
      w.solids.relocate(
        e,
        { x: approach.x + ((n % 4) - 1.5), z: approach.z + Math.floor(n / 4) * 0.2, y: e.transform.y },
        'fixture.uat',
        30,
        false,
      ),
    );
}
