/**
 * Level 3 views: the highway checkpoint set-piece props and the station-attack camera (eased pull-back so the gate
 * streams stay on screen, and the wide rescue framing towards the army line).
 */
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l3, l3AttackView } from '../data';
import { L3Props } from './L3Props';
import { objectiveDistance } from './objectiveDistance';
import { objectiveText } from '../../../presentation/objectiveText';
import { ThrownBodyTrail } from './ThrownBodyTrail';

class ObjectiveDistance implements LevelView {
  private readonly stop: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(({ mission, objective }) => {
      const distance = objectiveDistance(host.world);
      if (distance !== undefined && objective && mission.state.phase === 'playing' && host.world.entities.get(1))
        ui.showObjectiveDistance(objectiveText(mission, objective.text), distance);
    });
  }
  update(): void {
    const mission = this.host.world.systems.missions;
    if (!mission || this.host.world.level?.id !== 'L3') return;
    const reached = !!mission.state.l3?.crossedAt;
    if (reached || mission.state.marker === 'l3-route')
      this.host.presentMarker({ ring: { anchor: mission.def.anchors['l3-zone'], reached } });
  }
  dispose(): void { this.stop?.(); }
}

class LevelThreeCamera implements LevelView {
  private attackScale = 1;
  private readonly participants = new Set<number>();
  constructor(private readonly host: LevelViewHost) {}
  update(): void {
    this.prepareConversation();
    this.host.presentMarker({ hidden: false, scale: this.host.view.encounterScale });
    this.host.healthBars()?.setAlliedEntities(this.host.world.systems.missions?.state.l3?.squadIds ?? []);
  }
  private prepareConversation(): void {
    const { world } = this.host, state = world.systems.missions?.state;
    this.participants.clear();
    if (world.level?.id === 'L3' && world.scenario === 'L3' && state?.l3?.phase === 'yard' && state.subtitle?.id === 'L3.briefing') {
      const id = state.l3.squadIds[0];
      if (id !== undefined) this.participants.add(id);
    }
    if (world.level?.id === 'L3') this.host.npcs()?.setConversationParticipants(this.participants);
  }
  prewarm(): void { this.prepareConversation(); }
  overlay(): void {
    const world = this.host.world, state = world.systems.missions?.state.l3;
    if (world.level?.id !== 'L3' || !state) return;
    const at = state.barrierClosedAt;
    this.host.districts()?.updateArmyBoom(at ? Math.max(0, 1 - (world.tick - at) / 42) : 1);
  }
  camera({ player, seconds }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const rescue =
      !!world.systems.missions?.state.l3?.finaleAt && !world.systems.missions.state.l3.barrierClosedAt && player.transform.x >= 195;
    // Brief l3-polish: the station attack pulls back (eased) so the streams at the gates are on screen while the courier holds the yard.
    this.attackScale += ((rescue ? 3.3 : l3AttackView(world) ? l3.attack.viewScale : 1) - this.attackScale) * (1 - Math.exp(-4 * seconds));
    view.encounterScale = this.attackScale;
    view.encounterFreeZoom = !rescue && l3AttackView(world);
    // Brief l3-polish (the phone finale cropped the group at the right edge): a portrait screen pulls less toward the line, so
    // the courier and her group stay in frame next to the surge. In the yard fight the frame pulls partway toward the east
    // gate rather than widening beyond the row's 1.5x attack view or adding a directional player hint.
    const yardAttack = l3AttackView(world);
    view.pull(rescue ? 202 : -130, 0, rescue ? (view.camera.aspect < 1 ? 0.45 : 0.8) : yardAttack ? 0.55 : 0, rescue ? 1.6 : undefined);
  }
  dispose(): void { this.participants.clear(); this.host.healthBars()?.setAlliedEntities([]); }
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
    const views: LevelView[] = host.world.level?.id === 'L3' ? [new ObjectiveDistance(host), new ThrownBodyTrail(host)] : [];
    if (host.world.scenario !== 'L3') return views;
    views.push(new LevelThreeCamera(host));
    if (host.materials) {
      const props = new L3Props(host.world, host.materials);
      views.push({ object: props, load: () => props.load(), update: () => props.update(), dispose: () => props.dispose() });
    }
    return views;
  },
};
