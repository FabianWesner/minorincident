import { viewProbes } from '../../../presentation/ViewQa';
import { HangarView } from './HangarView';
import { ReleaseView } from './ReleaseView';
import { ClosingView } from './ClosingView';
import { smallRoom } from '../../../render/View';
import { l10PursuitOf } from '../services';
/**
 * Level 10 views: the finale perimeter, the ending montage (staged with the district panorama near the console,
 * built once the cure is installed), the epilogue panorama (dust column, overview model, cure tide and mist, panorama light),
 * the Mega reveal and epilogue camera, and the whole-district overview model the district view draws in the epilogue.
 */
import { Mesh, SphereGeometry, Vector2, Vector3 } from 'three/webgpu';
import { actionTraits } from '../../../data/actions/catalog';
import { footprint } from '../../../render/LightField';
import { corpseLayout } from '../../../render/characters/CorpseLayout';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { groundTide } from '../../../render/GroundTide';
import { resetCorn, updateCorn } from '../../../render/Corn';
import { bossWidget } from './bossWidget';
import { apcDamageModel } from '../../../render/apcDamage';
import { CrossingSite } from '../../../render/district/crossingSite/CrossingSite';
import { ArenaSwitch } from './ArenaSwitch';
import { Breakers } from './Breakers';
import { BossOverlay } from './BossOverlay';
import { epiloguePull } from '../LevelTenEpilogue';
import { CureRoad } from './CureRoad';
import { L10Perimeter } from './L10Perimeter';
import { L10Arena } from './L10Arena';
import { CureMist } from './CureMist';
import { MillOutlook } from './MillOutlook';
import { RoadsideCrows } from './RoadsideCrows';
import { SignalMill } from './SignalMill';
import { LevelTenEndingView } from './LevelTenEndingView';
import { LevelTenOverview } from './LevelTenOverview';
import { l10Of } from '../access';
import { l10EncountersOf } from '../services';
import { insideCureHangar } from '../data/story';
import { crashNight, eveningGrade, eveningProgress, eveningSun, healingGrade } from './cureLighting';
import { l10Framing, l10RoadFraming } from '../cameraFraming';
import { l10ClosingPoses } from '../closing';
import { closingStages } from './closingStages';
import { cureHangar } from '../data/story';
import type { StagedActorMotion, TalkGesture } from '../../../render/npc/RoutineProps';
import { workMotion } from './workMotion';
import { waitingIdle } from '../../../render/npc/waitingIdle';
import { dHypot } from '../../../core/deterministicMath';
import type { Clip } from '../../../render/npc/civilian/shared';
import type { InstancedGroup } from '../../../render/InstancedGroup';
import type { Object3D } from 'three/webgpu';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The cure route's district set pieces and lighting: the pedestal canister leaves with the courier, the dispersal machinery
 * runs once the cure is released, the warning effigies sway, the billboard falls and the field hospital opens at their
 * encounters; the dispersal road's dust and the evening grade are the frame's final lighting write. */
const tideSearchRadii = Array.from({ length: 23 }, (_, ring) => ring * 0.4);
const tideSearch = { groundRadii: tideSearchRadii, vehicleRadii: tideSearchRadii, acceptAfterRing: 10 };

class LevelTenSetPieces implements LevelView {
  private tideActive = false;
  private readonly obstacles = new Map<number, readonly { x: number; z: number }[]>();
  private readonly gestures = new Map<number, TalkGesture>();
  private readonly motions = new Map<number, StagedActorMotion>();
  private readonly poses = new Map<number, import('../../../sim/world/types').Transform>();
  private readonly idleClips = new Map<number, Clip>();
  private readonly conversations = new Set<number>();
  private readonly torchLens = new Vector3();
  private readonly torchAim = new Vector2();
  constructor(private readonly host: LevelViewHost) {
    this.preparePoses();
  }
  async prewarm(): Promise<void> {
    const crowd = this.host.crowd();
    crowd?.startStreaming();
    await crowd?.ready();
    this.prepareConversation();
  }
  update(): void {
    const world = this.host.world;
    updateCorn(world);
    this.preparePoses();
    this.prepareConversation();
    const state = world.systems.missions?.state;
    this.host
      .character()
      ?.showStoryProp(!!(state?.items.includes('cure-canister') && state.states['cure-carried'] && !state.states['cure-installed']));
    for (const id of l10EncountersOf(world)?.state.convoyCrates ?? [])
      this.host.interactions()?.presentInteraction(id, { assetId: 'prop.crates' });
    const tide = !!world.systems.missions?.state.cureFront;
    if (tide !== this.tideActive) {
      this.tideActive = tide;
      corpseLayout(world).configureGroundSearch(tide ? tideSearch : undefined);
    }
    const npcs = this.host.npcs();
    npcs?.setCompanionRestDelay(tide ? 0.8 : 4);
  }
  private preparePoses(): void {
    const world = this.host.world,
      state = world.systems.missions?.state;
    this.poses.clear();
    if (state?.epilogue && state.counters['epilogue-ticks'] >= 45 * 60)
      for (const [id, pose] of l10ClosingPoses(world)) this.poses.set(id, pose);
    this.host.npcs()?.setStagedPoses(this.poses);
  }
  private prepareConversation(): void {
    const world = this.host.world,
      voss = world.systems.missions?.state.actors['hangar-voss'];
    this.obstacles.clear();
    this.gestures.clear();
    this.motions.clear();
    this.idleClips.clear();
    this.conversations.clear();
    if (voss !== undefined) this.obstacles.set(voss, [cureHangar.canister, cureHangar.terminal]);
    const state = world.systems.missions?.state,
      tick = state?.counters['hangar-line-ticks'] ?? 0;
    if (state?.subtitle?.id === 'L10.voss-delivery' && tick >= 300 && tick < 480) {
      const gesture: TalkGesture = { clip: 'npc-gesture', yaw: 0, weight: Math.min(1, (tick - 300) / 30, (480 - tick) / 30) };
      for (const entity of world.entities.iterate()) if (entity.civilian) this.gestures.set(entity.id, gesture);
    }
    if (state)
      for (const role of ['hangar-researcher', 'hangar-guard-west', 'hangar-guard-east']) {
        const entity = world.entities.get(state.actors[role]);
        if (entity && entity.health.current > 0) this.motions.set(entity.id, workMotion(entity, world.tick));
      }
    if (state)
      for (const role of ['voss', 'ruiz', 'researcher', 'sam', 'guard-west', 'guard-east']) {
        const entity = world.entities.get(state.actors[`hangar-${role}`]),
          c = entity?.civilian;
        if (entity && c && entity.health.current > 0)
          this.idleClips.set(
            entity.id,
            waitingIdle(entity.id, c.ally ? 'rifle' : entity.appearance?.handProp, c.state === 'hide' || c.state === 'flee'),
          );
      }
    if (state) {
      const player = world.entities.get(1)?.transform,
        line = state.counters['hangar-line'];
      if (
        state.steps['research-hangar']?.status === 'active' &&
        player &&
        dHypot(player.x - cureHangar.entrance.x, player.z - cureHangar.entrance.z) < 18 &&
        voss !== undefined
      )
        this.conversations.add(voss);
      if (state.steps.research?.status === 'active')
        for (const [role, from, to] of [
          ['voss', 0, 8],
          ['ruiz', 4, 5],
          ['sam', 6, 9],
        ] as const) {
          const id = state.actors[`hangar-${role}`];
          if (id !== undefined && line >= from && line <= to) this.conversations.add(id);
        }
    }
    this.host.npcs()?.setConversationObstacles(this.obstacles);
    this.host.npcs()?.setTalkGestures(this.gestures);
    this.host.npcs()?.setStagedMotions(this.motions);
    this.host.npcs()?.setIdleClips(this.idleClips);
    this.host.npcs()?.setConversationParticipants(this.conversations);
  }
  fieldLights(): ReturnType<typeof footprint> | undefined {
    const { world } = this.host,
      lighting = this.host.lighting(),
      actions = this.host.actions();
    if (!lighting) return;
    const loadout = world.systems.combat?.runner.loadout;
    const on =
      !world.systems.missions?.state.states['cure-released'] &&
      !world.systems.mountedGun?.mounted &&
      !!(loadout && actionTraits(loadout.current(loadout.state.selectedSide).id)?.view?.torch);
    actions?.showRifleTorch(on);
    if (!on) return;
    lighting.headlampOn.value = 1;
    if (!actions?.rifleTorchBeam(this.torchLens, this.torchAim)) return;
    lighting.headlampAim.value.copy(this.torchAim);
    if (!lighting.field.active || !this.host.character()?.visible || !world.entities.get(1)) return;
    const light = footprint({
      type: 'spot',
      color: 'light_led_white',
      intensity: 9,
      range: 18,
      angle: 48,
      flicker: 'none',
      shadow: 'hero',
      position: [this.torchLens.x, this.torchLens.y, this.torchLens.z],
      direction: [this.torchAim.x, -0.3, this.torchAim.y],
    });
    light.id = 'headlamp';
    lighting.field.push(light);
    return light;
  }
  private evening = 0;
  private night = 0;
  scenery(): void {
    const { world } = this.host,
      districts = this.host.districts(),
      state = world.systems.missions?.state;
    const rig = this.host.lighting();
    const x = world.entities.get(1)?.transform.x ?? this.host.view.focus.x;
    this.evening = eveningProgress(x, !!state?.cureFront);
    this.night = crashNight(x, !!state?.cureFront);
    const courier = world.entities.get(1);
    this.host.view.setStreet(courier && insideCureHangar(courier.transform, -2) ? smallRoom : 0, this.night > 0 ? -this.night : this.evening);
    if (rig) eveningSun(rig, this.evening, this.night);
    if (!districts) return;
    if (this.host.world.entities.get(1)?.survivor)
      districts.hideAsset('prop.cure-canister-pedestal', !!state?.items.includes('cure-canister'));
    if (state) districts.setMachineryActive(!!state.states['cure-released']);
    const encounters = l10EncountersOf(world);
    if (!encounters) return;
    const fallAt = encounters.state.billboardFallAt,
      openAt = encounters.state.hospitalOpenAt;
    const fall = fallAt === undefined ? 0 : clamp01((world.tick - fallAt) / 60),
      open = openAt === undefined ? 0 : clamp01((world.tick - openAt) / 30);
    // The warning effigies sway gently from the gantry at a deterministic simulation phase.
    districts.eachPlacement('prop.l10-warning-effigy', (_ref, groups, i) => {
      const sway = Math.sin(world.tick / 90 + i * 1.7) * 0.08;
      for (const group of groups) group.pose('swing', sway, _ref, 'z');
    });
    // The authored billboard tilts around its feet as the encounter opens.
    districts.eachPlacement('prop.l10-cure-billboard', ref => {
      if (ref.userData.placementId !== 'D-CURE/l10-setpiece-billboard-frame' || ref.userData.cureBillboardFall === fall) return false;
      ref.userData.cureBillboardFall = fall;
      ref.rotation.z = (Math.PI / 2) * fall;
      ref.updateMatrix();
      return true;
    });
    // Each tent entrance opens at the hospital encounter, including streamed LODs.
    districts.eachPlacement('prop.l10-field-tent', (ref: Object3D, groups: readonly InstancedGroup[]) => {
      if (ref.userData.cureHospitalOpen === open) return;
      ref.userData.cureHospitalOpen = open;
      for (const group of groups) {
        group.pose('flapL', (-Math.PI / 2) * open, ref);
        group.pose('flapR', (Math.PI / 2) * open, ref);
      }
    });
  }
  lighting(courier: { x: number; z: number } | undefined): void {
    const rig = this.host.lighting();
    if (rig) eveningGrade(rig, this.evening, courier?.x ?? this.host.view.focus.x, this.night);
  }
  dispose(): void {
    resetCorn();
    this.obstacles.clear();
    this.gestures.clear();
    this.motions.clear();
    this.poses.clear();
    this.idleClips.clear();
    this.conversations.clear();
    this.host.actions()?.showRifleTorch(false);
    const npcs = this.host.npcs();
    npcs?.setCompanionRestDelay(4);
    if (this.tideActive) corpseLayout(this.host.world).configureGroundSearch();
  }
}

/** The companion carries the recovered toy through the finale. */
class CompanionToy implements LevelView {
  private readonly geometry = new SphereGeometry(0.11, 10, 6);
  private readonly pickupGeometry = new SphereGeometry(0.14, 12, 8);
  private readonly pickups = new Map<number, Mesh>();
  private ball: Mesh | undefined;
  constructor(private readonly host: LevelViewHost) {}
  scenery(): void {
    const { world, materials } = this.host,
      state = world.systems.missions?.state;
    if (!materials) return;
    for (const entity of world.entities.iterate()) {
      if (entity.pickup && 'kind' in entity.pickup && entity.pickup.item === 'corgi-toy') {
        const object = this.host.interactions()?.entityObject(entity);
        if (object) {
          let mesh = this.pickups.get(entity.id);
          if (!mesh) {
            mesh = new Mesh(this.pickupGeometry, materials.get('backpackTeal'));
            mesh.position.y = 0.14;
            this.pickups.set(entity.id, mesh);
          }
          if (mesh.parent !== object) {
            for (const child of [...object.children]) if (child.name !== 'pickup-ring') child.removeFromParent();
            object.add(mesh);
          }
        }
      }
      if (!entity.companion || !state?.items.includes('corgi-toy')) continue;
      const head = this.host.npcs()?.headOf(entity.id);
      if (!head) continue;
      this.ball ??= new Mesh(this.geometry, materials.get('backpackTeal'));
      if (this.ball.parent !== head) {
        head.add(this.ball);
        this.ball.position.set(0.28, -0.08, 0);
      }
      this.ball.visible = !state.epilogue || state.epilogue.phase === 'thanks';
    }
  }
  dispose(): void {
    this.ball?.removeFromParent();
    for (const mesh of this.pickups.values()) mesh.removeFromParent();
    this.pickupGeometry.dispose();
    this.geometry.dispose();
  }
}

class LevelTenEnding implements LevelView {
  private ending: LevelTenEndingView | null = null;
  private panoramaStaged = false;
  constructor(private readonly host: LevelViewHost) {}
  /** Runs after the shared cure-front dust write; the shared frame reset the panorama, overview and dust cinematic. */
  story(): void {
    const { world, materials, scene, view } = this.host;
    const tide = world.systems.missions?.state.cureFront;
    groundTide.radius.value = tide?.radius ?? -1;
    if (tide) groundTide.origin.value.set(tide.fronts[0].x, tide.fronts[0].z);
    const consoleAt = world.systems.missions?.def.anchors['cure-console'];
    if (!this.panoramaStaged && consoleAt && world.systems.chunks?.resident(consoleAt.x, consoleAt.z)) {
      const root = this.host.districts()?.prepareOverview();
      if (root) {
        this.panoramaStaged = true;
        this.host.stageWarmup(root);
      }
    }
    if (world.systems.missions?.state.states['cure-installed'] && materials && !this.ending) {
      this.ending = new LevelTenEndingView(world, scene, materials, model => this.host.warmHidden(model), this.host.quality() === 'low');
      scene.add(this.ending);
    }
    this.ending?.update(view);
    const front = world.systems.missions?.state.cureFront;
    const pull = front ? epiloguePull(front.elapsed) : 0;
    const panorama = pull > 0 && world.systems.missions?.state.epilogue?.phase !== 'thanks';
    groundTide.cinematic.value = panorama ? pull : 0;
    const districts = this.host.districts();
    if (districts) {
      districts.overview =
        !!front &&
        pull > 0 &&
        view.camera.position.distanceTo(view.cameraTarget) > 250 &&
        world.systems.missions?.state.epilogue?.phase !== 'thanks';
      const bounds = world.systems.districts?.nav;
      if (front && bounds && panorama) {
        const { x, z } = front.fronts[0];
        const distance = Math.hypot(
          Math.max(Math.abs(bounds.min[0] - x), Math.abs(bounds.max[0] - x)),
          Math.max(Math.abs(bounds.min[1] - z), Math.abs(bounds.max[1] - z)),
        );
        const radius = 120 + distance * 1.1 * pull;
        (districts.overviewModel as LevelTenOverview | undefined)?.setCureTide(x, z, radius);
        groundTide.radius.value = radius;
      }
    }
    const lighting = this.host.lighting();
    if (lighting) lighting.panorama = !!front && pull > 0 && world.systems.missions?.state.epilogue?.phase !== 'thanks';
  }
  /** The dust lights what it heals: it comes from before the people, not from the evening sun behind them. */
  scenery(): void {
    if (this.ending?.light !== undefined) this.host.lighting()?.direction.value.set(0.45, 0.55, 0.7).normalize();
  }
  lighting(): void {
    const rig = this.host.lighting(),
      light = this.ending?.light;
    if (rig && light !== undefined) healingGrade(rig, light);
  }
  courierPose(): { x: number; z: number; yaw: number } | undefined {
    return this.ending?.rosaCourierPose();
  }
  dispose(): void {
    this.ending?.dispose();
    this.ending = null;
  }
}

/** The Mega reveal leans toward the Mega with the courier near the centre; the epilogue pulls to its camera target. */
class LevelTenCamera implements LevelView {
  private revealFraming = false;
  private readonly focus = new Vector3();
  private readonly offset = new Vector3();
  constructor(private readonly host: LevelViewHost) {}
  camera({ player }: LevelCameraFrame): void {
    const { world, view } = this.host;
    // During the playable release beat the camera eases back so the dust column and the tide are in frame.
    const released = world.systems.missions?.state.cureFront?.elapsed;
    if (released !== undefined && released < 8 * 60) {
      const k = Math.min(1, released / 120);
      view.epilogueScale = 1 + 1.3 * k * k * (3 - 2 * k);
    }
    const reveal = world.systems.missions?.state.states['mega-reveal-active'] ? l10PursuitOf(world)?.entity() : null;
    if (view.streetPreview) view.streetCutaway = !!reveal || released !== undefined;
    if (reveal && !view.spot) {
      const at = player.transform;
      // Lean toward the Mega but keep the courier near the centre (she was pushed off screen while being attacked).
      const dx = reveal.transform.x - at.x,
        dz = reveal.transform.z - at.z,
        lean = Math.min(0.35, 6 / Math.max(1, Math.hypot(dx, dz)));
      this.focus.set(at.x + dx * lean, 0.8, at.z + dz * lean);
      this.offset.setFromSphericalCoords(Math.max(13, view.radius), view.polar, view.azimuth);
      view.cinematic({
        position: this.focus.clone().add(this.offset).toArray() as [number, number, number],
        target: this.focus.toArray() as [number, number, number],
      });
      this.revealFraming = true;
    } else if (this.revealFraming) {
      this.revealFraming = false;
      view.follow();
    }
    const mission = world.systems.missions;
    if (mission && l10Of(mission)) {
      const ending = mission.state.epilogue;
      const pull = ending ? epiloguePull(mission.state.counters['epilogue-ticks']) : 0;
      const target = mission.def.anchors['epilogue-camera-target'] ?? player.transform;
      view.pull(target.x, target.z, 0.4 * pull);
      // Warm only the authored finale camera neighbourhood before its later widening reveals close tiers.
      if (ending) this.host.prepareAround(ending, target, 32);
    }
  }
  dispose(): void {
    this.host.view.streetCutaway = false;
  }
}

export const levelTenViews: LevelViews = {
  /** L9's burning APC at the crash site keeps the staged armour deformation it is drawn with in L9's last frame. */
  vehicleDamageModel: apcDamageModel,
  hudWidget: bossWidget,
  create: (host, stage) => {
    if (stage === 'early') {
      const heroes = new Map<number, import('../../../render/levelView').StagedHero>();
      const sync = (): void => {
        host.presentCourierStage(closingStages(host.world, heroes));
        host.presentHeroStages(heroes);
      };
      sync();
      return [
        {
          stage: 'early',
          update: sync,
          prewarm: sync,
          dispose: () => {
            heroes.clear();
            host.presentHeroStages(heroes);
            host.presentCourierStage(undefined);
          },
        },
      ];
    }
    if (stage === 'setup') {
      const qa = host.wideFraming();
      const wide =
        qa && qa.every(Number.isFinite) ? { scale: qa[0] ?? l10RoadFraming.scale, fovDeg: qa[1] ?? l10RoadFraming.fovDeg } : l10RoadFraming;
      host.view.framing = (x, z) => {
        const state = host.world.systems.missions?.state;
        return l10Framing(x, z, !!state && (!!state.states['cure-installed'] || !!state.epilogue), wide);
      };
      return [
        {
          dispose: () => {
            host.view.framing = null;
          },
        },
      ];
    }
    if (stage !== 'actors') return [];
    const views: LevelView[] = [];
    if (host.materials) {
      const perimeter = new L10Perimeter(host.world, host.materials);
      views.push({ object: perimeter, update: () => perimeter.update(), dispose: () => perimeter.dispose() });
      const arena = new L10Arena(host.world, host.materials);
      views.push({ object: arena, update: () => arena.update(), dispose: () => arena.dispose() });
    }
    views.push(
      new LevelTenSetPieces(host),
      new BossOverlay(host),
      new CompanionToy(host),
      new ArenaSwitch(host),
      new Breakers(host),
      new LevelTenEnding(host),
      new LevelTenCamera(host),
      new CureMist(host),
    );
    if (__QA_HOOKS__ && viewProbes.figures) views.push(new HangarView(host), new ReleaseView(host), new ClosingView(host));
    if (host.materials && host.districts()?.world.districts[0]?.layout.roads.edges.length) views.push(new CureRoad(host));
    // L10 opens on L9's crash site: the same river, banks, far-bank run-off and the span's fallen bays (PO 2026-12-17).
    if (host.materials) views.push(new SignalMill(host), new RoadsideCrows(host));
    views.push(new MillOutlook(host));
    if (host.materials && host.districts()) views.push(new CrossingSite(host, { fallen: true }));
    return views;
  },
  overview: world => new LevelTenOverview(world),
};
