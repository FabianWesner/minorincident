import { targetChoice } from '../../sim/ai/infected/targetLock';
import { missionControls } from '../../sim/missions/controls';
import { clearOnNav, findClear } from '../../core/findClear';
import { balancedCrowdModel } from '../../data/crowdAppearance';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { Rng } from '../../core/Rng';
import { emitGunfireEvent } from '../../sim/missions/kit/props';
import { gunfireEventBase } from './ids';
import { l6, l6Entries, l6BreachModels, l6Doors, l6InjuryLines, l6HatchAlphas, l6SpawnCandidates } from './data';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Point } from '../../sim/npc/types';
import type { FollowPlan } from '../../sim/followers/types';
import type { Mission } from '../../sim/missions/Mission';
import { derivePopulationPolicy, type LevelWorldFlags } from '../../sim/level/worldFlags';
import type { L6State } from './state';
import { survivorName } from '../../sim/missions/survivorName';
import { dist, ticks } from '../../core/maths';
import { TickSlot } from '../../core/SimPhase';
import { actorRadius } from '../../sim/world/actorContact';
import { speechBubble } from '../../sim/missions/kit/speechBubble';
import { dHypot } from '../../core/deterministicMath';
import { installEscortAlarm } from '../../sim/npc/escortAlarm';
import { prepareNav, shelterSurvivor, spawnHeadlamp } from './subway/survivors';
import { spawnReservation, breach, abandon, startWalking } from './subway/waves';
import { doorstep, doorWalks, shutDoors, throughDoor } from './subway/doorways';
import { shelterPhase, retreatPause, entryArrivals, retreatWave, retreatGates, retreatCheckpoints } from './subway/phases';

/** Beat controller; all mutable state is checkpointed on the mission. Infection remains the shared outbreak system. */
export class LevelSixSubway {
  private readonly hatchBlockers = new Set<number>();
  private readonly escortAlarm: (entity: EntitySnapshot, kind: 'attack' | 'lost') => void;
  constructor(readonly mission: Mission) {
    this.escortAlarm = installEscortAlarm(
      mission.world,
      () =>
        this.s && {
          survivors: this.s.survivors,
          alarm: this.s.alarm,
          setAlarm: alarm => {
            this.s.alarm = alarm;
          },
        },
      { wait: 'Wait!', attack: 'Survivor under attack! Turn back!', lost: 'Survivor lost!' },
    );
    // Bodies push each other apart after everybody has walked: the walls of the escalator have the last word.
    mission.world.events.on(
      'sim.tick',
      () => {
        if (this.s?.phase !== 'retreat' && this.s?.phase !== 'exit') return;
        for (const { id } of this.living()) this.holdOnStairs(this.w.entities.get(id)!);
      },
      TickSlot.motionPublish,
    );
  }
  alarm(e: EntitySnapshot, kind: 'attack' | 'lost'): void {
    this.escortAlarm(e, kind);
  }

  get w() {
    return this.mission.world;
  }
  /** Nearest clear crowd point. */
  snap(p: Point): Point {
    const at = findClear(p, { from: 0, to: 8, step: 0.5 }, clearOnNav(this.w.systems.infected!.nav, 0.4));
    if (!at) throw new Error(`No clear metro point ${p.x},${p.z}`);
    return at;
  }
  get s() {
    return this.mission.state.l6!;
  }
  prepare(): void {
    const w = this.w,
      rng = new Rng(w.seed, 'l6-story'),
      start = w.tick;
    for (const door of this.hatchBlockers) w.systems.infected!.setInfectedBlocker(920_000 + door, this.hatchWall(door), false);
    this.hatchBlockers.clear();
    prepareNav(this);
    // They come from the far wall of the hall now: the doors give way a little sooner, so that they reach her as they always did.
    const breach1 = start + ticks(Math.max(30, 30 - l6.breach.wayS + rng.next() * 10)),
      breach2 = breach1 + ticks(20 + rng.next() * l6.breach.secondSpreadS);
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
      spawnRefusals: { cap: 0, reserved: 0 },
      flashlight: false,
      mainPower: false,
      emergency: true,
      exitAt: 0,
      gateAt: 0,
      injuryLineAt: 0,
      lastShot: 0,
      mid: false,
      platform: false,
    };
    w.systems.npcs!.setAmbient(0);
    const o = w.systems.npcs!.civilians.outbreak ?? new Outbreak(w, { refuges: [] });
    w.systems.npcs!.civilians.outbreak = o;
    // Outbreak construction restores L1's cap, so apply L6's quality-scaled
    // pressure after creating/reusing it.
    derivePopulationPolicy(w);
    const keys = w.systems.progression?.campaign?.survivors ?? [];
    const carried = w.systems.progression?.campaign?.stationOccupants;
    const count = carried?.length ?? l6.shelter;
    const all = [...Array.from({ length: count }, (_, i) => `shelter-${i}`), ...keys];
    const residents = all.map(
      (key, i) => carried?.[i] ?? w.systems.progression?.campaign?.rescuedSurvivors?.find(e => e.civilian?.survivor?.key === key),
    );
    all.forEach((key, i) => shelterSurvivor(this, key, i, keys, all, residents, o, start));
    for (const x of l6.gates) {
      const id = w.systems.barricades!.spawn({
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
        id = w.systems.interactables!.spawn(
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
      const id = w.systems.hazards!.spawn('fire', at, { radius: 1.3, duration: 7200 });
      w.entities.get(id)!.transform.y = 3.95;
    }
    spawnHeadlamp(this);
    // Initial shelter power (emergency batteries only) is level setup, not a failure: apply it silently
    // (as a tier change does) so the first LightPower sync emits no power.off / lamp.power-off cue at tick 1.
    this.power();
    this.w.systems.lightPower?.install(this.w.systems.districts!);
    this.mission.requestCheckpoint('shelter');
    const medic = this.s.survivors.find(r => r.key === 'rosa') ?? this.s.survivors.find(r => r.routine === 'treat');
    this.say(medic?.id ?? 0, l6InjuryLines.treatment);
    w.events.on('combat.attack', e => {
      if (e.type === 'combat.attack' && e.sourceId === 1 && e.actionId === 'weapon.army-mg' && w.tick - this.s.lastShot >= 30) {
        this.s.lastShot = w.tick;
        emitGunfireEvent(w, e.position, { idBase: gunfireEventBase, slot: 0, radius: 30, holdS: 6 });
      }
    });
  }
  private hatchWall(door: number) {
    const at = l6Doors[door];
    return { x: at.x, y: 1, z: at.z < l6.tunnel.z ? 11.8 : 18.2, halfX: 1.55, halfY: 1, halfZ: 0.18 };
  }
  setHatchBlocked(door: number, blocked: boolean): void {
    const id = 920_000 + door,
      already = this.hatchBlockers.has(door);
    if (blocked && !already) {
      this.w.systems.infected!.setInfectedBlocker(id, this.hatchWall(door), true);
      this.hatchBlockers.add(door);
    } else if (!blocked && already) {
      this.w.systems.infected!.setInfectedBlocker(id, this.hatchWall(door), false);
      this.hatchBlockers.delete(door);
    }
  }
  /** A surviving column speaker for a line: the named actor when alive, else another living survivor; no corpse speech. */
  private speakerFor(id: number): EntitySnapshot | undefined {
    const alive = (e: EntitySnapshot | undefined) =>
      !!e?.civilian && e.health.current > 0 && !e.infected && !e.infection && !e.hidden && e.civilian.state !== 'finished';
    if (id === 1) {
      const player = this.w.entities.get(1);
      return player && player.health.current > 0 ? player : undefined;
    }
    const named = this.w.entities.get(id);
    if (alive(named)) return named;
    for (const r of this.s.survivors) {
      const e = this.w.entities.get(r.id);
      if (alive(e)) return e;
    }
    return undefined;
  }
  say(id: number, text: string): void {
    const speaker = this.speakerFor(id);
    if (!speaker) return;
    const speech = speechBubble(this.w, speaker.id, text, this.w.tick, this.w.tick + ticks(4.5), speaker.transform)!;
    this.s.say = speech.bubble;
    this.w.events.emit(speech.event);
  }
  power(): void {
    const d = this.w.systems.districts!.districts[0];
    d.decay.lights = [
      'shelter-camp',
      'self',
      ...(this.s.mainPower ? ['metro-main'] : []),
      ...(this.s.emergency ? ['metro-emergency'] : []),
    ];
    if (this.w.systems.weather) this.w.systems.weather.powerRevision++;
  }
  bang(second: boolean): void {
    this.w.events.emit({ type: 'l6.bang', tick: this.w.tick, breach: second ? 2 : 1, position: l6Doors[second ? 1 : 0] });
  }
  spawn(n: number, doors: number[], wave: number): number {
    const w = this.w,
      ai = w.systems.infected!,
      o = w.systems.npcs!.civilians.outbreak!;
    let spawned = 0;
    // Saves from before the hold telemetry do not contain this optional ledger.
    this.s.spawnRefusals ??= { cap: 0 };
    this.s.spawnRefusals.reserved ??= 0;
    for (let i = 0; i < n; i++) {
      const reservation = spawnReservation(this, n, i, doors, wave);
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
      const [door] = candidates,
        at = doorstep(this, door);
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
      // PO 12-16 ("Everybody's equally good"): the second breach and the recurring retreat pressure go for the nearest
      // living human, the courier or a survivor, and keep it with the shared target hysteresis (targetLock.ts).
      const nearestHuman =
        wave === 2 || wave === 3
          ? [w.entities.get(1)!, ...this.living().map(r => w.entities.get(r.id)!)]
              .filter(h => h && h.health.current > 0 && !h.hidden)
              .sort((a, b) => dist(a.transform, e.transform) - dist(b.transform, e.transform))[0]
          : undefined;
      const target = nearestHuman ?? groupTarget ?? w.entities.get(1)!;
      const until = w.tick + ticks(wave === 3 ? 120 : wave === 1 || wave === 2 || wave === 4 ? 20 : courierApproach ? 12 : 2);
      ai.press(id, target.id, until, nearestHuman ? targetChoice.switchM : 4);
      ai.rush(id, target.transform, until, true);
      throughDoor(this, door, e);
      spawned++;
      this.s.infectedIds.push(id);
      this.s.spawnLog.push({ id, door, x: e.transform.x, z: e.transform.z, tick: w.tick, wave });
    }
    return spawned;
  }
  living() {
    return this.s.survivors.filter(r => r.status === 'shelter' || r.status === 'following');
  }
  /** A service gate can close once every living survivor is more than 2 m past its line (E24 §5: nobody trapped). One
   * still behind holds it open while within `l6.gate.reachM`; one lost farther back no longer does (PO 12-16). */
  closable(g: { x: number; closedAt: number }): boolean {
    return (
      !g.closedAt &&
      this.living().every(r => {
        const x = this.w.entities.get(r.id)!.transform.x;
        return x > g.x + 2 || x < g.x - l6.gate.reachM;
      })
    );
  }
  /** No survivor or infected stands in the 2.2 m opening (the companion is moved through when the gate shuts). */
  doorwayClear(g: { x: number }): boolean {
    for (const e of this.w.entities.iterate())
      if (
        e.id !== 1 &&
        (e.infected || e.civilian) &&
        e.health.current > 0 &&
        !e.corpse &&
        Math.abs(e.transform.x - g.x) < 0.8 &&
        Math.abs(e.transform.z - 15) < 1.4
      )
        return false;
    return true;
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
      const [stairs, approach] = LevelSixSubway.stairSpots;
      const current = m.anchor('l6-stair');
      const aligned = Math.abs(p.z - stairs.z) <= 0.7;
      // Advance once into the escalator lane. A sidestep must not send us back to the approach.
      if (!current || (current.x === approach.x && aligned)) {
        const spot = aligned ? stairs : approach;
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
      // PO 12-16: the gates close themselves, so the ring stays on the platform.
      m.placeAnchor('l6-next', { ...exit, y: exit.y ?? 0.6, radius: 2 });
    }
    // PO 10-31: the marker is a fixed destination, never a moving group
    // or survivor position. Regroup/rescue wording stays in the objective;
    // navigation keeps the fixed platform or a gate the player can close.
    m.setMarker(s.phase === 'retreat' ? 'l6-next' : 'night-exit');
  }
  /** The column's follow plan (LevelFollowerHooks.plan): authored lane slots, the column pace with its catch-up ramp,
   * stepping round the courier at a gate and the track return. Calm routines and group movement own live civilians only. */
  plan(e: EntitySnapshot): FollowPlan | undefined {
    const s = this.s,
      r = s.survivors.find(r => r.id === e.id);
    if (!r) return undefined;
    if (r.status === 'out') {
      // Stay visible after crossing Northgate: walk clear of the mouth into
      // the night street, then remain with the rescued group for the end shot.
      const slot = e.civilian!.survivor!.slot;
      return {
        mode: 'hold',
        slot: { x: 270 + Math.floor(slot / 6) * 1.2, z: 12 + (slot % 6) * 1.2, reachM: 0.4 },
        pace: { baseMs: l6.follow.speed },
        budget: 1600,
        offGrid: true,
      };
    }
    // The former shelter guard is now part of the moving column. Re-engaging its
    // stationary ally post here made it leave formation to fight tunnel infected.
    if (r.status === 'shelter') return { mode: 'scripted' };
    if (r.status !== 'following') return undefined;
    // When she falls everybody stops where he is: nobody walks on over her.
    if (this.w.entities.get(1)!.health.current <= 0)
      return { mode: 'hold', slot: { x: e.transform.x, z: e.transform.z, reachM: 0.4 }, pace: { baseMs: l6.follow.speed }, budget: 1600 };
    const goal = r.collected ? this.besideHer() : this.fileSlot(e);
    const reach = r.collected ? 1.8 : l6.files.reachM;
    const p = this.w.entities.get(1)!;
    // The courier stands still in an open gate: a walker whose line to its slot crosses her steps round her.
    const opening =
      !r.collected &&
      dHypot(p.survivor!.velocity.x, p.survivor!.velocity.z) < 0.15 &&
      s.gates.some(g => !g.closedAt && Math.abs(p.transform.x - g.x) < 0.75 && Math.abs(p.transform.z - 15) < 0.8);
    // Crowd-only lane edges keep the column on the track. A follower displaced onto a walkable side walkway uses the
    // courier's route back across that edge; a side room's long route can exceed the steering budget, so collected
    // walkers return to the nearby track and the unfetched group keeps its authored mouth approach.
    const side = Math.abs(e.transform.z - l6.tunnel.z),
      nav = this.w.followers.navigationFor(e),
      returning = side > 1.8 && nav !== this.w.systems.infected!.nav;
    return {
      mode: 'column',
      slot: { ...goal, reachM: reach, startM: reach + 0.15 },
      // Injured survivors still walk with the retreating column; separated walkers make up contact on a small
      // distance ramp instead of the courier fetching them.
      // In the tunnel retreat the wider catch-up ramp keeps a walker squeezed by infected near the column median;
      // earlier phases (including the opening stop fight) keep the authored 0.4 m/s ramp.
      pace: { baseMs: l6.follow.speed, ramp: { fromM: 1, perM: s.phase === 'retreat' ? 0.5 : 0.4 }, capMs: 5.2 },
      nav,
      budget: 1600,
      aroundCourier: opening,
      fallback:
        returning || side > l6.tunnel.width / 2
          ? {
              x: returning ? Math.max(l6.tunnel.start, Math.min(e.transform.x, l6.tunnel.end)) : l6.tunnel.start,
              z: l6.tunnel.z,
              reachM: reach,
            }
          : undefined,
    };
  }
  private besideHer(): Point {
    const { x, z } = this.w.entities.get(1)!.transform;
    return { x, z: x < 25 ? z : l6.tunnel.z };
  }
  /** Two files, one along each side of the track: the middle before her stays open to see, shoot and swing through. They
   * draw in to the mouth of a gate, and on the escalator one goes behind the other between its side walls. */
  private fileSlot(e: EntitySnapshot): Point {
    const s = this.s,
      { spacingM, sideM, gateSideM, gateNearM, besideM, roomM, ledgeM } = l6.files,
      stairs = l6.escalator,
      fileOf = (id: number) => this.w.entities.get(id)!.civilian!.survivor!.slot % 2,
      file = fileOf(e.id),
      side = file ? 1 : -1,
      rank = Math.max(
        0,
        this.living()
          .filter(q => fileOf(q.id) === file)
          .findIndex(q => q.id === e.id),
      );
    const x = s.leaderX - (rank + file / 2) * spacingM;
    if (x < 25) return { x, z: s.leaderZ + side * sideM };
    const atGate = s.gates.some(g => Math.min(Math.abs(x - g.x), Math.abs(e.transform.x - g.x)) < gateNearM);
    if (x < l6.tunnel.end - 2) {
      if (atGate) return { x, z: l6.tunnel.z + side * gateSideM };
      const her = this.w.entities.get(1)!.transform,
        room = l6.tunnel.width / 2 - 0.8;
      let z = l6.tunnel.z + side * sideM;
      // While she walks on the ledge beside the track, the file on her side keeps off it from end to end.
      if ((her.z - l6.tunnel.z) * side > 1.8) z = her.z - side * ledgeM;
      // Her own file makes room where she is, and where she will be in a moment.
      const before = e.transform.x - her.x;
      if (before > -besideM && before < besideM * 2 && Math.abs(z - her.z) < roomM) {
        const away = Math.abs(z - her.z) < 0.3 ? -Math.sign(her.z - l6.tunnel.z) || side : Math.sign(z - her.z);
        z = Math.max(l6.tunnel.z - room, Math.min(l6.tunnel.z + room, her.z + away * roomM));
      }
      // First back into the file, then after the one in front: towards a place far ahead he would cross the middle for metres.
      if (Math.abs(e.transform.z - z) <= 0.3) return { x, z };
      const next = { x: Math.min(x, e.transform.x + 1.2), z };
      return this.openWay(e, next) ? next : { x: next.x, z: l6.tunnel.z };
    }
    // Nobody steps onto the escalator past the end of its side wall: first into line before its foot.
    const off = e.transform.x < stairs.from && Math.abs(e.transform.z - l6.tunnel.z) > stairs.half - actorRadius(e) + 0.1;
    return off ? { x: Math.min(x, stairs.from - 0.9), z: l6.tunnel.z } : { x, z: l6.tunnel.z + side * stairs.sideM };
  }
  /** No crate stands between him and there: round one he goes by the middle of the track. */
  private openWay(e: EntitySnapshot, to: Point): boolean {
    const { x, z, y } = e.transform;
    return [0.35, 0.7, 1].every(k => this.w.solids.clear({ x: x + (to.x - x) * k, z: z + (to.z - z) * k, y }, actorRadius(e), e.id, false));
  }
  /** The side walls of the escalator hold whoever the others push against them. */
  private holdOnStairs(e: EntitySnapshot): void {
    const at = e.transform,
      { from, to, half } = l6.escalator,
      over = Math.abs(at.z - l6.tunnel.z) - (half - actorRadius(e));
    if (at.x < from || at.x > to || over <= 0) return;
    // Pushed against the end of the wall he stays before it; between the walls he slides along.
    if (over > 0.25 && at.x < from + actorRadius(e)) at.x = Math.min(at.x, from - 0.02);
    else at.z -= Math.sign(at.z - l6.tunnel.z) * over;
    this.w.spatial.set(e.id, at.x, at.z);
    this.w.solids.wrote(e, 'l6.escalator');
  }
  update(): void {
    const s = this.s,
      w = this.w,
      t = w.tick,
      p = w.entities.get(1)!.transform;
    const k: L6Tick = { s, w, t, p };
    doorWalks(this);
    shelterPhase(this, k);
    if (s.phase !== 'retreat' && s.phase !== 'exit') return;
    const { live, healthy, tail, head, behind } = retreatPause(this, k);
    if (live.length && !s.injuryLineAt && s.leaderX > 34) {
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
    entryArrivals(this, k);
    retreatWave(this, k, tail);
    retreatGates(this, k);
    retreatCheckpoints(this, k, live, healthy, tail, behind);
  }
  completed(id: string): void {
    if (id === 'shelter' && this.s.phase === 'shelter') breach(this, false);
    if (id === 'stop' && !this.s.abandonAt) {
      if (this.s.phase === 'first') breach(this, true);
      abandon(this);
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
  /**
   * QA checkpoint loading (Mission.loadCheckpoint): the retreat checkpoints are taken from positions (retreatCheckpoints), which
   * the objective walk never reaches. Once the retreat has begun, stage the courier and the following group just past the
   * checkpoint's spot (earlier gates and markers count as passed) and take it, as the live retreat would.
   */
  seekCheckpoint(id: string): boolean {
    const s = this.s;
    if (id === 'defence' && s.phase === 'shelter') {
      const waited = s.breach1At - l6.breach.knockTicks - this.w.tick;
      s.startAt -= waited;
      s.breach1At -= waited;
      s.breach2At -= waited;
      this.mission.checkpoint(id);
      return true;
    }
    if (s.phase !== 'retreat') return false;
    const gate = /^gate-(\d+)$/.exec(id);
    const x = id === 'retreat-pressure' ? 60 : id === 'mid-tunnel' ? 150 : id === 'exit-platform' ? 240 : gate ? Number(gate[1]) : NaN;
    if (!Number.isFinite(x)) return false;
    // mid-tunnel (x 150) is gate 150's line: stand at its wait spot, not inside the gate bulkhead (re-review 12-17).
    const at = gate || id === 'mid-tunnel' ? LevelSixSubway.gateWait(x) : { x, z: 17.3 };
    const move = missionControls(this.w).teleport;
    move('player', at);
    // Restore the moving column target too, or every walker heads back to the shelter.
    s.leaderX = at.x;
    s.leaderZ = l6.tunnel.z;
    this.w.entities.get(1)!.transform.yaw = 0; // facing down the tunnel (+x), as the retreat walks
    // The group stands behind the courier in pairs (re-review 12-17: never in front of the first-person eye, >= 1.2 m away).
    this.living().forEach((r, i) => move(r.id, { x: at.x - 1.5 - (i >> 1) * 0.9, z: l6.tunnel.z + (i % 2 ? 1.1 : -1.1) }));
    s.pressureCheckpoint = true;
    for (const g of s.gates) if (g.x <= x) g.passed = true;
    s.mid = x >= 150;
    if (id === 'exit-platform') {
      s.platform = true;
      this.mission.setState('platform', true);
      s.phase = 'exit';
      s.nextWave = this.w.tick;
    }
    this.mission.checkpoint(id, gate ? at : undefined);
    return true;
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
    // Once there she stays there, also where she steps about in a fight: the line must not change with every step.
    const atDestination = dist(p, destination) <= 3 || (p.x > destination.x - 3 && Math.abs(p.z - destination.z) < 8);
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
  /** Whoever is on the last metres to her is waited for; she only goes back to somebody who is far off. */
  static regroupLine(target: EntitySnapshot, p: Point): string {
    const far = dist(target.transform, p);
    return `${far > l6.follow.strayM ? 'Rejoin' : 'Wait for'} ${survivorName(target)} · ${Math.ceil(far)} m`;
  }
  static text(mission: Mission | null | undefined): string | null {
    const s = mission?.state.l6;
    if (!s || (s.phase !== 'retreat' && s.phase !== 'exit')) return null;
    if (!s.survivors.some(r => r.status === 'following')) return null;
    const target = LevelSixSubway.regroupTarget(mission);
    if (target) {
      return LevelSixSubway.regroupLine(target, mission.world.entities.get(1)!.transform);
    }
    if (s.strayed) return 'Stay with the group';
    const wait = s.phase === 'retreat' ? s.waitFor : undefined;
    return wait?.kind === 'fetch'
      ? 'The group waits: help the injured survivor who fell behind'
      : wait?.kind === 'bring'
        ? 'Bring the injured survivor back to the group'
        : wait?.kind === 'rear'
          ? 'The group waits at the gate: help the last ones through'
          : wait?.kind === 'lead'
            ? 'The group waits for you: catch up'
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
    return gate.closedAt
      ? ''
      : through < live.length
        ? `Waiting for the group · ${through}/${live.length} through`
        : this.w.entities.get(1)!.transform.x > gate.x
          ? 'Everyone through · the gate closes behind you'
          : 'Everyone through · go after them';
  }
  /** Infected pressure cap; get-ups hold their living slot. */
  worldFlags(): LevelWorldFlags {
    return { population: { levelCap: l6.infected, strict: true } };
  }
  restore(): void {
    this.w.followers.reset();
    const s = this.s;
    for (const r of s.survivors) {
      r.straggler = false;
      r.collected = false;
      r.rejoined = true;
    }
    if (s.phase === 'retreat' || s.phase === 'exit') for (const r of s.survivors) if (r.status === 'shelter') startWalking(this, r);
    if (s.waitFor?.kind === 'fetch' || s.waitFor?.kind === 'bring') {
      delete s.waitFor;
      s.waitFlipAt = 0;
    }
    for (const entry of l6Entries) {
      const restored = s.entries?.find(e => e.door === entry.door);
      this.setHatchBlocked(entry.door, !!restored?.closedAt && !restored.brokenAt);
    }
    shutDoors(this);
    this.power();
  }
}

/** Test-only seam: the same LevelSixSubway typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: LevelSixSubway) =>
  target as unknown as { spawn: LevelSixSubway['spawn']; guide: LevelSixSubway['guide'] };

/** One L6 tick's state, world, tick and courier pose (`LevelSixSubway.update` steps). */
export type L6Tick = { s: L6State; w: LevelSixSubway['mission']['world']; t: number; p: EntitySnapshot['transform'] };
