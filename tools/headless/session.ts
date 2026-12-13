/**
 * The headless game: the browser's per-tick loop (src/game/Game.ts `simTick`) without a renderer, DOM or audio.
 * The world, level assembly, campaign carry-over, mission flow and QA bots are the production code; this file only
 * replaces what a person does with the menus (Begin / Retry / Continue) and the device that produces input frames.
 */
import '../../src/levels/install';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadLevel } from '../sim-runner/load';
import { followFrustum } from '../qa/acceptance/frustum';
import { isLevelId, nextLevel, levelIds, type LevelId } from '../../src/sim/level/level';
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { completePending, preset, newCampaign, type CampaignSave } from '../../src/sim/progression/Campaign';
import { completeCampaignLevel } from '../../src/sim/progression/carryover';
import { decodeSave, encodeSave } from '../../src/sim/progression/Save';
import type { MissionCheckpoint } from '../../src/sim/missions/types';
import type { InputDriver } from '../../src/input/InputDriver';
import { startBot, type BotOptions, type BotPolicy } from '../../src/debug/bot/registry';
import type { InputFrame } from '../../src/core/InputFrame';
import { ControlMapper, validateControls, type Controls } from './controls';
import { Walker } from '../../src/sim/bot/Walker';
import { EventLog, observe, type CompactEvent, type Observation, type ObserveOptions } from './observation';

export interface LoadOptions {
  level: LevelId;
  seed?: number;
  /** Start at an authored checkpoint (Mission.loadCheckpoint, the game's checkpoint restore). */
  checkpoint?: string;
  /** Campaign save: a CampaignSave object or the browser's stored text (localStorage `minor-incident.campaign`). Default:
   *  the level's default preset (what level select uses); L1 starts a new campaign. */
  save?: CampaignSave | string;
  /** Overrides on the save (character is cosmetic; difficulty changes the world). */
  character?: 'female' | 'male';
  difficulty?: 'simple' | 'hard';
  /** Cosmetic outfit tier 0–4 (normally derived from the save's gear); reported in the observation. */
  gearTier?: number;
  /** Mid-level resume snapshot from `snapshot()` (the game's Resume record). */
  resume?: { current: MissionCheckpoint; checkpoint: MissionCheckpoint };
}
/** Stop a multi-tick step early when one of these happens: an event type from the observation's event list, 'phase'
 *  (mission phase changed), 'arrive' (reached `moveTo` within 1 m) or 'death'. */
export type StopReason = string;
export interface StepResult extends Observation {
  /** Ticks actually simulated by this step. */
  ran: number;
  stoppedBy?: string;
}
export interface Snapshot {
  level: LevelId;
  seed: number;
  campaign: CampaignSave;
  resume: { current: MissionCheckpoint; checkpoint: MissionCheckpoint };
}

const doneSet = new Set(['result', 'progression']);

export class HeadlessGame {
  world: SimWorld | null = null;
  campaign: CampaignSave | null = null;
  seed = 1;
  /** Follow-camera spawn frustum, as the browser sets every tick (false = the native QA runner's fallback envelope). */
  frustum = true;
  /** Camera zoom for the spawn frustum (1 = default; the PO plays 1–1.5). */
  zoom = 1;
  observeOptions: ObserveOptions = {};
  private readonly mapper = new ControlMapper();
  private readonly walker = new Walker();
  private readonly events = new EventLog();
  private driver: InputDriver | null = null;
  private wasDead = false;
  private stopCampaign: (() => void)[] = [];
  /** Wall-clock milliseconds spent in ticks: input (agent mapping or bot), spawn frustum and the sim update. */
  simMs = 0;
  ticks = 0;

  async load(options: LoadOptions): Promise<Observation> {
    if (!isLevelId(options.level)) throw new RangeError(`Unknown level: ${String(options.level)} (levels: ${levelIds.join(', ')})`);
    this.dispose();
    this.seed = options.seed ?? 1;
    const save = this.resolveSave(options);
    this.campaign = save;
    const world = await loadLevel(options.level, this.seed, save ?? undefined, 0, {
      ...(options.checkpoint ? { beforeBegin: (w: SimWorld) => w.systems.missions!.loadCheckpoint(options.checkpoint!) } : {}),
    });
    this.world = world;
    if (options.resume) world.systems.missions!.loadResume(structuredClone(options.resume));
    if (options.gearTier !== undefined) {
      const survivor = world.entities.get(1)!.survivor!;
      world.systems.player!.select(survivor.variant, options.gearTier as 0 | 1 | 2 | 3 | 4);
    }
    this.events.attach(world);
    this.watchCampaign(world);
    this.mapper.release();
    this.wasDead = false;
    return this.observe();
  }
  private resolveSave(options: LoadOptions): CampaignSave | null {
    let save: CampaignSave | null;
    if (typeof options.save === 'string') {
      const decoded = decodeSave(options.save);
      if (decoded.status !== 'ok') throw new Error(decoded.status === 'error' ? decoded.message : 'Empty save');
      save = decoded.save;
    } else if (options.save) save = structuredClone(options.save);
    else if (levelPackage(options.level)?.campaign.preset) save = preset(`${options.level}-default`);
    else save = newCampaign(options.character ?? 'female', this.seed);
    if (save && options.character) save.character = options.character;
    if (save && options.difficulty) save.difficulty = options.difficulty;
    return save;
  }
  /** The campaign bookkeeping the browser does around a level (Game.watchCampaign): completion carry-over and weapon finds. */
  private watchCampaign(world: SimWorld): void {
    const save = this.campaign;
    if (!save) return;
    this.stopCampaign = [
      world.events.on('level.completed', event => {
        if (event.type === 'level.completed' && isLevelId(event.id)) completeCampaignLevel(save, event.id, event.result, world);
      }),
      world.events.on('pickup.collected', event => {
        if (event.type === 'pickup.collected' && 'actionId' in event && !save.ownedActions.includes(event.actionId))
          save.ownedActions.push(event.actionId);
      }),
    ];
  }
  private requireWorld(): SimWorld {
    if (!this.world) throw new Error('No level loaded: send load first');
    return this.world;
  }
  observe(): Observation {
    const world = this.requireWorld();
    return observe(world, this.events.drain(), { zoom: this.zoom, ...this.observeOptions });
  }
  /** One browser tick: spawn frustum, the input frame, the sim update and the respawn input release. */
  private tick(frame: (world: SimWorld) => InputFrame, scheme: 'keyboard' | 'mouse-keyboard'): void {
    const world = this.world!;
    const dead = world.entities.get(1)?.survivor?.diedAt != null;
    // Game.simTick: after a respawn, held buttons from the fight before death must not carry over.
    if (this.wasDead && !dead) {
      this.mapper.release();
      world.controls.reset();
    }
    this.wasDead = dead;
    const start = performance.now();
    const input = frame(world);
    if (this.frustum && world.systems.infected && world.entities.get(1)) followFrustum(world, this.zoom);
    world.applyInput(input, scheme);
    world.update();
    this.simMs += performance.now() - start;
    this.ticks++;
  }
  /** Holds `controls` for `ticks` ticks (one-shot keys on the first), then observes. */
  step(raw: Controls | undefined, ticks = 1, until: readonly StopReason[] = []): StepResult {
    this.requireWorld();
    if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > 60 * 60 * 60) throw new RangeError('ticks must be 0..216000');
    const controls = validateControls(raw);
    const routeKey = controls.routeTo ? `${controls.routeTo.x},${controls.routeTo.z}` : '';
    return this.run(ticks, until, controls, first =>
      this.tick(w => {
        const player = w.entities.get(1)!,
          car = w.systems.vehicles?.active != null && player.hidden ? w.entities.get(w.systems.vehicles.active) : null;
        // routeTo: the route planner turns the destination into this tick's stick vector (zero when no route exists).
        const held: Controls = controls.routeTo
          ? { ...controls, move: this.walker.step(w, controls.routeTo, 0.8, routeKey) ?? 'stop', routeTo: undefined }
          : controls;
        return this.mapper.frame(held, { player: player.transform, driving: !!car, vehicleYaw: car?.transform.yaw }, first);
      }, 'mouse-keyboard'),
    );
  }
  /** Runs up to `ticks` ticks, stopping when the level is done or an `until` reason fires. */
  private run(ticks: number, until: readonly StopReason[], controls: Controls, tick: (first: boolean) => void): StepResult {
    const world = this.world!;
    const stop = this.stopper(until, controls);
    let ran = 0,
      stoppedBy: string | undefined;
    try {
      while (ran < ticks) {
        if (doneSet.has(world.systems.missions?.state.phase ?? '')) {
          stoppedBy = 'done';
          break;
        }
        tick(ran === 0);
        ran++;
        stoppedBy = stop.check();
        if (stoppedBy) break;
      }
    } finally {
      stop.dispose();
    }
    return { ...this.observe(), ran, ...(stoppedBy ? { stoppedBy } : {}) };
  }
  private stopper(until: readonly StopReason[], controls: Controls): { check: () => string | undefined; dispose: () => void } {
    if (!until.length) return { check: () => undefined, dispose: () => {} };
    const world = this.world!;
    const types = until.filter(u => u.includes('.'));
    let hit: string | undefined;
    const stops = types.map(type =>
      world.events.on(type as never, (event: { type: string; sourceId?: number }) => {
        // Hits and kills count only when the courier lands them (as in the observation).
        if ((type === 'combat.hit' || type === 'combat.kill') && event.sourceId !== 1) return;
        hit ??= type;
      }),
    );
    const phase = world.systems.missions?.state.phase;
    return {
      check: () => {
        const mission = world.systems.missions;
        let reason = hit;
        if (!reason && until.includes('phase') && mission?.state.phase !== phase) reason = 'phase';
        if (!reason && until.includes('death') && world.entities.get(1)?.survivor?.diedAt != null) reason = 'death';
        const goal = controls.moveTo ?? controls.routeTo;
        if (!reason && until.includes('arrive') && goal) {
          const p = world.entities.get(1)!.transform;
          if (Math.hypot(goal.x - p.x, goal.z - p.z) <= 1) reason = 'arrive';
        }
        return reason;
      },
      dispose: () => stops.forEach(s => s()),
    };
  }
  /** Lets the level's QA bot (the driver the browser's `?bot=` installs) play up to `ticks` ticks or until the level is done. */
  bot(ticks: number, policy: BotPolicy = 'complete', options?: BotOptions, until: readonly StopReason[] = []): StepResult {
    const world = this.requireWorld();
    if (!this.driver) {
      this.driver = startBot(world, policy, options) ?? null;
      if (!this.driver) throw new Error(`No ${policy} bot for ${world.scenario}`);
    }
    return this.run(ticks, until, {}, () => {
      // The browser's Retry button; the bots expect a person to press it.
      if (world.systems.missions?.state.phase === 'retry') world.systems.missions.restore();
      // Game.simTick samples an installed driver every tick, finished or not, with the keyboard scheme.
      this.tick(() => this.driver!.sample(), 'keyboard');
    });
  }
  /** Drops the installed bot so the next `step` is the agent's own input again. */
  releaseBot(): void {
    this.driver?.dispose?.();
    this.driver = null;
    this.world?.clearInput();
  }
  /** The failed-mission Retry button (back to the last checkpoint). */
  retry(): Observation {
    const mission = this.requireWorld().systems.missions;
    if (mission?.state.phase !== 'retry') throw new Error(`retry needs phase retry (phase is ${mission?.state.phase})`);
    mission.restore();
    this.mapper.release();
    return this.observe();
  }
  /** The result screen's Continue button. */
  continue(): Observation {
    const mission = this.requireWorld().systems.missions;
    mission?.continue();
    return this.observe();
  }
  /** Loads the next campaign level with the carried save (Game.continueCampaign after a completion). */
  async next(): Promise<Observation> {
    const world = this.requireWorld(),
      current = world.level?.id;
    if (!current || !doneSet.has(world.systems.missions?.state.phase ?? '')) throw new Error('next needs a completed level');
    const following = nextLevel(current);
    if (!following) throw new Error(`${current} is the last level`);
    const save = structuredClone(this.campaign ?? preset(`${following}-default`));
    if (save.pending) completePending(save);
    return this.load({ level: following, seed: this.seed, save });
  }
  /** Authored checkpoint ids of the loaded level, and the current one. */
  checkpoints(): { ids: string[]; current: string | null } {
    const mission = this.requireWorld().systems.missions!;
    return { ids: [...mission.def.checkpoints], current: mission.state.checkpoint ?? null };
  }
  /** The game's mid-level Resume record plus the campaign: restore it with `load({ ..., resume })`. */
  snapshot(): Snapshot {
    const world = this.requireWorld(),
      mission = world.systems.missions!;
    const resume = mission.saveResume();
    return { level: resume.level, seed: this.seed, campaign: structuredClone(this.campaign ?? preset(`${resume.level}-default`)), resume };
  }
  async restore(snapshot: Snapshot): Promise<Observation> {
    return this.load({ level: snapshot.level, seed: snapshot.seed, save: snapshot.campaign, resume: snapshot.resume });
  }
  /** The campaign save as the browser stores it. */
  saveText(): string {
    if (!this.campaign) throw new Error('No campaign');
    return encodeSave(this.campaign);
  }
  /** Speed of the simulated ticks so far: ticks per wall second and the multiple of real time (60 ticks/s). */
  speed(): { ticks: number; simSeconds: number; wallSeconds: number; ticksPerSecond: number; realtime: number } {
    const wall = this.simMs / 1000;
    const tps = wall > 0 ? this.ticks / wall : 0;
    return {
      ticks: this.ticks,
      simSeconds: Math.round((this.ticks / 60) * 10) / 10,
      wallSeconds: Math.round(wall * 100) / 100,
      ticksPerSecond: Math.round(tps),
      realtime: Math.round((tps / 60) * 10) / 10,
    };
  }
  /** Drained events so far (used by scripted runs that do not observe every step). */
  drainEvents(): CompactEvent[] {
    return this.events.drain();
  }
  dispose(): void {
    this.releaseBot();
    this.stopCampaign.forEach(stop => stop());
    this.stopCampaign = [];
    this.events.detach();
    this.world?.dispose();
    this.world = null;
  }
}
