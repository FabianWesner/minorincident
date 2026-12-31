import { streetStage } from '../../../render/game/streetViews';
import { morningSky } from './morning';
import { deferred } from '../../../presentation/deferred';
import { viewProbes } from '../../../presentation/ViewQa';
import { ease } from '../../../render/characters/motion/pose';
import { parcelGrip } from './parcelGrip';
import { ParcelShots } from './parcelShots';
import { palette } from '../../../data/palette';
/**
 * Level 1 views: the fire station bay shutter that rolls down behind the courier at the end of the level, the lab
 * accident (LabAccidentView) and the L1 music arc director (L1Arc) that the audio service builds for this level.
 */
import { BoxGeometry, Color, Group, Mesh, Vector3 } from 'three/webgpu';
import { ParcelCompanion } from './parcelCompanion';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { ticks } from '../../../core/maths';
import { l1v2 } from '../data';
import { anchorLookup } from './labAccidentWindows';
import { L1ArcDirector } from './L1Arc';
import { LabAccidentView } from './LabAccidentView';
import { Greeting } from '../../../render/characters/motion/briefingPose';
import { Frontages } from './Frontages';
import { DeliveryExit, deliveryLook, deliveryStep } from '../../../render/characters/motion/handoff';
import { rollerTrim } from '../../../render/district/bayTrim';
import { frontGardens } from './frontGardens';
import { Street } from '../../../render/district/StreetPlanting';
import { onboardingWidget } from './onboardingWidget';
import { parcelAccepted } from './completedObjective';

/** Courier staging, the story lens and the bay closing after the player enters. */
const amber = new Color(palette.corgiOrange);
const skylight = new Color(palette.lavenderLight);
const shade = new Color(palette.lavenderShadow);
const morning = new Color(palette.canvasTan);
class DeliveryView implements LevelView {
  private shutter: Group | null = null;
  private closedAt: number | null = null;
  private framing = false;
  private readonly companion = new ParcelCompanion();
  private readonly delivery = new DeliveryExit();
  private readonly partnerPoses = new Map<number, import('../../../render/npc/RoutineProps').StagedPose>();
  private briefingTick = -Infinity;
  private readonly welcome = new Greeting();

  private readonly focus = new Vector3();
  private readonly offset = new Vector3();
  private readonly parcel?: ParcelShots;
  private sharp = false;
  constructor(private readonly host: LevelViewHost) {
    if (__QA_HOOKS__ && viewProbes.figures) this.parcel = new ParcelShots(host);
  }
  lighting(): void {
    const light = this.host.lighting();
    if (!light) return;
    const { values, nodes } = light.look;
    light.rimColor.value.set(palette.windowGlow);
    light.heroRim.value = Math.max(light.heroRim.value, 0.43);
    light.rim.value = Math.max(light.rim.value, 0.16);
    light.skyAmbient.value.set(values.skyAmbient).lerp(skylight, 0.19);
    light.groundAmbient.value.set(values.groundAmbient).lerp(amber, 0.22);
    nodes.gradeShadow.value.set(values.gradeShadow).lerp(shade, 0.44);
    nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(morning, 0.46);
  }
  frame(seconds: number): void {
    if (this.host.world.systems.missions?.state.phase === 'briefing') this.welcome.seconds += seconds;
  }
  private arrival() {
    const { world } = this.host;
    const waiting = world.systems.missions?.state.phase === 'briefing';
    if (waiting) this.briefingTick = world.tick;
    const since = Math.max(0, world.tick - this.briefingTick);
    this.welcome.leave(since);
    const npcs = this.host.npcs();
    if (npcs) npcs.greeting = this.welcome.release ? this.welcome : undefined;
    if (!this.welcome.release) return;
    const pose = world.entities.get(1)?.survivor;
    if (!pose || pose.attack || world.inputFrame.strafe || !['idle', 'walk', 'run'].includes(pose.animation)) return;
    return { pose: { ...pose, greeting: this.welcome }, facingYaw: waiting ? -0.34 : undefined, snapFacing: waiting };
  }
  private response() {
    const { world } = this.host;
    const npcs = this.host.npcs();
    if (npcs) {
      npcs.noise = undefined;
      npcs.setAlarm();
    }
    const story = world.systems.missions?.state.l1;
    if (story?.phase !== 'accident') return;
    const at = story.flickerAt + ticks(l1v2.accident.eventAtS.blast);
    const shieldPhase = (world.tick - at) / 146;
    const vent = anchorLookup(world.systems)('lab-smoke-vent');
    const since = world.tick - story.flickerAt;
    const bell = since - ticks(l1v2.accident.eventAtS.smoke);
    if (npcs && vent && bell < 180) npcs.setAlarm({ bell: bell >= 0, age: bell >= 0 ? bell : since, source: vent });
    if (shieldPhase < 0 || shieldPhase >= 1) return;
    if (npcs && vent) npcs.noise = { tick: world.tick - at, source: vent };
    const player = world.entities.get(1)!;
    const pose = player.survivor;
    if (!pose || player.riding || pose.attack || world.inputFrame.strafe) return;
    // Sample the event clock so a large frame step cannot lose the
    // reaction. A moving courier keeps her stride underneath it.
    if (!vent || Math.hypot(player.transform.x - vent.x, player.transform.z - vent.z) > 12) return;
    if (pose.animation === 'idle' || pose.animation === 'walk' || pose.animation === 'run') return { pose: { ...pose, shieldPhase } };
  }
  /** Before the film's own lens, and where it finds no place: the game's camera on the scene. */
  private frameBeat(beat: { fx: number; fz: number } | null | undefined) {
    const { world, view } = this.host;
    if (beat && world.storyLock && !view.spot) {
      this.focus.set(beat.fx, 0.8, beat.fz);
      this.offset.setFromSphericalCoords(13, view.polar, view.azimuth);
      const position = this.offset.add(this.focus).toArray();
      const target = this.focus.toArray();
      view.cinematic({ position, target });
      this.framing = true;
    } else if (this.framing) {
      this.framing = false;
      view.follow();
    }
  }
  /** The dog, a passer-by or a door leaf in the way defers either of them on every walk, out and back. They stay in the picture. */
  private keepInPicture() {
    const { world } = this.host,
      l1 = world.systems.missions?.state.l1;
    for (const id of [l1?.clerkId, l1?.techId]) {
      const walks = id ? world.entities.get(id) : undefined;
      if (walks && deferred(walks)) this.partnerPoses.set(walks.id, walks.transform);
    }
  }
  private towards(from: { x: number; z: number }, step: { x: number; z: number } | undefined, to: { x: number; z: number }) {
    return -Math.atan2(to.z - from.z - (step?.z ?? 0), to.x - from.x - (step?.x ?? 0));
  }
  camera({ companionId }: LevelCameraFrame): void {
    const { world, view } = this.host;
    this.parcel?.update();
    const sharp = !!view.filmShot || !!(view.streetPreview && view.perspective && view.perspective.mode !== 'game');
    if (sharp !== this.sharp) {
      this.sharp = sharp;
      this.host.postEffect(effect => effect.setDof(!sharp));
    }
    const beat = world.systems.missions?.state.l1?.beat;
    // The simulation locks input but keeps the player's approach heading.
    // Let the courier turn to her partner for the visual exchange.
    const player = world.entities.get(1);
    const partner = (world.storyLock || (view.filmShot && this.parcel?.lingering(world.tick))) && beat?.actor ? world.entities.get(beat.actor) : undefined;
    const at = partner?.transform;
    const pose = player?.survivor;
    const mission = world.systems.missions?.state.l1;
    const story = partner?.civilian?.story;
    const leaving = story?.clip === 'npc-carry' ? world.tick - story.start : undefined;
    const step =
      player && mission && beat?.id === 'handover'
        ? deliveryStep(player.transform, mission.hx, mission.hz, world.tick - beat.start, leaving)
        : player && beat?.id === 'pickup' && partner
          ? this.parcel?.step(world.tick, player.transform)
          : undefined;
    const handingOver = beat?.id === 'handover' && partner;
    const look =
      handingOver && player && story && at ? deliveryLook(story, world.tick, mission?.say?.until, player.transform, step, at) : undefined;
    this.companion.update(world.tick, world.entities.get(companionId), handingOver ? player?.transform : undefined);
    this.host.presentHeroStages(this.companion.stages);
    if (handingOver || (partner && step)) this.delivery.hold(world.tick, partner!.id, step, look);
    const exit =
      !handingOver && !(partner && step)
        ? this.delivery.sample(
            world.tick,
            world.storyLock ? undefined : mission?.handoverAt && !mission.delivered ? mission.techId : mission?.clerkId || undefined,
          )
        : undefined;
    // When the player stops on the last route tile, the simulation
    // defers admission of the technician. The backward step clears
    // this space on screen. Only stage this specific locked partner.
    this.partnerPoses.clear();
    this.keepInPicture();
    if (
      step &&
      player &&
      partner &&
      at &&
      story &&
      !partner.pendingAdmission?.hidden &&
      (story.clip === 'npc-sign' || story.clip === 'npc-glance' || partner.pendingAdmission)
    ) {
      const yaw = -Math.atan2(player.transform.z + step.z - at.z, player.transform.x + step.x - at.x);
      this.partnerPoses.set(partner.id, { ...at, yaw: story.clip === 'npc-carry' || story.clip === 'npc-walk' ? at.yaw : yaw });
    }
    if (view.filmShot && handingOver && at && this.parcel && story?.clip === 'npc-walk') {
      // The final nav tile is below the sill. Keep him on the landing until he stops.
      const rise = ease(-128, -111, this.parcel.contactAge);
      this.partnerPoses.set(handingOver.id, { ...at, y: at.y + rise * (1.1 - at.y) });
    }
    const contact = view.filmShot && player && partner && at && this.parcel
      ? parcelGrip(player.transform, at, step, this.parcel.contactAge, !!handingOver)
      : undefined;
    if (contact && partner && at) {
      const pose = { ...(this.partnerPoses.get(partner.id) ?? at), bracedWrists: contact.bracedWrists };
      if (handingOver) {
        const reach = 0.18 * contact.box.grip;
        pose.x -= Math.sin(contact.box.yaw) * reach;
        pose.z -= Math.cos(contact.box.yaw) * reach;
      }
      this.partnerPoses.set(partner.id, pose);
    }
    if (view.filmShot && beat?.id === 'pickup' && partner && at && story?.clip === 'npc-wave') this.partnerPoses.set(partner.id, { ...at, waveAt: story.start });
    const stays = view.filmShot && player && at && beat?.id === 'pickup' && story?.clip === 'npc-walk' ? this.parcel?.lingering(world.tick) : undefined;
    if (stays) this.partnerPoses.set(partner!.id, { ...at!, ...stays, yaw: this.towards(stays, undefined, player!.transform) });
    const npcs = this.host.npcs();
    if (npcs) {
      npcs.setStagedPoses(this.partnerPoses);
      npcs.parcel = look ?? exit?.look;
    }
    const exchange =
      pose && at && partner?.civilian
        ? {
            pose,
            exchange: beat?.id === 'pickup' || beat?.id === 'handover' ? { step, box: contact?.box } : undefined,
            facingYaw: this.towards(player.transform, step, stays ?? at),
          }
        : undefined;
    const lift =
      player && pose && beat?.id === 'garage' && pose.animation === 'rack-grab'
        ? {
            pose: { ...pose, animationTick: beat.start },
            facingYaw: -Math.atan2(beat.fz - player.transform.z, beat.fx - player.transform.x),
          }
        : undefined;
    const reaction = this.response();
    const returning = exit?.step && pose && !pose.attack && !player.riding ? { pose, exchange: { step: exit.step } } : undefined;
    this.host.presentCourierStage(this.arrival() ?? lift ?? exchange ?? reaction ?? returning);
    this.frameBeat(beat);
  }
  update(): void {
    if (parcelAccepted(this.host.world.systems.missions)) this.host.presentMarker({ hideMarker: true });
  }
  story(): void {
    const { world, materials, scene } = this.host;
    const mission = world.systems.missions,
      door = mission?.def.anchors['fire-bay-door'];
    const closed = mission?.state.l1 && mission.state.gates['fire-shutter'] === false;
    if (!mission?.state.l1 || !door || !materials) return;
    if (!this.shutter) {
      const ground = world.systems.districts?.groundHeight(door.x, door.z) ?? 0;
      const group = new Group();
      group.position.set(door.x, ground, door.z);
      // The closing leaf must remain a solid, readable surface in the follow camera's
      // courier reveal. Applying the see-through material here erased it at entry.
      const shutter = new Mesh(new BoxGeometry(3.6, 3.2, 0.12), materials.fromColor('story:shutter', new Color('#b44a3e')));
      const seamMaterial = materials.fromColor('story:shutter-seam', new Color('#682a28'));
      for (let i = 1; i < 8; i++) {
        const seam = new Mesh(new BoxGeometry(3.56, 0.035, 0.015), seamMaterial);
        seam.position.set(0, -1.6 + i * 0.4, -0.067);
        shutter.add(seam);
      }
      shutter.add(new Mesh(rollerTrim(), materials.fromVertexColors('grove:roller')));
      shutter.position.y = 3.5;
      shutter.scale.y = 0.001;
      shutter.name = 'bay-shutter';
      shutter.castShadow = true;
      // Face the shutter across the door -> trigger (inward) axis: the bay may open east or north.
      const inside = mission.def.anchors['fire-bay-trigger'];
      if (inside) group.rotation.y = Math.atan2(inside.x - door.x, inside.z - door.z);
      group.add(shutter);
      this.shutter = group;
      scene.add(group);
    }
    if (closed) {
      this.closedAt ??= world.tick;
      const progress = Math.min(1, Math.max(0, (world.tick - this.closedAt) / 60));
      const leaf = this.shutter.children[0];
      leaf.scale.y = Math.max(0.001, progress);
      leaf.position.y = 3.5 - 1.6 * progress;
      this.shutter.visible = true;
    } else {
      this.closedAt = null;
      this.shutter.visible = false;
    }
  }
  dispose(): void {
    this.parcel?.stop();
    this.partnerPoses.clear();
    const npcs = this.host.npcs();
    if (npcs) {
      npcs.greeting = undefined;
      npcs.setAlarm();
      npcs.parcel = undefined;
      npcs.noise = undefined;
    }
    this.companion.stages.clear();
    this.host.presentCourierStage(undefined);
    if (!this.shutter) return;
    this.shutter.removeFromParent();
    this.shutter.traverse(o => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.shutter = null;
  }
}

export const levelOneViews: LevelViews = {
  hudWidget: onboardingWidget,
  create: (host, stage) => {
    if (stage === 'early') {
      host.postEffect(effect => effect.setDof(true));
      return [
        {
          stage: 'early',
          update: () =>
            host.setCourierOverlaysVisible(
              !(host.world.systems.missions?.state.l1 && host.world.systems.missions.state.gates['fire-shutter'] === false),
            ),
          dispose: () => host.setCourierOverlaysVisible(true),
        },
      ];
    }
    if (stage !== 'actors') return [];
    const alarmAt = () => {
      const story = host.world.systems.missions?.state.l1;
      return story && (story.phase === 'accident' || story.phase === 'spread') ? story.flickerAt : null;
    };
    const front = new Frontages(host, alarmAt);
    return [
      ...(__QA_HOOKS__ && viewProbes.figures ? [streetStage(host, morningSky)] : []),
      new DeliveryView(host),
      new LabAccidentView(host, front.dispensary),
      new Street(host, undefined, 'summer', frontGardens(host.districts()!.world.districts[0].layout.placements)),
      front,
    ];
  },
  soundArc: (seed, epoch) => new L1ArcDirector(seed, epoch),
};
