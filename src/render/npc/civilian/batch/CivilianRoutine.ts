/** Civilian routine cues, conversation, activity clips, transforms, gestures and held props. */
import { waitingIdle, idleOffset } from '../../waitingIdle';
import {
  bubbleSpeaker,
  hangarCastMember,
  joiningArmoryBriefing,
  joiningHangarConversation,
  speakingNpc,
  talkClip,
  zooGateGuard,
} from '../../talkingNpc';
import { levelConfig, presentationOf, viewConfigOf } from '../../../../presentation/levelPresentation';
import { useBakedCivilianPose } from '../../../lodPolicy';
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { framesPerClip, civilianClips } from '../../../characters/bakeInfected';
import { isCrowdGun } from '../../crowdWeapons';
import { cupSocket } from '../../RoutineProps';
import { uprightHand } from '../../civilianGrip';
import type { CivilianProp } from '../../../../sim/npc/types';
import { crowdTurnRate } from '../../../characters/MotionPresentation';
import { crowdGunHolds } from '../../../characters/GunAim';
import { authoredClips, strides } from '../../../characters/clips';
import type { EntitySnapshot } from '../../../../sim/world/types';
import { levelPackage } from '../../../../sim/level/levelRegistry';
import { assetView } from '../../../../assets/viewTraits';
import {
  pistolCarryRotation,
  weaponProps,
  Clip,
  loopingStory,
  civStartle,
  civFlee,
  civGrabbed,
  CivilianPerson,
  PersonCues,
  ConversationStart,
  ConversationStep,
  WorkSpot,
  PersonActivity,
  PersonClip,
  PersonPhase,
  PersonTransform,
  PersonProp,
  PersonLocomotion,
  PersonGesture,
  PersonHold,
} from '../shared';
import type { CivilianState } from './CivilianState';
import type { CivilianServices } from './CivilianServices';
export class CivilianRoutine {
  constructor(
    private readonly state: CivilianState,
    private readonly services: CivilianServices,
  ) {}

  /** Who speaks, joins a conversation or stands as the gate guard, and the closing pose. */
  personCues(e: EntitySnapshot, c: EntitySnapshot['civilian']) {
    const closingPose = presentationOf(this.state.world).camera?.closingPose?.(this.state.world, e);
    const lineSpeaker = !!c && speakingNpc(this.state.world, e.id);
    const bubbleLine = !!c && bubbleSpeaker(this.state.world, e.id);
    const holdsStoryClip = lineSpeaker && !!presentationOf(this.state.world).story?.holdsStoryClip?.(this.state.world, e);
    const speaking = lineSpeaker && !holdsStoryClip && c?.state === 'calm';
    const gateGuard = !!c && c.state === 'calm' && zooGateGuard(this.state.world, e.id);
    const armoryBriefing = !!c && c.state === 'calm' && joiningArmoryBriefing(this.state.world, e.id);
    const joining = !!c && c.state === 'calm' && (joiningHangarConversation(this.state.world, e.id) || gateGuard || armoryBriefing);
    return { closingPose, lineSpeaker, bubbleLine, holdsStoryClip, speaking, gateGuard, armoryBriefing, joining };
  }
  /** A conversation keeps its own presented position: it ends on combat, flight, injury or hiding, and starts
   * beside the courier (the zoo gate guard may start on a clear spot near her when he is off screen). */
  conversationStart(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues) {
    const { speaking, gateGuard, armoryBriefing, joining } = personCues;
    let conversation = this.state.conversationPositions.get(e.id);
    // Combat, flight, injury or a hidden actor must follow the authoritative body immediately.
    if (conversation && (!c || c.state !== 'calm' || e.hidden || e.health.current <= 0)) {
      this.state.conversationPositions.delete(e.id);
      conversation = undefined;
    }
    if ((speaking || joining) && !conversation) {
      let start = e.transform;
      // The sergeant's briefing walk starts at his real post and walks in; only the zoo gate guard may still start beside the courier.
      if (gateGuard && !armoryBriefing && !this.state.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)) {
        const player = this.state.world.entities.get(1)!.transform,
          dx = e.transform.x - player.x,
          dz = e.transform.z - player.z;
        const length = Math.hypot(dx, dz) || 1;
        for (const angle of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const candidate = {
            ...e.transform,
            x: player.x + ((dx * cos - dz * sin) / length) * 3,
            z: player.z + ((dx * sin + dz * cos) / length) * 3,
          };
          if (this.state.world.systems.infected?.nav.clear(candidate.x, candidate.z, 0.35) === false) continue;
          start = candidate;
          break;
        }
      }
      conversation = { x: start.x, z: start.z, tick: this.state.world.tick, distance: 0, speed: 0, yaw: e.transform.yaw };
      this.state.conversationPositions.set(e.id, conversation);
    }
    return { conversation };
  }
  /** The conversation position walks toward its spot beside the courier (clear of the level's props), steering
   * around solids without the simulation's path search; it ends once the line is over and the spot is reached. */
  conversationStep(e: EntitySnapshot, personCues: PersonCues, conversationStart: ConversationStart) {
    const { speaking, joining } = personCues;
    let { conversation } = conversationStart;
    let conversationSpeed = conversation?.speed ?? 0,
      conversationYaw = conversation?.yaw ?? e.transform.yaw;
    if (conversation) {
      const player = this.state.world.entities.get(1)!.transform;
      let dx = e.transform.x - player.x,
        dz = e.transform.z - player.z;
      let length = Math.hypot(dx, dz);
      if (length < 0.001) {
        dx = Math.cos(e.transform.yaw);
        dz = -Math.sin(e.transform.yaw);
        length = 1;
      }
      const distance = Math.max(2.25, Math.min(3, length));
      let goal = speaking || joining ? { x: player.x + (dx / length) * distance, z: player.z + (dz / length) * distance } : e.transform;
      const clearOf = speaking || joining ? presentationOf(this.state.world).story?.clearOf?.(this.state.world, e.id) : undefined;
      if (clearOf && length > 3) {
        // Keep the handoff props from masking her when the courier stands beside the canister.
        for (const angle of [0, 0.8, -0.8, 1.4, -1.4]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const candidate = { x: player.x + ((dx * cos - dz * sin) / length) * 3, z: player.z + ((dx * sin + dz * cos) / length) * 3 };
          if (clearOf.some(prop => Math.hypot(candidate.x - prop.x, candidate.z - prop.z) < 2.2)) continue;
          if (this.state.world.systems.infected?.nav.clear(candidate.x, candidate.z, 0.35) === false) continue;
          goal = candidate;
          break;
        }
      }
      const gx = goal.x - conversation.x,
        gz = goal.z - conversation.z,
        remaining = Math.hypot(gx, gz);
      const dt = Math.max(0, Math.min(1, (this.state.world.tick - conversation.tick) / 60));
      const step = Math.min(remaining, dt * 1.5);
      if (dt > 0) conversationSpeed = 0;
      if (remaining > 0.001 && step > 0) {
        const nav = this.state.world.systems.infected?.nav;
        const origin = { x: conversation.x, z: conversation.z };
        // Steer around nearby solids without touching the simulation's path search state.
        for (const angle of [0, 0.55, -0.55, 1.1, -1.1, 1.57, -1.57]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const sx = ((gx * cos - gz * sin) / remaining) * step,
            sz = ((gx * sin + gz * cos) / remaining) * step;
          if (nav && !nav.visible(origin, { x: origin.x + sx, z: origin.z + sz }, 0.35)) continue;
          conversation.x += sx;
          conversation.z += sz;
          conversation.distance += step;
          conversationYaw = -Math.atan2(sz, sx);
          conversationSpeed = 1.5;
          break;
        }
      }
      conversation.tick = this.state.world.tick;
      conversation.speed = conversationSpeed;
      conversation.yaw = conversationYaw;
      if (!speaking && !joining && remaining < 0.02) {
        this.state.conversationPositions.delete(e.id);
        conversation = undefined;
      }
    }
    return { conversation, conversationSpeed, conversationYaw };
  }
  /** The researcher and guards occasionally take a short, clear step to a nearby work spot and back; the drawn transform. */
  workSpot(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues, conversationStep: ConversationStep) {
    const { closingPose } = personCues;
    const { conversation } = conversationStep;
    // The researcher and guards occasionally take a short, clear step to a nearby work spot and back.
    const working = !conversation && c?.state === 'calm' && !!presentationOf(this.state.world).story?.workSpot?.(this.state.world, e.id);
    const cycle = (((this.state.world.tick / 60 + idleOffset(e.id) * 4) % 18) + 18) % 18;
    const excursion = cycle < 2 ? cycle * 0.5 : cycle < 8 ? 1 : cycle < 10 ? (10 - cycle) * 0.5 : 0;
    const direction = e.id % 2 ? 1 : -1;
    const workPoint = { x: e.transform.x + direction * excursion, z: e.transform.z };
    const workClear =
      !!working &&
      (this.state.world.systems.infected?.nav.visible(e.transform, { x: e.transform.x + direction, z: e.transform.z }, 0.35) ?? true);
    const workSpeed = workClear && (cycle < 2 || (cycle >= 8 && cycle < 10)) ? 0.5 : 0;
    const drawTransform =
      closingPose ??
      (conversation
        ? { ...e.transform, x: conversation.x, z: conversation.z }
        : workClear
          ? {
              ...e.transform,
              ...workPoint,
              yaw: workSpeed ? (cycle < 2 ? (direction > 0 ? 0 : Math.PI) : direction > 0 ? Math.PI : 0) : e.transform.yaw,
            }
          : e.transform);
    return { cycle, excursion, workClear, workSpeed, drawTransform };
  }
  /** State flags, speed, the routine and story clips, talking and pointing. */
  personActivity(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
  ) {
    const { closingPose, bubbleLine, holdsStoryClip, speaking } = personCues;
    const { conversation, conversationSpeed } = conversationStep;
    const { workSpeed } = workSpot;
    const down = c.state === 'down' || c.state === 'finished' || (this.state.world.tick < c.knockedUntil && !holdsStoryClip);
    const rising = c.state === 'rising',
      startle = c.state === 'alarmed' && !!c.panic;
    const motion = e.motion ?? this.state.motion.sample(e.id, this.state.world.tick, e.transform.x, e.transform.z);
    const speed = conversation ? conversationSpeed : workSpeed || (closingPose || (e.motion && !e.motion.moving) ? 0 : motion.speed);
    const activity = c.schedule?.[c.scheduleStep ?? 0];
    // A sitter that is not at its seat (moved off by a fight/flight) never keeps the sitting pose or the seat lift.
    // Physics keeps the civilian at the clear approach point; the seated
    // presentation moves onto the seat anchor below. Navigation can snap
    // that approach over 1.2 m from the bench, so test the authored approach
    // rather than rejecting a sitter that has reached its own destination.
    const offSeat = !!activity?.seat && Math.hypot(e.transform.x - activity.target.x, e.transform.z - activity.target.z) > 0.75;
    const performing = c.state === 'calm' && !!c.activityUntil && !offSeat;
    const elapsed = (this.state.world.tick - (c.activityStarted ?? this.state.world.tick)) / 60;
    const noticingSeated = c.state === 'alarmed' && !!activity?.seat && !!c.activityUntil && !offSeat;
    const noticeElapsed = (this.state.world.tick - c.entered) / 60;
    const routineClip: Clip =
      activity?.activity === 'stand'
        ? 'npc-stand-up'
        : activity?.activity === 'sit'
          ? elapsed < 0.6
            ? 'npc-sit-down'
            : 'npc-sit'
          : activity?.activity === 'water'
            ? 'npc-water'
            : activity?.activity === 'chat'
              ? 'npc-gesture'
              : 'npc-look-around';
    const annoyed = c.state === 'annoyed' && this.state.world.tick - c.entered < 24;
    const walkClip: Clip =
      activity?.prop === 'cane' ? 'npc-cane' : activity?.prop ? 'npc-carry' : e.id % 2 ? 'npc-walk' : 'npc-walk-relaxed';
    // E19 story beats override the routine (render-only, set by the mission script).
    const storyClip =
      !down && !rising && c.story && (civilianClips as readonly string[]).includes(c.story.clip) ? (c.story.clip as Clip) : null;
    // A bubble already points at the simulation actor. Keep scripted physical
    // actions such as prying and banging, and animate only an idle speaker.
    const bubbleTalking = (!storyClip || storyClip === 'idle') && bubbleLine;
    const talking = !down && !rising && c.state === 'calm' && (speaking || bubbleTalking);
    const pointing = talking ? presentationOf(this.state.world).story?.pointing?.(this.state.world) : undefined;
    const conversationClip = talking ? (pointing !== undefined ? 'npc-gesture' : (talkClip(e.id, this.state.world.tick) as Clip)) : null;
    return {
      down,
      rising,
      startle,
      motion,
      speed,
      activity,
      performing,
      elapsed,
      noticingSeated,
      noticeElapsed,
      routineClip,
      annoyed,
      walkClip,
      storyClip,
      talking,
      pointing,
      conversationClip,
    };
  }
  /** The clip: conversation, story beat, reactions, routine or gait; waiting idles and the closing pose. */
  personClip(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
  ) {
    const { closingPose } = personCues;
    const { conversation } = conversationStep;
    const { workClear } = workSpot;
    const {
      down,
      rising,
      startle,
      speed,
      activity,
      performing,
      elapsed,
      noticingSeated,
      noticeElapsed,
      routineClip,
      annoyed,
      walkClip,
      storyClip,
      talking,
      conversationClip,
    } = personActivity;
    let clip: Clip =
      conversationClip ??
      (storyClip && (c.state === 'calm' || (c.state === 'grabbed' && storyClip === 'swing'))
        ? storyClip
        : annoyed
          ? 'stagger-left'
          : c.state === 'down'
            ? 'infection-collapse'
            : down
              ? 'death-side'
              : rising
                ? 'infection-rise'
                : c.state === 'bitten'
                  ? 'infection-stagger'
                  : c.state === 'grabbed'
                    ? c.panic
                      ? civGrabbed
                      : 'hurt'
                    : startle
                      ? civStartle
                      : c.state === 'alarmed'
                        ? noticingSeated && noticeElapsed < 0.6
                          ? 'npc-stand-up'
                          : 'npc-look-around'
                        : performing && activity?.activity !== 'walk'
                          ? routineClip
                          : speed > 2.5
                            ? c.panic && c.state === 'flee'
                              ? civFlee
                              : 'run'
                            : speed > 0.06
                              ? walkClip
                              : c.schedule
                                ? 'npc-look-around'
                                : 'idle');
    if ((conversation || workClear) && speed > 0.06) clip = 'npc-walk-relaxed';
    // Waiting civilians in the war/aftermath keep their hands close, with individual gestures.
    if (
      (!storyClip || hangarCastMember(this.state.world, e.id)) &&
      !talking &&
      !down &&
      !rising &&
      speed <= 0.06 &&
      (c.state === 'hide' ||
        c.state === 'flee' ||
        (c.state === 'calm' && (!performing || activity?.activity === 'chat' || (activity?.activity === 'stand' && elapsed >= 0.6)))) &&
      !c.ally &&
      !activity?.prop &&
      // Keyed by the time-of-day preset (a district sandbox in a level's look idles like that level).
      (levelConfig(levelPackage(this.state.world.systems.districts?.composition.timeOfDay ?? this.state.world.scenario)).crowd
        .waitingIdles ||
        hangarCastMember(this.state.world, e.id))
    )
      clip = waitingIdle(e.id, e.appearance?.handProp, c.state === 'hide' || c.state === 'flee');
    if (hangarCastMember(this.state.world, e.id) && !talking && !down && !rising && c.state === 'calm' && c.ally && speed <= 0.06)
      clip = waitingIdle(e.id, 'rifle');
    if (
      e.passengerOf === undefined &&
      !(performing && activity?.seat) &&
      speed > 0.06 &&
      !strides[clip] &&
      !down &&
      !rising &&
      c.state !== 'grabbed' &&
      c.state !== 'bitten'
    )
      clip = speed > 2.5 ? civFlee : walkClip;
    if (closingPose) clip = 'idle';
    return { clip: clip as Clip };
  }
  /** The clip phase (gait, reaction, routine or story frame). */
  personPhase(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    alpha: number,
    renderTick: number,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
    personClip: PersonClip,
  ) {
    const { conversation } = conversationStep;
    const { cycle, excursion, workClear } = workSpot;
    const { down, rising, startle, motion, speed, elapsed, noticingSeated, noticeElapsed, annoyed, storyClip, talking } = personActivity;
    const { clip } = personClip;
    const duration = authoredClips.get(clip)!.duration,
      gaitDistance = conversation
        ? conversation.distance
        : workClear
          ? Math.floor((this.state.world.tick / 60 + idleOffset(e.id) * 4) / 18) * 2 +
            (cycle < 2 ? excursion : cycle < 8 ? 1 : cycle < 10 ? 2 - excursion : 2)
          : Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60);
    const phase = strides[clip]
      ? this.state.gait.sample(e.id, gaitDistance, clip, this.state.strideScale, speed)
      : annoyed
        ? Math.min(1, (this.state.world.tick - c.entered) / 24)
        : clip === 'npc-sit-down' || clip === 'npc-stand-up'
          ? Math.min(1, (noticingSeated ? noticeElapsed : elapsed) / 0.6)
          : c.state === 'down' || c.state === 'bitten' || rising
            ? Math.min(1, (this.state.world.tick - c.entered) / Math.max(1, c.until - c.entered))
            : startle
              ? Math.min(civStartle === 'hurt' ? 0.5 : 1, (this.state.world.tick - c.entered) / Math.max(1, c.until - c.entered))
              : down
                ? 1
                : strides[clip]
                  ? this.state.gait.sample(e.id, gaitDistance, clip, this.state.strideScale, motion.speed)
                  : ((renderTick / 60 + idleOffset(e.id)) / duration) % 1;
    const storyElapsed =
      !talking && storyClip && clip === storyClip && !strides[clip]
        ? (this.state.world.tick - c.story!.start) / 60 / authoredClips.get(clip)!.duration
        : null;
    const storyFrame =
      storyElapsed === null
        ? null
        : loopingStory.has(clip)
          ? (storyElapsed + idleOffset(e.id) / duration) % 1
          : Math.min(0.999, storyElapsed);
    return { duration, phase, storyFrame };
  }
  /** Facing (toward the courier while talking), the presented transform with convulsions and the seat blend; the
   * atlas frame. */
  personTransform(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    alpha: number,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
  ) {
    const { conversation, conversationSpeed, conversationYaw } = conversationStep;
    const { drawTransform } = workSpot;
    const { down, activity, performing, elapsed, noticingSeated, noticeElapsed, talking } = personActivity;
    const { clip } = personClip;
    const { phase, storyFrame } = personPhase;
    const facingPlayer = this.state.world.entities.get(1)!.transform;
    const targetYaw = -Math.atan2(facingPlayer.z - drawTransform.z, facingPlayer.x - drawTransform.x);
    const facingCourier =
      conversationSpeed > 0.06
        ? { ...drawTransform, yaw: conversationYaw }
        : talking
          ? { ...drawTransform, yaw: targetYaw }
          : drawTransform;
    const presented = this.state.presentation.sample(
      e.id,
      facingCourier,
      this.state.world.tick,
      alpha,
      talking || conversation ? Math.PI : c.ally?.targetId ? 14 : crowdTurnRate,
    );
    // Convulsions while on the ground: a seeded body shudder that grows with the infection.
    this.state.transform.makeRotationY(
      presented.yaw +
        (down && c.state !== 'finished'
          ? Math.sin(this.state.world.tick * 0.9 + e.id) * Math.max(c.veins, e.infection ? 0.4 : 0) * (e.infection ? 0.09 : 0.012)
          : 0),
    );
    this.state.transform.setPosition(presented.x, presented.y - 0.7, presented.z);
    if ((performing || noticingSeated) && activity?.seat) {
      const seatBlend = noticingSeated
        ? Math.max(0, 1 - noticeElapsed / 0.6)
        : activity.activity === 'stand'
          ? Math.max(0, 1 - elapsed / 0.6)
          : Math.min(1, elapsed / 0.6);
      this.state.transform.setPosition(
        presented.x + (activity.seat.x - presented.x) * seatBlend,
        presented.y - 0.7 + ((activity.seatLift ?? 0) + this.state.seatHipCorrection) * seatBlend,
        presented.z + (activity.seat.z - presented.z) * seatBlend,
      );
    }
    const frame = civilianClips.indexOf(clip) * framesPerClip + (storyFrame ?? phase) * (framesPerClip - 1);
    return { targetYaw, presented, frame };
  }
  /** The held prop (story, routine, ally weapon, cane) and whether it is held or stowed; the baked-pose shortcut. */
  personProp(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    low: boolean,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personTransform: PersonTransform,
  ) {
    const { activity, performing, noticingSeated } = personActivity;
    const { clip } = personClip;
    const { presented, frame } = personTransform;
    // Okafor's v2 body is cane-free; the shared held-prop path replaces the
    // rigid cane baked into his original hand, with the same visible identity.
    const authoredCane = assetView(this.state.model)?.authoredCane === 'hold' && !!this.state.bakedClip.binds;
    const carried = e.appearance?.handProp ?? (authoredCane ? 'cane' : undefined);
    const allyProp = c.ally?.weapon === 'hmg' ? 'rifle' : c.ally?.weapon;
    const weaponFirst = viewConfigOf(this.state.world).crowd.alliesShowGuns && !!c.ally?.gun ? allyProp : undefined;
    const handProp =
      (c.story ? c.story.prop : activity?.prop) ??
      weaponFirst ??
      (carried ? (carried as CivilianProp) : c.ally?.role === 'officer' ? 'pistol' : c.ally?.gun ? 'rifle' : undefined);
    // A gun is only held in an upright pose. Seated, lying (the 'rest' routine), cowering
    // and downed bodies stow it: the aim layer squares the torso to the barrel and twisted a lying survivor around a vertical rifle.
    const stowed =
      !!handProp &&
      isCrowdGun(handProp) &&
      (/sit|death|die|collapse|rise|cower|hug|crawl|knockdown|flung|get-up/.test(clip) ||
        (!!activity?.seat && (performing || noticingSeated)));
    const holding =
      !stowed &&
      !!handProp &&
      (c.state === 'calm' ||
        (c.state === 'flee' && (!!c.ally?.gun || authoredCane)) ||
        (c.state === 'grabbed' && (c.ally?.role === 'officer' || !!c.ally?.gun))) &&
      !!this.state.props &&
      !!(c.story || c.ally?.gun || c.ally?.role === 'officer' || authoredCane || e.appearance?.handProp !== null);
    const sourceFrame = frame;
    const player = this.state.world.entities.get(1)!.transform;
    const baked =
      low &&
      !handProp &&
      useBakedCivilianPose(
        e,
        true,
        this.state.distant,
        this.state.visibility.renderPixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8),
        Math.hypot(presented.x - player.x, presented.z - player.z),
        clip,
      );
    return { authoredCane, handProp, holding, sourceFrame, baked };
  }
  /** The near batch's footwork (stance plants or the baked clip further out) and the speaker's head turn. */
  personLocomotion(
    e: CivilianPerson,
    renderTick: number,
    personCues: PersonCues,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
    personTransform: PersonTransform,
    personProp: PersonProp,
  ) {
    const { bubbleLine, holdsStoryClip } = personCues;
    const { speed, talking, pointing } = personActivity;
    const { clip } = personClip;
    const { phase } = personPhase;
    const { targetYaw, presented } = personTransform;
    let { frame } = personTransform;
    const { baked } = personProp;
    const blend = this.state.poses.sample(e.id, clip, frame, renderTick / 60);
    // The near batch is the pixel band: the courier's footwork there, stance plants or the baked clip further out.
    {
      const pose = this.state.locomotion.presentation;
      pose.frame = frame;
      pose.blend = blend;
      pose.clip = clip;
      pose.phase = phase;
      pose.instance = this.state.transform;
      pose.scale = this.state.strideScale;
      pose.speed = speed;
      pose.time = renderTick / 60;
      pose.near = !this.state.distant;
      const directionBlend = pointing ?? 0;
      const gazeYaw = targetYaw + Math.atan2(Math.sin(-targetYaw), Math.cos(-targetYaw)) * directionBlend;
      const headTurn = Math.atan2(Math.sin(gazeYaw - presented.yaw), Math.cos(gazeYaw - presented.yaw));
      pose.layers =
        (talking || bubbleLine || holdsStoryClip) && Math.abs(headTurn) > 0.01
          ? { headYaw: Math.max(-0.5, Math.min(0.5, headTurn * 0.7)) }
          : undefined;
      pose.style = undefined;
      pose.procedural = !baked;
      pose.cadence = undefined;
      pose.holdDistanceM = undefined;
      frame = this.state.locomotion.present(e.id, this.state.poses, pose);
    }
    return { blend, frame };
  }
  /** A walking or seated speaker gestures with the arms over the current torso; legs and activity stay. */
  personGesture(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    renderTick: number,
    personCues: PersonCues,
    personActivity: PersonActivity,
    personLocomotion: PersonLocomotion,
    personProp: PersonProp,
  ) {
    const { lineSpeaker, bubbleLine } = personCues;
    const { down, rising, speed, storyClip } = personActivity;
    const { blend } = personLocomotion;
    let { frame } = personLocomotion;
    const { holding } = personProp;
    const seatedBubble =
      bubbleLine && !!storyClip && ['npc-cower', 'npc-sit', 'npc-look-around', 'npc-gesture', 'npc-give'].includes(storyClip);
    if (((lineSpeaker && speed > 0.06) || seatedBubble) && !down && !rising && !holding && c.state !== 'grabbed' && c.state !== 'bitten') {
      // Retain the legs and authored activity while applying an existing gesture relative to the current torso.
      const gestureTime = renderTick / 60 + idleOffset(e.id),
        weight = Math.sin((Math.PI * (gestureTime % 3)) / 3) ** 2;
      const gestureDuration = authoredClips.get('npc-gesture')!.duration;
      const gestureFrame =
        civilianClips.indexOf('npc-gesture') * framesPerClip + ((gestureTime % gestureDuration) / gestureDuration) * (framesPerClip - 1);
      const torso = this.state.bakedClip.parts.indexOf('torso');
      if (torso >= 0 && weight > 0.01) {
        frame = this.state.poses.correct(e.id, frame, ...blend, pose => {
          const currentTorso = new Matrix4().fromArray(pose, torso * 16);
          const gestureTorso = this.state.poses.part(gestureFrame, gestureFrame, 1, torso, new Matrix4()).invert();
          for (const name of ['armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR']) {
            const part = this.state.bakedClip.parts.indexOf(name);
            if (part < 0) continue;
            const current = new Matrix4().fromArray(pose, part * 16),
              target = this.state.poses
                .part(gestureFrame, gestureFrame, 1, part, new Matrix4())
                .premultiply(gestureTorso)
                .premultiply(currentTorso);
            const p = new Vector3(),
              q = new Quaternion(),
              s = new Vector3(),
              tp = new Vector3(),
              tq = new Quaternion(),
              ts = new Vector3();
            current.decompose(p, q, s);
            target.decompose(tp, tq, ts);
            current.compose(p.lerp(tp, weight), q.slerp(tq, weight), s.lerp(ts, weight)).toArray(pose, part * 16);
          }
        });
        blend[0] = frame;
        blend[1] = 1;
      }
    }
    return { frame };
  }
  /** Cup and phone holds, and the gun aim (target, firing, recoil, relaxed soldiers, the pistol at the side). */
  personHold(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    renderTick: number,
    personActivity: PersonActivity,
    personGesture: PersonGesture,
    personProp: PersonProp,
    personLocomotion: PersonLocomotion,
  ) {
    const { down, rising, speed } = personActivity;
    let { frame } = personGesture;
    const { handProp, holding } = personProp;
    const { blend } = personLocomotion;
    if (holding && !weaponProps.has(handProp!)) {
      // A drinker raises the mug to the mouth every ~8 s. An idle phone stays
      // at the natural wrist pose; a chest hold pulled the forearm/torso seam into a skin fan.
      const bent = handProp === 'coffee',
        still = speed < 0.06 && !down && !rising;
      const cycle = (renderTick / 60 + e.id * 1.7) % 8,
        sip = handProp === 'coffee' && still && cycle > 5.8 ? Math.sin(Math.PI * Math.min(1, (cycle - 5.8) / 2.2)) ** 2 : 0;
      frame = this.state.poses.correct(e.id, frame, ...blend, pose => {
        if (bent) this.state.gunAim.hold(pose, sip, cupSocket);
        uprightHand(pose, this.state.bakedClip.parts.indexOf('handR'), this.state.hand);
      });
      blend[0] = frame;
      blend[1] = 1;
    }
    const firing = this.state.props?.aiming.get(e.id);
    let pistolAtSide = false;
    if (holding && c.story?.clip !== 'swing' && ['pistol', 'rifle', 'shotgun', 'hunting-rifle'].includes(handProp!)) {
      // Only the torso/arm matrices change; the walking legs retain their heading and gait.
      const target = c.ally?.targetId ? this.state.world.entities.get(c.ally.targetId) : undefined;
      if (target)
        this.state.gunDirection
          .set(
            target.transform.x - e.transform.x,
            target.transform.y - e.transform.y - (target.health.current <= 0 ? 1.1 : 0),
            target.transform.z - e.transform.z,
          )
          .transformDirection(this.state.hand.copy(this.state.transform).invert());
      else if (firing && firing.until >= this.state.world.tick)
        this.state.gunDirection
          .set(firing.direction.x, firing.direction.y ?? 0, firing.direction.z)
          .transformDirection(this.state.hand.copy(this.state.transform).invert());
      else this.state.gunDirection.set(1, 0, 0);
      const hold = handProp === 'pistol' ? undefined : crowdGunHolds[c.ally?.weapon === 'hmg' ? 'hmg' : handProp!];
      const aiming = c.story?.clip === 'shoot' || (!!firing && firing.until >= this.state.world.tick);
      const age = firing ? this.state.world.tick - (firing.until - 24) : Infinity;
      const recoil = hold && age > 0 && age < 8 ? Math.sin((Math.PI * age) / 8) * 0.025 : 0;
      // Off duty: a soldier who is not engaged carries the rifle muzzle down.
      const relaxed =
        !aiming &&
        c.ally?.role === 'soldier' &&
        !c.ally.engaged &&
        !c.ally.targetId &&
        viewConfigOf(this.state.world).crowd.relaxedSoldiers;
      // A carried pistol leaves the arm to the clip; only the drawn prop is turned below (see pistolCarry).
      pistolAtSide = handProp === 'pistol' && !aiming && !target;
      if (!pistolAtSide)
        frame = this.state.poses.correct(e.id, frame, ...blend, pose =>
          this.state.gunAim.apply(
            pose,
            this.state.gunDirection,
            aiming
              ? Math.atan2(this.state.gunDirection.y, Math.hypot(this.state.gunDirection.x, this.state.gunDirection.z))
              : relaxed
                ? -0.62
                : hold
                  ? -0.18
                  : -0.75,
            hold || aiming ? 0.995 - recoil : 0.8,
            hold,
          ),
        );
      blend[0] = frame;
      blend[1] = 1;
    }
    return { frame, pistolAtSide };
  }
  /** Accessories, probe, the instance write, the held prop (grip, pour) and the vein/glow overlay. */
  personWrite(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    index: number,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
    personTransform: PersonTransform,
    personHold: PersonHold,
    personProp: PersonProp,
    personLocomotion: PersonLocomotion,
  ) {
    const { activity } = personActivity;
    const { clip } = personClip;
    const { phase } = personPhase;
    const { presented } = personTransform;
    const { frame, pistolAtSide } = personHold;
    const { authoredCane, handProp, holding, sourceFrame } = personProp;
    const { blend } = personLocomotion;
    this.state.accessories?.place(e, this.state.lod, this.state.poses, frame, blend, this.state.transform);
    this.state.probe.add(e.id, clip, phase, this.state.transform, this.state.poses, frame, ...blend, this.state.mesh.geometry);
    this.state.mesh.setMatrixAt(index, this.state.transform);
    this.state.frame.setX(index, sourceFrame);
    this.state.overlay.setW(index, frame);
    if (holding) {
      const part = this.state.bakedClip.parts.indexOf(isCrowdGun(handProp!) ? 'weaponSocketR' : 'handR');
      this.state.poses.part(frame, ...blend, part, this.state.hand);
      if (pistolAtSide) {
        // Grip in the palm (a few cm past the wrist along the forearm), muzzle forward and down, whatever the hand bone's roll.
        // Turning the hand bone instead swung wide bodies' hand-weighted sleeves (the pre-slim woman-a) into the torso.
        this.state.hand.decompose(this.state.spoutPoint, this.state.carryRotation, this.state.carryScale);
        this.state.poses.part(frame, ...blend, this.state.bakedClip.parts.indexOf('foreArmR'), this.state.carryFore);
        this.state.carryDirection.setFromMatrixPosition(this.state.carryFore).sub(this.state.spoutPoint).normalize();
        this.state.spoutPoint.addScaledVector(this.state.carryDirection, -0.035 * this.state.carryScale.y);
        this.state.hand.compose(this.state.spoutPoint, pistolCarryRotation, this.state.carryScale);
      }
      this.state.hand.premultiply(this.state.transform);
      // Gardener: while the pour runs the can tips its spout down towards the flowers (eased in over 0.33 s); the spout feeds the water stream.
      const pour =
        handProp === 'watering-can' && c.state === 'calm' && activity?.activity === 'water' && !!activity.facing && !!c.activityUntil
          ? Math.min(1, Math.max(0, (this.state.world.tick - (c.activityStarted ?? 0) - 20) / 20))
          : 0;
      if (pour > 0) {
        this.state.hand.multiply(this.state.tilt.makeRotationZ(-0.75 * pour));
        this.state.props!.spouts.set(e.id, this.state.spoutPoint.set(0.36, -0.13, 0).applyMatrix4(this.state.hand).clone());
      } else this.state.props!.spouts.delete(e.id);
      this.state.props!.held(
        handProp!,
        this.state.hand,
        e.id,
        weaponProps.has(handProp!) ? undefined : this.state.gripTriangles,
        handProp === 'coffee' ? this.state.coffeeReach : this.state.gripReach,
        c.ally?.weapon === 'hmg',
        authoredCane ? presented.y - 0.7 : undefined,
      );
    }
    this.services.tintOf(e, index, blend[0] * 2 + blend[1]);
    const glow = c.eyesGlow
      ? e.infection
        ? Math.min(1, (this.state.world.tick - (e.infection.endsTick - 78)) / 30)
        : Math.min(1, Math.max(0, (c.veins - 0.12) / 0.65))
      : 0;
    this.state.overlay.setXYZ(
      index,
      c.veins,
      Math.max(0, glow) + (e.infection ? 2 : 0),
      holding && !weaponProps.has(handProp!) ? -1 : e.infection ? Math.min(1, Math.max(0, (e.infection.progress - 0.35) / 0.4)) : 0,
    );
  }
}
