import { levelTool } from '../../sim/level/levelTools';
/** Authored Scene Lab actor creation, emergence, vehicle routes and scripted actor commands. */
import { ticks } from '../../core/maths';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import type { Game } from '../../game/Game';
import type { Point } from '../../content/districts/types';
import type { CivilianActivity, CivilianProp } from '../../sim/npc/types';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { doorExit, emergeResident, layoutHouseDoors, walkResidents } from '../../sim/outbreak/HouseEmergence';
import { standNear } from '../../sim/district/gardening';
import { seatAnchor } from '../../sim/district/seats';
import { allyState } from '../../sim/npc/types';
import { doorwayOf } from '../../data/buildingDoors';
import { alphaLooks } from '../../data/alphaLooks';
import { type Action, type ActorSpec, type PropSpec, type SceneSpec } from './spec';
import { rad, LabActor, toPoint } from './labTypes';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';
import type { SceneLab } from './SceneLab';

export class LabActors {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
    private readonly load: (spec: SceneSpec) => ReturnType<SceneLab['load']>,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  /** L1 mission start, optionally at the fire-bay shutter with the companion trailing. */
  emergenceFor(e: NonNullable<SceneSpec['emerge']>): NonNullable<LabState['emergence']> {
    const doors = layoutHouseDoors(this.state.built!.layout),
      door = doors.find(d => d.house === e.house);
    if (!door)
      throw new Error(`emerge.house ${e.house}: no house door in the scene; houses: ${doors.map(d => d.house).join(', ') || 'none'}`);
    const courier = this.world.entities.get(1)!.transform,
      exit = doorExit(this.world, door, courier);
    if (!exit) throw new Error(`emerge.house ${e.house}: no way out from the door to the courier`);
    const stagger: [number, number] = typeof e.staggerS === 'number' ? [e.staggerS, e.staggerS] : (e.staggerS ?? [1.5, 4]);
    return {
      door: door.door,
      house: door.house,
      x: door.x,
      z: door.z,
      nx: door.nx,
      nz: door.nz,
      floor: door.floor,
      ...exit,
      next: 0,
      ids: [],
      ...(e.speedMs ? { speedMs: e.speedMs } : {}),
      count: e.count ?? 3,
      stagger,
      start: e.frame ?? 30,
      base: e.id ?? 'resident',
      openFrame: null,
    };
  }
  /** One tick of the emergence: residents step out of the door one by one, then chase the courier (L1 `rush`). */
  emergeStep(): void {
    const em = this.state.emergence;
    if (!em) return;
    const world = this.world,
      tick = world.tick,
      courier = world.entities.get(1)!.transform;
    for (const id of walkResidents(world, em, tick)) world.systems.infected!.rush(id, { x: courier.x, z: courier.z }, tick + 600);
    if (this.state.frame < em.start || em.ids.length >= em.count || tick < em.next || !world.systems.infected!.pool.length) return;
    const entity = emergeResident(world, em, tick),
      k = em.ids.length;
    if (em.openFrame === null) em.openFrame = this.state.frame;
    const id = `${em.base}-${k}`;
    this.state.actors.set(id, {
      id,
      kind: 'infected',
      entity,
      spec: { id, kind: 'infected' },
      plan: null,
      track: [],
      lod: {},
      drawn: 0,
      inView: 0,
      missed: 0,
      farClose: 0,
      emerge: true,
    });
    // Deterministic stagger from the scene seed (L1 draws 1.5-4 s from the world seed).
    const u = (((Math.sin((this.state.spec?.seed ?? 1) * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;
    em.next = tick + Math.round((em.stagger[0] + u * (em.stagger[1] - em.stagger[0])) * 60);
  }
  /** Add a static prop. Static instancing and collision are baked at load, so this reloads the scene (frame resets). */
  async place(prop: PropSpec) {
    if (!this.state.spec) throw new Error('load_scene first');
    (this.state.spec.props ??= []).push(prop);
    return this.load(this.state.spec);
  }
  /** Spawn an actor into the running scene (also recorded in the spec, so reset() keeps it). */
  spawnActor(actor: ActorSpec): string[] {
    if (!this.state.spec) throw new Error('load_scene first');
    (this.state.spec.actors ??= []).push(actor);
    const ids = this.spawn(actor, this.state.spec.actors.length - 1);
    this.game.view.update(1);
    return ids;
  }
  spawn(a: ActorSpec, index: number): string[] {
    const world = this.world,
      base = a.id ?? `${a.kind}${index}`,
      count = a.count ?? 1,
      ids: string[] = [];
    for (let k = 0; k < count; k++) {
      const id = count > 1 ? `${base}-${k + 1}` : base;
      const ring = count > 1 ? (k / count) * Math.PI * 2 : 0,
        r = count > 1 ? (a.spread ?? 1.5) : 0;
      const at = { x: (a.at?.[0] ?? 0) + Math.cos(ring) * r, z: (a.at?.[1] ?? 0) + Math.sin(ring) * r };
      const yaw = rad(a.yaw ?? 0);
      let entity: number;
      if (a.kind === 'courier') {
        entity = this.spawnCourier(a, at, yaw);
      } else if (a.kind === 'pedestrian') {
        const o = world.systems.npcs!.civilians.outbreak!;
        entity = o.spawnPedestrian(at, {
          model: a.look?.model,
          tint: a.look?.tint,
          accessories: a.look?.accessories,
          handProp: a.look?.handProp ?? null,
          tier: a.look?.tier,
          role: a.look?.role,
          yaw,
          schedule: [this.stand(at, yaw)],
        });
      } else if (a.kind === 'animal') {
        if (!a.species && !a.pet) throw new Error('Animal fixture requires a zoo species or pet');
        entity = world.systems.npcs!.civilians.spawn(a.species ?? 'dog', at, {
          ...(a.pet ? { pet: a.pet } : { enclosureAnimal: a.species }),
          waypoints: [at],
        });
        world.entities.get(entity)!.transform.yaw = yaw;
      } else if (a.kind === 'infected') {
        entity = this.spawnInfected(a, at, yaw);
      } else {
        entity = world.systems.npcs!.companion.spawn();
        const dog = world.entities.get(entity)!;
        if (a.at) this.teleport(dog, at);
        dog.transform.yaw = yaw;
      }
      if (a.floorY !== undefined) {
        const e = world.entities.get(entity)!;
        if (!world.solids.relocate(e, { x: at.x, z: at.z, y: a.floorY + (e.companion ? 0.3 : 0.7), yaw }, 'scene.deck'))
          throw new Error(`Cannot stage raised actor ${id}`);
        if (entity === 1) {
          world.physics.playerBody!.setTranslation(e.transform, true);
          world.physics.playerBody!.setNextKinematicTranslation(e.transform);
          Object.assign(world.previousPlayer!, e.transform);
        }
        if (e.civilian) e.civilian.floorY = a.floorY;
      }
      if (a.supportFeet && world.entities.get(entity)?.civilian) world.entities.get(entity)!.civilian!.supportFeet = true;
      const actor: LabActor = {
        id,
        kind: a.kind,
        entity,
        spec: a,
        plan: null,
        track: [],
        lod: {},
        drawn: 0,
        inView: 0,
        missed: 0,
        farClose: 0,
      };
      this.state.actors.set(id, actor);
      ids.push(id);
      if (a.state) this.command(id, a.state);
    }
    return ids;
  }
  /** Places the courier with the fixture's look, loadout and god mode; she is always entity 1. */
  spawnCourier(a: ActorSpec, at: { x: number; z: number }, yaw: number): number {
    const world = this.world;
    const player = world.entities.get(1)!;
    if (a.at) this.teleport(player, at);
    player.transform.yaw = yaw;
    Object.assign(world.previousPlayer!, player.transform);
    // Game handovers preserve cosmetics; independent lab fixtures must not inherit the preceding scene's campaign gear.
    const variant =
      a.look?.model === 'male' || a.look?.model === 'female'
        ? a.look.model
        : this.game.params.get('survivor') === 'male'
          ? 'male'
          : 'female';
    const tier = a.look?.gearTier ?? 0;
    if (![0, 1, 2, 3, 4].includes(tier)) throw new Error('Courier gear tier must be 0–4');
    world.systems.player!.select(variant, tier as import('../../data/survivor').GearTier);
    // L1 parity: the courier starts empty-handed (Game.loadLevel clears the L1 loadout); `loadout` arms her.
    if (a.loadout) world.systems.combat!.setLoadout([a.loadout[0]].flat(), [a.loadout[1]].flat());
    else world.systems.combat!.clearLoadout();
    world.debug.god = a.god ?? true;
    return 1;
  }
  /** An infected fixture with its archetype, Alpha type and an exact named look when one is given. */
  spawnInfected(a: ActorSpec, at: { x: number; z: number }, yaw: number): number {
    const world = this.world;
    const entity = world.systems.infected!.spawn(a.archetype ?? 'infected.runner', at, {
      yaw,
      state: 'idle',
      ...(a.alphaType ? { alphaType: a.alphaType } : {}),
      ...(a.look?.model ? { variant: a.look.model } : {}),
      ...(a.look?.tier ? { tier: a.look.tier } : {}),
    });
    // A named turned-person fixture owns its appearance. Outbreak dressing
    // otherwise replaces the requested variant with a random resident body.
    if (a.look?.model?.startsWith('npc.'))
      world.entities.get(entity)!.appearance = {
        entityId: entity,
        asset: a.look.model,
        tint: a.look.tint ?? '#ffffff',
        accessories: a.look.accessories ?? [],
        handProp: a.look.handProp ?? null,
        tier: a.look.tier ?? 'average',
        bornInfected: true,
      };
    // A named Mega look is drawn exactly (the shipped Mega variant otherwise takes a look by entity id, CrowdView.alphaKey).
    if (a.look?.model && alphaLooks['inf.mega-alpha'].includes(a.look.model)) world.entities.get(entity)!.infected!.model = a.look.model;
    // L3 layout fixtures have no mission controller to apply the corridor's contact damage.
    return entity;
  }
  teleport(e: EntitySnapshot, p: { x: number; z: number }): void {
    this.world.solids.relocate(
      e,
      { ...p, y: (this.world.systems.districts?.groundHeight(p.x, p.z) ?? 0) + (e.companion ? 0.305 : 0.705) },
      'scene.teleport',
    );
    if (e.id === 1) {
      this.world.physics.playerBody!.setTranslation(e.transform, true);
      this.world.physics.playerBody!.setNextKinematicTranslation(e.transform);
      this.world.systems.player!.setCheckpoint(e.transform);
    }
  }
  stand(at: { x: number; z: number }, yaw: number): CivilianActivity {
    return {
      activity: 'stand',
      anchor: 'lab/stand',
      target: { ...at },
      ticks: 1e9,
      facing: { x: at.x + Math.cos(yaw) * 3, z: at.z - Math.sin(yaw) * 3 },
    };
  }
  addVehicle(id: string, asset: string, at: Point, yawDeg: number, path?: Point[], panic?: boolean): number {
    const world = this.world,
      yaw = rad(yawDeg);
    let entity: number;
    if (asset === 'vehicle.bicycle') entity = world.systems.vehicles!.bicycle.spawn(toPoint(at), -yaw);
    else if (asset.startsWith('veh.')) entity = spawnSetPiece(world, asset, { ...toPoint(at), yaw }).id;
    else if (asset === 'traffic') entity = world.systems.npcs!.traffic.spawn([toPoint(at), ...(path ?? []).map(toPoint)], panic);
    else {
      entity = world.systems.vehicles!.spawn(asset, toPoint(at), yaw);
      if (path?.length) this.drive(entity, path.map(toPoint));
    }
    this.state.vehicles.set(id, entity);
    return entity;
  }
  /** Pure-pursuit autopilot on the real vehicle physics (Vehicles.autopilot); brakes at the last point. */
  drive(entity: number, route: { x: number; z: number }[]): void {
    let index = 0;
    this.world.systems.vehicles!.autopilot.set(entity, (intent, e) => {
      while (index < route.length - 1 && Math.hypot(route[index].x - e.transform.x, route[index].z - e.transform.z) < 3) index++;
      const target = route[index],
        dx = target.x - e.transform.x,
        dz = target.z - e.transform.z,
        distance = Math.hypot(dx, dz);
      const last = index === route.length - 1,
        delta = Math.atan2(Math.sin(-Math.atan2(dz, dx) - e.transform.yaw), Math.cos(-Math.atan2(dz, dx) - e.transform.yaw));
      intent.steer = Math.max(-1, Math.min(1, delta * 2));
      intent.throttle = last && distance < 6 ? 0 : 0.7;
      intent.brake = last && distance < 6;
    });
  }

  /** Give an actor an action now (see `Action` in spec.ts). */
  command(id: string, action: Action): void {
    const actor = this.state.actors.get(id);
    if (!actor) throw new Error(`Unknown actor ${id}; known: ${[...this.state.actors.keys()].join(', ')}`);
    const world = this.world,
      e = world.entities.get(actor.entity);
    if (!e) throw new Error(`Actor ${id} no longer exists`);
    const a: Exclude<Action, string> =
      typeof action === 'string'
        ? action === 'idle'
          ? { idle: true }
          : action === 'chase'
            ? { chase: 'courier' }
            : action === 'flee'
              ? { flee: [e.transform.x - 1, e.transform.z] }
              : action === 'infect'
                ? { infect: {} }
                : { idle: true }
        : action;
    actor.plan = null;
    if ('boardCar' in a || 'exitCar' in a) {
      const id = this.state.vehicles.get('boardCar' in a ? a.boardCar : a.exitCar);
      if (
        id === undefined ||
        !('boardCar' in a ? world.systems.vehicles!.boardPassenger(id, e.id) : world.systems.vehicles!.disembarkPassenger(id, e.id))
      )
        throw new Error(`Transport doorway unavailable: ${actor.kind} ${'boardCar' in a ? 'board' : 'exit'} at frame ${this.state.frame}`);
      return;
    }
    if ('corpse' in a && e.infected) return this.corpseInfected(e, a);
    // r2-corpse: a killed civilian (Damage.ts: finished + health 0) settles into the permanent-corpse layer after 120 ticks.
    if ('corpse' in a && e.civilian) {
      e.health.current = 0;
      e.civilian.state = 'finished';
      e.civilian.entered = world.tick - 120;
      e.civilian.story = null;
      return;
    }
    if (actor.kind === 'courier') return this.commandCourier(actor, a);
    if (actor.kind === 'animal') return this.commandAnimal(e, a);
    if (actor.kind === 'pedestrian') return this.commandPedestrian(id, actor, e, a);
    if (actor.kind === 'infected') return this.commandInfected(e, a);
    // Corgi: it always follows the courier (Companion); turn/teleport are the only overrides.
    if ('turn' in a) e.transform.yaw = rad(a.turn);
    else if ('moveTo' in a) this.teleport(e, toPoint(a.moveTo));
  }
  /** Kills an infected fixture into a corpse of the given age, or burns it to ash. */
  corpseInfected(e: EntitySnapshot, a: Extract<Exclude<Action, string>, { corpse: unknown }>): void {
    const world = this.world;
    if (a.ash) {
      world.systems.combat!.damage.apply({
        attackId: 0,
        actionId: 'weapon.flamethrower',
        sourceId: 1,
        targetId: e.id,
        origin: world.entities.get(1)!.transform,
        direction: { x: 1, z: 0 },
        base: e.health.current * 100,
        multiplier: 1,
        type: 'bullet',
        permanent: true,
        knockback: 0,
        stagger: 0,
      });
      return;
    }
    e.health.current = 0;
    e.infected!.state = 'dead';
    e.infected!.deadAt = world.tick - (a.ageTicks ?? 120);
    e.infected!.recoverAt = -1;
    return;
  }
  /** Courier plans: walk/run/moveTo/turn, aiming and attacks, bike, driving, guns and hits. */
  commandCourier(actor: LabActor, a: Exclude<Action, string>): void {
    const world = this.world;
    if ('god' in a) world.debug.god = a.god;
    else if ('walk' in a || 'run' in a)
      actor.plan = { type: 'path', points: 'walk' in a ? a.walk : a.run, index: 0, run: 'run' in a, loop: !!a.loop };
    else if ('moveTo' in a) actor.plan = { type: 'moveTo', point: a.moveTo, run: a.pace !== 'walk' };
    else if ('turn' in a) actor.plan = { type: 'turn', yaw: rad(a.turn) };
    else if ('autoAim' in a) {
      actor.plan = {
        type: 'autoAim',
        move: a.autoAim.move,
        at: this.state.frame,
        until: this.state.frame + ticks(a.autoAim.seconds ?? 1),
        side: a.autoAim.side ?? 'RIGHT',
      };
      const [mx, mz] = a.autoAim.move,
        length = Math.hypot(mx, mz),
        yaw = world.entities.get(actor.entity)!.transform.yaw;
      this.state.aim.intent = length ? { x: mx / length, z: mz / length } : { x: Math.cos(yaw), z: -Math.sin(yaw) };
    } else if ('aim' in a)
      actor.plan = {
        type: 'attack',
        target: a.aim,
        until: this.state.frame + ticks(a.seconds ?? 2),
        side: world.systems.combat!.runner.loadout.state.selectedSide,
        move: a.move ?? [0, 0],
        aiming: true,
        strafe: a.strafe,
      };
    else if ('attack' in a)
      actor.plan = {
        type: 'attack',
        target: a.attack,
        until: this.state.frame + ticks(a.seconds ?? 2),
        side: a.side ?? 'LEFT',
        move: a.move,
      };
    else if ('select' in a) {
      const l = world.systems.combat!.runner.loadout.state;
      l.selectedSide = a.select;
      if (a.index !== undefined) l[a.select].index = a.index;
    } else if ('click' in a) this.services.controls.click(a.click, a.part ?? 'chest');
    else if ('mountBike' in a) actor.plan = { type: 'mount', bike: a.mountBike, at: this.state.frame };
    else if ('dismount' in a) actor.plan = { type: 'mount', bike: '', at: this.state.frame };
    else if ('drive' in a) {
      this.game.input.scheme = 'keyboard';
      actor.plan = {
        type: 'drive',
        throttle: a.drive.throttle,
        steer: a.drive.steer ?? 0,
        until: this.state.frame + ticks(a.drive.seconds ?? 1),
      };
    } else if ('interact' in a) actor.plan = { type: 'interact' };
    else if ('mountGun' in a || 'dismountGun' in a) actor.plan = { type: 'interact' };
    else if ('fireGun' in a)
      actor.plan = { type: 'gun', at: a.fireGun.at ?? null, until: this.state.frame + ticks(a.fireGun.seconds ?? 2) };
    else if ('hit' in a) world.systems.player!.damage(a.hit.amount ?? 5, world.tick);
    return;
  }
  /** Animal fixtures: infection, or a pet walking/running its loop or fleeing. */
  commandAnimal(e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    if ('infect' in a)
      world.systems.npcs!.civilians.outbreak!.infect(e, a.infect.by ? (this.state.actors.get(a.infect.by)?.entity ?? 0) : 0);
    // Pets on the shipped pet routine: walk (1.5 m/s) or run (jog routine, 2.5 m/s, trot) a waypoint loop, or flee (4.8 m/s).
    else if (e.civilian?.pet && ('walk' in a || 'run' in a)) {
      const c = e.civilian;
      c.owner = null;
      c.state = 'calm';
      c.pauseUntil = 0;
      c.routine = 'run' in a ? 'jog' : 'pet';
      c.waypoints = ('walk' in a ? a.walk : a.run).map(toPoint);
      c.waypoint = 0;
    } else if (e.civilian?.pet && 'flee' in a) {
      const c = e.civilian;
      c.threat.x = a.flee[0];
      c.threat.z = a.flee[1];
      c.state = 'flee';
      c.entered = world.tick;
    }
    return;
  }
  /** Pedestrian schedules, routines, flight, infection, ally roles, survivors and hand-overs. */
  commandPedestrian(id: string, actor: LabActor, e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    const c = e.civilian!,
      reset = (schedule: CivilianActivity[]) => {
        c.schedule = schedule;
        c.scheduleStep = 0;
        c.activityUntil = 0;
        c.activityStarted = 0;
        c.pauseUntil = 0;
        c.path.length = 0;
        c.goal = -1;
        c.state = 'calm';
      };
    if ('idle' in a) reset([this.stand(e.transform, e.transform.yaw)]);
    else if ('turn' in a) reset([this.stand(e.transform, rad(a.turn))]);
    else if ('walk' in a || 'run' in a) {
      const points = ('walk' in a ? a.walk : a.run).map(toPoint);
      if (c.panic) c.panic.walkSpeed = 'run' in a ? 3.2 : c.panic.walkSpeed;
      reset(points.map(p => ({ activity: 'walk', anchor: 'lab/walk', target: p, ticks: 1 })));
      if (!a.loop) c.schedule!.push(this.stand(points[points.length - 1], e.transform.yaw));
    } else if ('moveTo' in a) {
      const p = toPoint(a.moveTo);
      reset([{ activity: 'walk', anchor: 'lab/walk', target: p, ticks: 1 }, this.stand(p, e.transform.yaw)]);
    } else if ('routine' in a) {
      reset([this.stand(e.transform, e.transform.yaw)]);
      c.story = {
        clip:
          a.routine === 'sit'
            ? 'npc-sit'
            : a.routine === 'rest'
              ? 'death-side'
              : a.routine === 'talk'
                ? 'npc-gesture'
                : a.routine === 'share'
                  ? 'npc-give'
                  : 'npc-cower',
        start: world.tick,
      };
    } else if ('sit' in a) reset(this.sitSchedule(a.sit, a.seconds));
    else if ('water' in a) reset(this.waterSchedule(a.water, a.seconds));
    else if ('flee' in a) {
      c.threat.x = a.flee[0];
      c.threat.z = a.flee[1];
      c.state = 'flee';
      c.entered = world.tick;
    } else if ('infect' in a) {
      const by = a.infect.by ? (this.state.actors.get(a.infect.by)?.entity ?? 0) : 0;
      if (a.infect.instant) world.systems.npcs!.civilians.outbreak!.turnNow(e);
      else world.systems.npcs!.civilians.outbreak!.infect(e, by);
    } else if ('hit' in a) this.hit(e, a.hit);
    else if ('ally' in a) this.commandAlly(e, c, a.ally);
    else if ('survivor' in a) {
      c.survivor = {
        key: id,
        mode: 'follow',
        slot: a.survivor.slot ?? 0,
        leader: 0,
        cover: false,
        waitAt: world.tick + 600,
        foundAt: world.tick,
      };
      c.state = 'calm';
      c.schedule = [this.stand(e.transform, e.transform.yaw)];
      c.scheduleStep = 0;
      c.pauseUntil = 0;
    } else if ('handover' in a) this.startHandover(actor, e, a.handover);
    return;
  }
  /** Allied fighter setups: the L1/L2 firefighter, the L4 soldier/civilian v3 and the L3 officer/soldier v2. */
  commandAlly(
    e: EntitySnapshot,
    c: NonNullable<EntitySnapshot['civilian']>,
    ally: Extract<Exclude<Action, string>, { ally: unknown }>['ally'],
  ): void {
    if (ally.role === 'firefighter') {
      // The L1/L2 allied firefighter (axe swing, l2.allies.firefighter numbers), engaged where he stands.
      c.ally = { ...allyState('firefighter', { x: e.transform.x, z: e.transform.z }), engaged: true };
      e.health = { current: levelTool('rescue-data').allies.firefighter.hp, max: levelTool('rescue-data').allies.firefighter.hp };
    } else if (ally.weapon || ally.role === 'civilian') {
      // The L4 allied fighter v3 setup (LevelFourWar.spawnSoldiers / engageAll): soldier rifle, HMG crew, armed civilians.
      const w = ally.weapon ?? 'rifle',
        role = ally.role ?? 'soldier',
        post = { x: e.transform.x, z: e.transform.z };
      const gun =
        w === 'hmg'
          ? levelTool('convoy-data').soldiers.hmg
          : w === 'rifle'
            ? levelTool('convoy-data').soldiers.rifle
            : w === 'pistol'
              ? levelTool('convoy-data').civilians.pistol
              : w === 'hunting-rifle'
                ? levelTool('convoy-data').civilians.rifle
                : null;
      c.ally = {
        ...allyState(role, gun ? post : null, !!gun),
        engaged: true,
        runSpeed: 3.4,
        ...(gun
          ? {
              gun: { ...gun },
              weapon: (w === 'rifle' || w === 'hmg' || w === 'pistol' || w === 'hunting-rifle' ? w : 'rifle') as 'rifle',
              range: gun.rangeM,
            }
          : { melee: { ...levelTool('convoy-data').civilians.melee }, range: 8 }),
      };
      e.health = {
        current: role === 'soldier' ? levelTool('convoy-data').soldiers.hp : levelTool('convoy-data').civilians.hp,
        max: role === 'soldier' ? levelTool('convoy-data').soldiers.hp : levelTool('convoy-data').civilians.hp,
      };
      if (e.appearance) e.appearance.handProp = w === 'hmg' ? 'rifle' : w;
    } else {
      // The L3 allied fighter v2 setup (LevelThreeCollapse.officer/fallback): a gun, engaged, a post or a squad slot.
      const role = ally.role ?? 'officer',
        leader = ally.follow ? this.state.actors.get(ally.follow)?.entity : undefined,
        f = levelTool('collapse-data').officers.squad,
        slot = ally.slot ?? 0;
      c.ally = {
        ...allyState(role, leader ? null : { x: e.transform.x, z: e.transform.z }, !leader),
        gun: {
          ...(role === 'soldier' ? levelTool('collapse-data').soldiers.gun : leader ? f.gun : levelTool('collapse-data').officers.gun),
        },
        engaged: true,
        runSpeed: f.moveMs,
      };
      if (leader)
        c.ally.follow = {
          targetId: leader,
          slot,
          minM: f.minFollowM,
          maxM: f.maxFollowM,
          engageM: f.engageM,
          leashM: f.leashM,
          moveMs: f.moveMs - slot * f.slowerMs,
        };
      e.health = {
        current: role === 'soldier' ? levelTool('collapse-data').soldiers.hp : levelTool('collapse-data').officers.hp,
        max: role === 'soldier' ? levelTool('collapse-data').soldiers.hp : levelTool('collapse-data').officers.hp,
      };
    }
  }
  /** Infected fixtures: specials, idle/chase/grab/attack, turns, hits, a real wander walk or a noise lure. */
  commandInfected(e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    const b = e.infected!;
    if ('special' in a) {
      const t = world.entities.get(this.state.actors.get(a.target)?.entity ?? 0);
      if (!t) throw new Error(`Unknown special target ${a.target}`);
      const dx = t.transform.x - e.transform.x,
        dz = t.transform.z - e.transform.z,
        d = Math.hypot(dx, dz) || 1;
      world.systems.infected!.startSpecial(
        e.id,
        a.special,
        { id: t.id, x: t.transform.x, z: t.transform.z },
        { x: e.transform.x, z: e.transform.z, radius: a.special === 'alpha.roar' ? 18 : 1, dx: dx / d, dz: dz / d },
      );
    } else if ('idle' in a) {
      b.state = 'idle';
      delete e.noiseTarget;
    } else if ('chase' in a) {
      b.state = 'chase';
      const target = this.state.actors.get(a.chase);
      if (target && target.entity !== 1) e.noiseTarget = { id: target.entity, until: world.tick + 1e6 };
    } else if ('grab' in a) {
      const target = this.world.entities.get(this.state.actors.get(a.grab)?.entity ?? 0);
      if (target?.civilian) world.systems.npcs!.civilians.outbreak!.grab(target, e);
    } else if ('attack' in a) {
      b.state = 'chase';
    } else if ('turn' in a) e.transform.yaw = rad(a.turn);
    else if ('hit' in a) this.hit(e, a.hit);
    else if ('walk' in a) {
      // Use the production half-speed wander state for a real walking probe.
      // A noise event may legitimately be ignored by an animal and cannot
      // establish that the requested walk happened.
      const p = toPoint(a.walk.at(-1)!),
        dx = p.x - e.transform.x,
        dz = p.z - e.transform.z,
        distance = Math.hypot(dx, dz);
      b.state = 'wander';
      b.dx = dx / (distance || 1);
      b.dz = dz / (distance || 1);
      b.until = world.tick + Math.ceil((distance / Math.max(0.01, b.speed / 2)) * 60);
      b.heardTargetId = 0;
      delete b.investigate;
      delete e.noiseTarget;
    } else if ('moveTo' in a || 'run' in a) {
      const p = toPoint('moveTo' in a ? a.moveTo : a.run.slice(-1)[0]);
      b.state = 'attracted' as typeof b.state;
      e.noiseTarget = undefined;
      world.systems.infected!.noise(p, 30, true);
    }
    return;
  }
  /** L1 hand-over: the same door route as L1Story.pickup / LevelOneOutbreak.handover, driven by the frame counter. */
  startHandover(
    actor: LabActor,
    e: EntitySnapshot,
    h: { building: string; meet: Point | string; pauseS?: number; standoff?: number; legacy?: boolean },
  ): void {
    const placements = this.state.built!.placements,
      p = placements.find(q => q.id === h.building) ?? placements.find(q => q.assetId === h.building);
    const way = p && doorwayOf(p);
    if (!way) throw new Error(`handover: no doored building ${h.building} (src/data/buildingDoors.ts)`);
    let meet: { x: number; z: number };
    if (typeof h.meet === 'string') {
      const t = this.world.entities.get(this.state.actors.get(h.meet)?.entity ?? -1);
      if (!t) throw new Error(`handover: unknown actor ${h.meet}`);
      const dx = way.door.x - t.transform.x,
        dz = way.door.z - t.transform.z,
        d = Math.hypot(dx, dz) || 1;
      meet = { x: t.transform.x + (dx / d) * (h.standoff ?? 1.05), z: t.transform.z + (dz / d) * (h.standoff ?? 1.05) };
    } else meet = toPoint(h.meet);
    let route = levelTool('door-route')(this.world.systems.infected!.nav, way, meet);
    if (h.legacy && typeof h.meet === 'string') {
      // Pre-fix geometry (A/B evidence; run with `--query doors=0`): the depot clerk from "behind the counter" on the
      // courier's line (L1Story before 2026-10-08), the technician spawn -> lab-exit-front -> meeting point in straight lines.
      const t = this.world.entities.get(this.state.actors.get(h.meet)!.entity)!.transform,
        counter = { x: way.door.x + way.out.x * 2, z: way.door.z + way.out.z * 2 };
      if (p.assetId === 'bld.courier-depot') {
        const dx = counter.x - t.x,
          dz = counter.z - t.z,
          d = Math.hypot(dx, dz) || 1,
          k = Math.max(2.6, d + 1.4),
          behind = { x: t.x + (dx / d) * k, z: t.z + (dz / d) * k };
        const mx = t.x - behind.x,
          mz = t.z - behind.z,
          md = Math.hypot(mx, mz) || 1;
        route = [behind, { x: t.x - (mx / md) * 1.05, z: t.z - (mz / md) * 1.05 }];
      } else {
        const exit = { x: way.centre.x + way.out.x * 2.2, z: way.centre.z + way.out.z * 2.2 },
          dx = t.x - exit.x,
          dz = t.z - exit.z,
          d = Math.hypot(dx, dz) || 1;
        route = [
          { x: way.centre.x - way.out.x * 1.6, z: way.centre.z - way.out.z * 1.6 },
          exit,
          { x: t.x - (dx / d) * (h.standoff ?? 1.4), z: t.z - (dz / d) * (h.standoff ?? 1.4) },
        ];
      }
    }
    const c = e.civilian!;
    c.ambient = false;
    c.pauseUntil = Number.MAX_SAFE_INTEGER;
    c.routine = 'staff';
    c.state = 'calm';
    c.schedule = [this.stand(route[0], e.transform.yaw)];
    c.scheduleStep = 0;
    c.path.length = 0;
    c.goal = -1;
    this.teleport(e, route[0]);
    this.state.handovers.set(actor.id, {
      route,
      length: levelTool('door-route-length')(route),
      start: this.world.tick + 1,
      pause: ticks(h.pauseS ?? 2.2),
      ...(typeof h.meet === 'string' ? { face: this.state.actors.get(h.meet)!.entity } : {}),
    });
    this.state.log.push(`handover ${actor.id}: ${route.map(q => `${q.x.toFixed(2)},${q.z.toFixed(2)}`).join(' > ')}`);
  }
  driveHandovers(): void {
    for (const [id, h] of this.state.handovers) {
      const actor = this.state.actors.get(id),
        e = actor && this.world.entities.get(actor.entity);
      if (!e?.civilian) {
        this.state.handovers.delete(id);
        continue;
      }
      const walk = Math.max(1, Math.round((h.length / 1.6) * 60)),
        t = this.world.tick - h.start,
        c = e.civilian;
      const present = (clip: string, prop?: CivilianProp) => {
        if (c.story?.clip !== clip || c.story.prop !== prop) c.story = { clip, start: this.world.tick, ...(prop ? { prop } : {}) };
      };
      const put = (m: number, forward: boolean) => {
        const q = levelTool('door-route-at')(h.route, m);
        e.transform.x = q.x;
        e.transform.z = q.z;
        this.world.spatial.set(e.id, q.x, q.z);
        if (Math.hypot(q.dx, q.dz) > 1e-6) e.transform.yaw = -Math.atan2(forward ? q.dz : -q.dz, forward ? q.dx : -q.dx);
      };
      if (t < walk) {
        put((t / walk) * h.length, true);
        present('npc-carry', 'parcel');
      } else if (t < walk + h.pause) {
        put(h.length, true);
        const f = h.face !== undefined ? this.world.entities.get(h.face) : undefined;
        if (f) e.transform.yaw = -Math.atan2(f.transform.z - e.transform.z, f.transform.x - e.transform.x);
        present(t - walk < h.pause / 2 ? 'npc-give' : 'npc-wave', t - walk < h.pause / 3 ? 'parcel' : undefined);
      } else if (t < 2 * walk + h.pause) {
        put(h.length - ((t - walk - h.pause) / walk) * h.length, false);
        present('npc-walk');
      } else {
        put(0, false);
        c.story = null;
        this.state.handovers.delete(id);
      }
    }
  }
  /** Sit on a placement id (or the nearest placement of an asset id), the same seat rule as MorningRoutines/Population. */
  sitSchedule(target: string, seconds = 600): CivilianActivity[] {
    const placements = this.state.built!.placements;
    const bench =
      placements.find(p => p.id === target) ??
      placements
        .filter(p => p.assetId === target)
        .sort((a, b) => Math.hypot(a.position[0], a.position[2]) - Math.hypot(b.position[0], b.position[2]))[0];
    if (!bench) throw new Error(`sit: no placement ${target}`);
    // Authored seat anchor (src/sim/district/seats.ts) where one exists: hip over the seat, root lifted by `seatLift`.
    const anchored = seatAnchor(bench.assetId, bench.position, bench.yaw, bench.scale);
    const seat = anchored ?? { x: bench.position[0], z: bench.position[2] },
      front = { x: Math.cos(bench.yaw), z: -Math.sin(bench.yaw) };
    const approach = { x: seat.x + front.x * 0.9, z: seat.z + front.z * 0.9 },
      facing = { x: seat.x + front.x * 3, z: seat.z + front.z * 3 };
    return [
      {
        activity: 'sit',
        anchor: bench.id,
        target: approach,
        seat: { x: seat.x, z: seat.z },
        seatLift: anchored?.lift,
        facing,
        ticks: ticks(seconds),
      },
    ];
  }
  waterSchedule(target: string, seconds = 600): CivilianActivity[] {
    const placements = this.state.built!.placements,
      nav = this.world.systems.infected!.nav;
    const bed =
      placements.find(p => p.id === target) ??
      placements
        .filter(p => p.assetId === target)
        .sort((a, b) => Math.hypot(a.position[0], a.position[2]) - Math.hypot(b.position[0], b.position[2]))[0];
    if (!bed) throw new Error(`water: no placement ${target}`);
    const box = { x0: bed.visualAabb.min[0], z0: bed.visualAabb.min[2], x1: bed.visualAabb.max[0], z1: bed.visualAabb.max[2] };
    const spot = standNear(box, p => nav.clear(p.x, p.z, 0.35), { x: bed.position[0], z: bed.position[2] + 3 });
    if (!spot) throw new Error(`water: no standing spot at ${target}`);
    return [{ activity: 'water', anchor: bed.id, target: spot.target, facing: spot.facing, ticks: ticks(seconds), prop: 'watering-can' }];
  }
  hit(e: EntitySnapshot, hit: { from?: string | Point; heavy?: boolean; amount?: number }): void {
    const from =
      typeof hit.from === 'string'
        ? this.world.entities.get(this.state.actors.get(hit.from)?.entity ?? 1)!.transform
        : hit.from
          ? toPoint(hit.from)
          : { x: e.transform.x - 1, z: e.transform.z };
    const dx = e.transform.x - from.x,
      dz = e.transform.z - from.z,
      d = Math.hypot(dx, dz) || 1;
    this.world.systems.combat!.damage.apply({
      attackId: 9000 + this.world.tick,
      actionId: hit.heavy ? 'weapon.kick' : 'weapon.fists',
      sourceId: 1,
      targetId: e.id,
      origin: { x: from.x, z: from.z },
      direction: { x: dx / d, z: dz / d },
      base: hit.amount ?? 1,
      multiplier: 1,
      type: 'melee',
      knockback: hit.heavy ? 1.5 : 0.3,
      stagger: hit.heavy ? 30 : 12,
      knockdown: hit.heavy,
    });
  }
}
