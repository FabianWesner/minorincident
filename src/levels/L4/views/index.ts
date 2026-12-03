/** Level 4 views: the military perimeter wall (added early, before the courier pin, and updated at the start of the frame). */
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { MilitaryPerimeter } from './MilitaryPerimeter';
import { corpseLayout } from '../../../render/characters/CorpseLayout';
import { objectiveView } from '../../../presentation/objectiveView';
import { dHypot } from '../../../core/deterministicMath';
import { l4 } from '../data';
import { l4Of } from '../access';

const corpseSearch = {
  groundRadii: Array.from({ length: 21 }, (_, ring) => (ring <= 5 ? ring * 0.2 : 1 + (ring - 5) * 0.6)),
  vehicleRadii: Array.from({ length: 31 }, (_, ring) => ring * 0.2),
  acceptAfterRing: 5,
  acceptedHeight: 0.05,
};

class FullFrameCinematics implements LevelView {
  private readonly stop: (() => void) | undefined;
  private readonly corpses: ReturnType<typeof corpseLayout> | undefined;
  constructor(private readonly host: LevelViewHost) {
    this.world = host.world;
    this.corpses = this.world.level?.id === 'L4' ? corpseLayout(this.world) : undefined;
    this.corpses?.configureGroundSearch(corpseSearch);
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(frame => ui.setFullFrame(frame.cinematic));
  }
  private readonly world: LevelViewHost['world'];
  async prewarm(): Promise<void> {
    if (this.world.level?.id === 'L4') await this.host.prewarmFutureVehicles([l4.tank.asset, l4.heli.asset]);
  }
  update(): void {
    const mission = this.world.systems.missions,
      door = mission?.def.anchors['l4-cellar-door'];
    const anchor = objectiveView(mission, undefined).ring.anchor;
    if (this.world.level?.id === 'L4' && mission?.def.id === 'L4')
      this.host.presentMarker({
        throughWalls: !!(
          mission.state.steps.hide?.status === 'active' &&
          door &&
          anchor &&
          dHypot(anchor.x - door.x, anchor.z - door.z) < 0.01
        ),
      });
  }
  dispose(): void {
    this.stop?.();
    this.corpses?.configureGroundSearch();
  }
}

export const levelFourViews: LevelViews = {
  create: (host, stage) => {
    if (stage === 'actors') return [new FullFrameCinematics(host)];
    if (stage !== 'early') return [];
    if (!host.world.systems.missions?.state.l4) return [];
    const perimeter = new MilitaryPerimeter(host.world);
    return [
      {
        object: perimeter,
        stage: 'early',
        prewarm: async () => {
          if (l4Of(host.world.systems.missions)) await host.actions()?.prewarmActions([l4.machineGun.id]);
        },
        update: () => {
          perimeter.update();
          const state = host.world.systems.missions?.state.l4;
          host.presentCourierOccupantVehicle(state?.seated ? state.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)] : undefined);
        },
        dispose: () => {
          host.presentCourierOccupantVehicle(undefined);
          perimeter.dispose();
        },
      },
    ];
  },
};
