/**
 * Level 3 views: the highway checkpoint set-piece props and the station-attack camera (eased pull-back so the gate
 * streams stay on screen, and the wide rescue framing towards the army line).
 */
import { showTerraces, terraceKey } from './commerceWalls';
import { GateFilm } from './gateFilm';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l3AttackView, l3ViewScale } from '../data';
import { Street } from '../../../render/district/StreetPlanting';
import { occupiedGround } from './outskirts';
import { afternoon } from './afternoon';
import { porchBeds } from './porchBeds';
import { evidence } from './streetEvidence';
import { StationYard } from './StationYard';
import { StreetGate } from './StreetGate';
import { L3Props } from './L3Props';
import { objectiveDistance } from './objectiveDistance';
import { objectiveText } from '../../../presentation/objectiveText';
import { ThrownBodyTrail } from './ThrownBodyTrail';
import { livingSquadSpeaker } from '../collapse/squad';

class ObjectiveDistance implements LevelView {
  private readonly stop: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(({ mission, objective }) => {
      const distance = objectiveDistance(host.world);
      if (distance !== undefined && objective && mission.state.phase === 'playing' && host.world.entities.get(1))
        host.presentObjectiveText(objectiveText(mission, objective.text));
    });
  }
  update(): void {
    const mission = this.host.world.systems.missions;
    if (!mission) return;
    const reached = !!mission.state.l3?.crossedAt;
    if (reached || mission.state.marker === 'l3-route')
      this.host.presentMarker({ ring: { anchor: mission.def.anchors['l3-zone'], reached } });
  }
  dispose(): void { this.stop?.(); }
}

class LevelThreeCamera implements LevelView {
  private readonly film: GateFilm;
  private attackScale = 1;
  private readonly participants = new Set<number>();
  constructor(private readonly host: LevelViewHost) {
    this.film = new GateFilm(host);
  }
  update(): void {
    this.prepareConversation();
    const { view } = this.host;
    showTerraces(this.host.districts()?.artParts(terraceKey) ?? [], view.streetLevel ? view.camera.position : undefined);
    this.host.presentMarker({ hidden: false, scale: this.host.view.encounterScale });
    this.host.healthBars()?.setAlliedEntities(this.host.world.systems.missions?.state.l3?.squadIds ?? []);
  }
  lighting(courier: { x: number; z: number } | undefined): void {
    const lighting = this.host.lighting();
    if (courier && lighting && lighting.preset === 'smoky-afternoon') {
      const { camera, cameraTarget } = this.host.view;
      afternoon(lighting, courier.x, camera.position.distanceTo(cameraTarget));
    }
  }
  private prepareConversation(): void {
    const { world } = this.host, state = world.systems.missions?.state;
    this.participants.clear();
    if (world.scenario === 'L3' && state?.l3?.phase === 'yard' && state.subtitle?.id === 'L3.briefing') {
      const id = livingSquadSpeaker(world);
      if (id !== undefined) this.participants.add(id);
    }
    this.host.npcs()?.setConversationParticipants(this.participants);
  }
  fieldLights(): void { this.film.fieldLights(); }
  prewarm(): void { this.prepareConversation(); }
  overlay(): void {
    const world = this.host.world, state = world.systems.missions?.state.l3;
    if (!state) return;
    const at = state.barrierClosedAt;
    this.host.districts()?.updateBoomGates(at ? Math.max(0, 1 - (world.tick - at) / 42) : 1);
  }
  camera({ player, seconds }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const rescue =
      !!world.systems.missions?.state.l3?.finaleAt && !world.systems.missions.state.l3.barrierClosedAt && player.transform.x >= 195;
    // Brief l3-polish: the station attack pulls back (eased) so the streams at the gates are on screen while the courier holds the yard.
    this.attackScale += (l3ViewScale(world) - this.attackScale) * (1 - Math.exp(-4 * seconds));
    view.encounterScale = this.attackScale;
    view.encounterFreeZoom = !rescue && l3AttackView(world);
    // Brief l3-polish (the phone finale cropped the group at the right edge): a portrait screen pulls less toward the line, so
    // the courier and her group stay in frame next to the surge. In the yard fight the frame moves to the police line and
    // the crowd at the street gate rather than widening beyond the row's 1.5x attack view; it lets go as she runs out into the street.
    const yardAttack = l3AttackView(world);
    // Once the gate falls, follow her through it. At close zoom a pull back to the bars puts
    // her head under the objective on a retry and leaves her behind the subtitle on the way out.
    const fallback = world.systems.missions?.state.l3?.fallbackAt;
    const hold = fallback ? Math.max(0, 1 - (world.tick - fallback) / 45) : 1;
    const inYard = yardAttack ? 0.7 * hold * Math.max(0, Math.min(1, (-116 - player.transform.x) / 8)) : 0;
    view.pull(rescue ? 202 : -127.5, 0, rescue ? (view.camera.aspect < 1 ? 0.45 : 0.8) : inYard, rescue ? 1.6 : undefined);
    this.film.update();
  }
  dispose(): void {
    this.film.dispose();
    this.participants.clear();
    this.host.healthBars()?.setAlliedEntities([]);
  }
}

export const levelThreeViews: LevelViews = {
  hudWidget: (world, host) => {
    const root = document.createElement('div');
    return {
      root,
      prepare: () => { const distance = objectiveDistance(world); if (distance !== undefined) host.presentObjectiveDistance(distance); },
      update: () => {},
      dispose: () => root.remove(),
    };
  },
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new ObjectiveDistance(host), new ThrownBodyTrail(host)];
    if (host.world.scenario !== 'L3') return views;
    views.push(new LevelThreeCamera(host));
    if (host.materials) {
      const district = host.districts()?.world.districts[0];
      if (district) {
        const beds = porchBeds(district.decay.placements);
        const street = new Street(host, occupiedGround, 'summer', beds);
        views.push(street, new StationYard(host), new StreetGate(host), evidence(host));
      }
      const props = new L3Props(host.world, host.materials, host.quality() === 'low');
      views.push({
        object: props,
        load: () => props.load(),
        update: () => props.update(),
        fieldLights: () => props.fieldLights(host.lighting()?.field),
        diagnostics: () => props.diagnostics(),
        dispose: () => props.dispose(),
      });
    }
    return views;
  },
};
