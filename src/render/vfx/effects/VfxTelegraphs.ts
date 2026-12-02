/** Attack telegraphs, special-state tells, animal cues and their retirement. */
import { presentationOf, viewConfigOf } from '../../../presentation/levelPresentation';
import type { EntitySnapshot } from '../../../sim/world/types';
import { readableTelegraphs } from '../telegraphPriority';
import { megaAlpha } from '../../../data/megaAlpha';
import { Vector3 } from 'three/webgpu';
import { infectedDef, infectedTraits } from '../../../data/infected';
import type { TelegraphKind } from '../../../sim/world/types';
import { groundShape, particleShape } from '../FxPool';
import { telegraphShapes, angle0, TelegraphEvent, SpecialAttack, telegraphKind, tellPosition } from './shared';
import type { VfxState } from './VfxState';
import type { VfxServices } from './VfxServices';
export class VfxTelegraphs {
  constructor(
    private readonly state: VfxState,
    private readonly services: VfxServices,
  ) {}

  telegraphColor(kind: TelegraphKind): number {
    return this.state.colorblind ? (kind === 'bloated' ? 0xffb347 : 0xffffff) : kind === 'bloated' ? 0xff682d : 0xff4824;
  }
  telegraph(event: TelegraphEvent): void {
    if (this.state.tells.has(event.attackId)) return;
    // A source has one current attack. Retire its previous tell synchronously,
    // including paused sim stepping that can run many attacks between render frames.
    if (event.sourceId !== undefined)
      for (const [id, tell] of this.state.tells)
        if (tell.sourceId === event.sourceId) {
          this.state.telegraphs.remove(tell.slot);
          this.state.tells.delete(id);
        }

    const source = event.sourceId !== undefined ? this.state.world.entities.get(event.sourceId) : undefined;
    const kind = telegraphKind(event, source);
    const lane = this.tellLane(event, source),
      { throwing, move, area, target, arenaThrow, directional } = lane;
    const position = tellPosition(event, source, lane);
    if (!position) return;
    const radius = this.tellRadius(event, source, kind, lane);
    const angle = area
      ? Math.atan2(area.dz, area.dx)
      : 'angle' in event
        ? event.angle
        : Math.atan2(source?.infected?.dz ?? 0, source?.infected?.dx ?? 1);
    // The zebra's moving dust is supplemented by a defined directional lane
    // so the herd's pass remains readable against the savanna floor.
    const animalShape = move === 'zebra.stampede' ? 2 : move === 'elephant.charge' ? 12 : undefined;
    // A lion's ordinary windup (special 'pin', no authored move: Scene Lab / free chase) used the shared red
    // charge lane; it gets the same amber landing ring as the authored pounce.
    const lionOrdinary = !move && infectedTraits(source?.archetype)?.special === 'pin';
    const animalRing =
      move === 'lion.pounce' ||
      move === 'lion.flank' ||
      move === 'monkey.grab' ||
      lionOrdinary ||
      (source?.infected?.pursuit && move === 'alpha.pounce');
    const animalColor = this.state.colorblind
      ? undefined
      : move === 'flamingo.dive'
        ? 0xe32f3a
        : move === 'zebra.stampede'
          ? 0xffc35a
          : move === 'elephant.charge'
            ? 0x9c8463
            : move === 'gorilla.roar' || animalRing
              ? 0xffa53a
              : undefined;
    if (animalRing && target && (area || lionOrdinary)) {
      this.animalRingTell(event, kind, lane, target, lionOrdinary, angle, animalColor, source);
      return;
    }
    const { shape, width } = this.tellShape(kind, lane, source, animalShape);
    const ground = this.state.world.systems.districts?.groundHeight(position.x, position.z) ?? 0;
    if (move === 'zebra.stampede' && source) this.stampedeDust(source);
    const tellLift = source?.infected?.arenaBoss ? 0.2 : 0.065;
    const slot = this.state.telegraphs.spawn(
      this.state.time,
      1e9,
      position.x,
      ground + tellLift,
      position.z,
      angle,
      'duration' in event ? event.duration : 0.6,
      0,
      radius * 2,
      shape,
      animalColor ?? this.telegraphColor(kind),
      0,
      arenaThrow || throwing ? 1 : directional ? width / (radius * 2) : kind === 'charge' ? 0.3 : 1,
      true,
    );
    if (slot < 0) return;
    this.state.visible = true;
    this.state.tells.set(event.attackId, {
      slot,
      kind,
      spawned: this.state.time,
      x: position.x,
      z: position.z,
      angle,
      shape,
      radius,
      resolves: this.state.time + ('duration' in event ? event.duration : 0.6),
      ...(animalColor !== undefined ? { color: animalColor } : {}),
      ...(event.sourceId !== undefined ? { sourceId: event.sourceId } : {}),
    });
    // Select once per presented update, even when many attacks arrive in one sim tick.
    this.state.telegraphs.opacity(slot, 0);
  }
  /** Telegraph shape id and lane width for this.state move (fixed 'kind' shapes otherwise). */
  tellShape(
    kind: TelegraphKind,
    { throwing, move, arenaThrow, directional, area }: ReturnType<VfxTelegraphs['tellLane']>,
    source: EntitySnapshot | undefined,
    animalShape: number | undefined,
  ): { shape: number; width: number } {
    const shape =
      animalShape ??
      (arenaThrow || throwing
        ? 1
        : move === 'alpha.shield-bash' || move === 'gorilla.grab-slam'
          ? 9
          : move === 'zebra.kick'
            ? 10
            : move === 'elephant.swipe'
              ? 9
              : move === 'alpha.ground-slam' || move === 'gorilla.pound' || (source?.infected?.pursuit && move === 'alpha.grab-throw')
                ? 1
                : move === 'alpha.roar' || move === 'gorilla.roar' || move === 'lion.roar'
                  ? 8
                  : directional
                    ? 2
                    : telegraphShapes[kind]);
    const width = throwing
      ? 2
      : move === 'elephant.charge'
        ? 3.5
        : move === 'zebra.stampede'
          ? source?.infected?.arenaBoss
            ? (area?.radius ?? 0.75) * 2
            : 1.5
          : (area?.radius ?? 1) * 2;
    return { shape, width };
  }
  /** Thrown, charging and leaping moves: the lane they draw and its length. */
  tellLane(event: TelegraphEvent, source: EntitySnapshot | undefined) {
    const throwing =
      'move' in event &&
      ['alpha.grab-throw', 'alpha.living-missile', 'alpha.barrage', 'gorilla.grab-throw'].includes(event.move ?? '') &&
      event.area &&
      event.target;
    const move = 'move' in event ? event.move : undefined;
    const area = 'area' in event ? event.area : undefined;
    const target = 'target' in event ? event.target : undefined;
    const arenaThrow = !!source?.infected?.arenaBoss && (move === 'gorilla.grab-throw' || move === 'monkey.debris');
    const directional =
      !arenaThrow &&
      ((!!source?.infected?.arenaBoss && (move === 'flamingo.dive' || move === 'monkey.grab')) ||
        move === 'alpha.pounce' ||
        move === 'alpha.charge' ||
        move === 'elephant.charge' ||
        move === 'zebra.stampede' ||
        move === 'lion.pounce' ||
        move === 'lion.flank');
    const destination = source?.infected?.specialAttack?.destination;
    const length = throwing
      ? Math.min(source?.infected?.pursuit ? 35 : 25, Math.hypot(target!.x - area!.x, target!.z - area!.z))
      : directional && area
        ? source?.infected?.pursuit
          ? Math.min(megaAlpha.moves['alpha.charge'].range, megaAlpha.moves['alpha.charge'].speed)
          : destination
            ? Math.hypot(destination.x - area.x, destination.z - area.z)
            : move === 'elephant.charge'
              ? 16
              : move === 'zebra.stampede'
                ? 15
                : move === 'lion.pounce' || move === 'alpha.pounce'
                  ? Math.min(move === 'alpha.pounce' ? 12 : 8, Math.hypot(target!.x - area.x, target!.z - area.z))
                  : 12
        : 0;
    return { throwing, move, area, target, arenaThrow, directional, destination, length };
  }
  tellRadius(
    event: TelegraphEvent,
    source: EntitySnapshot | undefined,
    kind: TelegraphKind,
    { throwing, directional, length, area }: ReturnType<VfxTelegraphs['tellLane']>,
  ): number {
    return throwing
      ? 1.5
      : directional
        ? Math.max(0.1, length / 2)
        : 'radius' in event
          ? event.radius
          : (area?.radius ??
            (kind === 'bloated' || kind === 'splash'
              ? 3
              : source
                ? Math.max(viewConfigOf(this.state.world).effects.closeMeleeVfx ? 1 : 2, infectedDef(source.archetype).range)
                : 2));
  }
  /** Lion pounce/flank, monkey grab and pursuit pounces: an amber landing ring instead of a lane. */
  animalRingTell(
    event: TelegraphEvent,
    kind: TelegraphKind,
    { move, destination, area }: ReturnType<VfxTelegraphs['tellLane']>,
    target: { x: number; z: number },
    lionOrdinary: boolean,
    angle: number,
    animalColor: number | undefined,
    source: EntitySnapshot | undefined,
  ): void {
    const ring = move === 'monkey.grab' ? 0.9 : 1.3,
      at = destination && move !== 'lion.pounce' && !lionOrdinary ? destination : target;
    const ringGround = this.state.world.systems.districts?.groundHeight(at.x, at.z) ?? 0,
      duration = 'duration' in event ? event.duration : 0.6;
    // Visual habitat slabs sit above the physics ground. The ring must
    // clear those slabs as well as the collision surface.
    const tellLift = source?.infected?.arenaBoss ? 0.2 : 0.065;
    const ringSlot = this.state.telegraphs.spawn(
      this.state.time,
      1e9,
      at.x,
      ringGround + tellLift,
      at.z,
      area ? angle0(area) : angle,
      duration,
      0,
      ring * 2,
      8,
      animalColor ?? this.telegraphColor(kind),
      0,
      1,
      true,
    );
    if (ringSlot >= 0) {
      this.state.visible = true;
      this.state.tells.set(event.attackId, {
        slot: ringSlot,
        kind,
        spawned: this.state.time,
        x: at.x,
        z: at.z,
        angle: area ? angle0(area) : angle,
        shape: 8,
        radius: ring,
        resolves: this.state.time + duration,
        ...(animalColor !== undefined ? { color: animalColor } : {}),
        ...(event.sourceId !== undefined ? { sourceId: event.sourceId } : {}),
      });
      this.state.telegraphs.opacity(ringSlot, 0);
    }
  }
  stampedeDust(source: EntitySnapshot): void {
    this.services.gore.burst(
      source.transform.x,
      source.transform.y - 0.5,
      source.transform.z,
      0xb9ab8e,
      this.state.quality === 'low' ? 3 : 6,
      0.5,
      1,
      0,
      particleShape.smoke,
      0.6,
      0.2,
    );
  }
  /** Read fixed-tick warnings/veil on every rendered frame, including paused redraws. */
  updateSpecialState(): void {
    if (this.state.screamBearing) this.updateScreamBearing(this.state.screamBearing);
    let remaining = 0;
    for (const e of this.state.world.systems.infected?.active ?? []) {
      if (e.health.current <= 0 || e.corpse) continue;
      const a = e.infected?.specialAttack;
      // Checkpoint/resume restores windups without replaying their consumed
      // events. Read the locked attack and preserve its remaining sim ticks.
      if (a?.stage === 'telegraph' && !this.state.tells.has(a.attackId)) {
        this.services.receive({
          type: 'telegraph',
          tick: this.state.world.tick,
          sourceId: e.id,
          attackId: a.attackId,
          special: a.move,
          move: a.move,
          duration: Math.max(0, (a.activeTick - this.state.world.tick) / 60),
          startTick: a.startTick,
          activeTick: a.activeTick,
          cooldownExpiry: a.cooldownExpiry,
          target: a.target,
          area: a.area,
        });
      }
      if (a?.move === 'flamingo.dive' && a.hitIds.includes(1))
        remaining = Math.max(remaining, (a.obstructionUntil ?? 0) - this.state.world.tick);
      if (a && this.state.enabled && this.state.animalCues) this.animalCue(e, a);
      if (a) this.thrownBodyTrail(a);
    }
    if ((this.state.thrownBodyTrails?.size ?? 0) > 64)
      for (const id of this.state.thrownBodyTrails!.keys()) {
        if (
          !this.state.world.systems.infected?.active.some(
            e => e.infected?.specialAttack?.attackId === id && e.infected.specialAttack.stage === 'active',
          )
        )
          this.state.thrownBodyTrails!.delete(id);
      }
    if (this.state.animalCues?.size > 64)
      for (const id of this.state.animalCues.keys())
        if (!this.state.world.systems.infected?.active.some(e => e.infected?.specialAttack?.attackId === id))
          this.state.animalCues.delete(id);
    this.retireTells();
    this.prioritizeTelegraphs();
    this.state.obstruction.remainingTicks = Math.max(0, Math.min(48, remaining));
    this.state.obstruction.opacity =
      remaining > 0 && this.state.enabled ? (this.state.flashReduction ? 0.18 : 0.35) * Math.min(1, remaining / 12) : 0;
    if (this.state.featherVeil) this.state.featherVeil.style.opacity = String(this.state.obstruction.opacity);
  }
  /** Off-screen screamer: an edge arrow pointing at the scream while it lasts. */
  updateScreamBearing(bearing: HTMLElement): void {
    const camera = this.state.targets.camera?.();
    if (camera && this.state.time < this.state.screamUntil) {
      const p = new Vector3(this.state.screamAt.x, 1.8, this.state.screamAt.z).project(camera);
      const offscreen = p.z < -1 || p.z > 1 || Math.abs(p.x) > 0.94 || Math.abs(p.y) > 0.9;
      if (offscreen) {
        if (p.z < -1) {
          p.x *= -1;
          p.y *= -1;
        }
        const nx = p.x,
          ny = p.y,
          scale = Math.min(1, 0.84 / Math.max(Math.abs(nx), Math.abs(ny), 0.001));
        bearing.style.display = 'block';
        bearing.style.left = `${((nx * scale + 1) * innerWidth) / 2}px`;
        bearing.style.top = `${((1 - ny * scale) * innerHeight) / 2}px`;
        bearing.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(nx, -ny)}rad)`;
      } else bearing.style.display = 'none';
    } else bearing.style.display = 'none';
  }
  /** A short tracer ribbon behind a thrown living/corpse body (living-missile and grab-throw). */
  thrownBodyTrail(a: SpecialAttack): void {
    const flight = a?.projectile;
    if (
      viewConfigOf(this.state.world).effects.livingMissileTrails &&
      a?.stage === 'active' &&
      (a.move === 'alpha.living-missile' || a.move === 'alpha.grab-throw') &&
      flight &&
      (flight.living || flight.corpse)
    ) {
      const body = this.state.world.entities.get(flight.objectId),
        last = this.state.thrownBodyTrails.get(a.attackId) ?? -Infinity;
      if (this.state.enabled && body && this.state.time - last >= 0.05) {
        // A short camera facing tracer ribbon rides behind the actual body.
        // It uses the existing pooled particle draw and never feeds back to sim.
        const length = 1.6,
          speed = 24;
        this.state.particles.spawn(
          this.state.time - 0.04,
          0.12,
          body.transform.x - flight.dx * length,
          body.transform.y + 0.2,
          body.transform.z - flight.dz * length,
          flight.dx * speed,
          0,
          flight.dz * speed,
          length,
          particleShape.tracer,
          0xa7dfff,
          length,
          0.09,
        );
        this.state.thrownBodyTrails.set(a.attackId, this.state.time);
      }
    }
  }
  // Warning lifetime follows the sim snapshot, including paused step()/redraws.
  // Waiting for advance() left staged deaths ringed until real time resumed.
  retireTells(): void {
    for (const [attackId, tell] of this.state.tells)
      if (tell.sourceId !== undefined) {
        const source = this.state.world.entities.get(tell.sourceId),
          brain = source?.infected;
        const vehicleWarning =
          !!source?.vehicle && !!presentationOf(this.state.world).hud?.vehicleRamWarning?.(this.state.world, source.id);
        const pending =
          vehicleWarning ||
          (brain &&
            brain.attackId === attackId &&
            ((source.health.current > 0 && !source.corpse && (brain.specialAttack?.stage === 'telegraph' || brain.state === 'attack')) ||
              (brain.state === 'dead' && brain.special === 'explode' && this.state.world.tick < brain.until)));
        if (!pending) {
          if (brain?.attackId === attackId && tell.kind === 'bloated' && this.state.world.tick >= brain.until)
            this.services.effect('explosion', source!.transform.x, source!.transform.z, 3);
          else if (source && source.health.current > 0 && brain?.attackId === attackId && brain.special === 'scream')
            this.services.effect('screamer', source.transform.x, source.transform.z, 20);
          this.state.telegraphs.remove(tell.slot);
          this.state.tells.delete(attackId);
        }
      }
  }
  /** Time-based animal telegraph/strike effects, read from the fixed-tick special (dust, stamps, glint, pound). */
  animalCue(e: EntitySnapshot, a: SpecialAttack): void {
    const { state, services } = this;

    const tick = state.world.tick,
      span = Math.max(1, a.activeTick - a.startTick),
      u = (tick - a.startTick) / span;
    const last = state.animalCues.get(a.attackId) ?? -1,
      low = state.quality === 'low';
    const ground = (x: number, z: number) => state.world.systems.districts?.groundHeight(x, z) ?? 0;
    const p = e.transform,
      fx = Math.cos(p.yaw),
      fz = -Math.sin(p.yaw);
    if (e.infected?.pursuit && a.move === 'alpha.roar') {
      if (a.stage === 'telegraph' && u >= 0.72 && last < 0) {
        state.targets.shake(state.flashReduction ? 0.025 : 0.09);
        services.gore.burst(p.x, ground(p.x, p.z) + 0.45, p.z, 0x9d3932, low ? 3 : 7, 0.6, 1.2, 0, particleShape.smoke, 1, 0.3);
        state.animalCues.set(a.attackId, 1);
      }
      return;
    }
    const near = (r: number) => {
      const f = state.world.entities.get(1)?.transform;
      return !!f && Math.hypot(f.x - p.x, f.z - p.z) < r;
    };
    let cue = last;
    if (a.stage === 'telegraph') {
      if (a.move === 'zebra.stampede') {
        // 1 s of dust kicked up by pawing hooves and a low rumble before the herd breaks.
        cue = Math.floor(u * 8);
        if (cue > last) {
          services.gore.burst(
            p.x - fx * 0.6,
            ground(p.x, p.z) + 0.25,
            p.z - fz * 0.6,
            0xb9a47e,
            low ? 3 : 6,
            0.45,
            1.1,
            -0.2,
            particleShape.smoke,
            0.9,
            0.35,
          );
          if (near(22)) state.targets.shake(state.flashReduction ? 0.015 : 0.05);
        }
      } else if (a.move === 'elephant.charge') {
        // Two stamps of the raised foreleg (AnimalMoves stamp peaks), each a ground thump with dust; then the trumpet.
        cue = u >= 0.75 ? 2 : u >= 0.25 ? 1 : 0;
        if (cue > last && cue > 0) {
          const x = p.x + fx * 1.6,
            z = p.z + fz * 1.6,
            g = ground(x, z);
          state.waves.spawn(state.time, 0.5, x, g + 0.04, z, 0, 0, 0, 5, groundShape.pressure, 0xd8c7a6, 1);
          services.gore.burst(x, g + 0.2, z, 0xa89a82, low ? 4 : 9, 0.5, 1.4, -0.3, particleShape.smoke, 1, 0.3);
          if (near(26)) state.targets.shake(state.flashReduction ? 0.03 : 0.12);
        }
      } else if (a.move === 'lion.pounce' || a.move === 'lion.flank') {
        // Eye glint: two hard gold sparks at the eyes, at the start of the crouch and just before the leap.
        cue = u >= 0.55 ? 2 : u >= 0.05 ? 1 : 0;
        if (cue > last && cue > 0)
          for (const side of [-1, 1]) {
            const x = p.x + fx * 0.85 - fz * side * 0.09,
              z = p.z + fz * 0.85 + fx * side * 0.09;
            state.particles.spawn(state.time, 0.35, x, ground(p.x, p.z) + 0.72, z, 0, 0, 0, 0.34, particleShape.flash, 0xffd25a);
          }
      }
    } else {
      cue = this.activeAnimalCue(a, { last, low, p, fx, fz, ground, near, tick });
    }
    if (cue !== last) state.animalCues.set(a.attackId, cue);
  }
  private activeAnimalCue(
    a: SpecialAttack,
    context: {
      last: number;
      low: boolean;
      p: EntitySnapshot['transform'];
      fx: number;
      fz: number;
      ground: (x: number, z: number) => number;
      near: (r: number) => boolean;
      tick: number;
    },
  ): number {
    const { state, services } = this;
    const { last, low, p, fx, fz, ground, near, tick } = context;
    let cue = last;

    const t = tick - a.activeTick;
    if (a.move === 'zebra.stampede' || a.move === 'elephant.charge') {
      const back = a.move === 'elephant.charge' ? 1.8 : 1;
      cue = 100 + Math.floor(t / 5);
      if (cue > last && a.stage === 'active')
        services.gore.burst(
          p.x - fx * back,
          ground(p.x, p.z) + 0.2,
          p.z - fz * back,
          0xb3a27f,
          low ? 2 : 4,
          0.35,
          1,
          -0.2,
          particleShape.smoke,
          0.8,
          0.3,
        );
    } else if (a.move === 'gorilla.pound' || (a.move === 'lion.pounce' && a.hitIds.includes(1))) {
      cue = 200;
      if (cue > last) {
        const reach = a.move === 'gorilla.pound' ? 1 : 0.6,
          x = p.x + fx * reach,
          z = p.z + fz * reach,
          g = ground(x, z);
        state.waves.spawn(state.time, 0.55, x, g + 0.2, z, 0, 0, 0, a.move === 'gorilla.pound' ? 10 : 3, groundShape.pressure, 0xe3d3b5, 1);
        services.gore.burst(x, g + 0.2, z, 0x9d8f7a, low ? 5 : 12, 0.5, 1.6, -0.3, particleShape.smoke, 1, 0.3);
        if (near(20)) state.targets.shake(state.flashReduction ? 0.03 : a.move === 'gorilla.pound' ? 0.16 : 0.06);
      }
    }

    return cue;
  }

  prioritizeTelegraphs(): void {
    if (!this.state.tells.size) return;
    const player = this.state.world.entities.get(1)?.transform;
    if (!player) return;
    const readable = readableTelegraphs([...this.state.tells.values()], player, this.state.time);
    for (const tell of this.state.tells.values())
      this.state.telegraphs.opacity(tell.slot, readable.has(tell.slot) ? 1 : 0.015 / Math.max(1, this.state.tells.size - readable.size));
  }
}
