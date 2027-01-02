import { armouryKey } from './armouryKey';
/** Level 4 views: the early frame hook (machine-gun prewarm, the courier seated in the bus) and the late district/street views. */
import { smallRoom } from '../../../render/View';
import { convoyWake } from './convoyWake';
import { barOut, CellarFilm } from './cellarFilm';
import { IssueFilm } from './issueFilm';
import { ConvoyFilm } from './convoyFilm';
import { cellarBar } from '../../../render/district/cellarBar';
import { cellarWalls } from '../../../render/district/cellarWalls';
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { Street } from '../../../render/district/StreetPlanting';
import { siegeLight, siegeRig } from './siegeLight';
import { ShopFloor } from '../../../render/district/ShopFloor';
import { peaceGarden } from './peaceGarden';
import { Fairhaven } from './Fairhaven';
import { SirenPost } from './sirenPost';
import { SirenBeacon } from './sirenBeacon';
import { sirenWidget } from './sirenWidget';
import { corpseLayout } from '../../../render/characters/CorpseLayout';
import { objectiveView } from '../../../presentation/objectiveView';
import { dHypot } from '../../../core/deterministicMath';
import { l4 } from '../data';
import { l4Of } from '../access';

const settleTicks = 96;

const corpseSearch = {
  groundRadii: Array.from({ length: 21 }, (_, ring) => (ring <= 5 ? ring * 0.2 : 1 + (ring - 5) * 0.6)),
  vehicleRadii: Array.from({ length: 31 }, (_, ring) => ring * 0.2),
  acceptAfterRing: 5,
  acceptedHeight: 0.05,
};

class FullFrameCinematics implements LevelView {
  private readonly stop: (() => void) | undefined;
  private readonly corpses: ReturnType<typeof corpseLayout> | undefined;
  private readonly convoy: ConvoyFilm;
  private readonly cellar: CellarFilm;
  private readonly issue: IssueFilm;
  readonly object: IssueFilm['object'];
  constructor(private readonly host: LevelViewHost) {
    this.world = host.world;
    this.convoy = new ConvoyFilm(host);
    this.cellar = new CellarFilm(host);
    this.issue = new IssueFilm(host);
    this.object = this.issue.object;
    this.corpses = corpseLayout(this.world);
    this.corpses?.configureGroundSearch(corpseSearch);
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(frame => ui.setFullFrame(frame.cinematic));
  }
  private readonly world: LevelViewHost['world'];
  async prewarm(): Promise<void> {
    // The wreck replaces the fuel truck at the line break. Warm its debris mask before Harbor Street.
    await this.host.prewarmFutureVehicles([l4.tank.asset, l4.heli.asset, 'decay.fuel-truck-crater']);
  }
  story() {
    const light = this.host.lighting();
    const state = this.world.systems.missions?.state.l4;
    if (light && state) light.panorama = !!state.seated || (!!state.arrivedAt && this.world.tick - state.arrivedAt < settleTicks);
  }
  private downstairs = false;
  camera() {
    const { view, world } = this.host;
    const cellar = world.systems.missions?.state.l4?.phase === 'cellar';
    // The street lens keeps its own heading even when the courier turns on the stairs.
    if (cellar && !this.downstairs && view.look) {
      const brace = world.systems.missions!.def.anchors['l4-brace'],
        p = world.entities.get(1)!.transform;
      view.look.turn(Math.atan2(brace.z - p.z, brace.x - p.x) - view.look.heading, 0.16 - view.look.pitch);
    }
    this.downstairs = cellar;
    view.setStreet(cellar ? smallRoom : 0);
    this.convoy.update();
    this.cellar.update();
    this.issue.update();
  }
  private readonly phase = { ash: 0, fire: 0 };
  lightRig() {
    const light = this.host.lighting();
    const state = this.world.systems.missions?.state.l4;
    if (light && light.preset === 'clear-afternoon' && state) {
      siegeRig(light, this.phase, this.world.tick, state.warAt, state.lineBreakAt);
    }
  }
  lighting() {
    const light = this.host.lighting();
    const state = this.world.systems.missions?.state.l4;
    if (light && light.preset === 'clear-afternoon' && state) {
      const { camera, cameraTarget } = this.host.view;
      siegeLight(light, camera.position.distanceTo(cameraTarget), this.phase);
    }
  }
  update(): void {
    const mission = this.world.systems.missions,
      door = mission?.def.anchors['l4-cellar-door'];
    const anchor = objectiveView(mission, undefined).ring.anchor;
    if (mission)
      this.host.presentMarker({
        throughWalls: !!(
          !this.host.view.streetLevel &&
          mission.state.steps.hide?.status === 'active' &&
          door &&
          anchor &&
          dHypot(anchor.x - door.x, anchor.z - door.z) < 0.01
        ),
      });
  }
  dispose(): void {
    this.stop?.();
    this.convoy.dispose();
    this.cellar.dispose();
    this.issue.dispose();
    this.corpses?.configureGroundSearch();
  }
}

export const levelFourViews: LevelViews = {
  hudWidget: sirenWidget,
  create: (host, stage) => {
    if (stage === 'actors') {
      const views: LevelView[] = [new FullFrameCinematics(host)];
      if (host.world.systems.missions?.state.l4 && host.materials && host.districts())
        views.push(
          new Street(host, (x, z) => x > -37 && x < 3 && z > -22 && z < 36, 'summer', peaceGarden),
          new Fairhaven(host),
          new SirenBeacon(host),
          new SirenPost(host),
          armouryKey(host),
          convoyWake(host),
          new ShopFloor(host),
          cellarWalls(host, 'int.basement-cellar', () => !!host.world.systems.missions?.state.l4?.descendAt),
          cellarBar(host, 'int.basement-cellar', () => {
            const at = host.world.systems.missions?.state.l4?.barredAt;
            return at ? barOut((host.world.tick - at) / 60) : undefined;
          }),
        );
      return views;
    }
    if (stage !== 'early') return [];
    if (!host.world.systems.missions?.state.l4) return [];
    // PO 2026-12-16: the military wall is gone; the early view keeps the machine-gun prewarm and the courier's seat in the bus.
    return [
      {
        stage: 'early',
        prewarm: async () => {
          if (l4Of(host.world.systems.missions)) await host.actions()?.prewarmActions([l4.machineGun.id]);
        },
        update: () => {
          const state = host.world.systems.missions?.state.l4;
          host.presentCourierOccupantVehicle(state?.seated ? state.convoyIds[l4.convoy.vehicles.findIndex(v => v.player)] : undefined);
        },
        dispose: () => {
          host.presentCourierOccupantVehicle(undefined);
        },
      },
    ];
  },
};
