import { megaShowing, megaShowingOf } from './mega/showing';
import { l10PursuitOf } from './services';
import { CureFront } from './CureFront';
import { LevelTenEpilogue } from './LevelTenEpilogue';
import { finale } from './data/finale';
import { LevelTenStory } from './LevelTenStory';
import { FinalePower } from './finaleBeats';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Mission } from '../../sim/missions/Mission';
import { dHypot } from '../../core/deterministicMath';
import { deriveStoryLock } from '../../sim/level/worldFlags';
import { respawnHold } from '../../sim/missions/Respawn';
import { groundBurn } from '../../sim/status/Status';
import { resetMegaPhase } from './mega/phaseReset';

/** The four sides of the arena perimeter (axis-aligned sim barriers, drawn by `L10Perimeter`). */
export function perimeterBoxes(c: { x: number; z: number }): { x: number; z: number; halfX: number; halfZ: number }[] {
  // The west side (the approach road) keeps a 12 m gate; the east side leaves the authored breach slot for the destructible wall piece.
  const h = finale.perimeterHalf,
    t = 0.25,
    gate = 6,
    seg = (h + t - gate) / 2,
    breachHalf = finale.entrance.wallHalfM,
    eastSeg = (h + t - breachHalf) / 2;
  return [
    { x: c.x, z: c.z - h, halfX: h + t, halfZ: t },
    { x: c.x, z: c.z + h, halfX: h + t, halfZ: t },
    { x: c.x + h, z: c.z - breachHalf - eastSeg, halfX: t, halfZ: eastSeg },
    { x: c.x + h, z: c.z + breachHalf + eastSeg, halfX: t, halfZ: eastSeg },
    { x: c.x - h, z: c.z - gate - seg, halfX: t, halfZ: seg },
    { x: c.x - h, z: c.z + gate + seg, halfX: t, halfZ: seg },
  ];
}
/** The temporary sim barrier closing the east breach until the Mega bursts through the wall. */
export function breachBarrier(c: { x: number; z: number }) {
  const h = finale.perimeterHalf;
  return { x: c.x + h, z: c.z, halfX: 0.25, halfZ: finale.entrance.wallHalfM, y: 1.5, halfY: 1.5 };
}
const cureChargeTicks = 3600;
const cureChargeRadius = finale.holdRadius;
const dischargeRadius = 7;
// Include the last few metres of the approach from the installation socket.
// Neither the socket nor the mounted gun lies on the live apron.
const trapRadius = 10;
const dischargeInterval = 5 * 60;
/** The existing mission flags/counter are the entire serialized device predicate.
 * Called in the mission phase, so pause/focus cannot advance a second clock. */
export class LevelTenFinale {
  readonly cure: CureFront;
  readonly epilogue: LevelTenEpilogue;
  readonly story: LevelTenStory;
  readonly power: FinalePower;
  private perimeterOn: boolean | null = null;
  private breachClosed: boolean | null = null;
  constructor(private readonly mission: Mission) {
    this.cure = new CureFront(mission);
    this.epilogue = new LevelTenEpilogue(mission);
    this.story = new LevelTenStory(mission);
    this.power = new FinalePower(mission);
    const console = mission.def.anchors['cure-console'];
    if (console) mission.placeAnchor('cure-mega', { ...console });
    const companion = mission.world.systems.npcs?.companion;
    companion?.events.on('companion.lookout', event => {
      if (event.type !== 'companion.lookout') return;
      if (!mission.state.states['legacy-finale']) this.power.corgiLookout();
    });
  }
  /** After a death retry: release/recreate the authored breaker group and keep the finale beat snapshot coherent. */
  afterRestore(resume: boolean): void {
    if (resume || this.mission.state.states['legacy-finale']) return;
    this.power.afterRestore();
  }
  /** A closed service-fence square around the console (sim barriers; the drawn fence follows `perimeter-up`). */
  private perimeter(up: boolean): void {
    const { world, state, def } = this.mission,
      c = def.anchors['cure-console'];
    if (c) {
      if (this.perimeterOn !== up && !(this.perimeterOn === null && !up)) {
        this.perimeterOn = up;
        state.states['perimeter-up'] = up;
        perimeterBoxes(c).forEach((box, i) => {
          const wall = { ...box, y: 1.5, halfY: 1.5 };
          world.solids.setBarrier(`l10.perimeter.${i}`, up ? wall : null);
          world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id: 900880 + i, blocked: up, wall });
        });
      }
      const closed = up && !state.states['legacy-finale'] && !state.states['mega-arrived'];
      if (c && this.breachClosed !== closed) {
        this.breachClosed = closed;
        const wall = breachBarrier(c);
        world.solids.setBarrier('l10.breach-wall', closed ? wall : null);
        world.events.emit({
          type: 'world.blocker.changed',
          tick: world.tick,
          id: 900890,
          blocked: closed,
          wall,
        });
      }
    }
  }
  update(): void {
    this.story.update();
    const { world, state, def } = this.mission;
    if (state.states['cure-released']) {
      this.perimeter(false);
      this.cure.update();
      this.epilogue.update();
      return;
    }
    const player = world.entities.get(1)!,
      console = def.anchors['cure-console'];
    this.equipArena(player, console);
    if (console && state.states['arena-equipped'] && !state.states['legacy-finale']) this.initBeats(console);
    if (!state.states['legacy-finale']) this.power.update();
    this.updatePerimeter(console);
    const pressed = world.inputFrame.interact && !state.states['console-held'];
    state.states['console-held'] = world.inputFrame.interact;
    const boss = l10PursuitOf(world);
    this.updateBossFlags(boss, player, console);
    if (!console || player.health.current <= 0 || !state.states['cure-installed'] || state.states['cure-released']) return;
    const mega = boss?.entity();
    if (mega && mega.health.current > 0 && (state.states['legacy-finale'] || state.states['mega-arrived']))
      this.updateMegaPhase(mega, console);
    this.electricGate(console);
    const distance = dHypot(player.transform.x - console.x, player.transform.z - console.z);
    if (distance <= trapRadius && player.transform.y <= 2 && !respawnHold(world) && mega)
      this.consoleTrap(console, mega);
    const showing = megaShowingOf(state);
    if (showing && showing.scene !== 'reveal') {
      const over = (showing.elapsed >= megaShowing.least && world.storyLock?.skip) || respawnHold(world);
      state.counters['mega-showing-left'] = over ? 0 : showing.left - 1;
      if (!state.counters['mega-showing-left']) deriveStoryLock(world);
    }
    this.updateHold(console, player, pressed, distance);
    this.updateMegaArrival(mega, console);
    if (
      !state.states['legacy-finale'] &&
      state.states['charge-ready'] &&
      !respawnHold(world) &&
      distance <= dischargeRadius &&
      world.tick % dischargeInterval === 0
    )
      this.dischargeBeat(console);
    this.tryRelease(console, pressed, distance);
  }
  private equipArena(player: EntitySnapshot, console: { x: number; z: number } | undefined): void {
    const { world, state } = this.mission;
    if (
      !console ||
      state.states['arena-equipped'] ||
      player.transform.x <= console.x - 200 ||
      !world.systems.chunks?.resident(console.x, console.z)
    )
      return;
    for (const [i, [dx, dz]] of [
      [24, -4],
      [-18, 10],
    ].entries())
      state.actors[`arena-fuel-${i}`] = world.systems.hazards!.spawn('propane', { x: console.x + dx, z: console.z + dz });
    state.actors['arena-gate-switch'] = world.systems.interactables!.spawn(
      'switch',
      { x: console.x + 10, z: console.z + finale.gateOffsetZ },
      { label: 'Electrify the gate', radius: 2 },
    );
    state.states['arena-equipped'] = true;
  }
  private updatePerimeter(console: { x: number; z: number } | undefined): void {
    const { state, world } = this.mission,
      perimeterBoss = l10PursuitOf(world)?.entity(),
      near = !!console && !!perimeterBoss && dHypot(perimeterBoss.transform.x - console.x, perimeterBoss.transform.z - console.z) <= finale.perimeterArm;
    const up =
      !!state.states['cure-installed'] &&
      !!console &&
      !!perimeterBoss &&
      (perimeterBoss.health.current <= 0 ? !!state.states['perimeter-up'] : state.states['legacy-finale'] ? near : true);
    this.perimeter(up);
  }
  private updateBossFlags(
    boss: ReturnType<typeof l10PursuitOf>,
    player: EntitySnapshot,
    console: { x: number; z: number } | undefined,
  ): void {
    if (!boss) return;
    const { state } = this.mission,
      wasDead = state.states['mega-dead'];
    state.states['mega-dead'] = boss.state.id !== 0 && boss.state.mode === 'dead';
    if (!wasDead && state.states['mega-dead'] && state.states['cure-installed'] && console) {
      if (state.states['charge-ready']) this.mission.radio('L10.release');
      if (player.health.current > 0) {
        state.counters['finale-beat-checkpoint'] = 0;
        this.mission.requestCheckpoint('cure-disperse-ready', { x: console.x + 1, z: console.z });
      }
    }
  }
  /** Fresh finale: stage the Mega offstage and place the breaker props before the install checkpoint is captured. */
  private initBeats(console: { x: number; z: number }): void {
    const { world, state } = this.mission;
    if (!state.states['finale-beats-ready']) state.states['finale-beats-ready'] = true;
    this.power.ensure();
    // Before the finale starts (install step active or cure installed) the pursuit must keep travelling the route in real time.
    if (!state.states['cure-installed'] && state.steps.install.status !== 'active') return;
    const boss = l10PursuitOf(world),
      mega = boss?.entity();
    if (state.states['mega-arrived'] || state.states['mega-dead']) return;
    if (!mega || mega.health.current <= 0) {
      state.states['mega-arrived'] = true;
      return;
    }
    this.placeMega(mega, console, finale.entrance.stage, true);
  }
  private placeMega(
    mega: EntitySnapshot,
    console: { x: number; z: number },
    offset: readonly number[],
    hidden: boolean,
  ): void {
    const { world } = this.mission,
      x = console.x + offset[0],
      z = console.z + offset[1],
      y = 0.7 + (world.systems.districts?.groundHeight(x, z) ?? 0);
    Object.assign(mega.transform, { x, y, z });
    mega.hidden = hidden;
    mega.infected!.hidden = hidden;
    mega.infected!.state = hidden ? 'idle' : 'chase';
    if (mega.combat) mega.combat.attacking = false;
    world.systems.infected?.cancelSpecial(mega.id);
    world.spatial.set(mega.id, x, z);
    const pursuit = l10PursuitOf(world);
    if (pursuit) {
      pursuit.state.x = x;
      pursuit.state.z = z;
    }
  }
  private updateHold(
    console: { x: number; z: number; radius: number },
    player: EntitySnapshot,
    pressed: boolean,
    distance: number,
  ): void {
    const { world, state } = this.mission;
    if (state.steps.hold.status !== 'active' && !state.states['charge-active']) return;
    const wasReady = state.states['charge-ready'];
    if (!state.states['charge-active'] && pressed && distance <= console.radius) {
      state.states['charge-active'] = true;
      world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'cure-assault-started' });
      return;
    }
    // While the Mega stands in the gap the clock stands too: it gets as far as before in the time that is left.
    const paused =
      (state.counters['active-breaker'] ?? 0) > 0 || (state.counters['mega-showing-left'] ?? 0) > megaShowing.entrance - megaShowing.roars.entrance;
    if (
      state.states['charge-active'] &&
      !paused &&
      state.counters['charge-ticks'] < cureChargeTicks &&
      distance <= cureChargeRadius &&
      !respawnHold(world)
    ) {
      const charge = ++state.counters['charge-ticks'];
      if (distance <= dischargeRadius) this.consoleDischarge(console, charge);
    }
    if (state.states['charge-active'] && !paused && !state.states['legacy-finale']) this.maybePowerTrips(console);
    state.states['charge-ready'] = state.counters['charge-ticks'] === cureChargeTicks;
    if (state.states['charge-ready'] && !wasReady && state.states['mega-dead'])
      this.mission.radio('L10.release');
  }
  private maybePowerTrips(console: { x: number; z: number }): void {
    const { state } = this.mission,
      charge = state.counters['charge-ticks'] ?? 0;
    if ((state.counters['active-breaker'] ?? 0) > 0) return;
    for (const [i, trip] of finale.powerTrips.entries()) {
      if (state.states[`breaker-${i + 1}-tripped`] || charge < Math.round(cureChargeTicks * trip.atFraction)) continue;
      state.counters['finale-beat-checkpoint'] = i + 1;
      this.power.trip(i);
      this.mission.requestCheckpoint('cure-disperse-ready', { x: console.x + 1, z: console.z });
      return;
    }
  }
  private updateMegaArrival(mega: EntitySnapshot | null | undefined, console: { x: number; z: number }): void {
    const { world, state } = this.mission;
    if (state.states['legacy-finale']) return;
    if (state.states['mega-dead']) {
      state.states['mega-arrived'] = true;
      return;
    }
    if (!mega || mega.health.current <= 0) return;
    const charge = state.counters['charge-ticks'] ?? 0,
      threshold = Math.round(cureChargeTicks * finale.entrance.atFraction);
    if (!state.states['mega-arrived']) {
      if (state.states['charge-active'] && charge >= threshold) this.burstMega(mega, console);
      else this.placeMega(mega, console, finale.entrance.stage, true);
      return;
    }
    if (state.states['cure-cable-cut'] || respawnHold(world)) return;
    if (dHypot(mega.transform.x - console.x, mega.transform.z - console.z) <= finale.entrance.reachRadiusM)
      this.cutCable(mega, console);
  }
  private burstMega(mega: EntitySnapshot, console: { x: number; z: number }): void {
    const { world, state } = this.mission;
    state.states['mega-arrived'] = true;
    state.counters['finale-beat-checkpoint'] = 3;
    this.placeMega(mega, console, finale.entrance.burst, false);
    resetMegaPhase(world, mega.id, 1);
    const wall = world.systems.destruction?.objects.find(o => o.id === `D-CURE/${finale.entrance.wallPlacement}`);
    if (wall) {
      wall.protected = false;
      world.systems.destruction!.impact(wall.id, 'boss.mega.charge', 100000);
    }
    const wx = console.x + finale.entrance.wall[0],
      wz = console.z + finale.entrance.wall[1];
    world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'explosion', position: { x: wx, y: 1, z: wz }, radius: 4 });
    world.events.emit({ type: 'mega.cue', tick: world.tick, sourceId: mega.id, kind: 'roar', band: 'near' });
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-mega-burst' });
    this.mission.radio('L10.mega-burst');
    this.mission.requestCheckpoint('cure-disperse-ready', { x: console.x + 1, z: console.z });
    state.counters['mega-showing-left'] = megaShowing.entrance;
  }
  private cutCable(mega: EntitySnapshot, console: { x: number; z: number }): void {
    const { world, state } = this.mission;
    state.states['cure-cable-cut'] = true;
    const loss = Math.round(cureChargeTicks * finale.entrance.cableLossFraction);
    state.counters['charge-ticks'] = Math.max(0, (state.counters['charge-ticks'] ?? 0) - loss);
    state.states['charge-ready'] = state.counters['charge-ticks'] === cureChargeTicks;
    world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'electric', position: { ...console, y: 1 }, radius: 3 });
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'l10-cable-cut' });
    this.mission.radio('L10.cable-cut');
    state.counters['mega-showing-left'] = megaShowing.cable;
    if (mega.health.current > 0) {
      world.systems.infected?.cancelSpecial(mega.id);
      if (mega.combat) mega.combat.attacking = false;
    }
  }
  private tryRelease(console: { x: number; z: number; radius: number }, pressed: boolean, distance: number): void {
    const { world, state } = this.mission;
    if (
      state.steps.release.status !== 'active' ||
      !pressed ||
      distance > console.radius ||
      !state.states['charge-active'] ||
      state.counters['charge-ticks'] !== cureChargeTicks ||
      !state.states['mega-dead']
    )
      return;
    state.states['cure-released'] = true;
    if (state.subtitle?.id === 'L10.release') state.subtitle = null;
    this.cure.release();
    this.epilogue.gatherCured();
    world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'cure-released' });
  }
  private updateMegaPhase(mega: EntitySnapshot, console: { x: number; z: number }): void {
    const { world } = this.mission;
    const brain = mega.infected!,
      phase = mega.health.current > mega.health.max * 0.7 ? 1 : mega.health.current > mega.health.max * 0.35 ? 2 : 3;
    if (brain.megaPhase !== phase) {
      world.systems.infected!.cancelSpecial(mega.id);
      brain.megaPhase = phase;
      // A phase can turn beside a detonating tank. Save the fight as it is,
      // but retry at the console rather than inside the captured explosion.
      this.mission.requestCheckpoint('cure-disperse-ready', { x: console.x + 1, z: console.z });
      world.events.emit({ type: 'mission.signal', tick: world.tick, name: `mega-phase-${phase}` });
    }
    brain.megaWeakTicks = Math.max(0, (brain.megaWeakTicks ?? 0) - 1);
    if (phase === 2 && mega.combat!.statuses.some(s => s.kind === 'burning')) {
      const actor = (mega.levelActor ??= {});
      const finale = (actor.l10Finale ??= {});
      finale.megaBurnTicks = Math.min(120, (finale.megaBurnTicks ?? 0) + 1);
      if (finale.megaBurnTicks === 120) finale.armourBroken = true;
    }
  }
  /** The console and gate share the same electric trap. On the ground the
   * courier can bait the Mega onto the live apron once per phase. It takes
   * both of them inside 10 m, leaving the elevated gun as a separate tactic. */
  private consoleTrap(at: { x: number; z: number }, mega: EntitySnapshot): void {
    const { state, world } = this.mission;
    const phase = mega.infected?.megaPhase ?? 0;
    if (mega.health.current <= 0 || phase <= state.counters['console-shock-phase']) return;
    if (world.tick % 60 === 0)
      world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'electric', position: at, radius: trapRadius });
    const t = mega.transform;
    if (t.y > 2 || dHypot(t.x - at.x, t.z - at.z) > trapRadius) return;
    state.counters['console-shock-phase'] = phase;
    this.electrify(mega, at, 'environment.console-discharge', 800);
  }
  /** Short pulses keep the ground lane defensible against the escort and stagger/burn the Mega;
   * fresh finales keep pulsing every 5 s while the charged console holds the courier's 7 m ring. */
  private consoleDischarge(at: { x: number; z: number }, charge: number): void {
    if (charge % dischargeInterval) return;
    this.dischargeBeat(at);
  }
  private dischargeBeat(at: { x: number; z: number }): void {
    const { world } = this.mission;
    for (const e of [...world.systems.infected!.active]) {
      const t = e.transform;
      if (e.health.current <= 0 || e.hidden || t.y > 2 || dHypot(t.x - at.x, t.z - at.z) > dischargeRadius) continue;
      if (e.infected?.pursuit) {
        // Old saves keep the original pulse; fresh finales let the courier lure the Mega into the 7 m discharge ring.
        if (this.mission.state.states['legacy-finale']) continue;
        // The cure pulse staggers and visibly burns the Mega: the courier can lure it into the 7 m discharge ring.
        this.electrify(e, at, 'environment.console-discharge', 150);
        world.systems.combat!.status.apply(e, groundBurn, 1, 'environment.console-discharge');
      } else this.electrify(e, at, 'environment.console-discharge', 150);
    }
  }
  private electrify(entity: EntitySnapshot, at: { x: number; z: number }, actionId: string, base: number): void {
    const { world } = this.mission;
    world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'electric', position: { ...entity.transform }, radius: 2 });
    world.systems.combat!.damage.apply({
      attackId: 0,
      actionId,
      sourceId: 1,
      targetId: entity.id,
      origin: at,
      direction: { x: 0, z: 0 },
      base,
      multiplier: 1,
      type: 'status',
      stagger: 0,
      knockback: 0,
    });
    if (entity.infected?.pursuit && entity.health.current > 0) {
      world.systems.infected!.cancelSpecial(entity.id);
      entity.combat!.staggerUntil = world.tick + 180;
    }
  }
  /** The arena gate switch electrifies the gate once: a Mega that walks into it takes 900 and a long stagger. */
  private electricGate(console: { x: number; z: number }): void {
    const { world, state } = this.mission,
      boss = l10PursuitOf(world);
    const gate = { x: console.x, z: console.z + finale.gateOffsetZ },
      switchOn = world.entities.get(state.actors['arena-gate-switch'])?.interactable?.completed;
    if (switchOn && !state.states['gate-spent']) {
      if (world.tick % 60 === 0) world.events.emit({ type: 'vfx.effect', tick: world.tick, kind: 'electric', position: gate, radius: 4 });
      const entity = boss?.entity();
      if (entity && entity.health.current > 0 && dHypot(entity.transform.x - gate.x, entity.transform.z - gate.z) <= 4) {
        state.states['gate-spent'] = true;
        this.electrify(entity, gate, 'environment.electric-gate', 900);
      }
    }
  }
}

/** Shared by both objective HUDs; presentation never controls the charge clock. */
export function cureFinaleText(mission: Mission | null): string | null {
  const base = cureFinaleBase(mission),
    hint = base ? arenaHint(mission) : null;
  return hint ? `${base} · ${hint}` : base;
}
/** Short tool hints while the Mega fights: a fuel tank next to it, an armed gate. */
function arenaHint(mission: Mission | null): string | null {
  if (!mission) return null;
  const { state, world } = mission,
    mega = l10PursuitOf(world)?.entity();
  if (
    !state.states['arena-equipped'] ||
    !state.states['cure-installed'] ||
    state.states['cure-released'] ||
    !mega ||
    mega.health.current <= 0
  )
    return null;
  if ((mega.infected?.megaPhase ?? 0) > state.counters['console-shock-phase'] && !respawnHold(world))
    return 'Lure the Mega onto the console apron';
  for (const key of ['arena-fuel-0', 'arena-fuel-1']) {
    const tank = world.entities.get(state.actors[key]);
    if (
      tank?.hazard &&
      !tank.hazard.exploded &&
      dHypot(tank.transform.x - mega.transform.x, tank.transform.z - mega.transform.z) <= tank.hazard.radius + 2
    )
      return 'Shoot the fuel tank!';
  }
  const sw = world.entities.get(state.actors['arena-gate-switch'])?.interactable;
  if (sw?.completed && !state.states['gate-spent']) return 'Lure the Mega through the electric gate';
  return null;
}
function cureFinaleBase(mission: Mission | null): string | null {
  if (!mission) return null;
  const { state, world, def } = mission;
  if (state.steps.epilogue?.status === 'active' && state.cureFront)
    return state.cureFront.elapsed < 8 * 60 ? 'Release the cure' : 'Minor Incident';
  if (state.steps.mega.status === 'active' && !state.states['mega-dead']) {
    const at = def.anchors['cure-console'],
      p = world.entities.get(1)!.transform;
    // The Mega is held at the leash edge: tell her to come back only while she is out of the yard and the Mega is not in melee with her.
    return at && dHypot(p.x - at.x, p.z - at.z) > finale.fightRadius && (l10PursuitOf(world)?.distance() ?? Infinity) > 10
      ? 'Back to the dispersal arena · Kill the Mega Alpha'
      : 'Kill the Mega Alpha';
  }
  if (state.steps.hold.status !== 'active') return null;
  if (!state.states['charge-active']) return 'Activate the dispersal console';
  if (state.states['charge-ready'] && !state.states['mega-dead']) return 'Kill the Mega Alpha';
  const at = def.anchors['cure-console'],
    player = world.entities.get(1)!;
  const progress = `${Math.floor(state.counters['charge-ticks'] / 60)}/60 s`;
  if ((state.counters['active-breaker'] ?? 0) > 0) return `Power lost · Reset the breaker · ${progress}`;
  if (respawnHold(world) && state.counters['charge-ticks'] < cureChargeTicks) return `Get ready · Charge paused · ${progress}`;
  if (at && dHypot(player.transform.x - at.x, player.transform.z - at.z) > cureChargeRadius)
    return `Back to the dispersal console · Charge paused · ${progress}`;
  return `Defend the dispersal console · Charge ${progress}`;
}
