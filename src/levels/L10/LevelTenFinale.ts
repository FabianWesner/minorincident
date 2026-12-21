import { l10PursuitOf } from './services';
import { CureFront } from './CureFront';
import { LevelTenEpilogue } from './LevelTenEpilogue';
import { finale } from './data/finale';
import { LevelTenStory } from './LevelTenStory';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Mission } from '../../sim/missions/Mission';
import { dHypot } from '../../core/deterministicMath';
import { respawnHold } from '../../sim/missions/Respawn';

/** The four sides of the arena perimeter (axis-aligned sim barriers, drawn by `L10Perimeter`). */
export function perimeterBoxes(c: { x: number; z: number }): { x: number; z: number; halfX: number; halfZ: number }[] {
  // The west side (the approach road) keeps a 12 m gate so infected arriving behind her can still enter; north, south and east are closed.
  const h = finale.perimeterHalf,
    t = 0.25,
    gate = 6,
    seg = (h + t - gate) / 2;
  return [
    { x: c.x, z: c.z - h, halfX: h + t, halfZ: t },
    { x: c.x, z: c.z + h, halfX: h + t, halfZ: t },
    { x: c.x + h, z: c.z, halfX: t, halfZ: h + t },
    { x: c.x - h, z: c.z - gate - seg, halfX: t, halfZ: seg },
    { x: c.x - h, z: c.z + gate + seg, halfX: t, halfZ: seg },
  ];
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
  constructor(private readonly mission: Mission) {
    this.cure = new CureFront(mission);
    this.epilogue = new LevelTenEpilogue(mission);
    this.story = new LevelTenStory(mission);
    const console = mission.def.anchors['cure-console'];
    if (console) mission.placeAnchor('cure-mega', { ...console });
  }
  private perimeterOn: boolean | null = null;
  /** A closed service-fence square around the console (sim barriers; the drawn fence follows `perimeter-up`). */
  private perimeter(up: boolean): void {
    if (this.perimeterOn === up || (this.perimeterOn === null && !up)) {
      this.perimeterOn = up;
      return;
    }
    const { world, state, def } = this.mission,
      c = def.anchors['cure-console'];
    if (!c) return;
    this.perimeterOn = up;
    state.states['perimeter-up'] = up;
    perimeterBoxes(c).forEach((box, i) => {
      const wall = { ...box, y: 1.5, halfY: 1.5 };
      world.solids.setBarrier(`l10.perimeter.${i}`, up ? wall : null);
      world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id: 900880 + i, blocked: up, wall });
    });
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
    if (
      console &&
      !state.states['arena-equipped'] &&
      player.transform.x > console.x - 200 &&
      world.systems.chunks?.resident(console.x, console.z)
    ) {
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
    const perimeterBoss = l10PursuitOf(world)?.entity();
    this.perimeter(
      !!state.states['cure-installed'] &&
        !!console &&
        !!perimeterBoss &&
        (perimeterBoss.health.current <= 0
          ? !!state.states['perimeter-up']
          : dHypot(perimeterBoss.transform.x - console.x, perimeterBoss.transform.z - console.z) <= finale.perimeterArm),
    );
    const pressed = world.inputFrame.interact && !state.states['console-held'];
    state.states['console-held'] = world.inputFrame.interact;
    const boss = l10PursuitOf(world);
    if (boss) {
      const wasDead = state.states['mega-dead'];
      state.states['mega-dead'] = boss.state.id !== 0 && boss.state.mode === 'dead';
      if (!wasDead && state.states['mega-dead'] && state.states['cure-installed'] && console) {
        if (state.states['charge-ready']) this.mission.radio('L10.release');
        // A death on the way back to release must not restart phase three.
        if (player.health.current > 0) this.mission.requestCheckpoint('cure-disperse-ready', { x: console.x + 1, z: console.z });
      }
    }
    if (!console || player.health.current <= 0 || !state.states['cure-installed'] || state.states['cure-released']) return;
    const mega = boss?.entity();
    if (mega && mega.health.current > 0) this.updateMegaPhase(mega, console);
    this.electricGate(console);
    const distance = dHypot(player.transform.x - console.x, player.transform.z - console.z);
    if (distance <= trapRadius && player.transform.y <= 2 && !respawnHold(world) && mega)
      this.consoleTrap(console, mega);
    if (state.steps.hold.status === 'active') {
      const wasReady = state.states['charge-ready'];
      if (!state.states['charge-active'] && pressed && distance <= console.radius) {
        state.states['charge-active'] = true;
        world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'cure-assault-started' });
        return; // Activation is distinct from the 3,600 eligible defend ticks.
      }
      // The respawn's regroup window (the assault admits nobody meanwhile, LevelTenEncounters) never counts as defending.
      if (state.states['charge-active'] && state.counters['charge-ticks'] < cureChargeTicks && distance <= cureChargeRadius && !respawnHold(world)) {
        const charge = ++state.counters['charge-ticks'];
        if (distance <= dischargeRadius) this.consoleDischarge(console, charge);
      }
      state.states['charge-ready'] = state.counters['charge-ticks'] === cureChargeTicks;
      if (state.states['charge-ready'] && !wasReady) {
        // Preserve damage dealt while defending. The checkpoint captures the same stalker's actual state.
        if (state.states['mega-dead']) this.mission.radio('L10.release');
        // Phase-entry checkpoints own the boss state. Death keeps the live
        // charge counter, so finishing a charge must not overwrite that seam.
      }
    }
    if (
      state.steps.release.status === 'active' &&
      pressed &&
      distance <= console.radius &&
      state.states['charge-active'] &&
      state.counters['charge-ticks'] === cureChargeTicks &&
      state.states['mega-dead']
    ) {
      state.states['cure-released'] = true;
      // r31-epilogue P3: Voss's order ends with the release instead of lingering over the dust.
      if (state.subtitle?.id === 'L10.release') state.subtitle = null;
      this.cure.release();
      this.epilogue.gatherCured();
      world.events.emit({ type: 'mission.signal', tick: world.tick, name: 'cure-released' });
    }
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
  /** Short pulses keep the ground lane defensible against the escort. They
   * cost earned charge ticks and cannot repeat during a pause or regroup. */
  private consoleDischarge(at: { x: number; z: number }, charge: number): void {
    if (charge % dischargeInterval) return;
    for (const e of [...this.mission.world.systems.infected!.active]) {
      const t = e.transform;
      if (e.infected?.pursuit || e.health.current <= 0 || e.hidden || t.y > 2 || dHypot(t.x - at.x, t.z - at.z) > dischargeRadius) continue;
      this.electrify(e, at, 'environment.console-discharge', 150);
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
  if (respawnHold(world) && state.counters['charge-ticks'] < cureChargeTicks) return `Get ready · Charge paused · ${progress}`;
  if (at && dHypot(player.transform.x - at.x, player.transform.z - at.z) > cureChargeRadius)
    return `Back to the dispersal console · Charge paused · ${progress}`;
  return `Defend the dispersal console · Charge ${progress}`;
}
