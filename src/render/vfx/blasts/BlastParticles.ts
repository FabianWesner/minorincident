import { Blasts } from '../Blasts';
/** Explosion beat emission and pooled fireball, debris and puff allocation. */

import { airBursts, type BlastFxPreset } from '../../../data/explosions';
import { particleShape } from '../FxPool';
import { groundInks } from '../../district/groundInks';
import { Blast, DEBRIS } from './shared';
import type { BlastState } from './BlastState';
import type { BlastServices } from './BlastServices';
export class BlastParticles {
  constructor(
    private readonly state: BlastState,
    private readonly services: BlastServices,
  ) {}

  /** Beat 2 flash: screen flash (capped by flash reduction) + a strong, short ground light pool. */
  flashBeat(event: Blast, fx: BlastFxPreset, ground: number, now: number): void {
    const { x, z } = event.position,
      r = event.radius;
    // Repeated point-blank rockets must leave the scene readable. Their local
    // fireball/light still carries the impact; only the full-screen wash is capped.
    const focus0 = this.state.host.focus?.(),
      close = (this.state.closeness = Blasts.pointBlank(focus0, x, z)),
      flashNear = focus0 ? Math.max(0.15, Math.min(1, 1.4 - Math.hypot(focus0.x - x, focus0.z - z) / 18)) : 1;
    const screenFlash = airBursts.has(event.defId) ? Math.min(0.2, fx.flash) : fx.flash;
    this.state.flashPeak = Math.max(this.state.flash, (this.state.flashReduction ? Math.min(0.12, screenFlash) : screenFlash) * flashNear);
    this.state.flashAt = now;
    this.services.glow(
      x,
      z,
      r * 1.4,
      fx.light.color,
      (this.state.flashReduction ? 0.45 : 1) * Math.min(1.3, fx.light.intensity / 100) * (1 - 0.6 * close),
      fx.light.seconds,
      ground || undefined,
    );
    const hex = `#${fx.light.color.toString(16).padStart(6, '0')}`;
    this.state.host.light?.(
      x,
      z,
      hex,
      Math.min(10, fx.light.intensity / 20) * (this.state.flashReduction ? 0.5 : 1) * (1 - 0.5 * close),
      fx.light.range,
      fx.light.seconds,
      true,
    );
    // White-hot onset: a shattering core sphere plus a short, wide light pulse on the ground and nearby walls (light field).
    // Flash reduction keeps only a weak warm pool.
    // Scaled by the preset flash: a barrel/propane gets a hot white core, a Molotov only a small one.
    const punch = Math.min(1, fx.flash * 1.6);
    if (!this.state.flashReduction && fx.fireball.count > 0) {
      // Round 3: a compact, very hot core (punchy flash, not a screen wipe at zoom 0.5).
      this.fireball(
        x,
        ground + 0.5 + fx.fireball.size * 0.25,
        z,
        fx.fireball.size * (0.13 + 0.17 * punch) * (1 - 0.5 * close),
        0.09,
        0,
        0,
        0,
        0,
        2,
      );
      this.state.host.light?.(x, z, '#fff0d2', 6 * punch * (1 - 0.6 * close), fx.light.range * 0.5, 0.1, false);
    }
    this.services.glow(
      x,
      z,
      Math.min(r * 0.8, 4) * (1 - 0.4 * close),
      0xffe6b8,
      (this.state.flashReduction ? 0.3 : 1.1) * punch * (1 - 0.7 * close),
      0.16,
      ground || undefined,
    );
    // Mega blasts tint the whole town's light field orange for 5 s (spec 07 §5).
    if (event.cls === 'mega') this.state.host.light?.(x, z, '#ff7a30', 4, 90, 5, false);
  }
  fireballBeat(fx: BlastFxPreset, x: number, z: number, ground: number, low: boolean): void {
    // Beat 3 fireball: overlapping noise spheres around the centre, staggered by up to 0.12 s.
    const count = low ? Math.ceil(fx.fireball.count / 2) : fx.fireball.count;
    // Lobes start near the centre and spread outward, so the fireball breaks into separate tongues instead of one blob.
    for (let i = 0; i < count; i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        d = this.state.rng.next() * fx.fireball.size * 0.3,
        size = fx.fireball.size * (0.45 + this.state.rng.next() * 0.5),
        out = fx.fireball.size * (0.25 + this.state.rng.next() * 0.65);
      this.fireball(
        x + Math.cos(a) * d,
        ground + 0.4 + this.state.rng.next() * fx.fireball.size * 0.5,
        z + Math.sin(a) * d,
        size,
        fx.fireball.seconds * (0.7 + this.state.rng.next() * 0.5),
        i ? this.state.rng.next() * 0.12 : 0,
        fx.fireball.rise * (0.6 + this.state.rng.next() * 0.6),
        Math.cos(a) * out,
        Math.sin(a) * out,
      );
    }
    // Dark soot billows roll out of the fire just behind it and keep rising: the dark/hot contrast and the column's first seconds.
    const sootCount = low ? Math.ceil(fx.fireball.count * 0.4) : Math.ceil(fx.fireball.count * 1.2),
      stretch = Math.sqrt(fx.fireball.seconds / 0.9);
    for (let i = 0; i < sootCount; i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        d = this.state.rng.next() * fx.fireball.size * 0.35,
        out = fx.fireball.size * (0.4 + this.state.rng.next() * 0.9),
        k = i / Math.max(1, sootCount - 1);
      this.fireball(
        x + Math.cos(a) * d,
        ground + 0.6 + this.state.rng.next() * fx.fireball.size * 0.5,
        z + Math.sin(a) * d,
        fx.fireball.size * (0.3 + this.state.rng.next() * 0.32),
        (1.5 + this.state.rng.next() * 1.3) * stretch,
        0.05 + k * 0.22,
        fx.fireball.rise * (1.2 + k * 1.6 + this.state.rng.next() * 0.5),
        Math.cos(a) * out,
        Math.sin(a) * out,
        1,
      );
    }
  }
  debrisBeat(fx: BlastFxPreset, x: number, z: number, ground: number, r: number, now: number, low: boolean): void {
    // Debris chunks: scrap/rubble on ballistic arcs, a third of them glowing hot.
    const chunks = fx.fireball.count && fx.dust ? Math.min(24, Math.round((6 + r * 1.6) * (low ? 0.34 : 1))) : 0;
    const inks = chunks ? groundInks(this.state.world, x, z) : undefined;
    for (let i = 0; i < chunks; i++) this.chunk(x, ground, z, r, i, inks);
    // Beat 4 shockwave: a ground dust ring pushing outward (the E15 ring wave draws the 2r ring).
    const dust = low ? Math.ceil(fx.dust / 2) : Math.round(fx.dust * 1.6);
    for (let i = 0; i < dust; i++) {
      const a = (i / dust) * Math.PI * 2 + this.state.rng.next() * 0.2,
        speed = r * (1.2 + this.state.rng.next() * 0.6);
      this.state.host.particles.spawn(
        now,
        0.9 + this.state.rng.next() * 0.5,
        x + Math.cos(a) * 0.6,
        ground + 0.25,
        z + Math.sin(a) * 0.6,
        Math.cos(a) * speed,
        0.3 + this.state.rng.next() * 0.5,
        Math.sin(a) * speed,
        0.5 + this.state.rng.next() * 0.5,
        particleShape.smoke,
        0x8d7b68,
        0.4,
      );
    }
    // Beat 5 debris: bright spark streaks plus slower burning fragments.
    const sparks = low ? Math.ceil(fx.sparks / 4) : fx.sparks;
    for (let i = 0; i < sparks; i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        out = 3 + this.state.rng.next() * r * 1.3,
        burning = i % 5 === 0;
      this.state.host.particles.spawn(
        now,
        burning ? 1.6 + this.state.rng.next() : 0.5 + this.state.rng.next() * 0.6,
        x,
        ground + 0.8,
        z,
        Math.cos(a) * out,
        4 + this.state.rng.next() * (burning ? 6 : 9),
        Math.sin(a) * out,
        burning ? 0.09 : 0.045,
        particleShape.spark,
        burning ? 0xff7a26 : 0xffe9a8,
        9.81,
        burning ? 0.3 : 0.65,
      );
    }
  }
  /** Base (E15) blast core for every explosion, including those without an E27 preset (bloated infected): two to four lobes and soot. */
  core(x: number, ground: number, z: number, radius: number): void {
    this.state.closeness = Blasts.pointBlank(this.state.host.focus?.(), x, z);
    const low = this.state.quality === 'low',
      size = Math.min(2.2, 0.5 + radius * 0.25);
    if (this.state.heatBlasts.length >= 8) this.state.heatBlasts.shift();
    this.state.heatBlasts.push({ x, y: ground + 1.2, z, radius: Math.min(6, 0.8 + radius * 0.6), born: this.state.time });
    for (let i = 0; i < (low ? 2 : 4); i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        out = size * (0.3 + this.state.rng.next() * 0.5);
      this.fireball(
        x,
        ground + 0.5 + this.state.rng.next() * size * 0.4,
        z,
        size * (0.45 + this.state.rng.next() * 0.35),
        0.5 + this.state.rng.next() * 0.25,
        i ? this.state.rng.next() * 0.08 : 0,
        size * 0.8,
        Math.cos(a) * out,
        Math.sin(a) * out,
      );
    }
    for (let i = 0; i < (low ? 1 : 3); i++) {
      const a = this.state.rng.next() * Math.PI * 2,
        out = size * (0.5 + this.state.rng.next() * 0.6);
      this.fireball(
        x,
        ground + 0.6,
        z,
        size * (0.45 + this.state.rng.next() * 0.3),
        1.3 + this.state.rng.next() * 0.7,
        0.08 + this.state.rng.next() * 0.1,
        size * 1.6,
        Math.cos(a) * out,
        Math.sin(a) * out,
        1,
      );
    }
  }
  fireball(
    x: number,
    y: number,
    z: number,
    size: number,
    life: number,
    delay: number,
    rise: number,
    driftX = 0,
    driftZ = 0,
    kind = 0,
  ): void {
    const cap = this.state.fireballCap;
    let slot = this.state.fbCursor++ % cap;
    for (let n = 0; n < cap && this.state.fbExpiry[slot] > this.state.time; n++) slot = this.state.fbCursor++ % cap;
    if (this.state.fbExpiry[slot] > this.state.time) this.state.poolOverwrites.fireballs++;
    this.state.fb.fbOrigin.setXYZW(slot, x, y, z, this.state.time);
    this.state.fb.fbParams.setXYZW(slot, size, life, delay, rise);
    this.state.fb.fbStyle.setXYZW(slot, driftX, driftZ, kind, this.state.closeness);
    this.state.fbExpiry[slot] = this.state.time + life + delay;
    this.state.fb.fbOrigin.needsUpdate = this.state.fb.fbParams.needsUpdate = this.state.fb.fbStyle.needsUpdate = true;
    this.state.fireballs.count = Math.max(this.state.fireballs.count, slot + 1);
    this.state.fireballs.visible = true;
  }
  chunk(x: number, ground: number, z: number, r: number, i: number, inks = groundInks(this.state.world, x, z), rng = this.state.rng): void {
    let slot = this.state.debrisCursor++ % DEBRIS;
    for (let n = 0; n < DEBRIS && this.state.debrisExpiry[slot] > this.state.time; n++) slot = this.state.debrisCursor++ % DEBRIS;
    if (this.state.debrisExpiry[slot] > this.state.time) this.state.poolOverwrites.chunks++;
    const a = rng.next() * Math.PI * 2,
      out = 3 + rng.next() * r * 1.5,
      vy = 3.5 + rng.next() * 7.5,
      size = 0.07 + rng.next() * (i % 4 === 0 ? 0.22 : 0.12);
    const y = ground + 0.5 + rng.next() * 0.5,
      floor = ground + size * 0.35,
      land = (vy + Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0, y - floor))) / 9.81;
    const ax = rng.next() - 0.5,
      ay = rng.next() - 0.5,
      az = rng.next() - 0.5,
      al = Math.hypot(ax, ay, az) || 1,
      life = land + 2.5 + rng.next() * 2;
    const color = Number.parseInt(inks[Math.floor(rng.next() * inks.length)].slice(1), 16);
    this.state.db.dOrigin.setXYZW(slot, x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, this.state.time);
    this.state.db.dVelocity.setXYZW(slot, Math.cos(a) * out, vy, Math.sin(a) * out, life);
    this.state.db.dSpin.setXYZW(slot, ax / al, ay / al, az / al, 6 + rng.next() * 14);
    this.state.db.dParams.setXYZW(slot, size, land, 0, i % 3 === 0 ? 1 : 0);
    this.state.db.dColor.setXYZ(slot, ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
    this.state.debrisExpiry[slot] = this.state.time + life;
    for (const attr of Object.values(this.state.db)) attr.needsUpdate = true;
    this.state.debris.count = Math.max(this.state.debris.count, slot + 1);
    this.state.debris.visible = true;
  }
  /** One puff in the shared smoke pool (400 high / 120 low, a ring): heat < -1.5 draws a low ground mist. */
  puff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    heat: number,
    shade: number,
    born = this.state.time,
  ): void {
    const cap = this.state.puffCap,
      slot = this.state.puffCursor++ % cap;
    this.state.pf.pOrigin.setXYZW(slot, x, y, z, born);
    this.state.pf.pMotion.setXYZW(slot, vx, vy, vz, life);
    this.state.pf.pStyle.setXYZW(slot, size0, size1, heat, shade);
    this.state.puffExpiry[slot] = born + life;
    this.state.pf.pOrigin.needsUpdate = this.state.pf.pMotion.needsUpdate = this.state.pf.pStyle.needsUpdate = true;
    this.state.puffs.count = Math.max(this.state.puffs.count, slot + 1);
    this.state.puffs.visible = true;
  }
}
