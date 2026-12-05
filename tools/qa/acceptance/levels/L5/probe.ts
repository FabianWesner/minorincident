import { countFollowerAlarms } from '../../followerAlarms';
/** L5 sim-observer probe: the search route's encounters, the survivor formation, the follower pace window and the
 * look window's attack clock (starts when the first rescue is found). */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { l5 } from '../../../../../src/levels/L5/data';
import { L5FormationObserver } from './formation';
import { type LevelProbe, type Point, type ProbeContext } from '../probe';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class L5Probe implements LevelProbe {
  readonly followerPace = { phase: 'phase/search', ids: [28, 31] };
  private search = false;
  private searchRoute = {
    ticks: 0,
    metres: 0,
    discontinuities: 0,
    encounters: new Map<number, { id: number; tick: number; atMetres: number; distance: number }>(),
  };
  private formation = new L5FormationObserver();

  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l5?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l5?.phase;
  }
  beforeTick(world: SimWorld): void {
    const state = world.systems.missions!.state;
    this.search = state.phase === 'playing' && state.l5?.phase === 'search';
  }
  afterTick(world: SimWorld, before: Point): void {
    this.formation.observe(world, before);
    if (!this.search) return;
    const player = world.entities.get(1)!,
      route = this.searchRoute,
      step = Math.hypot(player.transform.x - before.x, player.transform.z - before.z);
    route.ticks++;
    if (step > 1) route.discontinuities++;
    else route.metres += step;
    // A visible living body within10m is a conservative route encounter.
    // Each identity counts once; distant census entries never qualify it.
    for (const e of world.systems.infected!.active) {
      if (route.encounters.has(e.id) || e.health.current <= 0 || e.hidden || e.pendingAdmission || e.corpse) continue;
      const d = distance(e.transform, player.transform);
      if (d <= 10 && world.systems.combat!.query.visible(player.transform, e.transform))
        route.encounters.set(e.id, { id: e.id, tick: world.tick, atMetres: route.metres, distance: d });
    }
  }
  acceptance() {
    return {
      l5Formation: this.formation.snapshot(),
      l5SearchRoute: { ...this.searchRoute, encounters: [...this.searchRoute.encounters.values()] },
    };
  }
  installThreat(ctx: ProbeContext): void {
    countFollowerAlarms(ctx);
  }
  /** The look window's clock starts when the first rescue is found. */
  attackClock(world: SimWorld, key: string, start: number): number | undefined {
    if (key !== 'step/look') return start;
    const firstRescue = l5.firstRescue.route[0];
    return world.systems.missions?.state.l5?.survivors.find(survivor => survivor.key === firstRescue && survivor.status !== 'hidden')
      ?.foundAt;
  }
}
