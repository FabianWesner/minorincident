import type { Hit } from '../../../presentation/impactProfile';
import type { ResolvedHit } from '../../../sim/combat/BodyDamage';
import { impactProfile, sprayPattern } from '../../../presentation/impactProfile';
import { presentationOf } from '../../../presentation/levelPresentation';
/** Blood bursts, hit pulses, gore particles and hit-flash decay. */
import type { GameEvent } from '../../../sim/world/types';
import { particleShape } from '../FxPool';
import {
  actions,
  hitFlashRest,
  bossHitFlashSeconds,
  bossHitFlashRest,
  bossHitFlashChip,
  bossHitFlashExposed,
  bossHitFlashReduced,
  bossHitFlashStreak,
  hitFlashPeak,
  hitFlashRepeat,
  hitFlashStreak,
} from './shared';
import type { VfxState } from './VfxState';
import type { VfxServices } from './VfxServices';
export class VfxGore {
  constructor(
    private readonly state: VfxState,
    private readonly services: VfxServices,
  ) {}

  // Damage emits the world contact after hit and kill, in the same tick.
  private pending?: { event: Hit; kill: boolean };
  queue(event: Hit, kill: boolean) {
    this.flush();
    this.pending = { event, kill };
  }
  flush(record?: ResolvedHit) {
    const pending = this.pending;
    if (!pending) {
      if (record?.ground && record.severed && this.state.enabled && this.state.gore === 'Full') {
        this.state.detached += record.severed.length;
        this.burst(record.point.x, record.point.y, record.point.z, this.state.colorblind ? 0xffba48 : 0xb3121f, 6, 0.08, 0.6);
      }
      return;
    }
    this.pending = undefined;
    const { event, kill } = pending;
    const match = record && event.targetId === record.targetId && event.sourceId === record.sourceId && event.attackId === record.attackId && event.tick === record.tick;
    if (match && (record.glancing || record.blocked)) return;
    if (match && record.severed && this.state.gore === 'Full') {
      this.state.detached += record.severed.length;
      if (kill) this.state.dismemberedKills++;
    }
    if (event.tick <= this.state.world.tick) this.blood(event, kill, match ? record : undefined);
  }

  kill(event: Extract<GameEvent, { type: 'combat.hit' | 'combat.kill' }>, fire: boolean, down: boolean) {
    if (fire)
      this.burst(
        event.position.x,
        event.position.y,
        event.position.z,
        0x57534b,
        14,
        0.08,
        0.8,
        0.5,
        particleShape.smoke,
        1.2,
        0.7,
      );
    else this.queue(event, !down);
    const def = actions[event.actionId],
      melee = def?.category === 'melee';
    if (melee && this.state.gore !== 'Off' && event.sourceId === 1) {
      this.state.coverage = Math.min(1, this.state.coverage + 0.025);
      this.state.targets.blood(this.state.coverage);
    }
  }

  pulse(id: number): void {
    const started = this.state.hitStarted.get(id);
    const entity = this.state.world.entities.get(id);
    const traits = entity && presentationOf(this.state.world).actor?.traits?.(entity);
    const arena = traits?.boss;
    if (started !== undefined && this.state.time - started < (arena ? bossHitFlashRest : hitFlashRest)) return;
    const streak = started !== undefined && this.state.time - started < (arena ? 1 : hitFlashStreak);
    const boss =
      (arena
        ? this.state.flashReduction
          ? bossHitFlashReduced
          : this.state.world.tick < (traits.exposedUntil ?? 0)
            ? bossHitFlashExposed
            : bossHitFlashChip
        : 0) * (arena && streak ? bossHitFlashStreak : 1);
    const peak = streak ? hitFlashRepeat : hitFlashPeak;
    this.state.hitStarted.set(id, this.state.time);
    if (this.state.hitStarted.size > 2048)
      for (const [key, at] of this.state.hitStarted) if (this.state.time - at >= hitFlashRest) this.state.hitStarted.delete(key);
    let slot = 0;
    while (slot < this.state.hitCount && this.state.hitIds[slot] !== id) slot++;
    if (slot === this.state.hitCount) {
      if (this.state.hitCount < this.state.hitIds.length) this.state.hitCount++;
      else {
        slot = this.state.hitCursor++ % this.state.hitIds.length;
        this.state.targets.flash(this.state.hitIds[slot], 0);
      }
    }
    this.state.hitIds[slot] = id;
    this.state.hitUntil[slot] = this.state.time + (boss ? bossHitFlashSeconds : 0.1);
    this.state.hitPeak[slot] = peak;
    this.state.hitBoss[slot] = boss;
    this.state.targets.flash(id, boss ? 1 + boss : peak);
  }
  burst(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number,
    size = 0.18,
    life = 0.7,
    gravity = 9.81,
    shape: number = 0,
    speed = 1,
    lift = 0,
  ): void {
    const n = this.state.quality === 'low' ? Math.ceil(count / 4) : count;
    for (let i = 0; i < n; i++)
      this.state.particles.spawn(
        this.state.time,
        life,
        x,
        y,
        z,
        (this.state.rng.next() - 0.5) * 4 * speed,
        this.state.rng.next() * 3 * speed + lift,
        (this.state.rng.next() - 0.5) * 4 * speed,
        size,
        shape,
        color,
        gravity,
        shape === particleShape.spark ? 0.35 : 1,
      );
  }
  /** Slow, rising ash-green wisps around a body (render RNG only). */
  sickPuff(x: number, z: number, count: number, size: number, y: number): void {
    const n = this.state.quality === 'low' ? Math.ceil(count / 2) : count;
    for (let i = 0; i < n; i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        r = 0.25 + this.state.rng.next() * 0.35;
      this.state.particles.spawn(
        this.state.time,
        0.9 + this.state.rng.next() * 0.5,
        x + Math.cos(a) * r,
        y + this.state.rng.next() * 0.6,
        z + Math.sin(a) * r,
        Math.cos(a) * 0.5,
        0.5 + this.state.rng.next() * 0.7,
        Math.sin(a) * 0.5,
        size * (0.7 + this.state.rng.next() * 0.6),
        0,
        0x9fc46a,
        -0.4,
      );
    }
  }
  private sprayOrigin(x: number, z: number, targetId: number, record?: ResolvedHit) {
    // Measure height from the supporting ramp, deck or street.
    const victim = this.state.world.entities.get(targetId),
      base = this.state.world.systems.districts?.supportBelow(x, z, (victim?.transform.y ?? 0.7) - 0.7) ?? 0;
    const contactHeight = record ? Math.max(0.06, record.point.y - base) : victim?.infected?.state === 'dead' ? 0.14 : 0.85;
    // The upright fitted runner is 1.454 m inside its 1.8 m hit capsule.
    const surface = victim?.infected && record && !record.prone ? contactHeight * (1.454 / 1.8) : contactHeight;
    return { base, surface };
  }
  blood(event: Hit, kill: boolean, record?: ResolvedHit): void {
    const { x, z } = record?.point ?? event.position,
      source = this.state.world.entities.get(event.sourceId);
    const dx = record?.direction.x ?? event.direction?.x ?? x - (source?.transform.x ?? x - 1),
      dz = record?.direction.z ?? event.direction?.z ?? z - (source?.transform.z ?? z);
    const length = Math.hypot(dx, dz) || 1,
      direction = { x: dx / length, z: dz / length };
    const act = actions[event.actionId];
    const heavy = !!act?.kick || (event.knockback ?? 0) >= 0.9 || event.amount >= 30;
    // A ram hits a whole group in a few frames. Limit its airborne spray.
    const profile = impactProfile(record?.held ? { ...event, actionId: record.held } : event);
    const [exit, fan, trail] = sprayPattern(record?.held ?? event.actionId);
    const teeth = profile.family === 'blunt' && record?.zone === 'head' && this.state.gore === 'Full';
    const count = event.damageType === 'vehicle' ? 10 : (act?.hitSplash ?? profile.flecks) * (kill ? 2 : 1);
    const n = this.state.gore === 'Off' ? 6 : Math.ceil(count / (this.state.quality === 'low' ? 4 : this.state.gore === 'Reduced' ? 2 : 1));
    const color = this.state.gore === 'Off' ? 0x776c75 : this.state.colorblind ? 0xffba48 : 0xe3293c;
    const scale = __QA_HOOKS__ && this.state.targets.streetLevel?.() ? 0.38 : 1;
    const { base, surface } = this.sprayOrigin(x, z, event.targetId, record);
    for (let i = 0; i < n; i++) {
      const spread = (this.state.rng.next() - 0.5) * fan,
        speed = exit * (0.66 + this.state.rng.next() * 0.68);
      const vx = direction.x * speed - direction.z * spread,
        vz = direction.z * speed + direction.x * spread;
      const vy = 0.35 + (record?.direction.y ?? 0) * speed + this.state.rng.next() * (heavy ? 2.4 : 1.5),
        y = surface + this.state.rng.next() * 0.08; // height above the support
      const landingTime = (vy + Math.sqrt(vy * vy + 2 * 9.81 * y)) / 9.81;
      // Tiny transient droplets; readable blood is the ground decal, never a body-sized capsule.
      const dropletSize = this.state.gore === 'Off' ? 0.055 : heavy ? 0.058 : 0.044;
      const size = (dropletSize + this.state.rng.next() * 0.01) * scale;
      this.state.particles.spawn(
        this.state.time,
        Math.min(landingTime, 0.26),
        x,
        base + y,
        z,
        vx,
        vy,
        vz,
        size,
        this.state.gore === 'Off' ? 0 : particleShape.drop,
        teeth && i < 2 ? 0xffedc0 : color,
        9.81,
        size * (i % 3 ? trail : 1.15),
      );
      if (this.state.gore !== 'Off' && i % (this.state.quality === 'low' ? 2 : 5) === 0) {
        const landing = this.state.landings[this.state.landingCursor++ % this.state.landings.length];
        landing.at = this.state.time + landingTime;
        landing.x = x + vx * landingTime;
        landing.z = z + vz * landingTime;
        landing.y = this.state.world.systems.districts?.supportBelow(landing.x, landing.z, base) ?? 0;
        landing.size = 0.18 + this.state.rng.next() * 0.15;
        landing.color = color;
      }
    }
    // Full gore's small clots are supported ground decals, never airborne capsules.
    const chunks = this.state.gore === 'Full' && this.state.quality === 'high' && (heavy || kill) ? (kill ? 4 : 2) : 0;
    for (let i = 0; i < chunks; i++)
      this.state.decals.spawn(
        this.state.time,
        18,
        x + (i % 2 ? 0.12 : -0.12),
        base + 0.016,
        z + (i < 2 ? -0.08 : 0.08),
        i * 1.7,
        0,
        0,
        0.09,
        this.state.colorblind ? 0 : 5,
        color,
      );
    this.state.lastSpray = { actionId: event.actionId, direction, droplets: n, chunks, gravity: 9.81 };
    if (this.state.gore !== 'Off') {
      this.state.decals.spawn(
        this.state.time,
        18,
        x,
        base + 0.016,
        z,
        this.state.rng.next() * Math.PI,
        0,
        0,
        kill ? 1.1 : 0.35,
        this.state.colorblind ? 0 : kill ? 6 : 5,
        color,
      );
      const size = heavy ? 0.8 : 0.45,
        distance = this.wallBehind(x, base, z, direction, size);
      if (distance !== undefined)
        this.state.surfaceSplats.spawn(
          this.state.time,
          12,
          x + direction.x * Math.max(0, distance - 0.025),
          base + 0.8,
          z + direction.z * Math.max(0, distance - 0.025),
          Math.atan2(direction.z, direction.x) + Math.PI / 2,
          0,
          0,
          size,
          this.state.colorblind ? 0 : 5,
          color,
        );
    }
  }
  /** Metres to a wall that carries the whole splash. Over a sandbag or past the end of a wall it would hang in the air. */
  private wallBehind(x: number, base: number, z: number, direction: { x: number; z: number }, size: number): number | undefined {
    const query = this.state.world.systems.combat?.query;
    if (!query) return;
    const half = size * 0.45;
    let near = Infinity,
      far = 0;
    for (const [side, up] of [[0, half], [0, -half], [half, 0], [-half, 0]]) {
      const from = { x: x - direction.z * side, y: base + 0.8 + up, z: z + direction.x * side };
      const distance = query.clearDistance(from, direction, 1.8);
      near = Math.min(near, distance);
      far = Math.max(far, distance);
    }
    return far < 1.75 && far - near < 0.12 ? near : undefined;
  }
  /** Hit flashes fade (boss hits hold a stronger pulse); expired slots are swapped out. */
  decayHitFlashes(): void {
    for (let i = 0; i < this.state.hitCount; ) {
      const left = this.state.hitUntil[i] - this.state.time;
      this.state.targets.flash(
        this.state.hitIds[i],
        this.state.hitBoss[i] > 0
          ? left > 0
            ? 1 + this.state.hitBoss[i] * Math.min(1, left / bossHitFlashSeconds)
            : 0
          : Math.max(0, left * 10 * this.state.hitPeak[i]),
      );
      if (this.state.hitUntil[i] <= this.state.time) {
        this.state.hitCount--;
        this.state.hitIds[i] = this.state.hitIds[this.state.hitCount];
        this.state.hitUntil[i] = this.state.hitUntil[this.state.hitCount];
        this.state.hitPeak[i] = this.state.hitPeak[this.state.hitCount];
        this.state.hitBoss[i] = this.state.hitBoss[this.state.hitCount];
      } else i++;
    }
  }
}
