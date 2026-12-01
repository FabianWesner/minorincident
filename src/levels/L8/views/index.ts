/** Level 8 views: the flamingo landing pads and the arena/perimeter gates. */
import type { LevelViews } from '../../../render/levelView';
import { L8FlamingoLandings } from './L8FlamingoLandings';
import { L8Gates } from './L8Gates';

export const levelEightViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L8' || !host.materials) return [];
    const landings = new L8FlamingoLandings(host.world);
    const gates = new L8Gates(host.world, host.materials);
    return [
      { object: landings, update: () => landings.update(host.world), dispose: () => landings.dispose() },
      {
        object: gates,
        update: () => gates.update(),
        courierOccluded: (camera, courier) => gates.courierOccluded(camera, courier),
        dispose: () => gates.dispose(),
      },
    ];
  },
};
