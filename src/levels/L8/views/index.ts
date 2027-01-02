/** Level 8 views: the flamingo landing pads, the arena/perimeter gates, and a camera that never pulls to an arena. */
import { bullCrossing } from './bullCrossing';
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L8FlamingoLandings } from './L8FlamingoLandings';
import { Sanctuary } from './Sanctuary';
import { L8Gates } from './L8Gates';
import { FarewellView } from './FarewellView';
import { DriveOffView } from './DriveOffView';
import { viewProbes } from '../../../presentation/ViewQa';
import { vehicleWidget } from './vehicleWidget';
import { l8Of } from '../access';
import { poseZooExitGate } from './zooExitGate';
import { zooGateLeavesKey } from './art';
import { l8BossArenas, l8FlamingoLanding, l8FlamingoLandingCount } from '../data/bosses';
import { dHypot } from '../../../core/deterministicMath';
import { sanctuaryResting, sanctuaryText } from './sanctuaryResting';
import { zooSoldier } from '../speaker';
import type { SpokenStoryClip } from '../../../render/npc/RoutineProps';

/** The zoo exit gate (leaves split by the D-ZOO art): the breached east perimeter gate opens in L8, and the escape gate
 * once the chase starts (also when the L8 mission runs on another scenario). */
function zooExitView(host: LevelViewHost): LevelView {
  return {
    scenery() {
      const world = host.world,
        departure = l8Of(world.systems.missions)?.state;
      const districts = host.districts(),
        at = world.entities.get(1)?.transform;
      const arena =
        world.scenario === 'L8' && at ? l8BossArenas.find(a => dHypot(at.x - a.centre.x, at.z - a.centre.z) < a.radius + 2) : undefined;
      districts?.setCanopyThinning(arena?.centre.x ?? 0, arena?.centre.z ?? 0, arena?.radius ?? 0);
      // The scripted drive ends nose to a wall. Keep the passengers and the pursuit in the shot.
      if (host.view.streetPreview) host.view.streetCutaway = !!departure?.departureFrom;
      const escapeOpen = departure?.departureFrom ? Math.min(1, (world.tick - departure.chaseAt) / 90) : 0;
      let open: number | undefined = departure ? escapeOpen : undefined;
      if (world.scenario === 'L8') {
        const gateBreakAt = departure?.perimeterGateBreaks?.[3];
        const breachOpen =
          gateBreakAt === null || gateBreakAt === undefined ? 0 : Math.max(0, Math.min(1, (world.tick - gateBreakAt) / 90));
        open = Math.max(breachOpen, escapeOpen);
      }
      if (open !== undefined && districts) poseZooExitGate(districts.artParts(zooGateLeavesKey), open);
    },
    dispose() {
      host.view.streetCutaway = false;
      host.districts()?.setCanopyThinning(0, 0, 0);
    },
  };
}

class ZooMissionUI implements LevelView {
  private readonly stop: (() => void) | undefined;
  private readonly vehicles: ReturnType<LevelViewHost['vehicles']>;
  private readonly participants = new Set<number>();
  private readonly starts = new Map<number, readonly { x: number; z: number }[]>();
  private readonly spokenClips = new Map<number, SpokenStoryClip>();
  constructor(private readonly host: LevelViewHost) {
    this.vehicles = host.vehicles();
    this.vehicles?.selectOccupantPrewarmVehicle(l8Of(host.world.systems.missions)?.state.carId);
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(frame => {
      if (frame.mission.state.phase === 'retry' && frame.mission.state.failure === 'target-destroyed')
        ui.setRetryFailure(frame.mission, 'The armored vehicle was destroyed');
      if (frame.mission.state.phase === 'playing' && frame.objective && host.world.entities.get(1) && sanctuaryResting(frame.mission))
        host.presentObjectiveText(sanctuaryText(frame.mission));
      if (frame.mission.state.phase === 'playing' && !frame.objective) {
        ui.hideObjective();
        host.hideObjectiveTracker();
      }
      if (frame.objectiveChanged && frame.objective && !frame.boundary) ui.announce(frame.objective.text);
    });
  }
  update(): void {
    this.prepareConversation();
  }
  prewarm(): void {
    this.prepareConversation();
  }
  private prepareConversation(): void {
    const { world } = this.host,
      state = world.systems.missions?.state;
    this.participants.clear();
    this.starts.clear();
    this.spokenClips.clear();
    let id: number | undefined;
    if (world.scenario === 'L8' && state?.phase === 'briefing') id = zooSoldier(world, 'L8.gate-soldier', 0);
    else if (world.scenario === 'L8' && state?.subtitle?.id === 'L8.gate-soldier')
      id = zooSoldier(world, state.subtitle.id, state.subtitle.until);
    if (id !== undefined) {
      this.participants.add(id);
      const actor = world.entities.get(id),
        player = world.entities.get(1)?.transform;
      if (actor && player && actor.health.current > 0) {
        const dx = actor.transform.x - player.x,
          dz = actor.transform.z - player.z,
          length = Math.hypot(dx, dz) || 1;
        this.starts.set(
          id,
          [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI].map(angle => ({
            x: player.x + ((dx * Math.cos(angle) - dz * Math.sin(angle)) / length) * 3,
            z: player.z + ((dx * Math.sin(angle) + dz * Math.cos(angle)) / length) * 3,
          })),
        );
      }
    }
    if (state?.subtitle?.id === 'L8.hale-dying')
      for (const entity of world.entities.iterate()) {
        const story = entity.civilian?.story;
        if (story?.clip === 'npc-give' && entity.health.current > 0)
          this.spokenClips.set(entity.id, { clip: story.clip, start: story.start });
      }
    this.host.npcs()?.setConversationParticipants(this.participants);
    this.host.npcs()?.setConversationStarts(this.starts);
    this.host.npcs()?.setSpokenStoryClips(this.spokenClips);
  }
  dispose(): void {
    this.stop?.();
    this.participants.clear();
    this.starts.clear();
    this.spokenClips.clear();
    this.vehicles?.selectOccupantPrewarmVehicle(undefined);
  }
}

/** Author the flock's landing points once the shared crowd view is available. */
function flamingoLandings(host: LevelViewHost): LevelView {
  const moves = host.crowd()?.animalMoves;
  moves?.setHerdLandings(Array.from({ length: l8FlamingoLandingCount }, (_, slot) => l8FlamingoLanding(slot)));
  return { dispose: () => moves?.setHerdLandings([]) };
}

/** Hold the APC's driver marker until the group may board. */
function zooDoorMarker(host: LevelViewHost): LevelView {
  let previous: number | undefined;
  const update = (): void => {
    const markers = host.vehicles()?.hiddenDoorMarkers;
    if (!markers) return;
    if (previous !== undefined) markers.delete(previous);
    const zoo = l8Of(host.world.systems.missions);
    previous = zoo && !zoo.canBoardDriver() ? zoo.state.carId : undefined;
    if (previous !== undefined) markers.add(previous);
  };
  return {
    stage: 'early',
    update,
    prewarm: update,
    dispose: () => {
      if (previous !== undefined) host.vehicles()?.hiddenDoorMarkers.delete(previous);
    },
  };
}

export const levelEightViews: LevelViews = {
  hudWidget: vehicleWidget,
  create: (host, stage) => {
    if (stage === 'early') return [zooDoorMarker(host)];
    if (stage !== 'actors') return [];
    if (host.world.scenario !== 'L8') return [zooExitView(host), new ZooMissionUI(host), flamingoLandings(host)];
    // No arena-centre pull in L8: the camera follows the courier with free zoom; a pull made the view 'scripted' and
    // locked the zoom ("The camera should not move when I enter an animal [cage]").
    const views: LevelView[] = [
      zooExitView(host),
      bullCrossing(host),
      new ZooMissionUI(host),
      flamingoLandings(host),
      { camera: () => host.view.pull(0, 0, 0, 0), dispose: () => {} },
    ];
    if (!host.materials) return views;
    if (host.districts()) views.push(new Sanctuary(host));
    if (__QA_HOOKS__ && viewProbes.figures) views.push(new FarewellView(host), new DriveOffView(host));
    const landings = new L8FlamingoLandings(host.world);
    const gates = new L8Gates(host.world, host.materials);
    views.push(
      { object: landings, update: () => landings.update(host.world), dispose: () => landings.dispose() },
      {
        object: gates,
        update: () => gates.update(host.view.streetLevel && !!host.view.behind),
        courierOccluded: (camera, courier) => !host.world.entities.get(1)?.hidden && gates.courierOccluded(camera, courier),
        dispose: () => gates.dispose(),
      },
    );
    return views;
  },
};
