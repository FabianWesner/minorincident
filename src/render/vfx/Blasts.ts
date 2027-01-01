import { groundDepth, groundLayers } from '../GroundLayers';
import { loadedArts } from '../districtArt';
import { viewConfigOf } from '../../presentation/levelPresentation';
import {
  AdditiveBlending,
  CustomBlending,
  DoubleSide,
  IcosahedronGeometry,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  SphereGeometry,
} from 'three/webgpu';

import { Rng } from '../../core/Rng';
import { airBursts, blastFxPresets } from '../../data/explosions';
import type { GameEvent } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { groundShape, particleShape } from './FxPool';
import { worldFlag } from '../../sim/level/worldFlags';
import {
  Blast,
  Column,
  BlastHost,
  PuffSource,
  PUFFS,
  PUFFS_LOW,
  FIREBALLS,
  FIREBALLS_LOW,
  DEBRIS,
  FLAMES,
  JET_FLAMES,
  JET_FLAMES_LOW,
  GLOWS,
  PARTS,
  instanced,
  trimExpired,
  panelMesh,
} from './blasts/shared';
import { BlastState } from './blasts/BlastState';
import type { BlastServices } from './blasts/BlastServices';
import { BlastShaders } from './blasts/BlastShaders';
import { BlastSources } from './blasts/BlastSources';
import { BlastParticles } from './blasts/BlastParticles';
import { burning } from '../characters/combat/Burning';
import { BlastFlames } from './blasts/BlastFlames';
export class Blasts extends BlastState {
  private readonly services: BlastServices;
  constructor(world: SimWorld, host: BlastHost) {
    super(world, host);
    const services = (this.services = {} as BlastServices);
    services.shaders = new BlastShaders(this, services);
    services.sources = new BlastSources(this, services);
    services.particles = new BlastParticles(this, services);
    services.flames = new BlastFlames(this, services);
    services.glow = (...args) => this.glow(...args);
    services.writeFireShadow = (...args) => this.writeFireShadow(...args);
    services.writeFireColumn = (...args) => this.writeFireColumn(...args);
    services.clearFlameJet = (...args) => this.clearFlameJet(...args);
    this.burningOnArrival = !!viewConfigOf(world).effects.ambientFires?.length || loadedArts(world.systems.districts).some(art => art.burningOnArrival);
    this.name = 'e27-blasts';
    this.rng = new Rng(world.seed, 'blasts');
    // Fireballs: origin(x,y,z,birth), params(size, life, delay, rise), style(drift x, drift z, kind, unused).
    // Kind 0 fire: hot noise-eroded lobes that spread outward, cool to red and break apart.
    // Kind 1 soot: dark, sun/ember-lit billows that overtake the fire and erode late (the contrast that sells the blast).
    // Kind 2 flash: the white-hot core of the first frames, shattering as it fades.
    // Premultiplied and blended: soft volumes, never opaque shells with a cut edge.
    const fbMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    fbMaterial.blending = CustomBlending;
    fbMaterial.blendSrc = OneFactor;
    fbMaterial.blendDst = OneMinusSrcAlphaFactor;
    ({ mesh: this.fireballs, attrs: this.fb } = instanced(new SphereGeometry(1, 20, 14), fbMaterial, FIREBALLS, {
      fbOrigin: 4,
      fbParams: 4,
      fbStyle: 4,
    }));
    this.services.shaders.shadeFireballs(fbMaterial);
    this.fireballs.renderOrder = 2;
    // Smoke puffs: origin(x,y,z,birth), motion(vx,vy,vz,life), style(size0,size1,heat,shade).
    // Heat 2 marks street columns; 3 marks engine smoke outside the vehicle reveal mask.
    const puffMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    ({ mesh: this.puffs, attrs: this.pf } = instanced(new IcosahedronGeometry(1, 2), puffMaterial, PUFFS, {
      pOrigin: 4,
      pMotion: 4,
      pStyle: 4,
    }));
    this.services.shaders.shadePuffs(puffMaterial);
    // Flame cards: Y-billboards. origin(x,y,z,seed), style(width,height,intensity,unused).
    const flameMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    const flameGeometry = new PlaneGeometry(1, 1);
    flameGeometry.translate(0, 0.5, 0);
    ({ mesh: this.flames, attrs: this.fl } = instanced(flameGeometry, flameMaterial, FLAMES, { fOrigin: 4, fStyle: 4, fJet: 4 }));
    this.services.shaders.shadeFlames(flameMaterial);
    // Ground light pools (fake fire/flash light on the stylised, custom-lit town): origin(x,y,z,radius), color(r,g,b,intensity).
    const glowMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    groundDepth(glowMaterial, groundLayers.lightPool);
    const glowGeometry = new PlaneGeometry(2, 2);
    glowGeometry.rotateX(-Math.PI / 2);
    ({ mesh: this.glows, attrs: this.gl } = instanced(glowGeometry, glowMaterial, GLOWS, { gOrigin: 4, gColor: 4 }));
    this.services.shaders.shadeGlows(glowMaterial);
    // Debris chunks: flat-shaded rocks/scrap on analytic ballistic arcs (no physics bodies), tumbling until they land,
    // glowing hot for the first second. origin(x,y,z,birth), velocity(vx,vy,vz,life), spin(axis xyz, rad/s), params(size, landing s, unused, heat), color.
    const debrisMaterial = new MeshLambertNodeMaterial({ flatShading: true });
    ({ mesh: this.debris, attrs: this.db } = instanced(new IcosahedronGeometry(1, 0), debrisMaterial, DEBRIS, {
      dOrigin: 4,
      dVelocity: 4,
      dSpin: 4,
      dParams: 4,
      dColor: 3,
    }));
    this.services.shaders.shadeDebris(debrisMaterial);
    this.puffs.count = this.fireballs.count = this.debris.count = 0;
    this.parts = panelMesh();
    this.columnShadows = this.services.shaders.columnShadowMesh();
    this.add(this.scorch.mesh, this.glows, this.fireballs, this.debris, this.puffs, this.flames, this.parts, this.columnShadows);
  }

  /** A rocket bursting at the courier's feet must not white her out (console charge, point-blank). */
  static pointBlank(focus: { x: number; z: number } | undefined | null, x: number, z: number): number {
    return focus ? Math.max(0, Math.min(1, 1 - (Math.hypot(focus.x - x, focus.z - z) - 1.5) / 4)) : 0;
  }
  set(patch: { quality?: 'high' | 'low'; flashReduction?: boolean; slowMotion?: boolean }): void {
    if (patch.quality) {
      if (patch.quality !== this.quality) {
        this.jetBirth.fill(-Infinity);
        this.jetCursor = 0;
        this.jetNext = this.time;
        this.quality = patch.quality;
        this.puffCap = patch.quality === 'low' ? PUFFS_LOW : PUFFS;
        this.fireballCap = patch.quality === 'low' ? FIREBALLS_LOW : FIREBALLS;
        // A return to HIGH can restore still-live slots outside the LOW limits.
        this.puffs.count = this.puffCap;
        this.fireballs.count = this.fireballCap;
        trimExpired(this.puffs, this.puffExpiry, this.time);
        trimExpired(this.fireballs, this.fbExpiry, this.time);
      }
    }
    if (patch.flashReduction !== undefined) {
      this.flashReduction = patch.flashReduction;
      this.heat.value = patch.flashReduction ? 0.6 : 1;
    }
    if (patch.slowMotion !== undefined) {
      this.slowMotion = patch.slowMotion;
      if (!this.slowMotion) this.bullet = { scale: 1, remaining: 0, progress: 0 };
    }
  }
  /** Bullet time ramp consuming real seconds: returns the presentation/sim clock scale (1 = normal). */
  timeScale(realSeconds: number): number {
    const b = this.bullet;
    b.remaining = Math.max(0, b.remaining - realSeconds);
    b.progress = Math.max(0, Math.min(1, b.progress + (b.remaining > 0 ? 10 : -3) * realSeconds));
    return 1 + (b.scale - 1) * b.progress;
  }
  slowmo(event: Extract<GameEvent, { type: 'explosion.slowmo' }>): void {
    if (!this.slowMotion) return;
    this.bullet.scale = Math.min(this.bullet.remaining > 0 ? this.bullet.scale : 1, event.scale);
    this.bullet.remaining = Math.max(this.bullet.remaining, event.seconds);
  }
  /** `surface`: the drawn ground height under a ground blast (raised terraces such as L7's 3.9 m Northgate street).
   * Without it a ground blast drew at y = 0, buried under any raised street (lost grenades, barrels, cars). */
  play(event: Blast, surface = 0): void {
    const fx = blastFxPresets[event.fx];
    if (!fx) return;
    this.blasts++;
    const { x, z } = event.position,
      ground = airBursts.has(event.defId) ? event.position.y : event.position.y < 0 ? event.position.y - 0.7 : surface,
      r = event.radius,
      now = this.time,
      low = this.quality === 'low';
    this.services.particles.flashBeat(event, fx, ground, now);
    this.services.particles.fireballBeat(fx, x, z, ground, low);
    this.services.particles.debrisBeat(fx, x, z, ground, r, now, low);
    // Beat 6 smoke column, beat 7 scorch decal (persists to the end of the level; independent of the gore setting).
    if (fx.smoke.seconds > 0)
      this.columns.push({
        ground: ground || undefined,
        born: now,
        x,
        z,
        until: now + fx.smoke.seconds,
        rate: fx.smoke.rate * (low ? 0.5 : 1),
        size: fx.smoke.size,
        heat: fx.smoke.heat,
        acc: 2,
        shade: 0.05,
        cloud: 0,
        plume: true,
      });
    if (fx.scorch > 0)
      this.scorch.spawn(now, 900, x, ground + 0.012, z, this.rng.next() * Math.PI, 0, 0, r * fx.scorch * 2, groundShape.scorch, 0x241811);
    // Camera: shake by size, Bruno's roll kick by distance from the focus.
    const focus = this.host.focus?.(),
      distance = focus ? Math.hypot(focus.x - x, focus.z - z) : 0;
    const near = Math.max(0, Math.min(1, 1 - (distance - 2) / (13 + r)));
    this.host.shake((this.flashReduction ? 0.3 : 1) * fx.shake * near);
    if (fx.roll) this.host.roll?.(fx.roll * near * (this.rng.next() < 0.5 ? -1 : 1));
  }
  /** Short transient ground pool (muzzle flashes, impact glints): shares the 12-entry glow list. */
  flashPool(x: number, z: number, radius: number, color: number, intensity: number, life: number, ground?: number): void {
    this.glow(x, z, radius, color, intensity, life, ground);
  }
  /** Refresh a cover-clipped, pooled flame jet from a rendered flamethrower discharge. */
  flameJetAt(x: number, y: number, z: number, dx: number, dz: number, range: number, until: number, seed: number): void {
    if (this.flameJet) {
      const j = this.flameJet;
      j.x = x;
      j.y = y;
      j.z = z;
      j.dx = dx;
      j.dz = dz;
      j.range = Math.max(0, range);
      j.until = until + 0.24;
      j.seed = seed;
    } else {
      this.flameJet = { x, y, z, dx, dz, range: Math.max(0, range), until: until + 0.24, seed };
      this.jetBirth.fill(-Infinity);
      this.jetNext = this.time;
    }
    if (this.jetStopped) {
      this.jetNext = this.time;
      this.jetStopped = false;
    }
    const interval = this.quality === 'high' ? 0.004 : 0.128 / JET_FLAMES_LOW;
    // Bounded catch-up, with fixed slots; each puff retains its own nozzle pose.
    for (let emitted = 0; emitted < 16 && this.jetNext <= this.time; emitted++, this.jetNext += interval) {
      const slot = this.jetCursor++ % (this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW);
      // Recycle a small fraction into the shared smoke pool as their hot cards expire.
      if (slot % 8 === 0 && this.time - this.jetBirth[slot] >= 0.128 && Number.isFinite(this.jetBirth[slot])) {
        const dx = this.jetDX[slot],
          dz = this.jetDZ[slot],
          distance = this.jetRange[slot] * 0.85;
        this.host.particles.spawn(
          this.time,
          0.65,
          this.jetX[slot] + dx * distance,
          this.jetY[slot] + 0.45,
          this.jetZ[slot] + dz * distance,
          dx * 0.25,
          0.65,
          dz * 0.25,
          0.32,
          particleShape.smoke,
          0x49312a,
          -0.3,
        );
      }
      this.jetBirth[slot] = this.jetNext;
      this.jetX[slot] = x;
      this.jetY[slot] = y;
      this.jetZ[slot] = z;
      this.jetDX[slot] = dx;
      this.jetDZ[slot] = dz;
      this.jetRange[slot] = Math.max(0, range);
    }
    if (this.jetNext < this.time - 0.1) this.jetNext = this.time;
    const lx = x + dx * range * 0.4,
      lz = z + dz * range * 0.4;
    if (this.jetLight?.move) this.jetLight.move(lx, lz);
    else if (!this.jetLight || Math.hypot(lx - this.jetLightX, lz - this.jetLightZ) > 0.25) {
      this.jetLight?.remove();
      this.jetLight = this.host.light?.(lx, lz, '#ffad42', this.flashReduction ? 1 : 3, 5, Infinity, true) ?? null;
      this.jetLightX = lx;
      this.jetLightZ = lz;
    }
    if (this.nozzleLight?.move) this.nozzleLight.move(x, z);
    else if (!this.nozzleLight || Math.hypot(x - this.nozzleLightX, z - this.nozzleLightZ) > 0.25) {
      this.nozzleLight?.remove();
      this.nozzleLight = this.host.light?.(x, z, '#ffb44e', this.flashReduction ? 0.7 : 2, 2.8, Infinity, true) ?? null;
      this.nozzleLightX = x;
      this.nozzleLightZ = z;
    }
  }
  /** Let the last cards burn out after the source stops refreshing. */
  stopFlameJet(): void {
    if (this.flameJet) {
      this.flameJet.until = this.time + 0.24;
      this.jetStopped = true;
    }
  }
  clearFlameJet(): void {
    this.flameJet = null;
    this.jetLight?.remove();
    this.jetLight = null;
    this.nozzleLight?.remove();
    this.nozzleLight = null;
  }
  /** Rewrite the shared cards after the drawn nozzle has moved in the current render. */
  refreshFlameJet(): void {
    this.services.flames.writeFlamesAndGlows(this.time);
  }
  private glow(x: number, z: number, radius: number, color: number, intensity: number, life: number, ground?: number): void {
    if (this.glowList.length >= 12) this.glowList.shift();
    this.glowList.push({ ground, x, z, radius, color, intensity, born: this.time, life });
  }
  /** A zoom/camera snap must reframe persistent smoke and fire before the first presented image. */
  refreshStreetCamera(): void {
    if (!viewConfigOf(this.world).effects.smokePlumes && !this.burningOnArrival) return;
    const camera = this.host.camera?.();
    if (!camera || camera.position.distanceToSquared(this.smokeCamera) < 1) return;
    this.smokeCamera.copy(camera.position);
    camera.updateMatrixWorld();
    if (this.burningOnArrival) {
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (!this.fireColumns.size) this.services.sources.syncSources(this.time);
      for (const column of this.fireColumns.values()) if (column.ambient?.car || column.ambient?.preburnS) this.emit(column, 0);
      this.services.flames.writeFlamesAndGlows(this.time);
      return;
    }
    this.flames4Hz = -1;
    this.advance(this.time, 0);
  }
  /** Explicit render clock (Vfx time). Columns emit puffs; fires refresh at 4 Hz from the sim. */
  advance(now: number, seconds: number): void {
    const camera = this.host.camera?.();
    if (camera) this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const weather = this.world.systems.weather;
    if (weather && (weather.kind === 'wind' || weather.kind === 'haze' || weather.kind === 'thunderstorm'))
      this.windNode.value.set(weather.wind.x, 0, weather.wind.z);
    const groundFog = viewConfigOf(this.world).effects.groundFog;
    if (groundFog.length && now >= this.farmFogNext && !worldFlag(this.world, 'hostilesCalmed')) {
      this.farmFogNext = now + (this.quality === 'low' ? 2.4 : 1.2);
      const player = this.world.entities.get(1)?.transform;
      // Cool, low fog uses the existing smoke pool, with at most five live puffs and no extra particle capacity.
      for (const [x, z] of groundFog)
        if (player && Math.hypot(x - player.x, z - player.z) < 35 && this.services.sources.sourceVisible(x, z, 8)) {
          this.services.particles.puff(x, 0.25, z, 0.18, 0.015, 0.07, 5, 3.5, 6, -3, 0.3, now);
          break;
        }
    }
    this.time = now;
    this.clock.value = now;
    this.scorch.advance(now);
    const sunDirection = this.host.sunDirection?.();
    if (sunDirection) this.sunNode.value.set(sunDirection.x, sunDirection.y, sunDirection.z).normalize();
    const tick = Math.floor(now * 4);
    if (tick !== this.flames4Hz) {
      this.flames4Hz = tick;
      this.services.sources.syncSources(now);
    }
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const c = this.columns[i];
      if (now >= c.until) {
        this.columns.splice(i, 1);
        continue;
      }
      this.emit(c, seconds);
    }
    for (const c of this.fireColumns.values()) this.emit(c, seconds);
    for (const c of this.cloudColumns.values()) this.emit(c, seconds);
    for (const [id, c] of this.vehicleColumns) {
      const e = this.world.entities.get(id);
      if (!e) continue;
      // Exhaust at the rear: keep the cab and forward route clear, track movement each frame.
      // Emit outside the APC's rear side vent. A centreline source inside the
      // closed hull hid young puffs until the trail had left the close frame.
      const yaw = e.transform.yaw;
      c.x = e.transform.x - Math.cos(yaw) * 2 + Math.sin(yaw) * 1.65;
      c.z = e.transform.z + Math.sin(yaw) * 2 + Math.cos(yaw) * 1.65;
      c.ground = e.transform.y + 0.1;
      // A driving hull spaced its puffs 2 m apart (scattered round dots): emit per metre so the trail stays continuous.
      const rate = c.rate;
      c.rate += Math.abs(e.vehicle?.speed ?? 0) * (c.trail ?? 0);
      this.emit(c, seconds);
      c.rate = rate;
    }
    this.services.flames.writeFlamesAndGlows(now);
    this.syncParts();
    trimExpired(this.fireballs, this.fbExpiry, now);
    trimExpired(this.puffs, this.puffExpiry, now);
    trimExpired(this.debris, this.debrisExpiry, now);
    // Restart an empty ring at the front. Preserve the order of every active batch.
    if (!this.fireballs.count) this.fbCursor = 0;
    if (!this.puffs.count) this.puffCursor = 0;
    if (!this.debris.count) this.debrisCursor = 0;
  }
  private emit(c: Column, seconds: number): void {
    // Keep the emitter alive in the sim; distant columns must not consume the
    // shared puff pool. Include their full rise and wind drift at screen edges.
    if (!this.services.sources.sourceVisible(c.x, c.z, c.size + (c.street ? 7 : 32))) {
      c.acc = 0;
      c.visible = false;
      return;
    }
    // The wreck was already burning off camera: show smoke on its first visible
    // frame instead of waiting for the next emission interval. Pool caps stay fixed.
    if (!c.visible && c.ambient?.preburnS) c.acc = Math.max(c.acc, Math.ceil(c.ambient.preburnS * c.rate));
    else if (this.burningOnArrival && c.ambient?.car && !c.visible) c.acc = Math.max(2, c.acc);
    c.visible = true;
    c.acc += c.rate * seconds;
    for (; c.acc >= 1; c.acc--) {
      // Keep a cohort spread over the elapsed render interval when QA advances
      // many fixed ticks at once; newborns must not all overlap at the final tick.
      const born = Math.max(c.born, this.time - (c.acc - 1) / Math.max(c.rate, 1e-9));
      const j = () => this.rng.next() - 0.5,
        ground = c.ground ?? this.world.systems.districts?.groundHeight(c.x, c.z) ?? 0;
      if (c.cloud) {
        // Smoke grenade cloud: low, thick, slow, filling the authored radius.
        const a = this.rng.next() * Math.PI * 2,
          d = Math.sqrt(this.rng.next()) * c.cloud * 0.8;
        this.services.particles.puff(
          c.x + Math.cos(a) * d,
          ground + 0.4 + this.rng.next() * 0.8,
          c.z + Math.sin(a) * d,
          j() * 0.3,
          0.18 + this.rng.next() * 0.2,
          j() * 0.3,
          4 + this.rng.next() * 1.5,
          c.size * 0.45,
          c.size * (0.9 + this.rng.next() * 0.35),
          c.heat,
          c.shade + j() * 0.08,
          born,
        );
      } else if (c.trail) {
        // Exhaust trail: overlapping soft puffs that start large, rise slowly and thin out within ~3 s behind the hull.
        this.services.particles.puff(
          c.x + j() * 0.4 * c.size,
          ground + 1 + this.rng.next() * 0.5,
          c.z + j() * 0.4 * c.size,
          j() * 0.25,
          0.7 + this.rng.next() * 0.5,
          j() * 0.25,
          2.6 + this.rng.next(),
          c.size * 0.6,
          c.size * (1.15 + this.rng.next() * 0.35),
          c.heat,
          c.shade + j() * 0.06,
          born,
        );
      } else if (c.street) {
        // Street wreck smoke must clear cars and frontage props as a column;
        // the same bounded puff lifetime and pool keep its particle budget fixed.
        // A narrow stem at the base that widens upward (taper, then billow); same count and lifetime.
        this.services.particles.puff(
          c.x + j() * 0.4,
          ground + 0.2,
          c.z + j() * 0.4,
          j() * 0.22,
          1.22 + this.rng.next() * 0.36,
          j() * 0.22,
          6,
          c.size * 0.24,
          c.size * 1.28,
          c.heat,
          c.shade,
          born,
        );
      } else if (c.plume) {
        // Blast plume: hot buoyant soot that climbs fast, swells with height and bends downwind (wind drift grows with age in TSL).
        // Thickest in its first seconds: up to 2.5 puffs per emission, easing to one by 4 s (same birth time, so the cohort spacing holds).
        for (let k = 1 + 1.5 * Math.max(0, 1 - (born - c.born) / 4); k > 0; k--) {
          if (k < 1 && this.rng.next() > k) break;
          this.services.particles.puff(
            c.x + j() * 0.5 * c.size,
            ground + 0.6 + this.rng.next() * 0.7,
            c.z + j() * 0.5 * c.size,
            j() * 0.35,
            2.6 + this.rng.next() * 1.4,
            j() * 0.35,
            8 + this.rng.next() * 3,
            c.size * 0.4,
            c.size * (1.2 + this.rng.next() * 0.5),
            c.heat,
            c.shade + j() * 0.04,
            born,
          );
        }
      } else
        this.services.particles.puff(
          c.x + j() * 0.5 * c.size,
          ground + 0.5 + this.rng.next() * 0.4,
          c.z + j() * 0.5 * c.size,
          j() * 0.3,
          (c.size >= 2 ? 3 : 1.5) + this.rng.next() * 0.9,
          j() * 0.3,
          7 + this.rng.next() * 2.5,
          c.size * 0.3,
          c.size * (0.85 + this.rng.next() * 0.45),
          c.heat,
          c.shade + j() * 0.08,
          born,
        );
    }
  }
  /**
   * A level's moving fire with no entity behind it (a burning vehicle on a scripted path): flames, glow, smoke and light at the pose its owner
   * sets every frame (`y` = the burning surface). `null` puts it out. Keys must not collide with entity ids (use <= -6_000_000).
   */
  movingFire(key: number, at: { x: number; y: number; z: number; radius: number } | null): void {
    let c = this.fireColumns.get(key);
    if (!at) {
      c?.light?.remove();
      this.fireColumns.delete(key);
      return;
    }
    if (!c) {
      const low = this.quality === 'low';
      c = {
        born: this.time - 2,
        x: at.x,
        z: at.z,
        ground: at.y,
        until: Infinity,
        rate: low ? 1.5 : 3,
        size: 1.8,
        heat: 1,
        acc: 0,
        shade: 0.07,
        cloud: 0,
        moving: true,
        ambient: { x: at.x, z: at.z, radius: at.radius, car: true, preburnS: 2, radiance: 1.2 },
      };
      c.light = this.host.light?.(at.x, at.z, '#ff8a3a', 5, at.radius * 4, Infinity, true) ?? null;
      this.fireColumns.set(key, c);
    }
    c.x = c.ambient!.x = at.x;
    c.z = c.ambient!.z = at.z;
    c.ground = at.y;
    c.light?.move?.(at.x, at.z);
  }
  /** Adds a level's ambient puff source: called at the 4 Hz source cadence, before the fires, with the render clock. Returns
   * its removal. */
  addPuffSource(source: PuffSource): () => void {
    this.puffSources.add(source);
    return () => this.puffSources.delete(source);
  }
  /** The neighbourhood ambient puff sources sample around: the camera focus, else the courier. */
  focus(): { x: number; z: number } {
    return this.host.focus?.() ?? this.world.entities.get(1)!.transform;
  }
  /** Draw the low ground mist as a feathered ground-plane cloud (a level's playable mist) or as plain puffs. */
  softGroundMist(on: boolean): void {
    this.softMist.value = on ? 1 : 0;
  }
  private readonly writeFireShadow = (c: Column): void => {
    this.frameShadows = this.services.flames.writeColumnShadow(c, this.frameSun, this.frameHorizontal, this.frameShadows);
  };
  private readonly writeFireColumn = (c: Column, id: number): void => {
    const e = c.ambient ? undefined : this.world.entities.get(id),
      field = id <= -3_000_000 && id > -5_000_000;
    if (!e && !c.ambient && !field) return;
    // The smoke source list refreshes at 4 Hz. A fleeing runner can cover
    // over a metre between refreshes, so attach visible flames every frame.
    if (e?.infected) {
      if (!burning(e, this.world.tick)) return;
      c.x = e.transform.x;
      c.z = e.transform.z;
      c.ground = e.transform.y - (e.infected.legLost ? 0.59 : 0.23);
    }
    if (!this.services.sources.sourceVisible(c.x, c.z, (field ? 3 : (c.ambient?.radius ?? e?.hazard?.radius ?? 1.6)) * 3.2 + 3,
      e?.infected ? e.transform.y : c.moving ? (c.ground ?? 0) + 2 : undefined)) return;
    const radiance = c.ambient?.radiance ?? 1;
    const big = c.ambient ? c.ambient.car : !!e?.vehicle,
      radius = c.lawn ? 1 : field ? 3 : c.ambient && !c.ambient.car ? c.ambient.radius : (e?.hazard?.radius ?? (big ? 1.6 : 0.8)),
      n = c.lawn ? 2 : field ? 6 : big ? 6 : Math.max(3, Math.round(radius * 3));
    // look-l9b: authored (render-only) ground fires grow their tongues with the radius; gameplay fires are unchanged.
    const grow = c.lawn ? 0.55 : field ? 2 : c.ambient && !c.ambient.car ? Math.max(1, c.ambient.radius * 0.85) : 1;
    const life = e?.hazard ? Math.max(0, Math.min(1, (e.hazard.activeUntil - this.world.tick) / 120)) : 1,
      sid = id < 0 ? -id - 999_990 : id;
    for (let i = 0; i < n; i++) {
      const a = sid * 1.7 + i * 2.39996,
        d = (i === 0 ? 0 : radius * (c.crop ? 1.35 : 0.55)) * Math.sqrt((i + 1) / n);
      this.services.flames.writeFlame(
        c.x + Math.cos(a) * d,
        (c.ground ?? 0) + (big && !c.moving ? 0.55 : 0.02),
        c.z + Math.sin(a) * d,
        sid * 0.13 + i * 0.37,
        (big ? 1.1 : 0.75) * grow * (0.7 + 0.3 * ((i * 7) % 3)),
        (big ? 2.4 : 1.5) * grow * (i === 0 ? 1.25 : 0.8) * (0.4 + 0.6 * life),
        c.crop ? 0.45 : field ? 0.65 : (0.8 + 0.4 * life) * radiance,
      );
    }
    this.services.flames.writeGlow(
      c.x,
      c.z,
      radius * (c.lawn ? 1.5 : 3.2),
      0xff7a2a,
      (0.55 + 0.1 * Math.sin(this.time * 13 + sid)) * (0.3 + 0.7 * life) * (c.lawn ? 0.2 : field ? 0.55 : radiance),
    );
  };
  private syncParts(): void {
    let n = 0;
    for (const part of this.world.systems.explosions?.parts ?? []) {
      if (!part.until || n >= PARTS || !part.body.isValid()) continue;
      const t = part.body.translation(),
        q = part.body.rotation();
      this.quat.set(q.x, q.y, q.z, q.w);
      if (part.kind === 'hood') {
        this.quat.multiply(this.hoodTurn);
        this.scl.set(part.half[0] * 2, part.half[2] * 2, part.half[1] * 2);
      } else this.scl.set(part.half[0] * 2, part.half[1] * 2, part.half[2] * 2);
      this.partMatrix.compose(this.pos.set(t.x, t.y, t.z), this.quat, this.scl);
      this.parts.setMatrixAt(n++, this.partMatrix);
    }
    this.parts.count = n;
    if (n) this.parts.instanceMatrix.needsUpdate = true;
  }
  /** Heat haze sources (PostFx, high tier): fresh blasts first (2.2 s fade), then visible fires. World centre above the heat, radius in metres. */
  heatSources(): readonly { x: number; y: number; z: number; radius: number; strength: number }[] {
    let n = 0;
    const add = (x: number, y: number, z: number, radius: number, strength: number) => {
      if (n < this.heatOut.length && strength > 0.01) Object.assign(this.heatOut[n++], { x, y, z, radius, strength });
    };
    for (let i = this.heatBlasts.length - 1; i >= 0; i--) {
      const b = this.heatBlasts[i],
        k = (this.time - b.born) / 2.2;
      if (k >= 1 || k < 0) {
        this.heatBlasts.splice(i, 1);
        continue;
      }
      if (this.services.sources.sourceVisible(b.x, b.z, b.radius + 4))
        add(b.x, b.y + 1.4 * k, b.z, b.radius * (1 + 0.3 * k), (1 - k) ** 1.5);
    }
    for (const c of this.fireColumns.values())
      if (this.services.sources.sourceVisible(c.x, c.z, c.size + 4))
        add(c.x, (c.ground ?? 0) + 1.3 + c.size * 0.4, c.z, c.size * 1.1 + 0.7, 0.55);
    return this.heatOut.slice(0, n);
  }
  /** Light sources for the E25 light field (fire pools and blast flashes): x, z, radius, color, intensity. */
  lights(): { x: number; z: number; radius: number; color: number; intensity: number }[] {
    const out = [];
    for (let i = 0; i < this.glowCount; i++)
      out.push({
        x: this.gl.gOrigin.getX(i),
        z: this.gl.gOrigin.getZ(i),
        radius: this.gl.gOrigin.getW(i),
        color:
          (Math.round(this.gl.gColor.getX(i) * 255) << 16) |
          (Math.round(this.gl.gColor.getY(i) * 255) << 8) |
          Math.round(this.gl.gColor.getZ(i) * 255),
        intensity: this.gl.gColor.getW(i),
      });
    return out;
  }
  /** Compile every pipeline during loading: one live instance of each, then clear. */
  prewarm(x: number, z: number): void {
    this.services.particles.fireball(x, 1, z, 1, 0.5, 0, 0);
    this.services.particles.puff(x, 1, z, 0, 0, 0, 1, 1, 1, 0.5, 0.3);
    // Loading must not consume the live stream.
    this.services.particles.chunk(x, 0, z, 1, 0, undefined, new Rng(this.world.seed, 'blasts-prewarm'));
    this.fl.fOrigin.setXYZW(0, x, 0, z, 0);
    this.fl.fStyle.setXYZW(0, 1, 1, 1, 1);
    this.fl.fJet.setXYZW(0, 0, 0, 0, 0);
    this.flames.count = 1;
    this.flames.visible = true;
    this.gl.gOrigin.setXYZW(0, x, 0.03, z, 1);
    this.gl.gColor.setXYZW(0, 1, 0.5, 0.2, 1);
    this.glows.count = 1;
    this.glows.visible = true;
    this.fl.fOrigin.needsUpdate =
      this.fl.fStyle.needsUpdate =
      this.fl.fJet.needsUpdate =
      this.gl.gOrigin.needsUpdate =
      this.gl.gColor.needsUpdate =
        true;
    this.scorch.spawn(this.time, 1, x, 0.014, z, 0, 0, 0, 1, 0, 0x16110f);
    this.partMatrix.makeTranslation(x, 1, z);
    this.parts.setMatrixAt(0, this.partMatrix);
    this.parts.count = 1;
    this.partMatrix.makeTranslation(x, 0.025, z);
    this.columnShadows.setMatrixAt(0, this.partMatrix);
    this.columnShadows.count = 1;
  }
  reset(): void {
    this.clearFlameJet();
    if (this.burningOnArrival) {
      this.smokeCamera.set(Infinity, Infinity, Infinity);
      this.flames4Hz = -1;
    }
    this.poolOverwrites.fireballs = this.poolOverwrites.chunks = 0;
    for (const c of this.fireColumns.values()) c.light?.remove();
    this.puffs.count = this.fireballs.count = this.debris.count = 0;
    this.fbCursor = this.puffCursor = this.debrisCursor = 0;
    this.fbExpiry.fill(0);
    this.puffExpiry.fill(0);
    this.debrisExpiry.fill(0);
    this.db.dVelocity.array.fill(0);
    this.db.dVelocity.needsUpdate = true;
    this.debris.visible = false;
    this.columns.length = 0;
    this.fireColumns.clear();
    this.cloudColumns.clear();
    this.vehicleColumns.clear();
    this.glowList.length = 0;
    this.heatBlasts.length = 0;
    for (const attr of [this.fb.fbParams, this.pf.pMotion]) {
      attr.array.fill(0);
      attr.needsUpdate = true;
    }
    this.scorch.reset(this.time);
    this.fireballs.visible = this.puffs.visible = this.flames.visible = this.glows.visible = false;
    this.parts.count = 0;
    this.columnShadows.count = 0;
    this.glowCount = 0;
    this.flashAt = -1;
    this.bullet = { scale: 1, remaining: 0, progress: 0 };
    this.fl.fStyle.array.fill(0);
    this.gl.gOrigin.array.fill(0);
  }
  snapshot() {
    let puffs = 0,
      fireballs = 0;
    for (let i = 0; i < this.puffs.count; i++) if (this.puffExpiry[i] > this.time) puffs++;
    for (let i = 0; i < this.fireballs.count; i++) if (this.fbExpiry[i] > this.time) fireballs++;
    let chunks = 0;
    for (let i = 0; i < DEBRIS; i++) if (this.debrisExpiry[i] > this.time) chunks++;
    return {
      wind: { x: this.windNode.value.x, z: this.windNode.value.z },
      blasts: this.blasts,
      puffs,
      puffCap: this.puffCap,
      fireballs,
      fireballCap: this.fireballCap,
      chunks,
      chunkCap: DEBRIS,
      poolOverwrites: { ...this.poolOverwrites },
      flames: this.flames.visible ? this.flames.count : 0,
      glows: this.glows.visible ? this.glows.count : 0,
      flameJet: this.flameJet
        ? { ...this.flameJet, cards: this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW, light: !!this.jetLight }
        : null,
      vehicleSmokeColumns: this.vehicleColumns.size,
      columns: this.columns.length + this.fireColumns.size + this.vehicleColumns.size,
      transientColumns: this.columns.length,
      fireColumns: this.fireColumns.size,
      columnShadows: this.columnShadows.count,
      clouds: this.cloudColumns.size,
      scorch: this.scorch.count,
      parts: this.parts.count,
      flash: this.flash,
      bulletTime: { ...this.bullet },
      slowMotion: this.slowMotion,
    };
  }
  dispose(): void {
    this.reset();
    this.scorch.dispose();
    for (const mesh of [this.fireballs, this.debris, this.puffs, this.flames, this.glows, this.parts, this.columnShadows]) {
      mesh.dispose();
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    }
    this.clear();
  }
  core(x: number, ground: number, z: number, radius: number): void {
    return this.services.particles.core(x, ground, z, radius);
  }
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
    born = this.time,
  ): void {
    return this.services.particles.puff(x, y, z, vx, vy, vz, life, size0, size1, heat, shade, born);
  }
  sourceVisible(x: number, z: number, radius: number): boolean {
    return this.services.sources.sourceVisible(x, z, radius);
  }
}
