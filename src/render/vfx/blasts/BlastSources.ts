import { burning } from '../../characters/combat/Burning';
/** Live smoke and fire-source synchronization, source culling and ember emission. */
import { type SmokePlume, viewConfigOf, presentationOf } from '../../../presentation/levelPresentation';
import { type Camera } from 'three/webgpu';
import type { EntitySnapshot } from '../../../sim/world/types';
import { particleShape } from '../FxPool';
import { nightAccents } from '../../NightAccents';
import { Column } from './shared';
import type { BlastState } from './BlastState';
import type { BlastServices } from './BlastServices';
export class BlastSources {
  constructor(
    private readonly state: BlastState,
    private readonly services: BlastServices,
  ) {}

  /** Fires, burning props/cars and smoke-grenade zones drive persistent emitters. */
  syncSources(now: number): void {
    for (const source of this.state.puffSources) source(now);
    const vehicles = new Set<number>();
    const seen = new Set<number>(),
      clouds = new Set<number>(),
      low = this.state.quality === 'low';
    const player = this.state.world.entities.get(1);
    const smoke = viewConfigOf(this.state.world).effects.smokePlumes;
    if (smoke && player && player.transform.x >= smoke.fromX) this.syncSmokePlumes(now, player.transform, smoke.plumes, low, clouds);
    if (player) this.state.playerNode.value.set(player.transform.x, player.transform.y + 0.3, player.transform.z);
    this.syncEntitySources(now, low, vehicles, seen, clouds);
    this.syncFieldFires(now, player, low, seen);
    this.syncVegetationFires(now, low, seen);
    this.syncAccentFires(now, low, seen);
    for (const id of this.state.vehicleColumns.keys()) if (!vehicles.has(id)) this.state.vehicleColumns.delete(id);
    for (const [id, c] of this.state.fireColumns)
      if (!seen.has(id) && !c.moving) {
        c.light?.remove();
        this.state.fireColumns.delete(id);
      }
    this.syncSmokeZones(now, low, clouds);
    for (const id of this.state.cloudColumns.keys()) if (!clouds.has(id)) this.state.cloudColumns.delete(id);
    void now;
  }
  /** Authored skyline smoke: one street column per side of the frame, seeded already burning. */
  syncSmokePlumes(now: number, focus: { x: number; z: number }, plumes: readonly SmokePlume[], low: boolean, clouds: Set<number>): void {
    // Choose authored columns by their actual projected stems: a fixed
    // world offset clipped them at close zoom while the camera followed.
    const camera = this.state.host.camera?.();
    const cameraX = camera ? camera.position.x - focus.x : 1,
      cameraZ = camera ? camera.position.z - focus.z : 1;
    const cameraDistance = Math.hypot(cameraX, cameraZ) || 1;
    const nearby: { i: number; plume: SmokePlume }[] = [];
    for (const side of [-1, 1]) {
      const i = this.pickPlume(side, plumes, focus, camera, cameraX, cameraZ, cameraDistance);
      if (i >= 0) nearby.push({ i, plume: plumes[i] });
    }
    for (const { i, plume } of nearby) {
      const key = -2_000_000 - i;
      clouds.add(key);
      let c = this.state.cloudColumns.get(key);
      if (!c) {
        // Seed an already-burning skyline, rather than waiting ten seconds
        // for smoke to reach the roof. Reuse the existing bounded puff pool.
        c = {
          born: now - 6,
          x: plume.x,
          z: plume.z,
          ground: plume.baseY,
          until: Infinity,
          rate: low ? 3 : 4,
          size: plume.size,
          heat: 2,
          acc: low ? 18 : 24,
          shade: 0.05,
          cloud: 0,
          street: true,
        };
        this.state.cloudColumns.set(key, c);
      }
      c.rate = low ? 3 : 4;
    }
  }
  /** The plume whose stem frames best on `side` of the view (-1 when none qualifies). */
  pickPlume(
    side: number,
    plumes: readonly SmokePlume[],
    focus: { x: number; z: number },
    camera: Camera | undefined,
    cameraX: number,
    cameraZ: number,
    cameraDistance: number,
  ): number {
    // Keep a selected source while its stem remains in its side of the
    // frame. Replacing it at every camera sample repeatedly seeded six
    // seconds of puffs, recycling the bounded pool before columns could rise.
    let retained = -1;
    if (camera)
      for (const [key, column] of this.state.cloudColumns) {
        if (!column.street) continue;
        const i = -2_000_000 - key,
          plume = plumes[i];
        if (!plume || (plume.x - focus.x) ** 2 + (plume.z - focus.z) ** 2 > 400) continue;
        const ground = this.state.world.systems.districts?.groundHeight(plume.x, plume.z) ?? 0;
        this.state.sourcePoint.set(plume.x, ground + plume.baseY + 1, plume.z).project(camera);
        const right = this.state.sourcePoint.x * side;
        if (
          right < 0.12 ||
          right > 0.82 ||
          this.state.sourcePoint.y < -0.75 ||
          this.state.sourcePoint.y > 0.15 ||
          Math.abs(this.state.sourcePoint.z) > 1
        )
          continue;
        this.state.sourcePoint.set(plume.x, ground + plume.baseY + 1.5, plume.z);
        if (this.state.world.systems.combat && !this.state.world.systems.combat.query.visible(camera.position, this.state.sourcePoint))
          continue;
        retained = i;
        break;
      }
    if (retained >= 0) return retained;
    let nearest = -1,
      score = Infinity;
    for (const [i, plume] of plumes.entries()) {
      const dx = plume.x - focus.x,
        dz = plume.z - focus.z;
      if (dx * dx + dz * dz > 196) continue;
      // Foreground stems cross the courier/attacker reveal area and become
      // faint haze. Background sources rise clear of that protected space.
      const foreground = (dx * cameraX + dz * cameraZ) / cameraDistance > -0.75;
      let right = ((dx - dz) / Math.SQRT2) * side,
        vertical = (dx + dz) / Math.SQRT2;
      if (camera) {
        // Frame the rising lower stem. At close zoom a base just below
        // the viewport can still provide a complete readable smoke column.
        this.state.sourcePoint
          .set(plume.x, (this.state.world.systems.districts?.groundHeight(plume.x, plume.z) ?? 0) + plume.baseY + 1, plume.z)
          .project(camera);
        right = this.state.sourcePoint.x * side;
        vertical = this.state.sourcePoint.y;
        if (right < 0.12 || right > 0.82 || vertical < -0.75 || vertical > 0.15 || Math.abs(this.state.sourcePoint.z) > 1) continue;
      } else if (right < 1.2 || right > 2.4) continue;
      // A projected base can sit behind a parked car or frontage. Prefer
      // an unobstructed lower stem, where the rising shape is readable;
      // retain the projected fallback when the camera itself is enclosed.
      this.state.sourcePoint.set(
        plume.x,
        (this.state.world.systems.districts?.groundHeight(plume.x, plume.z) ?? 0) + plume.baseY + 1.5,
        plume.z,
      );
      const obscured =
        camera &&
        this.state.world.systems.combat &&
        !this.state.world.systems.combat.query.visible(camera.position, this.state.sourcePoint);
      // The stem must start in the lower half of the image: puffs rise
      // toward the top, so a high stem leaves only a cropped fragment.
      const distance =
        (right - (camera ? 0.45 : 1.8)) ** 2 + (vertical - (camera ? -0.35 : 0)) ** 2 + (obscured ? 10 : 0) + (foreground ? 2 : 0);
      if (distance < score) {
        score = distance;
        nearest = i;
      }
    }
    return nearest;
  }
  /** Floor-vehicle engine smoke, toxic/tear-gas clouds and burning hazards, props and cars. */
  syncEntitySources(now: number, low: boolean, vehicles: Set<number>, seen: Set<number>, clouds: Set<number>): void {
    let actorFires = low ? 8 : 16;
    for (const e of this.state.world.entities.iterate()) {
      const exhaust = presentationOf(this.state.world).vehicle?.smokeColumn?.(e, low);
      if (exhaust) {
        vehicles.add(e.id);
        let c = this.state.vehicleColumns.get(e.id);
        // Engine smoke uses the column silhouette mask. The blast mask clears
        // the whole player vehicle and erased its nearby exhaust at both zooms.
        if (!c) {
          c = { born: now, x: e.transform.x, z: e.transform.z, until: Infinity, rate: 0, size: 0, heat: 3, acc: 1, shade: 0.3, cloud: 0 };
          this.state.vehicleColumns.set(e.id, c);
        }
        Object.assign(c, exhaust);
      }
      const burningFire = e.hazard?.kind === 'fire' && this.state.world.tick < e.hazard.activeUntil;
      const burningProp = !!e.destructible && !e.destructible.broken && e.destructible.burningUntil > this.state.world.tick;
      const car = e.vehicle && (e.vehicle.damage === 'burning' || e.vehicle.damage === 'exploded');
      if ((e.hazard?.kind === 'toxic' || e.hazard?.kind === 'tear-gas') && this.state.world.tick < e.hazard.activeUntil) {
        const key = -e.id;
        clouds.add(key);
        if (!this.state.cloudColumns.has(key))
          this.state.cloudColumns.set(key, {
            born: now,
            x: e.transform.x,
            z: e.transform.z,
            until: Infinity,
            rate: low ? 6 : 12,
            size: 1.5,
            heat: e.hazard.kind === 'toxic' ? -1 : 0,
            acc: low ? 8 : 18,
            shade: e.hazard.kind === 'toxic' ? 0.35 : 0.65,
            cloud: e.hazard.radius,
          });
      }
      const actor = actorFires > 0 && !e.hidden && burning(e, this.state.world.tick) &&
        this.sourceVisible(e.transform.x, e.transform.z, 3, e.transform.y);
      if (!burningFire && !burningProp && !car && !actor) continue;
      if (actor) {
        actorFires--;
        const from = burning(e, this.state.world.tick);
        if (from && from.caughtFrom && !this.state.fireColumns.has(e.id)) {
          const start = this.state.world.entities.get(from.caughtFrom)?.transform;
          if (start) this.contactFlame(now, start, e.transform);
        }
      }
      seen.add(e.id);
      let c = this.state.fireColumns.get(e.id);
      if (!c) {
        const landmark = (e.hazard?.radius ?? 0) >= 1.6;
        c = {
          born: now,
          x: e.transform.x,
          z: e.transform.z,
          until: Infinity,
          rate: (car || landmark ? 3 : 1.6) * (low ? 0.5 : 1),
          size: actor ? 0.53 : landmark ? 2.4 : car ? 1.8 : 1.1,
          heat: 1,
          acc: this.state.rng.next(),
          shade: car ? 0.07 : 0.12,
          cloud: 0,
        };
        c.light = actor || e.hazard?.fuelPatch
          ? null
          : (this.state.host.light?.(c.x, c.z, '#ff8a3a', car ? 5 : 3, (e.hazard?.radius ?? 1.4) * 4, Infinity, true) ?? null);
        this.state.fireColumns.set(e.id, c);
      }
      if (actor) c.ground = e.transform.y - (e.infected?.legLost || e.infected?.state === 'dead' ? 0.59 : 0.23);
      else if (c.ground === undefined || c.x !== e.transform.x || c.z !== e.transform.z)
        c.ground = this.state.world.systems.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0;
      c.x = e.transform.x;
      c.z = e.transform.z;
      // Persistent fire needs embers even without a preceding blast. Reuse the
      // existing particle pool at 4 Hz (2 Hz on low), under its unchanged cap.
      // High: two buoyant embers per tick spread over the fire, drifting with the wind; low keeps one at 2 Hz.
      if (this.sourceVisible(c.x, c.z, c.size + 4) && (!low || Math.floor(now * 4) % 2 === 0))
        this.embers(now, c, actor ? 0.18 : e.hazard?.radius ?? 0.8, low);
    }
  }
  // Field fronts share the bounded flame, smoke and ember pools. Limit sources
  // to nearby visible cells so a large fire cannot allocate unbounded lights.
  syncFieldFires(now: number, player: EntitySnapshot | undefined, low: boolean, seen: Set<number>): void {
    let fieldSources = 0,
      cropSmokeSources = 0;
    const fieldCells = (this.state.world.systems.hazards?.fieldFire?.cells ?? []).flatMap((cell, index) =>
      cell.state === 'burning' && this.sourceVisible(cell.x, cell.z, 12) ? [{ cell, index }] : [],
    );
    if (player)
      fieldCells.sort(
        (a, b) =>
          Math.hypot(a.cell.x - player.transform.x, a.cell.z - player.transform.z) -
          Math.hypot(b.cell.x - player.transform.x, b.cell.z - player.transform.z),
      );
    for (const { index, cell } of fieldCells) {
      if (fieldSources >= 24) break;
      fieldSources++;
      const key = -3_000_000 - index;
      seen.add(key);
      const lawn = cell.halfX !== undefined,
        smoke = !lawn && cropSmokeSources++ < 4;
      let c = this.state.fireColumns.get(key);
      if (!c) {
        c = {
          born: now,
          x: cell.x,
          z: cell.z,
          ground: this.state.world.systems.districts?.groundHeight(cell.x, cell.z) ?? 0,
          until: Infinity,
          rate: 0,
          size: lawn ? 0.8 : 4,
          lawn,
          crop: !lawn,
          heat: lawn ? 1 : 0.15,
          acc: this.state.rng.next(),
          shade: lawn ? 0.07 : 0.12,
          cloud: 0,
        };
        c.light = lawn ? null : (this.state.host.light?.(c.x, c.z, '#ff8a3a', 4, 12, Infinity, true) ?? null);
        this.state.fireColumns.set(key, c);
      }
      // Keep a few columns alive long enough to rise within the shared puff pool.
      c.rate = lawn ? (low ? 0.5 : 1) : smoke ? (low ? 2 : 4) : 0;
      if (!low || Math.floor(now * 4) % 2 === 0) this.embers(now, c, cell.halfX === undefined ? 3 : 1, low);
    }
  }
  syncVegetationFires(now: number, low: boolean, seen: Set<number>): void {
    for (const [index, object] of (this.state.world.systems.hazards?.vegetationFire?.objects ?? []).entries()) {
      if (object.state !== 'burning' || !this.sourceVisible(object.x, object.z, 12)) continue;
      const key = -4_000_000 - index;
      seen.add(key);
      let c = this.state.fireColumns.get(key);
      if (!c) {
        c = {
          born: now,
          x: object.x,
          z: object.z,
          ground: (this.state.world.systems.districts?.groundHeight(object.x, object.z) ?? 0) + object.flameHeight,
          until: Infinity,
          rate: low ? 1.5 : 3,
          size: 3,
          heat: 1,
          acc: this.state.rng.next(),
          shade: 0.07,
          cloud: 0,
        };
        c.light = this.state.host.light?.(c.x, c.z, '#ff8a3a', 4, 12, Infinity, true) ?? null;
        this.state.fireColumns.set(key, c);
      }
      if (!low || Math.floor(now * 4) % 2 === 0) this.embers(now, c, 2, low);
    }
  }
  // Authored fires share the flame, smoke and ember path with the active visit.
  syncAccentFires(now: number, low: boolean, seen: Set<number>): void {
    const { world } = this.state;
    const accents =
      presentationOf(world).lighting?.fireSources?.(world) ??
      viewConfigOf(world).effects.ambientFires ??
      nightAccents(world.systems.districts).fires;
    for (let i = 0; i < accents.length; i++) {
      const f = accents[i],
        key = -1_000_000 - i;
      seen.add(key);
      let c = this.state.fireColumns.get(key);
      // look-l9b: columns scale with the authored radius (brush 1.1-1.8 m, city 2.4-3.8 m), so the fires read at the game camera.
      // l9-night-look: small verge/deck debris fires (life, < 1 m) trail a thin wisp of small puffs, not one big pale ball.
      if (!c) {
        const landmark = f.radius >= 2,
          debris = !!f.life && !f.car && f.radius < 1;
        c = {
          born: now - (f.preburnS ?? (this.state.burningOnArrival && f.car ? 2 : 0)),
          x: f.x,
          z: f.z,
          ground: this.state.world.systems.districts?.groundHeight(f.x, f.z) ?? 0,
          until: Infinity,
          rate: (f.car || landmark ? 3 : debris ? 1 : 1.8) * (low ? 0.5 : 1),
          size: f.car ? 1.8 : debris ? 0.65 : Math.max(1.2, f.radius * 1.15),
          heat: 1,
          acc: this.state.burningOnArrival ? 1 : this.state.rng.next(),
          shade: f.car ? 0.07 : 0.1,
          cloud: 0,
          ambient: f,
        };
        const strength = (f.car ? 5 : 3 + f.radius) * (f.radiance ?? 1);
        c.light = this.state.host.light?.(c.x, c.z, '#ff8a3a', strength, f.radius * 4, Infinity, true) ?? null;
        this.state.fireColumns.set(key, c);
      }
      // Debris fires (life) skip embers on low: the flame cards and pool carry them, the particle budget stays for combat.
      if (this.sourceVisible(c.x, c.z, c.size + 4) && (!low || (!f.life && Math.floor(now * 4) % 2 === 0)))
        this.embers(now, c, f.radius, low);
    }
  }
  /** Thrown smoke grenades. */
  syncSmokeZones(now: number, low: boolean, clouds: Set<number>): void {
    for (const zone of this.state.world.systems.combat?.effects.zones ?? []) {
      if (zone.kind !== 'smoke' || zone.expires <= this.state.world.tick) continue;
      clouds.add(zone.created);
      if (!this.state.cloudColumns.has(zone.created))
        this.state.cloudColumns.set(zone.created, {
          born: now,
          x: zone.x,
          z: zone.z,
          until: Infinity,
          rate: low ? 6 : 12,
          size: 2.2,
          heat: 0,
          acc: low ? 8 : 18,
          shade: 0.72,
          cloud: zone.radius,
        });
    }
  }
  private contactFlame(now: number, a: EntitySnapshot['transform'], b: EntitySnapshot['transform']) {
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      this.state.host.particles.spawn(now, 0.32, a.x, a.y + t * 0.44, a.z,
        (b.x - a.x) * (3 + t), 2.4 - t, (b.z - a.z) * (3 + t),
        0.09, particleShape.spark, i % 2 ? 0xffc530 : 0xff5712, 8, 0.34);
    }
  }
  /** High: two buoyant embers per tick spread over the fire, drifting with the wind; low keeps one at 2 Hz. */
  embers(now: number, c: Column, radius: number, low: boolean): void {
    for (let k = low ? 1 : 2; k > 0; k--) {
      const spread = Math.max(0.6, radius * 1.2);
      this.state.host.particles.spawn(
        now,
        1.2 + this.state.rng.next() * 0.8,
        c.x + (this.state.rng.next() - 0.5) * spread,
        (c.ground ?? 0) + 0.5 + this.state.rng.next() * 0.4,
        c.z + (this.state.rng.next() - 0.5) * spread,
        this.state.windNode.value.x * 0.5 + (this.state.rng.next() - 0.5) * 0.6,
        1.5 + this.state.rng.next() * 1.2,
        this.state.windNode.value.z * 0.5 + (this.state.rng.next() - 0.5) * 0.6,
        0.035 + this.state.rng.next() * 0.025,
        particleShape.spark,
        this.state.rng.next() < 0.3 ? 0xffe08a : 0xffa040,
        k === 1 ? 0.3 : -0.15,
        0.24,
      );
    }
  }
  /** Conservative render culling; source lifetime, damage and fire light stay authoritative. */
  sourceVisible(x: number, z: number, radius: number, centreY?: number): boolean {
    if (!this.state.host.camera) return true;
    // Tall plumes centre nine metres above ground. A body can be in the
    // middle of the screen while the plume centre is outside the frustum.
    this.state.sourcePoint.set(x, centreY ?? (this.state.world.systems.districts?.groundHeight(x, z) ?? 0) + 9, z);
    // Plane distances avoid allocating bounds for each of the 22 persistent fires.
    for (let i = 0; i < this.state.frustum.planes.length; i++)
      if (this.state.frustum.planes[i].distanceToPoint(this.state.sourcePoint) < -radius) return false;
    return true;
  }
}
