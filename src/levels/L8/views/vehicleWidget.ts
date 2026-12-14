import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudHost, LevelHudWidget } from '../../../render/levelView';
import { l8Of } from '../access';
import { l8BossArenas, l8Route } from '../data/bosses';
import { sanctuaryResting, sanctuaryText } from './sanctuaryResting';

/** Publishes the escape vehicle while its armour should be visible before boarding. */
export function vehicleWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  return {
    root,
    prepare() {
      const mission = world.systems.missions;
      if (!mission || !l8Of(mission)) return;
      if (sanctuaryResting(mission)) {
        host.presentObjectiveDistance(null);
        host.presentObjectiveText(sanctuaryText(mission));
      }
      const active = l8Of(mission)?.state.arenas.find(arena => arena.phase > 0 && arena.phase < 3);
      const arena = active && l8BossArenas.find(row => row.id === active.id);
      const bounds = arena ? l8Route.find(stage => stage.id === arena.id)!.zone : undefined;
      // Only a live arena fight narrows the minimap to its pen (docs/design/l8-redesign-1111.md §2). Between arenas, in
      // the breach and on the escape the map shows every nearby infected like every other level (PO 12-14: "Zombies
      // don't show up on the map"); an empty region here used to hide them all.
      if (!bounds) return;
      const threatIds = new Set<number>();
      for (const entity of world.entities.iterate()) {
        if (entity.faction !== 'infected') continue;
        const { x, z } = entity.transform;
        if (x >= bounds.x0 && x <= bounds.x1 && z >= bounds.z0 && z <= bounds.z1) threatIds.add(entity.id);
      }
      host.presentMapRegion({ bounds, threatIds });
    },
    update() {
      host.homePin.hidden = true;
      const mission = world.systems.missions;
      const level = l8Of(mission);
      const yardOpen = (level?.state.arenas ?? []).every(arena => arena.id === 'elephant' || arena.phase === 3);
      const escape =
        mission && ((mission.state.steps.escape?.status === 'active' && yardOpen) || mission.state.steps.depart?.status === 'active');
      const id = escape ? level?.state.carId : undefined;
      const entity = id ? world.entities.get(id) : undefined;
      if (entity) host.presentVehicle(entity);
    },
    dispose() {
      root.remove();
    },
  };
}
