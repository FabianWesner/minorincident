/** Level 9 views: the crossing and bus-route set-piece props, and the APC ramp jumps (wider while airborne, a thump on landing). */
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L9Props } from './L9Props';
import { l9Of } from '../access';

class LevelNineCamera implements LevelView {
  private landings = 0;
  constructor(private readonly host: LevelViewHost) {}
  camera({ steering }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const drive = l9Of(world.systems.missions)?.state.driving;
    view.airborne = steering && !!drive?.jump;
    if (drive && drive.jumped.length !== this.landings) {
      if (drive.jumped.length > this.landings) view.shake(0.8);
      this.landings = drive.jumped.length;
    }
  }
  dispose(): void {}
}

export const levelNineViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelNineCamera(host)];
    if (host.world.scenario === 'L9' && host.materials) {
      const props = new L9Props(host.world, host.materials);
      views.push({ object: props, load: () => props.load(), update: alpha => props.update(alpha), dispose: () => props.dispose() });
    }
    return views;
  },
};
