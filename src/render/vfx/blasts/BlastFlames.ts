/** Per-frame flame cards, glow pools and fire-column shadow submission. */

import { Column, FLAMES, JET_FLAMES, JET_FLAMES_LOW, GLOWS, castsColumnShadow, up } from './shared';
import type { BlastState } from './BlastState';
import type { BlastServices } from './BlastServices';
export class BlastFlames {
  constructor(
    private readonly state: BlastState,
    private readonly services: BlastServices,
  ) {}

  writeFlame(x: number, y: number, z: number, seed: number, width: number, height: number, intensity: number, jet = false): void {
    const slot = this.state.frameFlames;
    if (slot >= (jet ? FLAMES : FLAMES - this.state.frameReserved)) return;
    this.state.fl.fOrigin.setXYZW(slot, x, y, z, seed);
    this.state.fl.fStyle.setXYZW(slot, width, height, intensity, 1);
    this.state.fl.fJet.setXYZW(slot, 0, 0, 0, 0);
    this.state.frameFlames++;
  }
  writeGlow(x: number, z: number, radius: number, color: number, intensity: number, ground?: number): void {
    const slot = this.state.frameGlows;
    if (slot >= GLOWS) return;
    this.state.gl.gOrigin.setXYZW(slot, x, (ground ?? this.state.world.systems.districts?.groundHeight(x, z) ?? 0) + 0.03, z, radius);
    this.state.gl.gColor.setXYZW(slot, ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, intensity);
    this.state.frameGlows++;
  }
  writeColumnShadow(c: Column, sun: { x: number; y: number; z: number }, horizontal: number, slot: number): number {
    if (slot >= 64 || !castsColumnShadow(c) || horizontal < 0.01 || !this.services.sources.sourceVisible(c.x, c.z, 32)) return slot;
    const length = Math.min(30, ((c.size >= 2 ? 18 : 10) * horizontal) / Math.max(0.15, Math.abs(sun.y)));
    this.state.pos.set(c.x - ((sun.x / horizontal) * length) / 2, (c.ground ?? 0) + 0.025, c.z - ((sun.z / horizontal) * length) / 2);
    this.state.quat.setFromAxisAngle(up, Math.atan2(sun.x, sun.z));
    this.state.scl.set(c.size * 1.6, 1, length);
    this.state.columnShadows.setMatrixAt(slot, this.state.partMatrix.compose(this.state.pos, this.state.quat, this.state.scl));
    return slot + 1;
  }
  /** Mark the playable area of a burning pool even after the initial flash fades.
   * Reuse the capped card batch, reserving room for any active jet. */
  private writeBurningGround(now: number) {
    const { world } = this.state;
    const count = this.state.quality === 'low' ? 8 : 16;
    for (const zone of world.systems.combat?.effects.zones ?? []) {
      if (zone.kind !== 'fire' || world.tick >= zone.expires) continue;
      if (!this.services.sources.sourceVisible(zone.x, zone.z, zone.radius + 2, world.systems.districts?.groundHeight(zone.x, zone.z) ?? 0)) continue;
      const life = Math.min(1, (zone.expires - world.tick) / 36);
      for (let i = 0; i < count; i++) {
        if (this.state.frameFlames >= FLAMES - this.state.frameReserved) return;
        const angle = i * 2.4 + zone.created;
        const radius = zone.radius * (i % 3 ? 0.91 : 0.49);
        const x = zone.x + Math.cos(angle) * radius, z = zone.z + Math.sin(angle) * radius;
        const height = 0.76 + 0.24 * Math.sin(now * 10 + angle);
        const ground = world.systems.districts?.groundHeight(x, z) ?? 0;
        this.writeFlame(x, ground, z, angle, 0.84, height * life, life);
      }
      this.writeGlow(zone.x, zone.z, zone.radius * 1.8, 0xff7621, life * 0.48);
    }
  }
  /** Flame cards and light pools are rewritten every frame from the live sources (≤ 128 + 40 instances). */
  writeFlamesAndGlows(now: number): void {
    this.state.frameFlames = this.state.frameGlows = 0;
    this.state.frameReserved =
      this.state.flameJet && now < this.state.flameJet.until ? (this.state.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW) + 3 : 0;
    const sun = this.state.host.sunDirection?.() ?? this.state.sunNode.value,
      horizontal = Math.hypot(sun.x, sun.z);
    this.state.frameShadows = 0;
    this.state.frameSun = sun;
    this.state.frameHorizontal = horizontal;
    for (let i = 0; i < this.state.columns.length; i++)
      this.state.frameShadows = this.writeColumnShadow(this.state.columns[i], sun, horizontal, this.state.frameShadows);
    this.state.fireColumns.forEach(this.services.writeFireShadow);
    this.state.columnShadows.count = this.state.frameShadows;
    this.state.columnShadows.instanceMatrix.needsUpdate = true;
    // At eye level the whole street can be in view and use up the cards. A level's own staged fire comes first.
    for (const staged of [true, false])
      for (const [id, column] of this.state.fireColumns) if (!!column.moving === staged) this.services.writeFireColumn(column, id);
    this.writeBurningGround(now);
    if (this.state.flameJet && now >= this.state.flameJet.until) this.services.clearFlameJet();
    if (this.state.flameJet) {
      const j = this.state.flameJet,
        count = this.state.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW;
      const sideX = -j.dz,
        sideZ = j.dx,
        fade = Math.min(1, (j.until - now) / 0.24);
      // Centre the 8 Hz oscillation at 90% of the clipped ray: ±11% around that
      // visible length without carrying flame through cover at the high point.
      const reachScale = 0.9 + 0.1 * Math.sin(now * Math.PI * 16);
      for (let i = 0; i < count; i++) {
        // As the source dies, retain scattered individual tongues, not a whole
        // uniformly dimming cone. The hash is stable for each pooled card.
        const order = ((i * 17) % count) / count;
        if (order >= fade) continue;
        const t = (now - this.state.jetBirth[i]) / 0.128;
        if (t < 0 || t >= 1) continue;
        const dx = this.state.jetDX[i],
          dz = this.state.jetDZ[i],
          reach = this.state.jetRange[i] * reachScale;
        const wave = Math.sin(now * 23 + i * 2.13 + j.seed) * 0.12 * t;
        const spread = Math.sin(i * 11.7 + j.seed) * (0.025 + 0.3 * t) + wave;
        const x = this.state.jetX[i] + dx * reach * t - dz * spread;
        const z = this.state.jetZ[i] + dz * reach * t + dx * spread;
        const rise = t * t * 0.5 + Math.sin(now * 19 + i) * 0.08 * t;
        const length = Math.min(0.5 + t * 0.65, reach * t * 2, reach * (1 - t) * 2);
        this.writeFlame(
          x,
          this.state.jetY[i] + rise,
          z,
          j.seed + i * 0.713,
          0.2 + 0.65 * t,
          length,
          fade * (this.state.quality === 'high' ? 0.42 : 0.72),
          true,
        );
        this.state.fl.fJet.setXYZW(this.state.frameFlames - 1, dx, t * 0.15, dz, t);
      }
      const ix = j.x + j.dx * j.range,
        iz = j.z + j.dz * j.range;
      // Short upright tongues turn the forward jet into a splash at its clipped end.
      for (let i = 0; i < 3; i++) {
        const offset = (i - 1) * 0.25;
        this.writeFlame(
          ix - j.dx * 0.12 + sideX * offset,
          j.y - 0.15,
          iz - j.dz * 0.12 + sideZ * offset,
          j.seed + 20 + i,
          0.32,
          0.55 + 0.13 * Math.sin(now * 21 + i * 2),
          fade * 0.65,
          true,
        );
      }
      this.writeGlow(ix, iz, 1.05, 0xff5a1e, 0.8 * fade, this.state.world.systems.districts?.groundHeight(ix, iz));
    }
    for (let i = this.state.glowList.length - 1; i >= 0; i--) {
      const g = this.state.glowList[i],
        k = (now - g.born) / g.life;
      if (k >= 1) {
        this.state.glowList.splice(i, 1);
        continue;
      }
      this.writeGlow(g.x, g.z, g.radius, g.color, g.intensity * (1 - k) ** 2, g.ground);
    }
    this.state.glowCount = this.state.frameGlows;
    this.state.fl.fOrigin.needsUpdate =
      this.state.fl.fStyle.needsUpdate =
      this.state.fl.fJet.needsUpdate =
      this.state.gl.gOrigin.needsUpdate =
      this.state.gl.gColor.needsUpdate =
        true;
    this.state.flames.count = Math.max(1, this.state.frameFlames);
    this.state.flames.visible = this.state.frameFlames > 0;
    this.state.glows.count = Math.max(1, this.state.frameGlows);
    this.state.glows.visible = this.state.frameGlows > 0;
  }
}
