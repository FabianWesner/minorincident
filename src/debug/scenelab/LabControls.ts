import { levelToolValues } from '../../sim/level/levelTools';
/** Scene Lab effects, camera framing and deterministic player input plans. */
import type { Game } from '../../game/Game';
import type { Point } from '../../content/districts/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { emptyInput, type InputFrame } from '../../core/InputFrame';
import { cameraFraming } from '../../data/cameraFraming';
import type { TimeOfDay } from '../../data/timeOfDay';

import { type CameraSpec, type EffectSpec } from './spec';
import { rad, LabActor, toPoint } from './labTypes';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabControls {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  effect(fx: EffectSpec): void {
    const world = this.world;
    if ('metroShutter' in fx) {
      const closed = Math.max(0, Math.min(1, fx.metroShutter)),
        dy = -1.9 * (closed - this.state.metroClosed);
      const districts = this.game.view.labProbes().districts;
      if (districts) for (const pose of levelToolValues('scene-shutter-pose')) pose(districts, closed);
      for (const set of this.state.staticSets ?? [])
        if (set.id.endsWith('/shutter')) {
          for (let i = 1; i < set.tris.length; i += 3) set.tris[i] += dy;
          set.box.min[1] += dy;
          set.box.max[1] += dy;
        }
      this.state.metroClosed = closed;
      this.state.staticClips = null;
    } else if ('hurtFollowers' in fx) {
      let left = fx.hurtFollowers;
      for (const e of world.entities.values())
        if (left > 0 && e.civilian?.survivor?.mode === 'follow' && e.health.current > 0) {
          e.health.current = Math.max(1, Math.round(e.health.max * fx.fraction));
          left--;
        }
    } else if ('moveProp' in fx) {
      const item = world.systems.props?.items.find(p => p.id.endsWith(`/${fx.moveProp}`));
      if (!item) throw new Error(`moveProp: no pushable ${fx.moveProp}`);
      const h = Math.SQRT1_2;
      world.systems.props!.place(item, {
        p: [item.pose.p[0] + fx.by[0], item.pose.p[1] + (fx.tip ? 0.3 : 0), item.pose.p[2] + fx.by[1]],
        q: fx.tip ? [h, 0, 0, h] : [...item.pose.q],
      });
    } else if ('pickup' in fx) world.systems.pickups!.spawn(fx.pickup, toPoint(fx.at));
    else if ('weaponPickup' in fx) {
      const id = world.systems.combat!.pickups.spawn(fx.weaponPickup, toPoint(fx.at), false, {
        surfaceY: fx.surfaceY,
        retain: true,
        interactTicks: 36,
      });
      world.entities.get(id)!.transform.yaw = ((fx.yaw ?? 0) * Math.PI) / 180;
    } else if ('barricadeHit' in fx) {
      const target = world.entities.values().find(e => e.barricade?.slot.id === fx.barricadeHit);
      if (!target) throw new Error(`Unknown barricade: ${fx.barricadeHit}`);
      world.systems.hazards!.hit(target.id, fx.amount, 'bullet');
    } else if ('lightning' in fx) world.systems.weather?.strike({ ...toPoint(fx.lightning), y: 0 }, fx.consequence);
    else if ('blast' in fx) world.systems.explosions!.blast(fx.blast, toPoint(fx.at));
    else if ('wreck' in fx) {
      const id = this.state.vehicles.get(fx.wreck);
      if (id === undefined) throw new Error(`wreck: unknown vehicle ${fx.wreck}`);
      world.systems.vehicles!.damage(id, 1e6);
    } else if ('hazard' in fx) {
      const id = world.systems.hazards!.spawn(fx.hazard, toPoint(fx.at), { radius: fx.radius, duration: fx.duration });
      if (fx.trigger) world.systems.hazards!.hit(id, 1, fx.trigger);
    } else if ('fire' in fx && fx.duration !== undefined) {
      const p = toPoint(fx.fire),
        id = world.systems.hazards!.spawn('fire', p, { radius: fx.radius ?? 2, duration: fx.duration });
      world.entities.get(id)!.transform.y += world.systems.districts?.groundHeight(p.x, p.z) ?? 0;
    } else {
      const kind = 'fire' in fx ? 'fire' : 'smoke',
        p = toPoint('fire' in fx ? fx.fire : fx.smoke);
      world.events.emit({ type: 'vfx.effect', tick: world.tick, kind, position: p, radius: fx.radius ?? 2 } as Parameters<
        typeof world.events.emit
      >[0]);
    }
  }
  setTime(preset: TimeOfDay): void {
    this.game.view.settings({ timeOfDay: preset });
  }
  setCamera(camera: CameraSpec): void {
    this.state.camera = camera;
    this.applyCamera();
    this.game.view.update(1);
  }

  /** Resolve a camera target: actor id, [x, z] or [x, y, z]. */
  target(t: [number, number, number] | Point | string | undefined, y = 0.8, feet = false): [number, number, number] {
    // `feet`: the game camera's focus follows the feet height (View.update), so a courier on a deck or stair stays centred.
    if (typeof t === 'string') {
      const entity = this.state.actors.get(t)?.entity ?? this.state.vehicles.get(t),
        e = entity === undefined ? undefined : this.world.entities.get(entity);
      if (!e) throw new Error(`camera: unknown actor ${t}`);
      return [e.transform.x, feet && this.state.actors.has(t) ? Math.max(0, e.transform.y - 0.72) : y, e.transform.z];
    }
    if (!t) return [this.state.built!.center[0], y, this.state.built!.center[1]];
    return t.length === 3 ? [t[0], t[1], t[2]] : [t[0], y, t[1]];
  }
  applyCamera(): void {
    const c = this.state.camera;
    if (!c) return;
    // The ambient leaf/dust field is sized for the game camera (3-5 px at zoom 1). A macro camera a few metres away
    // blows each mote up to a hand-sized pale triangle in every capture, so hide it there (harness only).
    const macro = (c.mode === 'close' || c.mode === 'orbit') && (c.radius ?? (c.mode === 'close' ? 5 : 10)) < 12;
    this.game.view.scene.traverse(n => {
      if (n.name === 'ambient-gpu-life') n.visible = !macro;
    });
    if (this.state.spec?.cureProgression?.epilogueElapsed !== undefined && c.mode === 'game' && c.target === 'courier') {
      const view = this.game.view.view;
      view.follow();
      view.zoom(Math.log((c.zoom ?? 1) / view.getState().targetZoom), true);
      return;
    }
    // Courier follow scenes use the production rig and player zoom; the shared
    // see-through pass handles facades without changing the camera framing.
    if (c.mode === 'follow' && this.state.actors.get(c.actor)?.entity === 1) {
      const rig = this.game.view.view;
      rig.follow();
      const zoom = c.zoom ?? 1,
        current = rig.getState().targetZoom;
      if (Math.abs(current - zoom) > 1e-6) rig.zoom(Math.log(zoom / current), true);
      return;
    }
    // E32 close camera: Mega fixtures run the real follow rig (boss pull-back, player zoom), not a fixed preset.
    if (this.state.spec?.megaAlpha && c.mode === 'game' && c.target === 'courier') {
      const rig = this.game.view.view;
      if (rig.getState().spot !== null) rig.follow();
      const zoom = c.zoom ?? 1,
        current = rig.getState().targetZoom;
      if (Math.abs(current - zoom) > 1e-6) rig.zoom(Math.log(zoom / current), true);
      return;
    }
    const view = this.game.view.view,
      spherical = (target: [number, number, number], radius: number, polar: number, azimuth: number) => {
        const s = Math.sin(polar) * radius;
        view.preset('scene-lab', {
          target,
          position: [target[0] + s * Math.sin(azimuth), target[1] + Math.cos(polar) * radius, target[2] + s * Math.cos(azimuth)],
        });
      };
    // Match View.resize's portrait framing as well as the desktop game camera.
    const aspect = view.camera.aspect,
      { radiusM, portraitWidthM, fovDeg } = cameraFraming;
    const radius = aspect >= 1 ? radiusM : Math.max(radiusM, portraitWidthM / (2 * Math.tan((fovDeg * Math.PI) / 360) * aspect));
    // Vehicle-focused fixtures mirror View's 15% driving pull-back. Otherwise
    // the APC's bumper clips at the actual closest player zoom (0.5).
    const vehicleTarget =
      c.mode === 'game'
        ? typeof c.target === 'string' && this.state.vehicles.has(c.target)
        : c.mode === 'follow' && this.state.vehicles.has(c.actor);
    const gameRadius = radius * (vehicleTarget ? 1.15 : 1);
    if (c.mode === 'game') spherical(this.target(c.target, 0), gameRadius * (c.zoom ?? 1), view.polar, view.azimuth);
    else if (c.mode === 'follow') spherical(this.target(c.actor, 0, true), gameRadius * (c.zoom ?? 1), view.polar, view.azimuth);
    else if (c.mode === 'close')
      spherical(this.target(c.target), c.radius ?? 5, view.polar, c.azimuth === undefined ? view.azimuth : rad(c.azimuth));
    else if (c.mode === 'orbit')
      spherical(
        this.target(c.target),
        c.radius ?? 10,
        rad(c.polar ?? 54),
        rad((c.azimuth ?? 45) + ((c.spin ?? 0) * this.state.frame) / 60),
      );
    else view.preset('scene-lab', { position: c.position, target: c.target });
  }
  /** Courier plans use movement vectors and independent pointer aim, like desktop WASD + mouse. */
  drivePlayer(): void {
    const courier = [...this.state.actors.values()].find(a => a.kind === 'courier');
    if (!courier) return;
    const world = this.world,
      p = world.entities.get(1)!.transform,
      plan = courier.plan;
    // InputSystem.inject merges into the last frame: name every one-tick field so a click's edges do not persist.
    const frame: InputFrame & Record<string, unknown> = {
      ...emptyInput(),
      drive: undefined,
      brake: undefined,
      walk: undefined,
      moveTarget: undefined,
      attackTarget: undefined,
      attackInPlace: undefined,
      navigation: undefined,
      cancelMove: undefined,
      mouseAttack: undefined,
      pointerTarget: undefined,
    };
    if (plan?.type === 'path') {
      this.followPathPlan(courier, plan, p, frame);
    } else if (plan?.type === 'moveTo') {
      if (Math.hypot(plan.point[0] - p.x, plan.point[1] - p.z) < 0.3) {
        courier.plan = null;
        this.state.playerWalker.reset();
      } else {
        frame.move = this.state.playerWalker.step(world, toPoint(plan.point), 0.3, `scene-${courier.entity}-${plan.point}`) ?? frame.move;
        frame.walk = !plan.run || undefined;
      }
    } else if (plan?.type === 'turn') {
      const delta = Math.atan2(Math.sin(plan.yaw - p.yaw), Math.cos(plan.yaw - p.yaw));
      if (Math.abs(delta) < rad(2)) courier.plan = null;
      else frame.move = { x: Math.cos(plan.yaw) * 0.04, z: -Math.sin(plan.yaw) * 0.04 };
    } else if (plan?.type === 'attack') {
      this.attackPlan(courier, plan, p, frame);
    } else if (plan?.type === 'click') {
      this.clickPlan(courier, plan, p, frame);
    } else if (plan?.type === 'autoAim') {
      if (this.state.frame >= plan.until) courier.plan = null;
      else {
        frame.move = toPoint(plan.move);
        frame.aimSource = 'assist';
        frame[plan.side === 'LEFT' ? 'left' : 'right'] = { down: this.state.frame === plan.at, held: true, up: false };
      } // J/K press edge selects the side, as real keys do
    } else if (plan?.type === 'drive') {
      if (this.state.frame >= plan.until) {
        courier.plan = null;
        frame.brake = true;
      } else frame.drive = { throttle: plan.throttle, steer: plan.steer };
    } else if (plan?.type === 'gun') {
      this.gunPlan(courier, plan, p, frame);
    } else if (plan?.type === 'interact') {
      frame.interact = true;
      courier.plan = null;
    } else if (plan?.type === 'mount') {
      // Mount/dismount is the real interact press next to the bicycle (one tick).
      const bike = plan.bike ? this.state.vehicles.get(plan.bike) : undefined;
      if (bike !== undefined && this.state.frame === plan.at) {
        const b = world.entities.get(bike)!;
        this.services.actors.teleport(world.entities.get(1)!, { x: b.transform.x + 0.9, z: b.transform.z });
      }
      if (this.state.frame === plan.at + 2) {
        frame.interact = true;
        courier.plan = null;
      }
    }
    world.setInput(frame);
    this.game.input.inject(frame);
  }

  /** Click probes: the drawn body part (rendered rig joints of the last frame) projected to the screen, resolved by the
   * game's own click pick; an attack on that actor must start within 6 ticks, or right after the running swing. */
  /** Walks or runs the waypoint path, looping or ending at its last point. */
  followPathPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'path' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    let target = toPoint(plan.points[plan.index]);
    if (Math.hypot(target.x - p.x, target.z - p.z) < 0.35) {
      plan.index++;
      if (plan.index >= plan.points.length) {
        if (plan.loop) plan.index = 0;
        else courier.plan = null;
      }
      if (courier.plan) target = toPoint(plan.points[plan.index]);
    }
    if (courier.plan) {
      const dx = target.x - p.x,
        dz = target.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.move = { x: dx / d, z: dz / d };
      frame.walk = !plan.run || undefined;
    }
  }
  /** Aims at the target actor and holds the side until the plan ends (aim-only plans just strafe). */
  attackPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'attack' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    const target = this.state.actors.get(plan.target);
    if (!target || this.state.frame >= plan.until) {
      courier.plan = null;
      frame.cancelMove = true;
    } else {
      const t = world.entities.get(target.entity)!.transform,
        dx = t.x - p.x,
        dz = t.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.aimPoint = { x: t.x, z: t.z };
      frame.aim = { x: dx / d, z: dz / d };
      frame.aimSource = 'pointer';
      if (plan.move) {
        frame.move = toPoint(plan.move);
        frame.walk = true;
      }
      if (plan.strafe) frame.strafe = true;
      if (!plan.aiming) {
        frame.strafe = true;
        frame[plan.side === 'LEFT' ? 'left' : 'right'] = { down: false, held: true, up: false };
      }
    }
  }
  /** A released LMB on the picked body, as InputSystem resolves a real click (one swing, the feet stay put). */
  clickPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'click' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    // A released LMB on the picked body, as InputSystem resolves a real click (one swing, the feet stay put).
    const t = world.entities.get(plan.entity)?.transform;
    if (t) {
      const dx = t.x - p.x,
        dz = t.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.aim = { x: dx / d, z: dz / d };
      frame.aimPoint = { x: t.x, z: t.z };
      frame.aimSource = 'pointer';
      frame.strafe = true;
    }
    if (this.state.frame === plan.at) {
      frame.mouseAttack = true;
      frame.cancelMove = true;
      frame.left = { down: true, held: false, up: true };
    } else if (this.state.frame > plan.at + 27) courier.plan = null;
  }
  /** Fires the mounted gun at an actor or point until the plan ends. */
  gunPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'gun' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    if (this.state.frame >= plan.until) courier.plan = null;
    else {
      const gun = world.systems.mountedGun,
        target = typeof plan.at === 'string' ? this.state.actors.get(plan.at) : undefined;
      const to = target ? world.entities.get(target.entity)!.transform : plan.at && typeof plan.at !== 'string' ? toPoint(plan.at) : null;
      if (to && gun) {
        const dx = to.x - gun.placement.x,
          dz = to.z - gun.placement.z,
          d = Math.hypot(dx, dz) || 1;
        frame.aim = { x: dx / d, z: dz / d };
        frame.aimSource = 'pointer';
      }
      frame.left = { down: false, held: true, up: false };
    }
  }
  click(id: string, part: 'head' | 'chest' | 'hip' | 'feet'): void {
    const target = this.state.actors.get(id);
    if (!target) throw new Error(`Unknown actor ${id}`);
    const f = this.game.view.crowdFigures().find(f => f.id === target.entity && f.drawn && f.joints),
      world = this.world;
    const runner = world.systems.combat?.runner,
      side = world.entities.get(1)?.weapons?.selectedSide ?? 'LEFT',
      running = runner?.running[side];
    // Queued behind a running swing: valid until it (and the weapon cooldown) is over, plus 100 ms.
    const ready = Math.max(
      world.tick,
      running && world.tick < running.endsAt ? running.endsAt : 0,
      runner?.loadout.current(side).readyAt ?? 0,
    );
    const row = {
      frame: this.state.frame,
      tick: world.tick,
      actor: id,
      part,
      picked: null as string | null,
      until: ready + 6,
      started: null as number | null,
    };
    this.state.clicks.push(row);
    if (!f?.joints) {
      this.state.log.push(`click ${id}: not drawn`);
      return;
    }
    const j = f.joints,
      feet = j.footL.map((v, i) => (v + j.footR[i]) / 2),
      axis = j.head.map((v, i) => v - j.hip[i]),
      length = Math.hypot(...axis) || 1;
    const p =
      part === 'head'
        ? j.head.map((v, i) => v + (axis[i] / length) * 0.1)
        : part === 'chest'
          ? j.hip.map((v, i) => v + axis[i] * 0.6)
          : part === 'hip'
            ? j.hip
            : feet;
    const q = this.game.view.project(p[0], p[1], p[2]),
      rect = this.game.view.renderer.domElement.getBoundingClientRect();
    const picked = this.game.input.picker.pick(
      rect.left + ((q[0] + 1) / 2) * rect.width,
      rect.top + ((1 - q[1]) / 2) * rect.height,
      world.entities.iterate(),
    );
    row.picked = picked ? ([...this.state.actors.values()].find(a => a.entity === picked.id)?.id ?? `#${picked.id}`) : null;
    const courier = [...this.state.actors.values()].find(a => a.kind === 'courier');
    if (picked && courier) courier.plan = { type: 'click', entity: picked.id, at: this.state.frame };
  }
}
