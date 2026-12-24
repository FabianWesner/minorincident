import type { FallResult } from '../../../sim/combat/fallModel';
import { fallPosition, recoilAtContact } from './Fall';
import { FallContacts } from './FallContacts';
import { Rising } from './Rising';
import { foldCuts, injuredPose } from './ChangedBody';
import { LooseParts } from './LooseParts';
import type { ResolvedHit } from '../../../sim/combat/BodyDamage';
import { beatFlames, burning } from './Burning';
import { tug } from './Nails';
import { Wounds } from './Wounds';
import type { DrawnPose } from './WeakSpot';
import { Matrix4, Object3D } from 'three';
import { infectedStrikes } from '../../../data/motionTimings';
import { catalog } from '../../../data/actions/catalog';
import { meleePose } from './Melee';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../sim/world/types';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import { ease, pulse } from '../motion/pose';
import { ActiveRig } from './ActiveRig';
import { deflect, impact, type Hit, type Impact } from './Impact';
import { JointOffsets } from './JointOffsets';

export const combatMotion = new WeakMap<SimWorld, CombatMotion>();

/** One per loaded view. Piggyback on VFX events, resolving reaction policy after the tick. */
export class CombatMotion {
  private readonly turn = new Matrix4();
  private epoch: number;
  private tick = -1;
  private rig?: ActiveRig;
  readonly palms = new Map<number, Object3D>();
  /** Bodies a level view attaches something to: it adds the id, each draw leaves the final pose here. */
  readonly followed = new Map<number, DrawnPose | undefined>();
  private readonly throws = new Map<number, number>();
  private readonly palm = new Matrix4();
  readonly contacts = new Map<number, Hit>();
  private readonly resolved = new Map<number, ResolvedHit>();
  private readonly falls = new Map<number, FallResult>();
  private readonly root = { x: 0, z: 0 };
  private readonly pending = new Map<number, Hit>();
  private readonly hits = new Map<number, Impact>();
  private readonly offsets = new JointOffsets();
  private readonly selected: Impact[] = [];
  readonly wounds = new Wounds();
  private readonly rising = new Rising();
  readonly parts: LooseParts;
  readonly collisions: FallContacts;
  private burnBudget = 0;
  private readonly stops: (() => void)[] = [];
  cpuMs = 0;
  constructor(private readonly world: SimWorld) {
    this.epoch = world.entities.restoreEpoch;
    this.parts = new LooseParts(world);
    this.collisions = new FallContacts(world);
    // Bodyless hit wound marks (the courier and her companion) do not travel through checkpoint snapshots.
    // Clear them on the life events too, so a kept-world respawn cannot keep a wound patch from the dead life.
    this.stops.push(
      world.events.on('player.died', () => this.wounds.clearMark(1)),
      world.events.on('player.respawned', () => this.wounds.clear()),
      world.events.on('checkpoint.restored', () => this.wounds.clear()),
    );
    combatMotion.set(world, this);
  }
  snapshot() {
    return { motionMs: this.cpuMs, looseVertices: this.parts.vertices, woundInstances: this.wounds.mesh.count };
  }
  receive(event: GameEvent) {
    if (event.type === 'explosion') this.parts.motion.blast(event);
    if (event.type === 'combat.resolved') {
      this.resetIfNeeded();
      if (event.fall) this.falls.set(event.targetId, event.fall);
      if (event.blocked || event.glancing || event.damageType === 'status') return;
      if (event.ground || event.damageType === 'melee') {
        const hit: Hit = { ...event, type: 'combat.hit', position: { ...event.point, yaw: event.landing.yaw } };
        if (event.ground) this.pending.set(event.targetId, hit);
        if (event.damageType === 'melee') {
          // The gameplay capsule is 1.8 m. The fitted runner mesh is 1.454 m.
          if (!event.prone && this.world.entities.get(event.targetId)?.infected) hit.position.y -= event.heightM * (1 - 1.454 / 1.8);
          this.contacts.set(event.sourceId, hit);
        }
      }
      this.resolved.set(event.targetId, event);
      return;
    }
    if (event.type === 'combat.attack' && event.sourceId !== 1 && catalog[event.actionId]?.category === 'throwable') {
      this.resetIfNeeded();
      this.throws.set(event.sourceId, event.tick);
    }
    if (event.type !== 'combat.hit' && event.type !== 'combat.kill') return;
    if (event.amount <= 0 || event.blocked || event.shieldGlance || event.damageType === 'status') return;
    this.resetIfNeeded();
    const target = this.world.entities.get(event.targetId);
    if (!target || !(target.id === 1 || target.infected || target.civilian || target.escort)) return;
    this.pending.set(event.targetId, event);
    if (event.damageType === 'melee') this.contacts.set(event.sourceId, event);
  }
  private resetIfNeeded() {
    if (this.epoch === this.world.entities.restoreEpoch && this.tick <= this.world.tick) return;
    this.epoch = this.world.entities.restoreEpoch;
    this.falls.clear();
    this.pending.clear();
    this.resolved.clear();
    this.hits.clear();
    this.wounds.clear();
    this.parts.clear();
    this.rising.clear();
    this.contacts.clear();
    this.palms.clear();
    this.throws.clear();
    this.release();
    this.tick = -1;
  }
  advance(high: boolean, marks: boolean, amber: boolean, full: boolean) {
    const start = performance.now();
    this.burnBudget = high ? 16 : 8;
    this.wounds.begin(high, marks, amber, this.world.entities.get(1)?.transform, this.world.tick);
    this.resetIfNeeded();
    this.parts.begin(full);
    const tick = this.world.tick;
    if (this.tick === tick && !this.pending.size && (high || !this.rig)) {
      this.cpuMs = performance.now() - start;
      return;
    }
    this.tick = tick;
    for (const [id, fall] of this.falls) if (tick >= fall.landsAt) this.falls.delete(id);
    for (const [id, time] of this.throws)
      if (tick - time > 20) {
        this.throws.delete(id);
        this.palms.delete(id);
      }
    for (const [id, hit] of this.contacts) if (tick - hit.tick > 60) this.contacts.delete(id);
    for (const [id, hit] of this.pending) {
      const e = this.world.entities.get(id);
      if (e) {
        const record = this.resolved.get(id);
        const match = record && record.tick === hit.tick && record.sourceId === hit.sourceId && record.attackId === hit.attackId;
        const reaction = impact(hit, e, match ? record : undefined);
        this.hits.set(id, reaction);
        if (marks && !e.body) this.wounds.mark(id, reaction);
      }
    }
    this.pending.clear();
    this.resolved.clear();
    const player = this.world.entities.get(1)?.transform;
    const nearest: { distance: number; hit: Impact; id: number }[] = [];
    for (const [id, hit] of this.hits) {
      const e = this.world.entities.get(id);
      if (!e || hit.until <= tick) {
        this.hits.delete(id);
        continue;
      }
      if (!player || e.hidden || e.infected?.hidden) continue;
      const distance = id === 1 ? -1 : Math.hypot(player.x - e.transform.x, player.z - e.transform.z);
      if (distance <= 24) nearest.push({ distance, hit, id });
    }
    nearest.sort((a, b) => a.distance - b.distance);
    this.selected.length = 0;
    for (let i = 0; i < nearest.length; i++) {
      const { id, hit } = nearest[i];
      if (i >= (high ? 24 : 12)) this.hits.delete(id);
      else if (high && (id === 1 || i < (nearest[0].id === 1 ? 3 : 2))) this.selected.push(hit);
    }
    if (!high) this.release();
    else if (this.selected.length) (this.rig ??= new ActiveRig()).advance(tick, this.selected);
    this.cpuMs = performance.now() - start;
  }
  place(id: number, out: { x: number; z: number }) {
    const fall = this.falls.get(id);
    if (fall) fallPosition(fall, this.tick, out);
  }
  pose(e: EntitySnapshot) {
    const fall = this.falls.get(e.id);
    const hit = this.hits.get(e.id);
    const release = this.throws.get(e.id);
    const fire = this.burnBudget && burning(e, this.tick);
    const special = e.infected?.specialAttack;
    const lifting = special?.pickup || special?.projectile;
    const injured = e.body && (e.body.missing.length || (e.health.current > 0 && e.body.wounds.length));
    if (
      !fall &&
      !lifting &&
      !injured &&
      !fire &&
      !hit &&
      release === undefined &&
      !e.survivor?.attack &&
      e.civilian?.story?.clip !== 'swing'
    )
      return;
    const out = this.offsets;
    out.clear();
    if (fall?.contact) recoilAtContact(fall, this.tick, out);
    // The full-body technique already includes the surviving hand or alternating
    // flail. A second idle arm offset here would move the solved hand through its stop.
    const b = e.infected,
      strike = b?.strike;
    const posed =
      strike &&
      strike.move !== 'ankle' &&
      strike.move !== 'snap' &&
      (b.state === 'attack' ||
        (b.state === 'chase' &&
          strike.endedAt !== undefined &&
          this.tick - strike.endedAt < Math.min(42, infectedStrikes[strike.move].recovery)));
    if (!posed && injured && e.body) injuredPose(e, e.body, this.tick, out);
    if (!posed && !fall && e.body?.lodged) tug(e, this.tick, out);
    if (!posed && fire) {
      this.burnBudget--;
      beatFlames(e, this.tick, fire.actionId, out);
    }
    if (lifting && special) {
      // The sim carries the actual object 1.8 m overhead until release.
      const t = this.tick - (special.projectile?.started ?? special.activeTick);
      const cast = pulse(-5, 3, 17, t);
      out.add('torso', 0, -0.12 * cast, -0.18 * cast);
      for (const arm of ['armL', 'armR'] as const) out.add(arm, 0, 0, 0.23 * ease(10, -1, t) - 0.47 * cast);
    }
    meleePose(e, this.tick, this.contacts.get(e.id), out);
    if (release !== undefined) {
      const t = this.tick - release;
      const follow = pulse(0, 6, 18, t);
      out.add('armR', -0.2 * follow, 0, 1.62 * ease(16, 1, t));
      out.add('torso', 0, 0.3 * follow, -0.24 * follow);
    }
    if (!hit) return out;
    const age = this.tick - hit.tick;
    const fade = ease(0, 9, hit.until - this.tick);
    if (!this.rig?.write(hit, out, fade * (hit.zone === 'torso' ? 0.78 : 0.57))) {
      const k = hit.strength * (hit.zone === 'torso' ? 0.78 : 0.35) * pulse(-1, 5, 21, age) * fade;
      out.add('torso', hit.lateral * k * 0.28, hit.spin * k * 0.26, -hit.forward * k * 0.31);
      out.add('head', hit.lateral * k * 0.14, 0, -hit.forward * k * 0.14);
      out.add('armL', 0.4 * k, 0, hit.forward * k * 0.38);
      out.add('armR', -0.4 * k, 0, hit.forward * k * 0.38);
    }
    deflect(hit, age, fade, out);
    return out;
  }
  crowd(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4, animal = false) {
    // Quadruped clips own every joint; animals still receive their body wounds and seam caps.
    if (animal) {
      this.wounds.crowd(e, poses, frame, blend, transform);
      return frame;
    }
    frame = this.pose(e)?.crowd(e.id, poses, frame, blend) ?? frame;
    const falling = this.falls.get(e.id);
    if (falling && !e.corpseBlast) {
      // Transform initially contains the final sim yaw. Unwind it to the
      // incoming stance, then follow the signed turn before ground contact.
      const progress = ease(falling.started, falling.landsAt - 4, this.tick);
      if (falling.turn) transform.multiply(this.turn.makeRotationY((progress - 1) * falling.turn));
      this.place(e.id, this.root);
      transform.elements[12] = this.root.x;
      transform.elements[14] = this.root.z;
    }
    frame = this.rising.blend(e, this.tick, poses, frame, blend, transform);
    if (e.body?.missing.length) {
      frame = foldCuts(e, poses, frame, blend);
    }
    const down =
      e.infected?.state === 'dead' || e.civilian?.state === 'down' || (e.combat?.reaction?.heavy && e.combat.reaction.until > this.tick);
    if (!e.corpseBlast && (falling || (e.body?.lying && down))) this.collisions.crowd(e, poses, frame, blend, transform, !falling);
    this.wounds.crowd(e, poses, frame, blend, transform);
    if (this.followed.has(e.id)) this.followed.set(e.id, { poses, frame, blend: [...blend], transform: transform.clone() });
    if (this.throws.has(e.id)) {
      const joint = poses.clip.parts.indexOf('handR');
      if (joint >= 0) {
        let palm = this.palms.get(e.id);
        if (!palm) this.palms.set(e.id, (palm = new Object3D()));
        poses
          .part(frame, ...blend, joint, this.palm)
          .premultiply(transform)
          .decompose(palm.position, palm.quaternion, palm.scale);
      }
    }
    return frame;
  }
  finish(high: boolean) {
    const start = performance.now();
    this.parts.finish(high, this.wounds);
    this.cpuMs += performance.now() - start;
  }
  private release() {
    this.rig?.dispose();
    this.rig = undefined;
  }
  dispose() {
    for (const stop of this.stops.splice(0)) stop();
    this.collisions.dispose();
    this.parts.dispose();
    this.wounds.dispose();
    this.release();
    if (combatMotion.get(this.world) === this) combatMotion.delete(this.world);
  }
}
