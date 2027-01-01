import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudHost, LevelHudWidget } from '../../../render/levelView';
import { LevelSixSubway } from '../LevelSixSubway';

/** Present the straggler's location and leave the objective line free of a second distance. */
export function regroupWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  return {
    root,
    prepare() {
      // The retreat ring stays on the exit platform even when the current task is behind us.
      if (LevelSixSubway.text(world.systems.missions)) host.presentObjectiveDistance(null);
    },
    update() {
      const target = LevelSixSubway.regroupTarget(world.systems.missions), player = world.entities.get(1)?.transform;
      if (!target || !player) return;
      host.presentWorldCue({ cue: { key: `regroup-${target.id}`, ...target.transform, until: Number.MAX_SAFE_INTEGER,
        text: LevelSixSubway.regroupLine(target, player) },
      rangeM: Infinity, durationS: 1, priority: 2, opacity: 1 });
    },
    dispose() { root.remove(); },
  };
}
