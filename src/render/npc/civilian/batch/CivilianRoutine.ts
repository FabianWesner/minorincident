import { getUpS } from '../../../../data/motionTimings';
import { onVehicleStep } from '../../../../data/vehicleDoors';
import { ticks } from '../../../../core/maths';
import { waitingIdle } from '../../waitingIdle';
import { bubbleSpeaker, speakingNpc, talkClip } from '../../talkingNpc';
import { levelConfig, presentationOf } from '../../../../presentation/levelPresentation';
import { civilianClips } from '../../../characters/bakeInfected';
import { strides } from '../../../characters/clips';
import type { EntitySnapshot } from '../../../../sim/world/types';
import {
  Clip,
  civStartle,
  civFlee,
  civGrabbed,
  CivilianPerson,
  PersonCues,
  ConversationStart,
  ConversationStep,
  WorkSpot,
  PersonActivity,
} from '../shared';
import type { CivilianState } from './CivilianState';
import type { CivilianServices } from './CivilianServices';
import { CivilianPose } from './CivilianPose';

export function frightenedCivilian(c: NonNullable<EntitySnapshot['civilian']>, tick: number, alarm: boolean) {
  return c.state === 'alarmed' || c.state === 'flee' || c.state === 'hide' || c.state === 'grabbed' ||
    c.state === 'bitten' || (c.dangerUntil ?? 0) > tick || (c.ally?.panicUntil ?? 0) > tick ||
    (alarm && (!c.ally || !!c.survivor));
}

const escapePace = 1.8;

/** Select conversation, activity and clip before the batch samples a pose. */
export class CivilianRoutine {
  readonly pose: CivilianPose;
  private danger = false;
  private caller?: number;

  beginBatch() {
    const { level, systems } = this.state.world;
    const alarm = presentationOf(this.state.world).hud?.alarm?.(this.state.world);
    this.caller = alarm && alarm.kind !== 'lost' && alarm.until > this.state.world.tick ? alarm.id : undefined;
    this.danger = !!systems.missions && !!levelConfig(level).crowd.civilianAlarm?.(systems.missions.state);
  }

  constructor(
    private readonly state: CivilianState,
    services: CivilianServices,
  ) {
    this.pose = new CivilianPose(state, services);
  }

  /** Who speaks, joins a conversation or stands as the gate guard, and staged pose. */
  personCues(e: EntitySnapshot, c: EntitySnapshot['civilian']) {
    const stagedPose = this.state.props?.stagedPoses?.get(e.id);
    const lineSpeaker = !!c && speakingNpc(this.state.world, e.id);
    const bubbleLine = !!c && bubbleSpeaker(this.state.world, e.id);
    const heldStory = lineSpeaker ? this.state.props?.spokenStoryClips?.get(e.id) : undefined;
    const holdsStoryClip = !!heldStory;
    const speaking = lineSpeaker && !holdsStoryClip && c?.state === 'calm';
    const joining = !!c && c.state === 'calm' && !!this.state.props?.conversationParticipants?.has(e.id);
    return { stagedPose, lineSpeaker, bubbleLine, heldStory, holdsStoryClip, speaking, joining };
  }
  /** A conversation keeps its own presented position: it ends on combat, flight, injury or hiding, and starts
   * beside the courier (the zoo gate guard may start on a clear spot near her when he is off screen). */
  conversationStart(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues) {
    const { speaking, joining } = personCues;
    let conversation = this.state.conversationPositions.get(e.id);
    // Combat, flight, injury or a hidden actor must follow the authoritative body immediately.
    if (conversation && (!c || c.state !== 'calm' || e.hidden || e.health.current <= 0)) {
      this.state.conversationPositions.delete(e.id);
      conversation = undefined;
    }
    if ((speaking || joining) && !conversation) {
      let start = e.transform;
      const starts = this.state.props?.conversationStarts?.get(e.id);
      if (starts && !this.state.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)) {
        for (const point of starts) {
          const candidate = { ...e.transform, ...point };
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
      const clearOf = speaking || joining ? this.state.props?.conversationObstacles?.get(e.id) : undefined;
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
  /** An authored motion yields to a conversation or an obstructed path. */
  workSpot(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues, conversationStep: ConversationStep) {
    const { stagedPose } = personCues;
    const { conversation } = conversationStep;
    const motion = !conversation && c?.state === 'calm' ? this.state.props?.stagedMotions?.get(e.id) : undefined;
    const workClear = !!motion && (this.state.world.systems.infected?.nav.visible(e.transform, motion.clearance, motion.radius) ?? true);
    const workSpeed = workClear ? motion!.speed : 0;
    const drawTransform =
      stagedPose ??
      (conversation
        ? { ...e.transform, x: conversation.x, z: conversation.z }
        : workClear
          ? { ...e.transform, x: motion!.x, z: motion!.z, yaw: motion!.yaw }
          : e.transform);
    return { workClear, workSpeed, workDistance: motion?.distance ?? 0, drawTransform };
  }
  /** State flags, speed, the routine and story clips, talking and pointing. */
  personActivity(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
  ) {
    const { stagedPose, lineSpeaker, bubbleLine, heldStory, holdsStoryClip, speaking } = personCues;
    const { conversation, conversationSpeed } = conversationStep;
    const { workSpeed } = workSpot;
    const down = c.state === 'down' || c.state === 'finished' || (this.state.world.tick < c.knockedUntil && !holdsStoryClip);
    const rising = c.state === 'rising',
      startle = c.state === 'alarmed' && !!c.panic;
    const motion = e.motion ?? this.state.motion.sample(e.id, this.state.world.tick, e.transform.x, e.transform.z);
    // Staged on his own way he walks it (the L1 technician slid to the hand-over with both feet behind him); anywhere else he stands.
    const elsewhere = !!stagedPose && Math.hypot(stagedPose.x - e.transform.x, stagedPose.z - e.transform.z) > 0.05;
    const speed = conversation ? conversationSpeed : workSpeed || (elsewhere || (e.motion && !e.motion.moving) ? 0 : motion.speed);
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
          : activity?.activity === 'water' && activity.prop === 'watering-can'
            ? 'npc-water'
            : activity?.activity === 'chat'
              ? 'npc-gesture'
              : 'npc-look-around';
    const annoyed = c.state === 'annoyed' && this.state.world.tick - c.entered < 24;
    const walkClip: Clip =
      activity?.prop === 'cane' ? 'npc-cane' : activity?.prop ? 'npc-carry' : e.id % 2 ? 'npc-walk' : 'npc-walk-relaxed';
    // E19 story beats override the routine (render-only, set by the mission script).
    const authoredStory = heldStory ?? c.story;
    const storyClip =
      !down && !rising && authoredStory && (civilianClips as readonly string[]).includes(authoredStory.clip)
        ? (authoredStory.clip as Clip)
        : null;
    // A bubble already points at the simulation actor. Keep scripted physical
    // actions such as prying and banging, and animate only an idle speaker.
    const bubbleTalking = (!storyClip || storyClip === 'idle') && bubbleLine;
    const talking = !down && !rising && c.state === 'calm' && (speaking || bubbleTalking);
    const gesture = talking ? this.state.props?.talkGestures?.get(e.id) : undefined;
    const conversationClip = talking ? (gesture?.clip ?? (talkClip(e.id, this.state.world.tick) as Clip)) : null;
    const world = this.state.world;
    // Physical acting can own the arms while a subtitle still owns the mouth.
    const calling = this.caller === e.id;
    const expressive = !down && !rising && storyClip !== 'death-side';
    const voicing = expressive && (lineSpeaker || bubbleLine || calling);
    const frightened = expressive && (calling || storyClip === 'npc-cower' || storyClip === 'npc-plead' ||
      frightenedCivilian(c, world.tick, this.danger));
    return {
      frightened, voicing, expressive,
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
      storyStart: authoredStory?.start,
      talking,
      gesture,
      conversationClip,
    };
  }
  /** The clip: conversation, story beat, reactions, routine or gait; waiting idles and staged pose. */
  personClip(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
  ) {
    const { stagedPose } = personCues;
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
                    ? c.panic || this.state.sculpted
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
                            ? 'run'
                            : speed > 0.06
                              ? walkClip
                              : c.schedule
                                ? 'npc-look-around'
                                : 'idle');
    if ((conversation || workClear) && speed > 0.06) clip = 'npc-walk-relaxed';
    const idleClip = this.state.props?.idleClips?.get(e.id);
    // Waiting civilians in the war/aftermath keep their hands close, with individual gestures.
    if (
      (!storyClip || idleClip !== undefined) &&
      !talking &&
      !down &&
      !rising &&
      speed <= 0.06 &&
      (c.state === 'hide' ||
        c.state === 'flee' ||
        (c.state === 'calm' && (!performing || activity?.activity === 'chat' || (activity?.activity === 'stand' && elapsed >= 0.6)))) &&
      !c.ally &&
      !activity?.prop &&
      (levelConfig(this.state.world.level).crowd.waitingIdles || idleClip !== undefined)
    )
      clip = idleClip ?? waitingIdle(e.id, e.appearance?.handProp, c.state === 'hide' || c.state === 'flee');
    if (idleClip !== undefined && !talking && !down && !rising && c.state === 'calm' && c.ally && speed <= 0.06) clip = idleClip;
    if (
      // Whoever still walks to the door or up the step of his vehicle walks.
      (e.passengerOf === undefined || onVehicleStep(e)) &&
      !(performing && activity?.seat) &&
      speed > 0.06 &&
      !strides[clip] &&
      !down &&
      !rising &&
      c.state !== 'grabbed' &&
      c.state !== 'bitten'
    )
      clip = speed > 2.5 ? civFlee : walkClip;
    if (personActivity.frightened && (clip === 'run' || (clip === walkClip && speed > escapePace && !activity?.prop))) clip = civFlee;
    if (stagedPose && !storyClip) clip = stagedPose.bracedWrists ? 'ff-pry' : 'idle';
    if (down && c.state !== 'down' && c.state !== 'finished' && e.body?.lying)
      clip = c.knockedUntil - this.state.world.tick > ticks(getUpS) ? 'knockdown' : 'get-up';
    return { clip: clip as Clip };
  }
}
