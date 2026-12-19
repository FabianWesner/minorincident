import { beatFlames, burning } from './Burning';
import { Wounds } from './Wounds';
import { Matrix4, Object3D } from 'three';
import { catalog } from '../../../data/actions/catalog';
import { meleePose } from './Melee';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../sim/world/types';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import { ease, pulse } from '../motion/pose';
import { ActiveRig } from './ActiveRig';
import { impact, type Hit, type Impact } from './Impact';
import { JointOffsets } from './JointOffsets';

export const combatMotion = new WeakMap<SimWorld, CombatMotion>();

/** One per loaded view. Piggyback on VFX events, resolving reaction policy after the tick. */
export class CombatMotion {
  private epoch: number;
  private tick = -1;
  private rig?: ActiveRig;
  readonly palms = new Map<number, Object3D>();
  private readonly throws = new Map<number, number>();
  private readonly palm = new Matrix4();
  readonly contacts = new Map<number, Hit>();
  private readonly pending = new Map<number, Hit>();
  private readonly hits = new Map<number, Impact>();
  private readonly offsets = new JointOffsets();
  private readonly selected: Impact[] = [];
  readonly wounds = new Wounds();
  private burnBudget = 0;
  cpuMs = 0;
  constructor(private readonly world: SimWorld) {
    this.epoch = world.entities.restoreEpoch;
    combatMotion.set(world, this);
  }
  receive(event: GameEvent) {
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
    this.pending.clear();
    this.hits.clear();
    this.wounds.clear();
    this.contacts.clear();
    this.palms.clear();
    this.throws.clear();
    this.release();
    this.tick = -1;
  }
  advance(high: boolean, marks: boolean, amber: boolean) {
    this.burnBudget = high ? 16 : 8;
    this.wounds.begin(high, marks, amber);
    this.resetIfNeeded();
    const tick = this.world.tick;
    if (this.tick === tick && !this.pending.size && (high || !this.rig)) return;
    const start = performance.now();
    this.tick = tick;
    for (const [id, time] of this.throws) if (tick - time > 20) {
      this.throws.delete(id);
      this.palms.delete(id);
    }
    for (const [id, hit] of this.contacts) if (tick - hit.tick > 60) this.contacts.delete(id);
    for (const [id, hit] of this.pending) {
      const e = this.world.entities.get(id);
      if (e) {
        const reaction = impact(hit, e);
        this.hits.set(id, reaction);
        if (marks) this.wounds.mark(id, reaction);
      }
    }
    this.pending.clear();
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
  pose(e: EntitySnapshot) {
    const hit = this.hits.get(e.id);
    const release = this.throws.get(e.id);
    const fire = this.burnBudget && burning(e, this.tick);
    if (!fire && !hit && release === undefined && !e.survivor?.attack && e.civilian?.story?.clip !== 'swing') return;
    const out = this.offsets;
    out.clear();
    if (fire) {
      this.burnBudget--;
      beatFlames(e, this.tick, fire.actionId, out);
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
    if (!this.rig?.write(hit, out, fade)) {
      const k = hit.strength * pulse(-1, 5, 21, age) * fade;
      out.add('torso', hit.lateral * k * 0.28, hit.spin * k * 0.26, -hit.forward * k * 0.31);
      out.add('head', hit.lateral * k * 0.14, 0, -hit.forward * k * 0.14);
      out.add('armL', 0.4 * k, 0, hit.forward * k * 0.38);
      out.add('armR', -0.4 * k, 0, hit.forward * k * 0.38);
    }
    const transfer = hit.strength * pulse(-1, 4, 17, age) * fade;
    out.add('torso', 0, 0, hit.lift * transfer);
    if (hit.zone === 'head') out.add('head', hit.lateral * transfer * 0.32, hit.spin * transfer * 0.32, -hit.forward * transfer * 0.34);
    if (hit.zone === 'arm') out.add(hit.side < 0 ? 'armL' : 'armR', -hit.side * 0.56 * transfer, 0, -0.32 * transfer);
    if (hit.zone === 'leg') out.add(hit.side < 0 ? 'legL' : 'legR', hit.side * 0.16 * transfer, 0, 0.32 * transfer);
    return out;
  }
  crowd(e: EntitySnapshot, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    frame = this.pose(e)?.crowd(e.id, poses, frame, blend) ?? frame;
    this.wounds.crowd(e.id, poses, frame, blend, transform);
    if (this.throws.has(e.id)) {
      const joint = poses.clip.parts.indexOf('handR');
      if (joint >= 0) {
        let palm = this.palms.get(e.id);
        if (!palm) this.palms.set(e.id, palm = new Object3D());
        poses.part(frame, ...blend, joint, this.palm).premultiply(transform).decompose(palm.position, palm.quaternion, palm.scale);
      }
    }
    return frame;
  }
  private release() {
    this.rig?.dispose();
    this.rig = undefined;
  }
  dispose() {
    this.wounds.dispose();
    this.release();
    if (combatMotion.get(this.world) === this) combatMotion.delete(this.world);
  }
}
