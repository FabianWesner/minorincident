/** Level 8 views: the flamingo landing pads, the arena/perimeter gates, and a camera that never pulls to an arena. */
import type { LevelView, LevelViews } from '../../../render/levelView';
import { L8FlamingoLandings } from './L8FlamingoLandings';
import { L8Gates } from './L8Gates';

export const levelEightViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L8') return [];
    // No arena-centre pull in L8: the camera follows the courier with free zoom; a pull made the view 'scripted' and
    // locked the zoom ("The camera should not move when I enter an animal [cage]").
    const views: LevelView[] = [{ camera: () => host.view.pull(0, 0, 0, 0), dispose: () => {} }];
    if (!host.materials) return views;
    const landings = new L8FlamingoLandings(host.world);
    const gates = new L8Gates(host.world, host.materials);
    views.push(
      { object: landings, update: () => landings.update(host.world), dispose: () => landings.dispose() },
      {
        object: gates,
        update: () => gates.update(),
        courierOccluded: (camera, courier) => gates.courierOccluded(camera, courier),
        dispose: () => gates.dispose(),
      },
    );
    return views;
  },
};
