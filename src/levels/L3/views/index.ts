/**
 * Level 3 views: the highway checkpoint set-piece props and the station-attack camera (eased pull-back so the gate
 * streams stay on screen, and the wide rescue framing towards the army line).
 */
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l3, l3AttackView } from '../data';
import { L3Props } from './L3Props';

class LevelThreeCamera implements LevelView {
  private attackScale = 1;
  constructor(private readonly host: LevelViewHost) {}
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
  dispose(): void {}
}

export const levelThreeViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L3') return [];
    const views: LevelView[] = [new LevelThreeCamera(host)];
    if (host.materials) {
      const props = new L3Props(host.world, host.materials);
      views.push({ object: props, load: () => props.load(), update: () => props.update(), dispose: () => props.dispose() });
    }
    return views;
  },
};
