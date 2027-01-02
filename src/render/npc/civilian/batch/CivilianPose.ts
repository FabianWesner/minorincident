import { getUpS, humanKnockdown } from '../../../../data/motionTimings';
import { ticks } from '../../../../core/maths';
import { allyCadence } from '../../../../data/allyCombat';
import { aimMotion, handling } from '../../../characters/motion/ranged';
import { ease } from '../../../characters/motion/pose';
import { combatMotion } from '../../../characters/combat/CombatMotion';
import { EntityCache } from '../../../EntityCache';
import { eyeGlance } from '../../../characters/facialMotion';
import { emotionField } from '../../../characters/emotion/field';
import { closingFace, packFace } from '../../../characters/emotion/faces';
import { HeadTurn, speakerTurn } from '../../../characters/motion/gaze';
import { sitHipHeight } from '../../../../sim/district/seats';
import { stepStance, rootHeight } from '../../../characters/footSupport';
import { coffeeLips, cupSocket, cupSide, sipTarget, tipCup } from '../../../characters/motion/coffee';
import { receiveAtHeight } from '../../../characters/motion/handoff';
import { exchangeOffset } from '../../../characters/motion/routines';
import { bracedStance, civilianPoseNames, nearestSitRow } from '../../../characters/motion/civilianPoses';
import { campaignTuning } from '../../../../data/campaignTuning';
import { idleOffset } from '../../waitingIdle';
import { panicFace } from '../../../characters/residentFace';
import { viewConfigOf } from '../../../../presentation/levelPresentation';
import { useBakedCivilianPose } from '../../../lodPolicy';
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { framesPerClip, civilianClips } from '../../../characters/bakeInfected';
import { isCrowdGun } from '../../crowdWeapons';
import { uprightHand } from '../../civilianGrip';
import type { CivilianProp } from '../../../../sim/npc/types';
import { crowdTurnRate } from '../../../characters/MotionPresentation';
import { crowdGunHolds } from '../../../characters/GunAim';
import { authoredClips, strides } from '../../../characters/clips';
import type { EntitySnapshot } from '../../../../sim/world/types';
import { assetView } from '../../../../assets/viewTraits';
import {
  pistolCarryRotation,
  weaponProps,
  loopingStory,
  jogStepM,
  civStartle,
  civFlee,
  civGrabbed,
  CivilianPerson,
  PersonCues,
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
/** Sample a selected routine, apply contacts and hand poses, then write the instance. */
export class CivilianPose {
  // Blend the upper body out of the approach without inheriting a
  // mid-stride ankle height. Both braced clips have a fixed lower body.
  private braceFrame = 0;
  private readonly plantBoots = (row: Float32Array) => {
    const { parts, matrices } = this.state.bakedClip;
    const start = this.braceFrame * parts.length * 16;
    for (let i = 0; i < parts.length; i++) {
      if (!/^(hip|leg|shin|foot|toes)/.test(parts[i])) continue;
      for (let j = i * 16; j < (i + 1) * 16; j++) row[j] = matrices[start + j];
    }
  };
  private readonly gaze = new EntityCache<HeadTurn>(() => this.state.epoch());
  private breath = 0;
  private readonly applyFear = (row: Float32Array) => panicFace(row, this.state.bakedClip.parts, this.breath);

  constructor(
    private readonly state: CivilianState,
    private readonly services: CivilianServices,
  ) {}

  private handoff(prop: string | null | undefined): boolean {
    return !!prop && prop === viewConfigOf(this.state.world).actors.twoHandedProp;
  }

  /** The person's own emotion (emotion/model.ts) packed into the portrait code; infected show their repertoire. */
  private writeFace(e: EntitySnapshot, c: NonNullable<EntitySnapshot['civilian']>, index: number, presented: { x: number; y: number; z: number; yaw: number }, personActivity: PersonActivity) {
    const world = this.state.world;
    const field = emotionField(world);
    // A turned resident's mood is already in its tint (CivilianBatch.tintOf).
    if (e.infected) return;
    if (c.state === 'finished' && e.health.current <= 0) {
      this.state.tint.setW(index, this.state.tint.getW(index) + closingFace(world.tick - c.entered));
      return;
    }
    const fallen = personActivity.down && !personActivity.rising;
    if (!this.state.panicPanel || !(personActivity.expressive || fallen)) return;
    const player = world.entities.get(1)!.transform;
    const follows = c.survivor?.mode === 'follow' || c.ally?.follow?.targetId === 1;
    if (!personActivity.voicing && !follows && !(this.state.lod === 'lod0' && Math.hypot(player.x - presented.x, player.z - presented.z) < 12)) return;
    const people = field.people;
    const talking = personActivity.voicing;
    const tick = people.admit(e.id, presented.x, presented.y + 1.45, presented.z, presented.yaw, talking || follows);
    const code = field.portrait(people, tick, e.id, () => {
      const target = talking && !field.speakingToCourier ? people.camera : (world.entities.get(c.attacker || c.ally?.targetId || 1)?.transform ?? player);
      const seconds = world.tick / 60;
      const face = field.face(e, seconds, presented.x, presented.z, {
        dead: fallen,
        grabbed: c.state === 'grabbed' || c.state === 'bitten',
        frightened: personActivity.frightened,
        attacking: !!c.ally?.targetId && c.ally.targetId !== 1,
        running: personActivity.speed > 2,
        carrying: follows,
        talking,
        glance: eyeGlance(Math.atan2(presented.z - target.z, target.x - presented.x) - presented.yaw),
        yaw: presented.yaw,
      });
      return packFace(face, seconds, talking, field.voices.get(e.id));
    });
    this.state.tint.setW(index, this.state.tint.getW(index) + code);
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
    const { workDistance, workClear } = workSpot;
    const { down, rising, startle, motion, speed, elapsed, noticingSeated, noticeElapsed, annoyed, storyClip, storyStart, talking } =
      personActivity;
    const { clip } = personClip;
    const seatedWait = clip === 'npc-sit' ? (this.state.props?.benchTime ?? 0) : 0;
    const duration = authoredClips.get(clip)!.duration,
      gaitDistance = conversation
        ? conversation.distance
        : workClear
          ? workDistance
          : Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60);
    let phase = strides[clip]
      ? this.state.gait.sample(e.id, gaitDistance, clip, this.state.strideScale, speed)
      : annoyed
        ? Math.min(1, Math.max(0, renderTick - c.entered) / 24)
        : clip === 'npc-sit-down' || clip === 'npc-stand-up'
          ? Math.min(1, (noticingSeated ? noticeElapsed : elapsed) / 0.6)
          : c.state === 'down' || c.state === 'bitten' || rising
            ? Math.min(1, Math.max(0, renderTick - c.entered) / Math.max(1, c.until - c.entered))
            : startle
              ? Math.min(civStartle === 'hurt' ? 0.5 : 1, Math.max(0, renderTick - c.entered) / Math.max(1, c.until - c.entered))
              : down
                ? 1
                : ((renderTick / 60 + seatedWait + idleOffset(e.id)) / duration) % 1;
    if (clip === 'knockdown' && e.body?.lying) phase = Math.max(0, Math.min(1, (renderTick - e.body.lying.at) / ticks(humanKnockdown.fallS)));
    if (clip === 'get-up') phase = Math.max(0, Math.min(1, 1 - (c.knockedUntil - renderTick) / ticks(getUpS)));
    if (this.state.sculpted && clip === civGrabbed && c.state === 'grabbed')
      phase = Math.max(0, Math.min(1, (renderTick - c.entered) / (60 * campaignTuning.civilians.grabS)));
    // Hold the planted middle of the brace while both arms track a moving tool.
    if (this.state.props?.stagedPoses?.get(e.id)?.bracedWrists) phase = 0.31;
    const exchanged = exchangeOffset(clip, this.handoff(c.story?.prop));
    const storyElapsed =
      !talking && storyClip && clip === storyClip && !strides[clip]
        ? (this.state.world.tick - storyStart! + exchanged) / 60 / duration
        : null;
    // A staged sleeper is already resting when the scene opens.
    if (clip === 'death-side' && storyClip === clip && this.state.props?.stagedPoses?.has(e.id))
      return { duration, phase, storyFrame: 0.999 };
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
    const floor = rootHeight(presented.x, presented.y - 0.7, presented.z, this.state.street);
    this.state.transform.setPosition(presented.x, floor, presented.z);
    // A staged seat specifies the actual hip contact on the rendered furniture.
    if (clip === 'npc-sit' && activity?.seat && this.state.props?.stagedPoses?.has(e.id)) {
      this.state.transform.setPosition(drawTransform.x, drawTransform.y - sitHipHeight + this.state.seatHipCorrection, drawTransform.z);
    } else if ((performing || noticingSeated) && activity?.seat) {
      const weight = noticingSeated
        ? Math.max(0, 1 - noticeElapsed / 0.6)
        : activity.activity === 'stand'
          ? Math.max(0, 1 - elapsed / 0.6)
          : Math.min(1, elapsed / 0.6);
      const seatBlend = weight * weight * (3 - 2 * weight);
      // Finish the approach turn before the shins cross the front rail.
      // The sampled walk yaw can still point down the length of the seat.
      if (activity.facing) {
        const yaw = Math.atan2(activity.seat.z - activity.facing.z, activity.facing.x - activity.seat.x);
        const delta = yaw - presented.yaw;
        this.state.transform.makeRotationY(presented.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, weight * 2));
      }
      this.state.transform.setPosition(
        presented.x + (activity.seat.x - presented.x) * seatBlend,
        floor + ((activity.seatLift ?? 0) + this.state.seatHipCorrection) * seatBlend,
        presented.z + (activity.seat.z - presented.z) * seatBlend,
      );
    }
    let row = civilianClips.indexOf(clip);
    if (this.state.bakedClip.frames === civilianPoseNames.length * framesPerClip) {
      if (clip === 'swing') row = civilianPoseNames.indexOf('ally-swing');
      if (clip === 'npc-carry' && this.handoff(c.story?.prop)) row = civilianPoseNames.indexOf('parcel-walk');
      // Seated on a real seat: the row whose thigh angle puts the feet on the ground at this seat height (civilianPoses.ts).
      // The row is chosen for the floor under the FEET (re-review 12-17): an L6 shelter bench stands at a raised rug's edge, so the
      // floor under its hip (rug, 0.72 m) and under the sitter's feet (tiles, 0.6 m) differ and the feet hung above the tiles.
      const lift = clip === 'npc-sit' && activity?.seat ? this.seatedLift(e, activity, drawTransform, floor) : undefined;
      if (lift !== undefined) row = civilianPoseNames.indexOf(`npc-sit@${nearestSitRow(lift)}` as never);
    }
    const frame = row * framesPerClip + (storyFrame ?? phase) * (framesPerClip - 1);
    return { targetYaw, presented, frame };
  }
  /** Hip height above the floor under the sitter's feet (0.45 m in front of the seat), for the seated row. */
  private seatedLift(
    e: CivilianPerson,
    activity: NonNullable<PersonActivity['activity']>,
    drawTransform: { x: number; y: number; z: number; yaw: number },
    floor: number,
  ): number | undefined {
    const staged = this.state.props?.stagedPoses?.has(e.id);
    if (!staged && activity.seatLift === undefined) return undefined;
    const hipY = staged ? drawTransform.y : floor + activity.seatLift! + sitHipHeight;
    const seat = activity.seat!;
    const fx = activity.facing ? activity.facing.x - seat.x : Math.cos(drawTransform.yaw),
      fz = activity.facing ? activity.facing.z - seat.z : -Math.sin(drawTransform.yaw),
      n = Math.hypot(fx, fz) || 1;
    const feet = rootHeight(seat.x + (fx / n) * 0.45, hipY - sitHipHeight, seat.z + (fz / n) * 0.45, this.state.street);
    return hipY - sitHipHeight - feet;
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
    const preferred = this.state.props?.preferred.get(e.id);
    const handProp =
      (c.story ? c.story.prop : activity?.prop) ??
      preferred ??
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
      !!(preferred || c.story || c.ally?.gun || c.ally?.role === 'officer' || authoredCane || e.appearance?.handProp !== null);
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
    const { speed, talking, gesture } = personActivity;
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
      pose.travel = personActivity.motion === e.motion && speed === e.motion?.speed ? e.motion.velocity : undefined;
      pose.time = renderTick / 60;
      pose.near = !this.state.distant;
      const directionBlend = gesture?.weight ?? 0,
        direction = (gesture?.yaw ?? 0) - targetYaw;
      const gazeYaw = targetYaw + Math.atan2(Math.sin(direction), Math.cos(direction)) * directionBlend;
      const headTurn = Math.atan2(Math.sin(gazeYaw - presented.yaw), Math.cos(gazeYaw - presented.yaw));
      const active = talking || bubbleLine || holdsStoryClip;
      let gaze = this.gaze.get(e.id);
      if (active && !gaze) this.gaze.set(e.id, (gaze = new HeadTurn()));
      const turn = gaze?.sample(pose.time, active ? speakerTurn(headTurn) : 0, gesture?.clip) ?? 0;
      pose.layers = Math.abs(turn) > 0.001 ? { headYaw: turn } : undefined;
      pose.style = e.civilian.story ? stepStance(this.state.street, presented.x, pose.instance.elements[13], presented.z) : undefined;
      // Both feet are planted in the fitted atlas. A turn step inherited
      // from the approach would lift a boot during the stationary heave.
      const braced = this.state.sculpted && bracedStance(clip);
      if (braced && blend[1] < 1) {
        this.braceFrame = Math.floor(frame);
        pose.frame = this.state.poses.correct(e.id, frame, ...blend, this.plantBoots);
        blend[1] = 1;
      }
      pose.procedural = !baked && !braced;
      const escort = this.state.visibility.crowded && this.state.lod !== 'lod0' &&
        !personProp.handProp && !talking && !bubbleLine && !holdsStoryClip && !gesture &&
        (clip === 'npc-walk' || clip === 'npc-walk-relaxed' || clip === civFlee || clip === 'run' || clip === 'idle');
      pose.cadence = escort ? 2 : undefined;
      pose.holdDistanceM = escort ? jogStepM : undefined;
      frame = this.state.locomotion.present(e.id, this.state.poses, pose);
      if (clip === 'npc-sign' && personPhase.storyFrame != null) {
        const height = pose.instance.elements[13] - 0.05;
        const t = personPhase.storyFrame;
        const grip = this.state.props?.stagedPoses?.get(e.id)?.bracedWrists?.weight;
        frame = this.state.poses.correct(e.id, frame, ...blend, row => receiveAtHeight(row, this.state.bakedClip.parts, height, t, grip));
        blend[0] = frame;
        blend[1] = 1;
      }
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
  private holdProp(pose: Float32Array, coffee: boolean, sip: number, id: number) {
    const {
      hand,
      bakedClip: { parts },
    } = this.state;
    const side = coffee ? cupSide(id) : 'R';
    const wrist = parts.indexOf('hand' + side);
    const lip = coffeeLips[this.state.model];
    if (coffee) this.state.gunAim.hold(pose, sip, cupSocket[side], lip && sipTarget(pose, parts, lip, side, sip), side);
    uprightHand(pose, wrist, hand);
    if (coffee) tipCup(pose, hand, wrist, sip);
  }
  private wave(id: number, frame: number, blend: PersonLocomotion['blend'], age: number) {
    const lift = ease(0, 10, age) * ease(40, 30, age);
    const sweep = Math.sin((age - 8) * 0.32);
    const raised = this.state.poses.correct(id, frame, ...blend, pose => {
      const parts = this.state.bakedClip.parts, index = parts.indexOf('handR') * 16;
      const shoulder = new Vector3().fromArray(pose, parts.indexOf('armR') * 16 + 12);
      // Keep the entire sweep outside the cheek, even on the way up.
      const wrist = shoulder.add(new Vector3(0.1, -0.29 + lift * 0.55, 0.14 + lift * (0.025 + 0.029 * sweep)));
      this.state.gunAim.hold(pose, 1, undefined, wrist);
      const hand = new Matrix4().fromArray(pose, index);
      const at = new Vector3().setFromMatrixPosition(hand), scale = new Vector3().setFromMatrixScale(hand);
      hand.makeRotationX((-Math.PI + sweep * 0.19) * lift).scale(scale).setPosition(at).toArray(pose, index);
    });
    blend[0] = raised;
    blend[1] = 1;
    return raised;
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
    const staged = this.state.props?.stagedPoses?.get(e.id);
    const grips = staged?.bracedWrists;
    if (staged?.waveAt !== undefined) frame = this.wave(e.id, frame, blend, renderTick - staged.waveAt);
    if (grips) {
      const inverse = this.state.hand.copy(this.state.transform).invert();
      frame = this.state.poses.correct(e.id, frame, ...blend, pose => {
        for (const side of ['L', 'R'] as const) {
          const wrist = this.state.spoutPoint.copy(grips[side]).applyMatrix4(inverse);
          if (grips.weight !== undefined) {
            const index = this.state.bakedClip.parts.indexOf('hand' + side);
            wrist.lerp(new Vector3().fromArray(pose, index * 16 + 12), 1 - grips.weight);
          }
          this.state.gunAim.hold(pose, 1, undefined, wrist, side);
          if (grips.weight !== undefined) {
            // The native hand points down. Turn the fingers along the carton.
            const part = this.state.bakedClip.parts.indexOf('hand' + side);
            const hand = new Matrix4().fromArray(pose, part * 16);
            const at = new Vector3().setFromMatrixPosition(hand);
            const scale = new Vector3().setFromMatrixScale(hand);
            hand.makeRotationZ(1.47 * grips.weight).scale(scale).setPosition(at).toArray(pose, part * 16);
          }
        }
      });
      blend[0] = frame;
      blend[1] = 1;
    }
    if (holding && grips?.weight === undefined && !weaponProps.has(handProp!)) {
      // A drinker raises the mug to the mouth every ~8 s. An idle phone stays
      // at the natural wrist pose; a chest hold pulled the forearm/torso seam into a skin fan.
      const still = speed < 0.06 && !down && !rising;
      const cycle = (renderTick / 60 + (this.state.props?.benchTime ?? 0) + e.id * 1.7) % 8;
      const sip = still && cycle > 5.8 ? Math.sin(Math.PI * Math.min(1, (cycle - 5.8) / 2.2)) ** 2 : 0;
      frame = this.state.poses.correct(e.id, frame, ...blend, pose => {
        if (handProp === 'watering-can' && personActivity.performing && personActivity.activity?.activity === 'water') {
          // A low garden swing buries the spout in taller window boxes. Lift the handle to shoulder height.
          const shoulder = this.state.bakedClip.parts.indexOf('armR') * 16;
          const wrist = this.state.spoutPoint.set(0.39, pose[shoulder + 13] + 0.15, 0.255);
          this.state.gunAim.hold(pose, 1, undefined, wrist);
        } else if (handProp === 'phone' && this.state.props?.preferred.has(e.id)) this.state.gunAim.hold(pose);
        this.holdProp(pose, handProp === 'coffee', sip, e.id);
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
      const weapon = c.ally?.weapon ?? (handProp === 'pistol' ? 'pistol' : 'rifle');
      const id = weapon === 'hmg' ? 'weapon.machine-gun' : weapon === 'rifle' ? 'weapon.assault-rifle' : 'weapon.' + weapon;
      const reload = (c.ally?.reloadUntil ?? 0) - this.state.world.tick;
      const duration = allyCadence[weapon === 'shotgun' ? 'hunting-rifle' : weapon].reloadS * 60;
      const cycle = handling(id, age, reload, duration, hold, true);
      const raised = aiming ? 1 : target ? ease(0, 6, this.state.world.tick - (c.story?.start ?? 0)) : ease(36, 24, age);
      const recoil = aimMotion(id, age, raised, 0);
      // Off duty: a soldier who is not engaged carries the rifle muzzle down.
      const soldierAtEase = !aiming && c.ally?.role === 'soldier' && !c.ally.engaged && !c.ally.targetId;
      // A carried pistol leaves the arm to the clip; only the drawn prop is turned below (see pistolCarry).
      pistolAtSide = handProp === 'pistol' && !raised && !target && reload <= 0;
      const low = soldierAtEase ? viewConfigOf(this.state.world).crowd.idleSoldierAimPitch : hold ? -0.18 : -0.75;
      const pitch = Math.atan2(this.state.gunDirection.y, Math.hypot(this.state.gunDirection.x, this.state.gunDirection.z));
      if (!pistolAtSide)
        frame = this.state.poses.correct(e.id, frame, ...blend, pose =>
          this.state.gunAim.apply(
            pose,
            this.state.gunDirection,
            low + (pitch - low) * raised + recoil.elevation + cycle.pitch,
            recoil.reach - cycle.tuck,
            cycle.grip,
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
    const { pistolAtSide } = personHold;
    let { frame } = personHold;
    const { authoredCane, handProp, holding, sourceFrame } = personProp;
    const { blend } = personLocomotion;
    if (this.state.lod === 'lod0' && this.state.sculpted && !this.state.panicPanel && personActivity.frightened) {
      this.breath = this.state.world.tick / 60 + idleOffset(e.id);
      frame = this.state.poses.correct(e.id, frame, ...blend, this.applyFear);
      blend[0] = frame;
      blend[1] = 1;
    }
    frame = combatMotion.get(this.state.world)?.crowd(e, this.state.poses, frame, blend, this.state.transform) ?? frame;
    this.state.accessories?.place(e, this.state.lod, this.state.poses, frame, blend, this.state.transform);
    this.state.probe.add(e.id, clip, phase, this.state.transform, this.state.poses, frame, ...blend, this.state.mesh.geometry);
    this.state.mesh.setMatrixAt(index, this.state.transform);
    this.state.frame.setX(index, sourceFrame);
    this.state.poses.publish(index, frame, ...blend);
    this.state.overlay.setW(index, index);
    const cup = handProp === 'coffee' ? cupSide(e.id) : undefined;
    const wrist = this.state.bakedClip.parts.indexOf(cup ? 'hand' + cup : 'handR');
    if (holding) {
      const part = isCrowdGun(handProp!) ? this.state.bakedClip.parts.indexOf('weaponSocketR') : wrist;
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
      if (pour > 0) this.state.hand.multiply(this.state.tilt.makeRotationZ(-0.88 * pour));
      else this.state.props!.spouts.delete(e.id);
      if (handProp && this.handoff(handProp)) {
        // Match the courier grip. Read after pose blending, including the
        // change of owner, and leave the carton's dimensions in world metres.
        const { hand, carryFore, spoutPoint, transform } = this.state;
        this.state.poses.part(frame, ...blend, this.state.bakedClip.parts.indexOf('handL'), carryFore);
        const mid = spoutPoint.setFromMatrixPosition(carryFore).applyMatrix4(transform);
        const m = hand.elements;
        mid.set((mid.x + m[12]) * 0.5, (mid.y + m[13]) * 0.5 + 0.04, (mid.z + m[14]) * 0.5);
        this.state.props!.place(handProp, hand.copy(transform).setPosition(mid));
      } else
        this.state.props!.held(
          handProp!,
          this.state.hand,
          e.id,
          weaponProps.has(handProp!) ? undefined : cup && this.state.cupHands ? this.state.cupHands[cup] : this.state.gripTriangles,
          this.state.gripReach,
          c.ally?.weapon === 'hmg',
          authoredCane ? presented.y - 0.7 : undefined,
        );
      if (pour === 1 && activity?.facing)
        this.state.props!.pour(e.id, activity.facing, presented, this.state.world.tick / 60);
    }
    this.services.tintOf(e, index);
    this.writeFace(e, c, index, presented, personActivity);
    const glow = c.eyesGlow
      ? e.infection
        ? Math.min(1, (this.state.world.tick - (e.infection.endsTick - 78)) / 30)
        : Math.min(1, Math.max(0, (c.veins - 0.12) / 0.65))
      : 0;
    // Veins start at collapse. Show the bite during the standing stagger
    // and let the existing vein ramp overtake it without a colour reset.
    const decay = e.infection ? Math.max(c.veins, Math.min(0.22, 0.09 + e.infection.progress * 0.65)) : c.veins;
    this.state.overlay.setXYZ(
      index,
      // Negative values select the second atlas panel and preserve the vein amount.
      this.state.panicPanel && personActivity.frightened ? -1 - decay : decay,
      Math.max(0, glow) + (e.infection ? 2 : 0),
      holding && !weaponProps.has(handProp!)
        ? cup && this.state.cupHands
          ? -wrist
          : -1
        : e.infection
          ? Math.min(1, Math.max(0, (e.infection.progress - 0.35) / 0.4))
          : 0,
    );
    if (e.body?.missing.length) combatMotion.get(this.state.world)?.parts.donor(e, this.state.bakedClip, this.state.mesh, index);
  }
}
