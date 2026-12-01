import { actorRadius } from '../../sim/world/SolidRegistry';
import { balancedCrowdModel } from '../../data/crowdAppearance';
import { readyCarriedAlly, allyState } from '../../sim/outbreak/Allies';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { Rng } from '../../core/Rng';
import { seatAnchor } from '../../sim/npc/seats';
import { leaveSeat } from '../../sim/npc/MorningRoutines';
import { emitGunfireEvent } from '../../sim/missions/kit/props';
import { l6, l6Entries, l6BreachModels, l6Doors, l6InjuryLines, l6HatchAlphas, l6SpawnCandidates } from './data';
import { survivorRoster } from '../../data/survivorRoster';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import type { Mission } from '../../sim/missions/Mission';
import { derivePopulationPolicy, type LevelWorldFlags } from '../../sim/missions/worldFlags';
import { l6Ticks, type L6State } from './state';
import { rebaseTicks } from '../../core/ticks';
import { survivorName } from '../../sim/missions/survivorName';
import { dist, ticks } from '../../core/maths';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';

/** Beat controller; all mutable state is checkpointed on the mission. Infection remains the shared outbreak system. */
export class LevelSixSubway {
  private readonly aroundCourier = new Map<number, Point>();
  private readonly hatchBlockers = new Set<number>();
  constructor(private readonly mission: Mission) {
    for (const type of ['infected.attack', 'civilian.grabbed'] as const)
      mission.world.events.on(type, event => {
        if (event.type !== 'infected.attack' && event.type !== 'civilian.grabbed') return;
        const target = mission.world.entities.get(event.targetId),
          row = this.s?.survivors.find(r => r.id === target?.id && (r.status === 'following' || r.status === 'shelter'));
        if (target && row) this.alarm(target, 'attack');
      });
  }
  private alarm(e: EntitySnapshot, kind: 'attack' | 'lost'): void {
    const w = this.w,
      current = this.s.alarm;
    if (current && w.tick < current.until && current.kind === 'lost') return;
    if (current && w.tick < current.until && kind === 'attack') return;
    this.s.alarm = {
      key: `l6-${e.id}-${w.tick}`,
      id: e.id,
      x: e.transform.x,
      z: e.transform.z,
      text: kind === 'lost' ? 'Survivor lost!' : 'Survivor under attack! Turn back!',
      until: w.tick + 300,
      kind,
    };
    w.events.emit({ type: 'l7.follower-alarm', tick: w.tick, id: e.id, kind, position: { x: e.transform.x, z: e.transform.z } });
  }
  private get w() {
    return this.mission.world;
  }
  /** Nearest clear crowd point; `toward` breaks ties within a ring (a tunnel entry opens on the courier's side of its pier). */
  private snap(p: Point, toward?: Point): Point {
    const nav = this.w.infected!.nav;
    for (let d = 0; d <= 8; d += 0.5) {
      let best: Point | null = null;
      for (let i = 0; i < (d ? 16 : 1); i++) {
        const at = { x: p.x + dCos((i * Math.PI) / 8) * d, z: p.z + dSin((i * Math.PI) / 8) * d };
        if (nav.clear(at.x, at.z, 0.4)) {
          if (!toward) return at;
          if (!best || dist(at, toward) < dist(best, toward)) best = at;
        }
      }
      if (best) return best;
    }
    throw new Error(`No clear metro point ${p.x},${p.z}`);
  }
  private get s() {
    return this.mission.state.l6!;
  }
  prepare(): void {
    const w = this.w,
      rng = new Rng(w.seed, 'l6-story'),
      start = w.tick;
    for (const door of this.hatchBlockers) w.infected!.setInfectedBlocker(920_000 + door, this.hatchWall(door), false);
    this.hatchBlockers.clear();
    this.prepareNav();
    const breach1 = start + ticks(30 + rng.next() * 10),
      breach2 = breach1 + ticks(20 + rng.next() * 10);
    this.mission.state.l6 = {
      entries: l6Entries.map(e => ({ door: e.door, warnedAt: 0, remaining: e.count, nextAt: 0 })),
      phase: 'shelter',
      startAt: start,
      breach1At: breach1,
      breach2At: breach2,
      abandonAt: 0,
      nextWave: breach1,
      firstBang: false,
      secondBang: false,
      leaderX: 6,
      leaderZ: -2,
      paused: false,
      survivors: [],
      gates: [],
      infectedIds: [],
      spawnLog: [],
      spawnRefusals: { cap: 0, reserved: 0, offscreen: 0, snap: 0 },
      flashlight: false,
      mainPower: true,
      emergency: false,
      exitAt: 0,
      gateAt: 0,
      injuryLineAt: 0,
      lastShot: 0,
      mid: false,
      platform: false,
    };
    w.npcs!.setAmbient(0);
    const o = w.npcs!.civilians.outbreak ?? new Outbreak(w, { refuges: [] });
    w.npcs!.civilians.outbreak = o;
    // Outbreak construction restores L1's cap, so apply L6's quality-scaled
    // pressure after creating/reusing it.
    derivePopulationPolicy(w);
    const keys = w.progression?.campaign?.survivors ?? [];
    const carried = w.progression?.campaign?.stationOccupants;
    const count = carried?.length ?? l6.shelter;
    const all = [...Array.from({ length: count }, (_, i) => `shelter-${i}`), ...keys];
    const residents = all.map(
      (key, i) => carried?.[i] ?? w.progression?.campaign?.rescuedSurvivors?.find(e => e.civilian?.survivor?.key === key),
    );
    all.forEach((key, i) => this.shelterSurvivor(key, i, keys, all, residents, o, start));
    for (const x of l6.gates) {
      const id = w.barricades!.spawn({
        id: `l6-gate-${x}`,
        groupId: 'l6-service',
        a: { x, z: 13.9 },
        b: { x, z: 16.1 },
        height: 2.3,
        depth: 0.22,
      });
      const e = w.entities.get(id)!;
      e.archetype = 'l6.service-gate';
      e.transform.y = 0.6;
      e.interactable!.enabled = false;
      this.s.gates.push({ id, x, closedAt: 0, hold: 0 });
    }
    // PO 10-20 #64 "let me be able to close them to lock Zombies out": every tunnel entry hatch has a close prompt.
    for (const entry of this.s.entries ?? []) {
      const door = l6Doors[entry.door],
        id = w.interactables!.spawn(
          'switch',
          { x: door.x, z: door.z < 15 ? 11.65 + l6.hatch.standM : 18.35 - l6.hatch.standM },
          { radius: l6.hatch.promptM, holdTime: 0.3, label: 'Close the hatch' },
        );
      const e = w.entities.get(id)!;
      e.archetype = 'l6.entry-switch';
      e.transform.y = 0.9;
      e.interactable!.hint = 'E / middle-click · lock the infected out';
      entry.switchId = id;
    }
    for (const at of [
      { x: 281, z: 24 },
      { x: 286, z: 5 },
    ]) {
      const id = w.hazards!.spawn('fire', at, { radius: 1.3, duration: 7200 });
      w.entities.get(id)!.transform.y = 3.95;
    }
    this.spawnHeadlamp();
    // Initial shelter power (emergency off until the second breach) is level setup, not a failure: apply it silently
    // (as a tier change does) so the first LightPower sync emits no power.off / lamp.power-off cue at tick 1.
    this.power();
    this.w.lightPower?.install(this.w.districts!);
    this.mission.requestCheckpoint('shelter');
    this.say(this.s.survivors.find(r => r.key === 'rosa' || r.routine === 'treat')!.id, l6InjuryLines.treatment);
    w.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1 && e.actionId === 'weapon.army-mg' && w.tick - this.s.lastShot >= 30) {
        this.s.lastShot = w.tick;
        emitGunfireEvent(w, e.position, { idBase: 500_000, slot: 0, radius: 30, holdS: 6 });
      }
    });
  }
  /** The courier's floor boundary: door apertures cut into the infected track walls, the sealed east end and the player movement mask. */
  private prepareNav(): void {
    const w = this.w;
    // The courier needs the authored floor boundary for physical/click routes.
    // Applying it to the shared crowd grid changes pursuit and strands the
    // retreat; keep the existing actor domain and its maintenance approaches.
    const nav = w.infected!.nav,
      previousMask = nav.mask;
    // Track-edge walls divide the side passages from the rail corridor. Cut
    // only the six authored door apertures; infected routing and collision
    // still see solid walls everywhere else.
    const infectedWalls = nav.walls.map(wall => ({ ...wall }));
    const apertures = l6Entries.map(entry => ({ x: l6Doors[entry.door].x, south: l6Doors[entry.door].z < l6.tunnel.z }));
    for (let i = infectedWalls.length - 1; i >= 0; i--) {
      const wall = infectedWalls[i];
      if (!(wall as { navOnly?: boolean }).navOnly) continue;
      const south = Math.abs(wall.z - 12.35) < 0.5,
        north = Math.abs(wall.z - 17.65) < 0.5;
      const sideApertures = apertures.filter(a => (south && a.south) || (north && !a.south));
      let segments: [number, number][] = [[wall.x - wall.halfX, wall.x + wall.halfX]];
      for (const aperture of sideApertures) {
        const lo = aperture.x - 1.6,
          hi = aperture.x + 1.6;
        segments = segments.flatMap(([a, b]): [number, number][] => {
          if (hi <= a || lo >= b) return [[a, b]];
          const left: [number, number] = [a, Math.max(a, lo)],
            right: [number, number] = [Math.min(b, hi), b];
          return [left, right].filter(([x0, x1]) => x1 - x0 > 0.2);
        });
      }
      infectedWalls.splice(i, 1, ...segments.map(([a, b]) => ({ ...wall, x: (a + b) / 2, halfX: (b - a) / 2 })));
    }
    // The exit remains open to the courier and escort, while infected cannot enter from beyond the eastern tunnel end.
    infectedWalls.push({ x: l6.tunnel.end, y: 1, z: nav.center.z, halfX: 0.25, halfY: 1, halfZ: nav.ground.depth / 2 });
    w.infected!.setInfectedWalls(infectedWalls);
    const crowdWalls = nav.walls as import('../../sim/ai/NavGrid').Wall[];
    for (let i = crowdWalls.length - 1; i >= 0; i--) if ((crowdWalls[i] as { navOnly?: boolean }).navOnly) crowdWalls.splice(i, 1);
    nav.rebake();
    // Subway exclusions are axis-aligned rectangles. Index their exact bounds
    // by x so every 20 cm steering sample checks only its neighbouring strips.
    const excluded = new Map<number, { x0: number; x1: number; z0: number; z1: number }[]>();
    for (const d of w.districts!.districts)
      for (const area of d.layout.walkable.excluded) {
        const x0 = Math.min(...area.map(p => p[0])) + d.origin[0],
          x1 = Math.max(...area.map(p => p[0])) + d.origin[0];
        const z0 = Math.min(...area.map(p => p[1])) + d.origin[1],
          z1 = Math.max(...area.map(p => p[1])) + d.origin[1];
        for (let x = Math.floor(x0 / 4); x <= Math.floor(x1 / 4); x++) {
          let bucket = excluded.get(x);
          if (!bucket) excluded.set(x, (bucket = []));
          bucket.push({ x0, x1, z0, z1 });
        }
      }
    const playerMask = (x: number, z: number) => {
      if (previousMask && !previousMask(x, z)) return false;
      for (const area of excluded.get(Math.floor(x / 4)) ?? [])
        if (x >= area.x0 && x < area.x1 && z >= area.z0 && z < area.z1) return false;
      return true;
    };
    nav.setPlayerMask(playerMask);
    w.player!.locomotion.movementMask = playerMask;
  }
  /** One shelter survivor (carried or new): routine spot, model, follower state, story clip, bench seat and Marcus's pistol. */
  private shelterSurvivor(
    key: string,
    i: number,
    keys: readonly string[],
    all: readonly string[],
    residents: readonly (EntitySnapshot | undefined)[],
    o: Outbreak,
    start: number,
  ): void {
    const injured = key !== 'rosa' && i > 0 && i % 5 === 0,
      routine =
        key === 'rosa'
          ? 'treat'
          : i === 3 && keys.includes('rosa')
            ? 'talk'
            : i === 0
              ? 'guard'
              : (['sit', 'talk', 'treat', 'rest', 'share'] as const)[(i - 1) % 5];
    const pair = routine === 'treat' ? Math.min(all.length - 1, i + 2) : i;
    const base =
      pair > 0 && pair % 5 === 0
        ? { x: 18 + Math.floor(pair / 10) * 2, z: pair % 10 === 0 ? 8 : 5.6 }
        : { x: -8 + (pair % 8) * 2.3, z: -11 + Math.floor(pair / 8) * 2.5 };
    const at = this.snap(key === 'rosa' ? { x: 16.9, z: 5.6 } : routine === 'treat' ? { x: base.x - 1.1, z: base.z } : base);
    const previous = survivorRoster.find(s => s.key === key);
    const model =
      i === 0
        ? 'npc.marcus.aftermath'
        : (previous?.model ??
          (injured
            ? 'npc.shelter-survivor.bandaged'
            : routine === 'rest'
              ? 'npc.shelter-survivor.lying'
              : routine === 'sit'
                ? 'npc.shelter-survivor.sitting'
                : i % 2
                  ? 'npc.civilian-man-b.aftermath'
                  : 'npc.civilian-woman-b.aftermath'));
    const resident = residents[i];
    const e = this.placeSurvivor(resident, at, model, routine, i, o, start);
    const id = e.id;
    e.health = { current: 60, max: 60 };
    e.civilian!.survivor = { key, mode: 'follow', slot: i, leader: 0, cover: false, waitAt: 0, foundAt: start };
    e.civilian!.story = {
      clip:
        routine === 'sit'
          ? 'npc-sit'
          : routine === 'rest'
            ? 'death-side'
            : routine === 'talk'
              ? 'npc-gesture'
              : routine === 'treat'
                ? 'npc-cower'
                : routine === 'share'
                  ? 'npc-give'
                  : 'npc-look-around',
      start: start - i * 13,
      ...(i === 0 ? { prop: 'pistol' as const } : {}),
    };
    if (resident) {
      e.health = { current: resident.health.max, max: resident.health.max };
      e.appearance = structuredClone(resident.appearance);
    }
    if (resident) readyCarriedAlly(e, start);
    if (e.civilian!.story?.clip === 'npc-sit') this.seatSurvivor(e, i, start);
    if (i === 0) {
      e.civilian!.ally = allyState('officer', at, true);
      e.civilian!.ally.gun = { damage: 20, shotS: 0.5, rangeM: 16, nearM: 16, hitNear: 0.5, hitFar: 0.5 };
      e.civilian!.ally.weapon = 'pistol';
    }
    this.s.survivors.push({ key, id, injured, routine, status: 'shelter', straggler: false, collected: false, rejoined: false, hold: 0 });
  }
  /** A carried resident keeps identity, appearance and health in the furnished shelter; otherwise a new pedestrian spawns. */
  private placeSurvivor(
    resident: EntitySnapshot | undefined,
    at: Point,
    model: string,
    routine: L6State['survivors'][number]['routine'],
    i: number,
    o: Outbreak,
    start: number,
  ): EntitySnapshot {
    const w = this.w;
    let e: EntitySnapshot;
    if (resident) {
      e = structuredClone(resident);
      // Carry identity, appearance and health into the newly furnished
      // shelter; the L5 crowd's track positions and idle orders end here.
      Object.assign(e.transform, at, { y: 1.3 });
      e.civilian!.floorY = 0.6;
      e.civilian!.pauseUntil = 0;
      e.civilian!.knockedUntil = 0;
      e.civilian!.until = 0;
      e.civilian!.entered = start;
      e.civilian!.state = 'calm';
      e.civilian!.goal = -1;
      e.civilian!.path.length = 0;
      e.civilian!.pathIndex = 0;
      e.civilian!.schedule = [
        {
          activity: routine === 'talk' ? 'chat' : routine === 'sit' ? 'sit' : 'look',
          anchor: `l6/${routine}`,
          target: at,
          facing: { x: at.x + (i % 2 ? -3 : 3), z: at.z },
          ticks: 60 * 60 * 10,
        },
      ];
      e.civilian!.scheduleStep = 0;
      e.civilian!.activityUntil = start + 60 * 60 * 10;
      e.civilian!.activityStarted = start - 60;
      if (e.combat) {
        e.combat.staggerUntil = 0;
        e.combat.attacking = false;
        delete e.combat.reaction;
      }
      w.entities.replace(e);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
    } else {
      const spawned = o.spawnPedestrian(at, {
        model,
        role: 'cashier',
        yaw: i % 2 ? Math.PI : 0,
        walkSpeed: l6.follow.speed,
        schedule: [
          {
            activity: routine === 'talk' ? 'chat' : routine === 'sit' ? 'sit' : 'look',
            anchor: `l6/${routine}`,
            target: at,
            facing: { x: at.x + (i % 2 ? -3 : 3), z: at.z },
            ticks: 60 * 60 * 10,
          },
        ],
      });
      e = w.entities.get(spawned)!;
    }
    return e;
  }
  /** A sitting survivor takes the next bench seat of the shelter. */
  private seatSurvivor(e: EntitySnapshot, i: number, start: number): void {
    const w = this.w;
    const district = w.districts!.districts[0],
      bench = district.layout.placements.filter(p => p.assetId === 'prop.bench')[Math.floor((i - 1) / 5)];
    const seat =
      bench && seatAnchor(bench.assetId, bench.position, bench.yaw, bench.scale, { x: district.origin[0], z: district.origin[1] });
    if (seat) {
      const front = { x: dCos(bench.yaw), z: -dSin(bench.yaw) },
        target = this.snap({ x: seat.x + front.x * 0.9, z: seat.z + front.z * 0.9 });
      Object.assign(e.transform, { ...target, y: 1.3, yaw: bench.yaw });
      w.spatial.set(e.id, target.x, target.z);
      e.civilian!.schedule = [
        {
          activity: 'sit',
          anchor: 'l6/sit',
          target,
          seat,
          seatLift: seat.lift,
          seatProp: `${district.id}/${bench.id}`,
          facing: { x: seat.x + front.x * 3, z: seat.z + front.z * 3 },
          ticks: 60 * 60 * 10,
        },
      ];
      e.civilian!.scheduleStep = 0;
      e.civilian!.activityUntil = start + 60 * 60 * 10;
      e.civilian!.activityStarted = start - 60;
    }
  }
  /** The headlamp pickup on the shelter floor (fixed for the companion, no prompt). */
  private spawnHeadlamp(): void {
    const w = this.w;
    const lampId = w.interactables!.spawn('switch', { x: 1.5, z: -2 }, { radius: 2, holdTime: 0.3, label: 'Pick up headlamp' });
    const lamp = w.entities.get(lampId)!;
    lamp.archetype = 'pickup.headlamp';
    lamp.transform.y = 0.9;
    lamp.pickup = { kind: 'item', item: 'headlamp', radius: 1.5, collected: false };
    // Keep the authored pickup fixed for the companion, without an E/hold prompt.
    lamp.interactable!.enabled = false;
  }
  private hatchWall(door: number) {
    const at = l6Doors[door];
    return { x: at.x, y: 1, z: at.z < l6.tunnel.z ? 11.8 : 18.2, halfX: 1.55, halfY: 1, halfZ: 0.18 };
  }
  private setHatchBlocked(door: number, blocked: boolean): void {
    const id = 920_000 + door,
      already = this.hatchBlockers.has(door);
    if (blocked && !already) {
      this.w.infected!.setInfectedBlocker(id, this.hatchWall(door), true);
      this.hatchBlockers.add(door);
    } else if (!blocked && already) {
      this.w.infected!.setInfectedBlocker(id, this.hatchWall(door), false);
      this.hatchBlockers.delete(door);
    }
  }
  private say(id: number, text: string): void {
    const e = this.w.entities.get(id);
    if (e) {
      this.s.say = { id, text, at: this.w.tick, until: this.w.tick + ticks(4.5) };
      this.w.events.emit({ type: 'story.say', tick: this.w.tick, id, text, position: e.transform });
    }
  }
  private power(): void {
    const d = this.w.districts!.districts[0];
    d.decay.lights = [
      'shelter-camp',
      'self',
      ...(this.s.mainPower ? ['metro-main'] : []),
      ...(this.s.emergency ? ['metro-emergency'] : []),
    ];
    if (this.w.weather) this.w.weather.powerRevision++;
  }
  private bang(second: boolean): void {
    this.w.events.emit({ type: 'l6.bang', tick: this.w.tick, breach: second ? 2 : 1, position: l6Doors[second ? 1 : 0] });
  }
  /** Retry opening arrivals whose doorway was watched when the breach began. */
  private holdWaveInterval(): number {
    return ticks(2.5);
  }
  /** Announced L6 cohorts outrank distant, idle ambient fillers when the authored cap is full. */
  private retireIdleFillers(capacity: number): void {
    const w = this.w,
      ai = w.infected!,
      player = w.entities.get(1)!.transform,
      group = this.s.survivors
        .filter(r => r.status === 'shelter' || r.status === 'following')
        .map(r => w.entities.get(r.id)!)
        .filter(Boolean);
    for (const e of [...ai.active]) {
      if (ai.population.living + ai.population.pendingTurns < capacity) return;
      const b = e.infected;
      // Keep authored and survivor identities while they can still pressure the column.
      const passed =
        dist(e.transform, { x: this.s.leaderX, z: 15 }) > 30 && group.every(member => dist(e.transform, member.transform) > 25);
      if (this.s.survivors.some(r => r.id === e.id) || (this.s.spawnLog.some(q => q.id === e.id) && !passed)) continue;
      if (
        !b ||
        e.health.current <= 0 ||
        e.corpse ||
        e.infectionRise ||
        b.recoverAt >= 0 ||
        (b.state !== 'idle' && b.state !== 'wander') ||
        ['chase', 'bite'].includes(b.human?.mode ?? '') ||
        e.combat?.attacking ||
        b.specialAttack ||
        dist(e.transform, player) <= 25 ||
        !ai.director.offscreen(e.transform, e.transform.y - 0.7)
      )
        continue;
      ai.release(e);
      this.s.distantRecycled = (this.s.distantRecycled ?? 0) + 1;
      if (ai.population.living + ai.population.pendingTurns < capacity) return;
    }
  }
  /**
   * A retreat leaves the cohorts it has already walked past behind for good: the column walks at the
   * same speed as a chaser, so a pressure cohort admitted far behind the tail can never rejoin the
   * encounter. On a no-kill run those abandoned chasers stack up - 56-63 live bodies while only 8-15
   * are ever inside the column's camera - and the acceptance probe counts them as concurrent
   * pressure although they never reach the group. This trims only that dead tail, using the same
   * 40 m "route already safely past" rule the hatch reopening already applies: a candidate must be
   * more than 45 m behind the column's own tail, outside the camera envelope, unengaged, and clear
   * of every survivor. The living slot returns to the pool (never a corpse), so the authored pressure
   * keeps flowing instead of stacking into unreachable chasers.
   */
  private recycleFallenBehind(tail: number): void {
    const w = this.w,
      ai = w.infected!,
      p = w.entities.get(1)!.transform,
      group = this.living()
        .map(r => w.entities.get(r.id)!)
        .filter(Boolean);
    for (const e of [...ai.active]) {
      const b = e.infected;
      const sealed = this.s.gates.some(g => g.closedAt && e.transform.x < g.x && p.x > g.x);
      const resident = this.s.survivors.find(r => r.id === e.id);
      if (
        !b ||
        e.health.current <= 0 ||
        e.corpse ||
        (!sealed && e.transform.x >= tail - 45) ||
        (resident && (!sealed || resident.status !== 'turned'))
      )
        continue;
      if (e.combat?.attacking || b.specialAttack || b.human?.mode === 'bite' || e.infectionRise) continue;
      if (dist(e.transform, p) < (sealed ? 12 : 35) || group.some(member => dist(e.transform, member.transform) < (sealed ? 10 : 25)))
        continue;
      if (!ai.director.offscreen(e.transform, e.transform.y - 0.7)) continue;
      const retained = resident ? structuredClone(e) : undefined;
      ai.release(e);
      if (retained) {
        retained.hidden = true;
        w.entities.replace(retained);
      }
      this.s.distantRecycled = (this.s.distantRecycled ?? 0) + 1;
    }
  }
  private spawn(n: number, doors: number[], wave: number): number {
    const w = this.w,
      ai = w.infected!,
      o = w.npcs!.civilians.outbreak!;
    let spawned = 0;
    // Saves from before the hold telemetry do not contain this optional ledger.
    this.s.spawnRefusals ??= { cap: 0, offscreen: 0, snap: 0 };
    this.s.spawnRefusals.reserved ??= 0;
    for (let i = 0; i < n; i++) {
      const reservation = this.spawnReservation(n, i, doors, wave);
      if (!reservation) break;
      const { currentEntry, liveEntries } = reservation;
      const requested = doors[i % doors.length];
      const courierApproach = wave === 1 || wave === 4 || (wave === 2 && requested % 2 === 0);
      // Story breaches use only their shelter doors. Tunnel pressure can route
      // to another live service mouth when its preferred hatch is closed; the
      // named hatch arrival (wave 4) must wait for that particular door.
      let candidates = l6SpawnCandidates(
        requested,
        wave,
        (this.s.entries ?? []).filter(e => e.closedAt && !e.brokenAt).map(e => e.door),
      );
      if (wave === 3) {
        const courier = w.entities.get(1)!.transform;
        candidates = candidates.filter(index => !this.s.gates.some(g => !!g.closedAt && g.x > l6Doors[index].x && g.x < courier.x));
      }
      if (!candidates.length) {
        this.s.spawnRefusals.hatch = (this.s.spawnRefusals.hatch ?? 0) + 1;
        continue;
      }
      // Both tunnel walls emit inward. The old fixed -Z offset put north-side arrivals in the unbuilt void.
      const { door, at, snapped } = this.spawnSite(wave, i, requested, candidates);
      if (door === undefined || !at) {
        if (snapped) this.s.spawnRefusals.offscreen++;
        else this.s.spawnRefusals.snap++;
        continue;
      }
      const model = balancedCrowdModel(
        l6BreachModels,
        ai.active
          .filter(e => e.health.current > 0 && !e.hidden && !e.infected?.hidden)
          .map(e => ({ model: e.appearance?.asset ?? e.infected!.variant, x: e.transform.x, z: e.transform.z })),
        at,
        w.entities.size,
      );
      // Each shelter breach includes one catalog heavy. Without
      // that front member, sustained fire erased the entire second cohort
      // before it could engage. Keep the same finite cohort and cap slots.
      // Temporarily release the active cohort's own reserved slots while its
      // members are admitted. Keep reservations for every other announced
      // cohort and for the remaining authored arrivals.
      const admitted =
        currentEntry || wave === 2 || wave === 3
          ? wave === 2
            ? (this.s.arrivals?.remaining ?? 0) + l6.pressure.group
            : wave === 3
              ? liveEntries.reduce((n, e) => n + e.remaining, 0) + l6.pressure.group
              : wave === 4 || wave === 5
                ? (currentEntry?.remaining ?? 0) + l6.pressure.group
                : (currentEntry?.remaining ?? 0)
          : 0;
      // A catalog armored front member covers each hatch cohort against
      // the carried MG; its visible role and stats agree in every level.
      const hatchMembers = this.s.spawnLog.filter(entry => entry.wave === 4 && entry.door === requested).length;
      const hatchFront = wave === 4 && hatchMembers === 0;
      const front = (wave === 1 && i === 1) || (wave === 2 && !this.s.spawnLog.some(entry => entry.wave === 2)) || hatchFront;
      // Shelter breach two retains a riot; hatch fronts use actual armored actors.
      const id = ai.population.admitting('L6.arrivals', admitted, () => {
        // r42 Alpha mix: the front member of the hatches at x 126 and x 198 is the level's Alpha (Screamer in the tunnel, Leaper
        // later); it takes the armored front's cohort and cap slot. The other hatches keep the catalog armored front.
        const alphaType = hatchFront ? l6HatchAlphas[requested] : undefined;
        // Fast members lead the two announced breach cohorts so they stay with
        // the retreating courier instead of being absorbed into the shelter crowd.
        const breachMember = this.s.spawnLog.filter(entry => entry.wave === 2).length + i;
        const openingRunner =
          (wave === 1 && i === 0) || (wave === 2 && breachMember % 3 === 1) || (wave === 3 && i % l6.pressure.group === 0);
        const id = alphaType
          ? ai.spawn('infected.alpha', at, { alphaType })
          : openingRunner
            ? ai.spawn('infected.runner', at)
            : front
              ? ai.spawn(wave === 1 || hatchFront ? 'infected.armored' : 'infected.riot', at)
              : o.spawnPedestrian(at, { model });
        const e = w.entities.get(id)!;
        if (!front && !openingRunner) o.turnNow(e);
        return id;
      });
      const e = w.entities.get(id)!;
      // Opening arrivals converge on the protector from both accesses; later
      // arrivals take a short approach, then use ordinary human perception.
      const groupTarget =
        wave === 3 || wave === 4
          ? this.s.survivors
              .filter(r => r.status === 'shelter' || r.status === 'following')
              .map(r => w.entities.get(r.id)!)
              .filter(Boolean)
              .sort((a, b) => dist(a.transform, e.transform) - dist(b.transform, e.transform))[0]
          : undefined;
      // Recurring retreat pressure is meant to reach the covering courier.
      // Targeting the nearest civilian let the pair peel off into the column
      // and leave a competent player untouched even when the cohort arrived.
      const playerTarget = wave === 3 && this.s.spawnLog.filter(row => row.wave === 3).length + i < 6 && i % l6.pressure.group === 0;
      const target = playerTarget ? w.entities.get(1)! : (groupTarget ?? w.entities.get(1)!);
      const until = w.tick + ticks(wave === 3 ? 120 : wave === 2 || wave === 4 ? 20 : courierApproach ? 12 : 2);
      ai.press(id, target.id, until, playerTarget ? 30 : 4);
      ai.rush(id, target.transform, until, true);
      spawned++;
      this.s.infectedIds.push(id);
      this.s.spawnLog.push({ id, door, x: e.transform.x, z: e.transform.z, tick: w.tick, wave, offscreen: ai.director.offscreen(at, 0.6) });
    }
    return spawned;
  }

  /** Population slots for one more arrival: announced cohorts keep their reservations; null (refusal counted) when none is free. */
  private spawnReservation(n: number, i: number, doors: number[], wave: number) {
    const ai = this.w.infected!;
    let occupied = ai.population.living + ai.population.pendingTurns;
    // Reserve the authored side arrivals even while defending the shelter.
    // Downed infected retain their pool slots while waiting to recover.
    // An announced maintenance cohort owns its own reserved slots. Count the
    // other announced cohorts here, but do not reserve this cohort against
    // itself or it can sit forever at the cap with zero members spawned.
    const currentEntry = wave === 4 || wave === 5 ? (this.s.entries ?? []).find(entry => entry.door === doors[0]) : undefined;
    const liveEntries = (this.s.entries ?? []).filter(
      e =>
        e.warnedAt &&
        e.remaining &&
        (!e.closedAt || e.brokenAt) &&
        ((this.s.phase !== 'retreat' && this.s.phase !== 'exit') ||
          (l6Doors[e.door].x >= this.s.leaderX - 20 && l6Doors[e.door].x <= this.s.leaderX + 40)),
    );
    const otherEntries = liveEntries.filter(entry => entry !== currentEntry);
    // Reserve only announced hatches. Unannounced doors have no imminent
    // admission deadline, and passed hatches must not starve moving tunnel pressure.
    // Preserve other live announcements.
    const pressureReserve = wave === 2 || wave === 3 || wave === 4 || wave === 5 ? 0 : l6.pressure.group;
    const reserved =
      (wave <= 3 ? liveEntries : otherEntries).reduce((total, e) => total + e.remaining, 0) +
      (wave !== 2 ? (this.s.arrivals?.remaining ?? (this.s.phase === 'first' ? l6.breach.secondCount : 0)) : 0) +
      pressureReserve;
    if (occupied >= ai.population.cap - reserved) {
      this.retireIdleFillers(ai.population.cap - reserved);
      occupied = ai.population.living + ai.population.pendingTurns;
    }
    if (occupied >= ai.population.cap - reserved) {
      const refused = n - i;
      if (occupied < ai.population.cap) this.s.spawnRefusals.reserved = (this.s.spawnRefusals.reserved ?? 0) + refused;
      else this.s.spawnRefusals.cap += refused;
      return null;
    }
    return { currentEntry, liveEntries };
  }

  /** The first off-screen snapped mouth among the candidate doors (shelter breaches enter in view after 1.5 s of refusals). */
  private spawnSite(wave: number, i: number, requested: number, candidates: number[]) {
    const w = this.w,
      ai = w.infected!;
    const mouth = (index: number, breachOffset = 20) => {
      const original = l6Doors[index];
      // Breach two enters through the watched shelter doors and approaches
      // the corridor without appearing among the shelter residents.
      const base = wave === 2 && index < 2 ? { ...original, z: -14 } : original;
      const rank = wave === 4 ? this.s.spawnLog.filter(entry => entry.wave === 4 && entry.door === requested).length % 2 : 0;
      const inward = wave === 4 ? 1.4 + rank * 1.4 : wave === 3 ? 4.4 : 1.4;
      return {
        x: base.x + (wave === 4 ? [-3, 3][rank] : (i % 2) * 0.8),
        z: base.z + (wave === 1 || wave === 2 ? breachOffset : index > 1 && base.z < l6.tunnel.z ? inward : -inward),
      };
    };
    let door: number | undefined,
      at: Point | undefined,
      snapped = false,
      watched: { door: number; at: Point } | undefined;
    for (const index of candidates) {
      // The first breach emerges on the corridor side of its service doors.
      // The former 20 m offset placed it among the shelter crowd, turning
      // residents before the retreat objective could begin. Both shelter
      // breaches emerge on the corridor side of their service doors.
      const offsets = wave === 1 ? [14, 20] : wave === 2 ? [14, 20] : [20];
      for (const offset of offsets) {
        let candidate: Point;
        try {
          candidate = this.snap(mouth(index, offset), wave === 4 ? w.entities.get(1)!.transform : undefined);
          snapped = true;
        } catch {
          continue;
        }
        if (ai.director.offscreen(candidate, 0.6)) {
          door = index;
          at = candidate;
          break;
        }
        if ((wave === 1 || wave === 2) && !watched) watched = { door: index, at: candidate };
      }
      if (door !== undefined) break;
    }
    // PO-style real input (v3-l6l7 D1): a courier who stands and watches the
    // shelter doors saw no breach at all, because every mouth was on screen.
    // The shelter breaches come through those doors, so after 1.5 s of
    // refusals they enter in view instead of never.
    if ((door === undefined || !at) && watched && w.tick >= (wave === 1 ? this.s.breach1At : this.s.breach2At) + 90) {
      door = watched.door;
      at = watched.at;
    }
    return { door, at, snapped };
  }
  private breach(second: boolean): void {
    const s = this.s,
      w = this.w;
    if (second) {
      s.phase = 'fails';
      s.mainPower = false;
      s.emergency = true;
      this.power();
      w.events.emit({ type: 'power.off', tick: w.tick, group: 'metro-main' });
      s.arrivals = { remaining: l6.breach.secondCount, door: 0, nextAt: w.tick };
    } else {
      s.phase = 'first';
      this.spawn(l6.breach.firstCount, [0, 1], 1);
      s.nextWave = this.w.tick + this.holdWaveInterval();
      this.mission.setState('breached', true);
    }
    w.events.emit({ type: second ? 'l6.breach2' : 'l6.breach1', tick: w.tick });
  }
  private abandon(): void {
    if (this.s.abandonAt) return;
    const s = this.s;
    s.abandonAt = this.w.tick;
    s.phase = 'retreat';
    const residents = s.survivors.map(r => this.w.entities.get(r.id)!);
    const existing = residents.slice(1).filter(e => !!e.civilian?.ally?.gun).length;
    const hasShotgun = residents.slice(1).some(e => e.civilian?.ally?.weapon === 'shotgun' && !!e.civilian.ally.gun);
    let needed = Math.max(hasShotgun ? 0 : 1, Math.ceil(residents.length / 2) - 1 - existing),
      shotgun = !hasShotgun;
    for (const e of residents.slice(1).sort((a, b) => ((a.civilian?.survivor?.slot ?? 0) % 3) - ((b.civilian?.survivor?.slot ?? 0) % 3)))
      if (needed > 0 && e.civilian && !e.civilian.ally?.gun && e.health.current > 0) {
        const a = allyState('civilian', null, false);
        a.gun = shotgun
          ? { damage: 30, shotS: 2, rangeM: 3, nearM: 2, hitNear: 0.65, hitFar: 0.3 }
          : { damage: 10, shotS: 1.5, rangeM: 3, nearM: 2, hitNear: 0.4, hitFar: 0.2 };
        a.weapon = shotgun ? 'shotgun' : 'pistol';
        e.civilian!.ally = a;
        shotgun = false;
        needed--;
      }
    for (const r of this.living()) this.startWalking(r);
    this.mission.setState('abandoned', true);
    this.w.events.emit({ type: 'l6.abandon', tick: this.w.tick });
    this.say(s.survivors[0].id, 'Into the tunnel! Everybody, move!');
    this.mission.requestCheckpoint('abandon');
  }
  private startWalking(r: L6State['survivors'][number]): void {
    const e = this.w.entities.get(r.id);
    if (!e?.civilian) return;
    r.status = 'following';
    e.hidden = false;
    e.civilian.survivor!.mode = 'follow';
    leaveSeat(e);
    e.civilian.story = null;
    delete e.civilian.floorY;
    if (e.civilian.ally) {
      e.civilian.ally.post = null;
      e.civilian.ally.hold = false;
      e.civilian.ally.run = { x: 276, z: 15 };
    }
  }
  private living() {
    return this.s.survivors.filter(r => r.status === 'shelter' || r.status === 'following');
  }
  /** A service gate can be closed once every living survivor is more than 2 m past its line (E24 §5: nobody trapped). */
  private closable(g: { x: number; closedAt: number }): boolean {
    return !g.closedAt && this.living().every(r => this.w.entities.get(r.id)!.transform.x > g.x + 2);
  }
  /** Fixed escalator-foot exit waypoints (orchestrator 2026-11-17: "Exit guidance now leads to the escalator foot."):
   * the aligned lane head at the escalator top, the south approach foot beside its solid side. The marker stays at
   * these fixed anchors and never walks ahead of the group. */
  static readonly stairSpots: readonly { x: number; z: number }[] = [
    { x: 250, z: 15 },
    { x: 244, z: 15 },
  ];
  /** Guide the retreat with fixed gates/platform destinations; only the objective wording reacts to separation. */
  private guide(p: Point): void {
    const s = this.s,
      m = this.mission,
      anchors = m.def.anchors,
      f = l6.follow;
    // Select fixed Northgate landmarks before bearing toward the street.
    // The escalator floor begins at x249.4 and spans z14.325..15.675;
    // approaching from the south otherwise meets its solid side.
    if (s.phase === 'exit' && p.x < 249.4) {
      if (!anchors['l6-stair']) {
        const aligned = Math.abs(p.z - 15) <= 0.7;
        const spot = LevelSixSubway.stairSpots[aligned ? 0 : 1];
        m.placeAnchor('l6-stair', { x: spot.x, z: spot.z, y: aligned ? 1.0125 : 0.6, radius: 0.65 });
      }
      m.setMarker('l6-stair');
      return;
    }
    const walkers = this.living()
      .filter(r => r.status === 'following')
      .map(r => ({ r, e: this.w.entities.get(r.id)! }))
      .filter(({ e }) => !e.hidden);
    if (!walkers.length) {
      s.strayFlipAt = 0;
      if (s.strayed) {
        s.strayed = false;
        m.setMarker(s.phase === 'exit' ? 'night-exit' : 'exit-platform');
      }
      // Past the escalator foot the stair waypoint must hand back to the street ring even with nobody following.
      if (s.phase === 'exit' && m.state.marker === 'l6-stair') m.setMarker('night-exit');
      return;
    }
    const near = Math.min(...walkers.map(({ e }) => dist(e.transform, p)));
    // QA 10-21 #84: "objective text flaps ... every 1-3 s (53 flips) while the group is 20-35 m behind". The nearest
    // walker (fighting or fleeing infected) crosses the 10/15 m band in and out; the text changes only once the new
    // reading has held for strayDwellS, so it switches once per real change.
    s.strayed = !!s.strayed;
    const want = s.strayed ? near > f.regroupM : near > f.strayM;
    if (want === !!s.strayed) s.strayFlipAt = 0;
    else if (!s.strayFlipAt) s.strayFlipAt = this.w.tick;
    if (s.strayFlipAt && this.w.tick - s.strayFlipAt >= ticks(f.strayDwellS)) {
      s.strayed = want;
      s.strayFlipAt = 0;
    }
    if (s.phase === 'retreat') {
      // Q-305 + PO 10-31: the ring stays at the platform, the retreat's next
      // destination. Gate interaction prompts are spatially independent.
      const gate = s.gates.find(g => !g.passed && this.closable(g) && p.x >= g.x - f.gateGroupM && p.x <= g.x + f.columnM);
      s.gateTargetId = gate?.id;
      const exit = anchors['exit-platform'];
      // When a gate is in reach and the whole column has crossed, keep the
      // destination ring at its fixed wait spot. Otherwise it stays on the
      // fixed exit platform; it never follows the courier or walking group.
      m.placeAnchor('l6-next', gate ? { x: gate.x + 2.4, z: 17.3, y: 0.6, radius: 2 } : { ...exit, y: exit.y ?? 0.6, radius: 2 });
    }
    // PO 10-31: the marker is a fixed destination, never a moving group
    // or survivor position. Regroup/rescue wording stays in the objective;
    // navigation keeps the fixed platform or a gate the player can close.
    m.setMarker(s.phase === 'retreat' ? 'l6-next' : 'night-exit');
  }
  /** Every movement mode must be able to bring a displaced follower off the walkable side floor. */
  navigationFor(e: EntitySnapshot) {
    const base = this.w.infected!.nav,
      r = this.s.survivors.find(r => r.id === e.id),
      radius = actorRadius(e);
    if (r?.status !== 'following' || e.transform.x < l6.tunnel.start || Math.abs(e.transform.z - l6.tunnel.z) <= 1.8) return base;
    // Keep ordinary formation/combat steering until a body actually touches or
    // crosses an artificial lane edge. Collected walkers keep their return route.
    const side = e.transform.z - l6.tunnel.z;
    const acrossLane = base.walls.some(
      w =>
        (w as { navOnly?: boolean }).navOnly &&
        Math.abs(e.transform.x - w.x) < w.halfX + radius &&
        (w.z - l6.tunnel.z) * side > 0 &&
        Math.abs(side) > 1.5,
    );
    if (!r.collected && !r.rejoined && !acrossLane) return base;
    const floor = base.forPlayer(radius);
    // Maintenance rooms extend beyond the courier floor; preserve their NPC route.
    return floor.contains(e.transform.x, e.transform.z) ? floor : base;
  }
  /** Called by the shared follower before its L5 rules. Calm routines and group movement own live civilians only. */
  follower(e: EntitySnapshot): boolean {
    const s = this.s,
      r = s.survivors.find(r => r.id === e.id);
    if (!r) return false;
    if (r.status === 'out') {
      // Stay visible after crossing Northgate: walk clear of the mouth into
      // the night street, then remain with the rescued group for the end shot.
      const slot = e.civilian!.survivor!.slot;
      this.w.followers.move(e, { x: 270 + Math.floor(slot / 6) * 1.2, z: 12 + (slot % 6) * 1.2 }, l6.follow.speed, e.civilian!, 0.4, 1600);
      this.w.spatial.delete(e.id);
      return true;
    }
    // The former shelter guard is now part of the moving column. Re-engaging its
    // stationary ally post here made it leave formation to fight tunnel infected.
    if (r.status === 'shelter') return true;
    if (r.status !== 'following') return false;
    const live = this.living(),
      column = e.civilian!.survivor!.slot % 3;
    // Keep each survivor in the same lane as people leave. Compact that lane's queue without sending the remaining walkers across it.
    const row = Math.max(
      0,
      live.filter(q => this.w.entities.get(q.id)!.civilian!.survivor!.slot % 3 === column).findIndex(q => q.id === e.id),
    );
    const target = r.collected ? this.w.entities.get(1)!.transform : { x: s.leaderX - row * 1.4, z: s.leaderZ + (column - 1) * 1.2 };
    // Keep the authored tunnel approach until this walker reaches the platform; then align with the escalator.
    // s173b: the escalator window must keep the column's three formation lanes. Folding every lane onto
    // the courier's own line (z 15) left the three lanes' row-4/row-5 members all steering at the SAME
    // slot point, so each merge point ground three bodies against each other and the interior walkers
    // resolved a stride below the column pace (qa:threat SLOW_FOLLOWER 28/38/42 at the early-close
    // exit once the retreat recycling keeps the mouth's pressure flowing). Lane centres 14.275/15/15.725
    // are body-clear along the whole approach, so the file keeps unique slot points exactly like the
    // tunnel and the street legs already do; only the platform-edge approach (walker still south of the
    // escalator foot) keeps its authored single approach lane.
    const goal =
      target.x < 25
        ? { x: target.x, z: target.z }
        : {
            x: target.x,
            z: target.x >= 246 && target.x < 258 && e.transform.x < 246 ? l6.exit.approachZ : 15 + (r.collected ? 0 : (column - 1) * 0.725),
          };
    // Three 0.7 m bodies share the 2.2 m mouth with 2.5 cm between bodies and each barrier.
    const reach = r.collected ? 1.8 : 0.4;
    // Injured survivors still walk with the retreating column. Holding them at
    // the tunnel mouth while the courier approaches left some actors stranded
    // on the side platform for the entire L6 retreat.
    let around = this.aroundCourier.get(e.id);
    const p = this.w.entities.get(1)!,
      dx = goal.x - e.transform.x,
      dz = goal.z - e.transform.z,
      len2 = dx * dx + dz * dz;
    const opening =
      !r.collected &&
      dHypot(p.survivor!.velocity.x, p.survivor!.velocity.z) < 0.15 &&
      s.gates.some(g => !g.closedAt && Math.abs(p.transform.x - g.x) < 0.75 && Math.abs(p.transform.z - 15) < 0.8);
    if (around && (!opening || dist(e.transform, around) < 0.15)) {
      this.aroundCourier.delete(e.id);
      around = undefined;
    }
    const t = len2 ? ((p.transform.x - e.transform.x) * dx + (p.transform.z - e.transform.z) * dz) / len2 : 0;
    const clearance = actorRadius(e) + actorRadius(p) + 0.025;
    if (
      opening &&
      !around &&
      dist(e.transform, p.transform) < 2 &&
      t > 0 &&
      t < 1 &&
      dHypot(e.transform.x + t * dx - p.transform.x, e.transform.z + t * dz - p.transform.z) < clearance
    ) {
      const length = Math.sqrt(len2),
        side = e.transform.z >= p.transform.z ? 1 : -1;
      for (const sign of [side, -side]) {
        const candidate = { x: p.transform.x - ((sign * dz) / length) * clearance, z: p.transform.z + ((sign * dx) / length) * clearance };
        if (
          this.w.infected!.nav.clear(candidate.x, candidate.z, actorRadius(e), true) &&
          this.w.solids.clear({ ...candidate, y: e.transform.y }, actorRadius(e), e.id)
        ) {
          around = candidate;
          this.aroundCourier.set(e.id, around);
          break;
        }
      }
    }
    // Crowd-only lane edges keep the column on the track. A follower displaced
    // onto a walkable side walkway uses the courier's route back across that edge.
    const side = Math.abs(e.transform.z - l6.tunnel.z),
      baseNav = this.w.infected!.nav;
    const nav = this.navigationFor(e),
      returning = side > 1.8 && nav !== baseNav;
    // Keep the authored column pace close to the leader, but let separated
    // walkers make up contact instead of forcing the courier to fetch them.
    // A small distance ramp is enough for the long tunnel without changing
    // the pressure, damage, or survivor health rules.
    const gapToSlot = dist(e.transform, goal),
      catchupSpeed = gapToSlot > 1 ? Math.min(5.2, l6.follow.speed + (gapToSlot - 1) * 0.4) : l6.follow.speed;
    if (
      (around || dist(e.transform, goal) > reach + 0.15) &&
      !this.w.followers.move(e, around ?? goal, catchupSpeed, e.civilian!, around ? 0.05 : reach, 1600, nav) &&
      !around &&
      (returning || side > l6.tunnel.width / 2)
    )
      // A side room's long route can exceed the steering budget. Collected walkers
      // return to the nearby track; the unfetched group keeps its authored mouth approach.
      this.w.followers.move(
        e,
        { x: returning ? Math.max(l6.tunnel.start, Math.min(e.transform.x, l6.tunnel.end)) : l6.tunnel.start, z: l6.tunnel.z },
        catchupSpeed,
        e.civilian!,
        reach,
        1600,
        nav,
      );
    this.w.spatial.set(e.id, e.transform.x, e.transform.z);
    return true;
  }
  update(): void {
    const s = this.s,
      w = this.w,
      t = w.tick,
      p = w.entities.get(1)!.transform;
    const k: L6Tick = { s, w, t, p };
    this.shelterPhase(k);
    if (s.phase !== 'retreat' && s.phase !== 'exit') return;
    const { live, healthy, tail, head, behind } = this.retreatPause(k);
    if (!s.injuryLineAt && s.leaderX > 34) {
      s.injuryLineAt = t;
      this.say(1, l6InjuryLines.retreat);
    }
    for (const r of live) {
      const e = w.entities.get(r.id)!;
      if (r.straggler && !r.rejoined && !r.collected && dist(e.transform, p) <= 3) {
        r.collected = true;
        this.say(1, l6InjuryLines.rejoin);
        w.events.emit({ type: 'l6.collected', tick: t, id: r.id });
      }
      // Inside the real column counts too. Combat can displace its head beyond a leader held at the gate:
      // using that scripted leader as the upper bound kept a returned survivor attached for the next fetch.
      if (r.collected && e.transform.x > tail - l6.follow.rejoinM && e.transform.x < head + l6.follow.rejoinM) {
        r.collected = false;
        r.rejoined = true;
        w.events.emit({ type: 'l6.rejoined', tick: t, id: r.id });
      }
      if (e.transform.x >= 263) {
        r.status = 'out';
        w.spatial.delete(e.id);
      }
    }
    this.guide(p);
    this.entryArrivals(k);
    this.retreatWave(k, tail);
    this.retreatGates(k);
    this.retreatCheckpoints(k, live, healthy, tail, behind);
  }
  /** Shelter and first-breach phases: reservations, bangs and breaches, arrivals, opening waves and the hatch entries. */
  private shelterPhase(k: L6Tick): void {
    const { s, w, t } = k;
    s.flashlight = this.mission.state.items.includes('headlamp');
    // Bites use this same reservation as the authored spawns. Turning a
    // bystander must not steal a slot promised to the next breach or hatch.
    const announced =
      (s.entries ?? []).reduce(
        (n, e) =>
          n +
          (e.warnedAt &&
          (!e.closedAt || e.brokenAt) &&
          ((s.phase !== 'retreat' && s.phase !== 'exit') || (l6Doors[e.door].x >= s.leaderX - 20 && l6Doors[e.door].x <= s.leaderX + 40))
            ? e.remaining
            : 0),
        0,
      ) + (s.arrivals?.remaining ?? (s.phase === 'shelter' || s.phase === 'first' ? l6.breach.secondCount : 0));
    w.infected!.population.reserve('L6.arrivals', announced + (s.phase === 'retreat' || s.phase === 'exit' ? l6.pressure.group : 0));
    w.infected!.population.syncTurning();
    // A retry can restore a checkpoint captured on the transition tick. Keep the
    // phase and roster invariant aligned: once retreat has begun, no survivor is
    // allowed to remain in the shelter-only follower state.
    if (s.phase === 'retreat' || s.phase === 'exit') for (const r of s.survivors) if (r.status === 'shelter') this.startWalking(r);
    if (s.phase === 'shelter' && t === s.startAt + 300) this.say(s.survivors.find(r => r.injured)!.id, l6InjuryLines.patient);
    for (const r of this.living()) {
      const e = w.entities.get(r.id);
      if (!e || e.health.current <= 0 || e.civilian?.state === 'finished') {
        r.status = 'dead';
        if (e) this.alarm(e, 'lost');
      } else if (e.infection || e.infected) {
        r.status = 'turned';
        this.alarm(e, 'lost');
      }
    }
    if (!s.firstBang && t >= s.breach1At - 120) {
      s.firstBang = true;
      this.bang(false);
    }
    if (!s.secondBang && t >= s.breach2At - 120) {
      s.secondBang = true;
      this.bang(true);
    }
    if (s.phase === 'shelter' && t >= s.breach1At) this.breach(false);
    if (s.phase === 'first' && t >= s.breach2At) this.breach(true);
    if (s.arrivals && t >= s.arrivals.nextAt) {
      const a = s.arrivals;
      if (this.spawn(1, [a.door++ % 2], 2)) {
        a.remaining--;
        a.nextAt = t + ticks(1.5);
      } else a.nextAt = t + 15;
      if (!a.remaining) delete s.arrivals;
    }
    if (
      s.phase === 'fails' &&
      (t >= s.breach2At + 900 || s.survivors.filter(r => r.status === 'turned' || r.status === 'dead').length >= 3)
    )
      this.abandon();
    // A watched doorway can refuse part of the opening cohort. Keep trying
    // until its eight arrivals have reached a valid off-screen entrance.
    if ((s.phase === 'first' || s.phase === 'fails') && t >= s.nextWave) {
      const door = Math.floor(t / ticks(1)) % 2;
      if (s.spawnLog.filter(e => e.wave === 1).length >= l6.breach.firstCount || this.spawn(1, [door], 1))
        s.nextWave = t + this.holdWaveInterval();
      else s.nextWave = t + 15;
    }
    // A hatch closed before the retreat also shuts off fallback breach spawns.
    for (const entry of s.entries ?? []) {
      const door = l6Doors[entry.door],
        sw = entry.switchId === undefined ? undefined : w.entities.get(entry.switchId);
      if (sw?.interactable && !entry.closedAt && !entry.brokenAt && sw.interactable.completed) {
        entry.closedAt = t;
        entry.hits = l6.hatch.hits;
        entry.nextAt = t + ticks(l6.hatch.safeS);
        this.setHatchBlocked(entry.door, true);
        w.events.emit({
          type: 'barricade.sound',
          tick: t,
          sourceId: sw.id,
          position: { x: door.x, y: 1.2, z: door.z },
          phase: 'brace',
          hp: l6.hatch.hits,
          maxHp: l6.hatch.hits,
        });
      }
      if (sw?.interactable) {
        sw.interactable.enabled = !entry.closedAt && !entry.brokenAt;
        sw.interactable.label = entry.brokenAt ? 'Hatch broken' : entry.closedAt ? 'Hatch closed' : 'Close the hatch';
      }
    }
  }
  /** The walking column's rear and the group pause (named reason, shown after it has held); returns the column bounds. */
  private retreatPause(k: L6Tick) {
    const { s, w, t, p } = k;
    // QA 10-21 #83: the rear is the walking column's (healthy walkers within columnM of the leader). One healthy survivor
    // fighting far back made the whole group wait and sent the courier 70-80 m back through the horde, over and over.
    const live = this.living(),
      healthy = live.filter(r => !r.injured).map(r => w.entities.get(r.id)!),
      column = healthy.filter(e => e.transform.x >= s.leaderX - l6.follow.columnM);
    const tail = column.length
      ? Math.min(...column.map(e => e.transform.x))
      : healthy.length
        ? Math.min(...healthy.map(e => e.transform.x))
        : s.leaderX;
    const head = column.length ? Math.max(s.leaderX, ...column.map(e => e.transform.x)) : s.leaderX;
    const hot = w.infected!.active.some(e => e.health.current > 0 && dist(e.transform, { x: tail, z: 15 }) < 20);
    const atGate = l6.gates.some(x => Math.abs(s.leaderX - x) < 2);
    const rear = hot && dist(p, { x: tail, z: 15 }) > 12,
      behind = live.find(r => r.straggler && !r.rejoined && w.entities.get(r.id)!.transform.x < tail - 4);
    const uncovered = hot && p.x < s.leaderX && dist(p, { x: s.leaderX, z: s.leaderZ }) > 12;
    s.paused = uncovered || (atGate && (rear || !!behind));
    // QA 10-21 #83: a paused group names its reason and the ring leads to it (an injured straggler to fetch, or the rear to cover).
    // QA 10-21 #88: the held-group reason flipped 3x in 3 s (rear cover as infected crossed the 20 m band). Like `strayed`
    // (#84) the shown reason changes only once the new one has held for strayDwellS. The first reason, and fetch -> bring
    // of the same survivor (the courier reached them), show at once.
    const want: L6State['waitFor'] = !s.paused
      ? undefined
      : behind
        ? { kind: behind.collected ? 'bring' : 'fetch', id: behind.id }
        : { kind: 'rear', id: 0 };
    const same = (a: L6State['waitFor'], b: L6State['waitFor']) => a?.kind === b?.kind && a?.id === b?.id;
    if (same(want, s.waitFor) || !s.waitFor || (want?.kind === 'bring' && s.waitFor.kind === 'fetch' && s.waitFor.id === want.id)) {
      s.waitFor = want;
      s.waitFlipAt = 0;
    } else if (!s.waitFlipAt) s.waitFlipAt = t;
    else if (t - s.waitFlipAt >= ticks(l6.follow.strayDwellS)) {
      s.waitFor = want;
      s.waitFlipAt = 0;
    }
    s.tailX = tail;
    this.recycleFallenBehind(tail);
    if (!s.paused) {
      if (s.leaderZ < 15) s.leaderZ = Math.min(15, s.leaderZ + 2.2 / 60);
      else s.leaderX = Math.min(276, s.leaderX + 2.2 / 60);
    }
    return { live, healthy, tail, head, behind };
  }
  /** Telegraphed fixed entrances ahead of the courier: two arrivals together from one side, the opposite lane open. */
  private entryArrivals(k: L6Tick): void {
    const { s, w, t, p } = k;
    // Telegraph a fixed entrance before the courier reaches it. Two arrivals together,
    // from one side/ahead; the opposite escape lane stays open.
    for (const entry of s.entries ?? []) {
      const door = l6Doors[entry.door];
      if (!entry.warnedAt && p.x >= door.x - 28 && p.x < door.x + 8) {
        entry.warnedAt = t;
        entry.nextAt = t + 120;
        w.events.emit({ type: 'l6.bang', tick: t, breach: entry.door + 1, position: door });
      }
      const sw = entry.switchId === undefined ? undefined : w.entities.get(entry.switchId);
      if (entry.warnedAt && (entry.remaining || (entry.closedAt && !entry.brokenAt)) && t >= entry.nextAt) {
        // Arrivals behind a closed hatch bash it once per second (telegraphed rattle and impact) and break through at zero.
        if (entry.closedAt && !entry.brokenAt) {
          entry.hits = (entry.hits ?? l6.hatch.hits) - 1;
          entry.hitAt = t;
          entry.nextAt = t + ticks(l6.hatch.hitS);
          w.events.emit({
            type: 'barricade.sound',
            tick: t,
            sourceId: sw?.id ?? 0,
            position: { x: door.x, y: 1.2, z: door.z },
            phase: entry.hits > 0 ? 'hit' : 'break',
            hp: Math.max(0, entry.hits),
            maxHp: l6.hatch.hits,
          });
          if (entry.hits <= 0) {
            entry.brokenAt = t;
            this.setHatchBlocked(entry.door, false);
            // The authored one-member hatch quota is not duplicated on break;
            // recurring two-member pressure can use the reopened door instead.
            entry.reopenRemaining = 0;
            entry.remaining = Math.max(entry.remaining, entry.reopenRemaining);
            entry.nextAt = t;
            w.events.emit({ type: 'l6.hatch-broken', tick: t, door: entry.door });
          }
        } else {
          const wave = entry.reopenRemaining ? 5 : 4,
            spawned = this.spawn(entry.remaining, [entry.door], wave);
          if (spawned) {
            entry.remaining -= spawned;
            if (wave === 5) entry.reopenRemaining = Math.max(0, (entry.reopenRemaining ?? 0) - spawned);
            entry.nextAt = t + 360;
          } else entry.nextAt = t + 15;
        }
      }
    }
  }
  /** Retreat pressure waves from the next door ahead (doors behind count only near the tail). */
  private retreatWave(k: L6Tick, tail: number): void {
    const { s, t, p } = k;
    if (t >= s.nextWave) {
      s.nextWave = t + ticks(l6.pressure.intervalS);
      const closed = (s.entries ?? []).filter(e => e.closedAt && !e.brokenAt).map(e => e.door);
      const open = (s.entries ?? []).map(e => e.door).filter(door => !closed.includes(door));
      const serviceDoors = open.map(i => ({ d: l6Doors[i], i }));
      const ahead = serviceDoors.filter(({ d }) => d.x >= tail + l6.pressure.aheadM).sort((a, b) => a.d.x - b.d.x);
      // A door behind a closed service gate is sealed off from the column (gate-187 qa:threat: every
      // behind-spawn stranded, 0/5 reachable, 1 attack/min in the retreat). Use only reachable sources.
      // Pressure is directed at the courier, so a closed gate between the
      // source and the courier seals that mouth even when the survivor tail
      // has not crossed it yet.
      const sealed = (x: number) => s.gates.some(g => !!g.closedAt && g.x > x && g.x < p.x);
      const behind = serviceDoors.filter(({ d }) => d.x <= tail - l6.pressure.behindM && !sealed(d.x)).sort((a, b) => b.d.x - a.d.x);
      // With every reachable door shut, the next closed hatch ahead takes the cohort: it bashes the hatch open (8 s).
      const shutAhead = closed
        .map(i => ({ d: l6Doors[i], i }))
        .filter(({ d }) => d.x >= tail + l6.pressure.aheadM)
        .sort((a, b) => a.d.x - b.d.x);
      // Design 11-26 (orchestrator): pressure meets the column head-on from the next door ahead; a door behind
      // counts only within 30 m of the tail (farther chasers walk at the column's pace and never arrive).
      // Every other cohort still takes a close door behind when one exists, so both directions stay live.
      const ordinal = this.s.spawnLog.filter(row => row.wave === 3).length / l6.pressure.group;
      const near = behind.filter(({ d }) => d.x >= tail - 30);
      const ahead2 = [...ahead, ...shutAhead].sort((a, b) => a.d.x - b.d.x);
      const reachable = serviceDoors.filter(({ d }) => !sealed(d.x) && d.x >= tail - 30);
      // The healthy tail can be 25 m behind Marcus and the courier. Choosing
      // the first door relative to that tail put both halves of some cohorts
      // behind the player. Preserve the ahead/behind alternation around the
      // column, but choose the nearest eligible service mouth to the courier
      // within that half so each pair can actually join the retreat pressure.
      const byCourier = (rows: typeof reachable) => rows.slice().sort((a, b) => Math.abs(a.d.x - p.x) - Math.abs(b.d.x - p.x));
      const closest = byCourier(reachable)[0];
      // Keep the authored alternating direction when its door is nearby. When
      // the tail-relative band would select a much farther mouth, use the
      // closest reachable service door so the pair arrives on the live route.
      const source = ordinal % 2 === 1 ? (near[0] ?? ahead2[0]) : (ahead2[0] ?? near[0] ?? closest);
      const sources = source ? Array.from({ length: l6.pressure.group }, () => source.i) : [];
      if (sources.length) {
        const admitted = this.spawn(sources.length, sources, 3);
        if (admitted < sources.length) s.nextWave = t + ticks(5);
      }
    }
  }
  /** The exit and the service gates the column passes. */
  private retreatGates(k: L6Tick): void {
    const { s, w, t, p } = k;
    if (s.phase === 'exit' && s.survivors.some(r => r.status === 'out')) {
      // Keep the escape leg legible while the column passes the open gate one by one.
      this.mission.state.subtitle = { id: 'l6-survivors-safe', text: 'The survivors are safe.', until: t + 120 };
    }
    if (
      !s.pushHintShown &&
      w.props?.items.some(q => q.assetId === 'prop.crates' && q.awake && dist(p, { x: q.pose.p[0], z: q.pose.p[2] }) < 2)
    ) {
      s.pushHintShown = true;
      this.say(1, 'Push the glowing crates onto the line, then press E to brace the gate.');
    }
    for (const gate of s.gates) {
      const e = w.entities.get(gate.id)!;
      const crossed = this.closable(gate);
      // A click on the gate (or its wait spot) asks to close it; the courier closes it on arrival from the far side.
      const click = w.inputFrame.mouseAttack ? (w.inputFrame.aimPoint ?? null) : null;
      if (
        !gate.closedAt &&
        click &&
        ((Math.abs(click.x - gate.x) < 1.6 && Math.abs(click.z - 15) < 1.8) || dist(click, LevelSixSubway.gateWait(gate.x)) < 1.7)
      )
        gate.requested = crossed;
      else if (click || gate.closedAt || !crossed) gate.requested = false;
      const near =
        dist(p, LevelSixSubway.gateWait(gate.x)) < 1.7 ||
        (!!gate.requested && p.x > gate.x + 0.6 && p.x < gate.x + 3.4 && Math.abs(p.z - 15) < 2.6);
      e.interactable!.label = gate.closedAt ? 'Brace service gate' : 'Close service gate';
      e.interactable!.enabled = false;
      if (gate.closedAt && near && w.inputFrame.interact) w.barricades!.braceServiceGate(gate.id);
      if (!gate.closedAt && crossed && near && (gate.hold > 0 || gate.requested || w.inputFrame.interact)) {
        gate.hold++;
        if (gate.hold >= 60 && w.npcs!.companion.insideBeforeClosing({ x: gate.x, z: 15 }, { x: gate.x + 2, z: 15 })) {
          gate.closedAt = t;
          w.barricades!.closeServiceGate(gate.id, Math.round(w.barricades!.dps('infected.runner') * 5 * 10));
          w.events.emit({ type: 'l6.gate-closed', tick: t, id: gate.id });
        }
      } else gate.hold = 0;
    }
  }
  /** Retreat checkpoints: the mid-leg pressure point, each gate with most of the group through, the chokepoint, the platform and the exit. */
  private retreatCheckpoints(
    k: L6Tick,
    live: L6State['survivors'],
    healthy: EntitySnapshot[],
    tail: number,
    behind: L6State['survivors'][number] | undefined,
  ): void {
    const { s, w, t, p } = k;
    // QA 10-21 #87: once the walking column (its healthy tail, #83) is through a gate, a death restarts there with the
    // surviving group (as L7's corridor checkpoints do), not at the shelter with the whole retreat to replay. A healthy
    // survivor left outside the walking column is restored where they were without withholding the checkpoint.
    // `abandon` stays the retry point for the shelter-to-first-gate leg. The respawn anchor is the gate's wait spot.
    // An injured straggler before this gate withholds its snapshot. Once they are through, falling behind the later
    // column must not withhold the gate already passed (fists trace: everyone east of 94, leader at 148, retry at shelter).
    // Fists playtest 10-21 (after gate 150): with 2 left alive, one through and one 50 m back outside the column, the
    // checkpoint was taken; every respawn at 152 had the ring lead 40 m back to that survivor through the horde and the
    // courier died again (~30 s loop). More than half of the living group must be through as well.
    const through = (x: number) => live.filter(r => w.entities.get(r.id)!.transform.x > x + 2).length * 2 > live.length;
    // The first authored gate is 90 m into the retreat. A mortal unarmed
    // courier who reaches the middle of that leg should keep the gained ground
    // on a retry, even if the group is still catching up to the gate.
    if (s.phase === 'retreat' && !s.pressureCheckpoint && p.x >= 60) {
      s.pressureCheckpoint = true;
      this.mission.requestCheckpoint('retreat-pressure', { x: 60, z: 17.3 });
    }
    for (const gate of s.gates) {
      const behindGate = live.some(r => r.straggler && !r.rejoined && w.entities.get(r.id)!.transform.x <= gate.x + 2);
      if (!gate.passed && s.leaderZ >= l6.tunnel.z && healthy.length && tail > gate.x + 2 && !behindGate && through(gate.x)) {
        gate.passed = true;
        this.mission.requestCheckpoint(`gate-${gate.x}`, LevelSixSubway.gateWait(gate.x));
      }
    }
    // Fists playtest 10-21: the courier ran ahead to x 150 with the group 25+ m behind and an injured straggler out at
    // x 125; every death restored that snapshot (horde between courier and group) and respawned at 152, ~18 s apart.
    // The chokepoint checkpoint is taken once the courier is there with the walking column and nobody is out behind.
    if (!s.mid && p.x >= 150 && tail >= p.x - l6.follow.columnM && !behind && through(p.x - l6.follow.columnM)) {
      s.mid = true;
      this.mission.requestCheckpoint('mid-tunnel');
    }
    const exitThrough = (x: number) =>
      live.length === 0 || live.filter(r => w.entities.get(r.id)!.transform.x > x + 2).length * 2 > live.length;
    const exitBehind = live.some(r => w.entities.get(r.id)!.transform.x <= 240 + 2);
    if (!s.platform && p.x >= 240 && !exitBehind && exitThrough(240)) {
      s.platform = true;
      this.mission.requestCheckpoint('exit-platform');
      this.mission.setState('platform', true);
      s.phase = 'exit';
      s.nextWave = t;
    }
    if (s.phase === 'exit' && p.x >= 263) {
      if (!s.exitAt) {
        s.exitAt = t;
        this.mission.state.timeOfDay = 'city-night';
        w.events.emit({ type: 'l6.exit', tick: t });
      }
      const streetClear = s.survivors.filter(r => r.status === 'out').every(r => w.entities.get(r.id)!.transform.x >= 266);
      if (live.length === 0 && streetClear) {
        s.gateAt = t;
        const gate = w.barricades!.spawn({
          id: 'l6-night-exit',
          groupId: 'l6-exit',
          a: { x: 258, z: l6.exit.centerZ - 2.15 },
          b: { x: 258, z: l6.exit.centerZ + 2.15 },
          height: 2.5,
          initialHp: 10000,
        });
        w.entities.get(gate)!.archetype = 'l6.service-gate';
        s.phase = 'done';
        this.mission.setState('exited', true);
      }
    }
  }
  completed(id: string): void {
    if (id === 'shelter' && this.s.phase === 'shelter') this.breach(false);
    if (id === 'stop' && !this.s.abandonAt) {
      if (this.s.phase === 'first') this.breach(true);
      this.abandon();
    }
    if (id === 'retreat') {
      this.s.platform = true;
      this.mission.setState('platform', true);
      if (this.s.phase !== 'done') this.s.phase = 'exit';
    }
    if (id === 'exit') {
      this.s.phase = 'done';
      this.s.gateAt = this.w.tick;
      this.mission.state.timeOfDay = 'city-night';
    }
  }
  advance(): boolean {
    return false;
  }
  result() {
    const s = this.s,
      out = s.survivors.filter(r => r.status === 'out');
    const escapedSurvivors = out.map(r => {
      const e = structuredClone(this.w.entities.get(r.id)!);
      if (e.civilian?.survivor) e.civilian.survivor.injured = r.injured;
      return e;
    });
    return {
      rescued: out.length,
      survivors: out.map(r => r.key),
      survivorsIn: s.survivors.length,
      survivorsLost: s.survivors.filter(r => r.status === 'dead' || r.status === 'turned').length,
      escapedSurvivors,
    };
  }
  /** Locate a regroup or exit-blocking follower without moving the fixed mission destination. */
  static regroupTarget(mission: Mission | null | undefined): EntitySnapshot | undefined {
    const s = mission?.state.l6;
    if (!mission || !s || (s.phase !== 'retreat' && s.phase !== 'exit')) return;
    const p = mission.world.entities.get(1)!.transform;
    const platform = mission.def.anchors['exit-platform'];
    const destination = mission.def.anchors[s.phase === 'retreat' ? 'exit-platform' : 'night-exit'];
    const atDestination = dist(p, destination) <= 3;
    if (!s.strayed && !atDestination) return;
    let nearest: EntitySnapshot | undefined;
    for (const r of s.survivors) {
      const e = mission.world.entities.get(r.id);
      if (r.status !== 'following' || !e || e.hidden || e.health.current <= 0) continue;
      if (atDestination && s.phase === 'retreat' && e.transform.x > platform.x) continue;
      if (e.id === s.alarm?.id) return e;
      if (!nearest || (atDestination ? e.transform.x < nearest.transform.x : dist(e.transform, p) < dist(nearest.transform, p)))
        nearest = e;
    }
    return nearest;
  }
  static text(mission: Mission | null | undefined): string | null {
    const s = mission?.state.l6;
    if (!s || (s.phase !== 'retreat' && s.phase !== 'exit')) return null;
    const target = LevelSixSubway.regroupTarget(mission);
    if (target) {
      const p = mission.world.entities.get(1)!.transform;
      return `Rejoin ${survivorName(target)} · ${Math.ceil(dist(target.transform, p))} m`;
    }
    if (s.strayed) return 'Stay with the group';
    const wait = s.phase === 'retreat' ? s.waitFor : undefined;
    return wait?.kind === 'fetch'
      ? 'The group waits: help the injured survivor who fell behind'
      : wait?.kind === 'bring'
        ? 'Bring the injured survivor back to the group'
        : wait?.kind === 'rear'
          ? 'The group waits: cover the rear from the infected'
          : null;
  }
  /** Stand beyond and beside the 2.2 m opening, leaving both follower lanes clear. */
  static gateWait(x: number): Point {
    return { x: x + 2.4, z: 17.3 };
  }
  gateStatus(id: number): string {
    const gate = this.s.gates.find(g => g.id === id);
    if (!gate) return '';
    const live = this.living(),
      through = live.filter(r => this.w.entities.get(r.id)!.transform.x > gate.x + 2).length;
    return through < live.length
      ? `Let everyone pass · ${through}/${live.length} through`
      : `Everyone through · E or click the gate to close it`;
  }
  /** Infected pressure cap; get-ups hold their living slot. */
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: l6.infected, strict: true } };
  }
  restore(delta: number): void {
    this.aroundCourier.clear();
    const s = this.s;
    // Npcs.restore shifts the actor timers but not these L1 directive clocks.
    // Preserve the remaining assignment/approach duration when rewinding L6.
    for (const id of s.infectedIds) {
      const brain = this.w.entities.get(id)?.infected?.human;
      if (brain) {
        if (brain.focusUntil) brain.focusUntil += delta;
        if (brain.search.until > 0) brain.search.until += delta;
      }
    }
    for (const r of s.survivors) {
      r.straggler = false;
      r.collected = false;
      r.rejoined = true;
    }
    if (s.phase === 'retreat' || s.phase === 'exit') for (const r of s.survivors) if (r.status === 'shelter') this.startWalking(r);
    if (s.waitFor?.kind === 'fetch' || s.waitFor?.kind === 'bring') {
      delete s.waitFor;
      s.waitFlipAt = 0;
    }
    rebaseTicks(s, l6Ticks, delta);
    for (const entry of l6Entries) {
      const restored = s.entries?.find(e => e.door === entry.door);
      this.setHatchBlocked(entry.door, !!restored?.closedAt && !restored.brokenAt);
    }
    this.power();
  }
}

/** Test-only seam: the same LevelSixSubway typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelSixSubway) => target as unknown as { spawn: LevelSixSubway['spawn'] };

/** One L6 tick's state, world, tick and courier pose (`LevelSixSubway.update` steps). */
type L6Tick = { s: L6State; w: LevelSixSubway['mission']['world']; t: number; p: EntitySnapshot['transform'] };
