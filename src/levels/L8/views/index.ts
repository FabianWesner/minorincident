/** Level 8 views: the flamingo landing pads, the arena/perimeter gates, and a camera that never pulls to an arena. */
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L8FlamingoLandings } from './L8FlamingoLandings';
import { L8Gates } from './L8Gates';
import { l8Of } from '../access';
import { poseZooExitGate } from './zooExitGate';
import { zooGateLeavesKey } from './art';

/** The zoo exit gate (leaves split by the D-ZOO art): the breached east perimeter gate opens in L8, and the escape gate
 * once the chase starts (also when the L8 mission runs on another scenario). */
function zooExitView(host: LevelViewHost): LevelView {
  return {
    scenery() {
      const world = host.world,
        departure = l8Of(world.systems.missions)?.state;
      const escapeOpen = departure?.departureFrom ? Math.min(1, (world.tick - departure.chaseAt) / 90) : 0;
      let open: number | undefined = departure ? escapeOpen : undefined;
      if (world.scenario === 'L8') {
        const gateBreakAt = departure?.perimeterGateBreaks?.[3];
        const breachOpen =
          gateBreakAt === null || gateBreakAt === undefined ? 0 : Math.max(0, Math.min(1, (world.tick - gateBreakAt) / 90));
        open = Math.max(breachOpen, escapeOpen);
      }
      const districts = host.districts();
      if (open !== undefined && districts) poseZooExitGate(districts.artParts(zooGateLeavesKey), open);
    },
    dispose: () => {},
  };
}

export const levelEightViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    if (host.world.scenario !== 'L8') return [zooExitView(host)];
    // No arena-centre pull in L8: the camera follows the courier with free zoom; a pull made the view 'scripted' and
    // locked the zoom ("The camera should not move when I enter an animal [cage]").
    const views: LevelView[] = [zooExitView(host), { camera: () => host.view.pull(0, 0, 0, 0), dispose: () => {} }];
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
