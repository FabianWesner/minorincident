import { cloneData } from './core/clone';
import { LevelEightBot } from './debug/bot/LevelEightBot';
import type { LevelSevenBot } from './debug/bot/LevelSevenBot';
import type { LevelNineBot } from './debug/bot/LevelNineBot';
import type { LevelTenBot } from './debug/bot/LevelTenBot';
import { LevelSixBot } from './debug/bot/LevelSixBot';
import type { Inspection } from './debug/Inspection';
import { LevelOneBot } from './debug/bot/LevelOneBot';
import { LevelThreeBot } from './debug/bot/LevelThreeBot';
import { LevelFourBot } from './debug/bot/LevelFourBot';
import { LevelFiveBot } from './debug/bot/LevelFiveBot';
import type { LevelTwoBot } from './debug/bot/LevelTwoBot';
import { LevelTransition, transitionPaint } from './ui/LevelTransition';
import { ScreenFade } from './ui/ScreenFade';
import { GameUI } from './ui/GameUI';
import { debugFlagEnabled } from './ui/debugFlag';
import { CampaignUI } from './ui/CampaignUI';
import {
  completePending,
  newCampaign,
  reservedCampaignIds,
  nextLevelAfter,
  preset,
  type CampaignSave,
  type CampaignSettings,
  type Level,
  type ProgressionPreset,
} from './sim/progression/Campaign';
import { heldAction } from './sim/progression/selection';
import { applyCampaign, campaignLoadout } from './sim/progression/apply';
import { resetCampaignStoryForReplay } from './sim/progression/Campaign';
import { SaveStore } from './sim/progression/Save';
import { completeCampaignLevel } from './sim/progression/carryover';
import type { SurvivorVariant } from './data/survivor';
import type { MissionCheckpoint } from './sim/missions/types';
import { performanceLevels, installPerformanceLevel } from '../tests/fixtures/scenarios/performance';
import { Quality, type QualitySetting } from './core/Quality';
import { PerfOverlay } from './debug/performance/PerfOverlay';
import type { BarricadeBot } from './debug/bot/BarricadeBot';
import { Driver } from './debug/bot/Driver';
import { createViewQa } from './debug/viewQa';
import { AudioService } from './audio/AudioService';
// Adapted from folio-2025 by Bruno Simon (MIT).
import { Matrix4 } from 'three';
import { missionSandbox } from '../tests/fixtures/scenarios/mission-sandbox';
import { resolveCampaignMission } from './sim/missions/campaignMission';
import { levelIds, type LevelId, type LevelPackage } from './sim/missions/level';
import { levelPackage } from './sim/missions/levelRegistry';
import { Combat } from './sim/combat/Combat';
import type { TelemetrySink } from './telemetry/sink';
import { InputSystem } from './input/InputSystem';
import { Clock, SIM_FRAME_BUDGET_MS } from './core/Clock';
import { Services } from './core/Services';
import { Ticker } from './core/Ticker';
import { GameView } from './render/GameView';
import { levelViews } from './levels/views';
import { gpuDeviceLostEvent, gpuErrorEvent } from './render/Renderer';
import { loadLayouts } from './sim/district/layouts';
import type { DistrictLayout, LevelComposition, Tier } from './content/districts/types';
import { SimWorld } from './sim/world/SimWorld';
import { DistrictWorld } from './sim/world/DistrictWorld';
import { loadMeasure } from './assets/loadTiming';
import { assetUrl } from './assets/assetUrl';
import { prefetchLevel } from './assets/prefetch';
import { compositions } from './content/compositions';
import { civilianBakeStats } from './assets/civilianBake';
import { loadGate } from './assets/loadGate';

/** The level after `id` in campaign order; undefined after the last level and for any other id. */
function nextLevelId(id: string): LevelId | undefined {
  const i = levelIds.indexOf(id as LevelId);
  return i < 0 ? undefined : levelIds[i + 1];
}

/** Injected composition root, with staged initialization adapted from Bruno Game.js. Level-agnostic: a level changes what
 * happens here only through its package (LevelPackage.campaign / shell, src/sim/missions/level.ts). */
export class Game {
  readonly quality: Quality;
  private overlay: PerfOverlay | null = null;
  private simulatedFrameMs = 0;
  private restoredWhilePaused = false;
  readonly services = new Services();
  readonly world = this.services.add(new SimWorld());
  readonly clock: Clock;
  readonly view: GameView;
  readonly input: InputSystem;
  readonly audio: AudioService;
  readonly ui: GameUI;
  readonly transition: LevelTransition;
  private readonly screenFade = new ScreenFade();
  readonly ticker = new Ticker();
  campaign: CampaignSave | null = null;
  private appliedCampaign: CampaignSave | null = null;
  /** Anonymous play telemetry (src/telemetry), installed after boot on the live site; null in tests and local dev. */
  telemetry: TelemetrySink | null = null;
  readonly saves = new SaveStore({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key),
  });
  campaignUI!: CampaignUI;
  lastLoad: { dataMs: number; simMs: number; viewMs: number } | null = null;
  inspect: Inspection | null = null;
  driver:
    | LevelTenBot
    | LevelNineBot
    | LevelEightBot
    | LevelSevenBot
    | LevelSixBot
    | BarricadeBot
    | LevelOneBot
    | Driver
    | LevelThreeBot
    | LevelFourBot
    | LevelFiveBot
    | LevelTwoBot
    | null = null;
  frameMs = 0;
  simMs = 0;
  simTicks = 0;
  simWorldMs = 0;
  /** Largest fixed simulation tick in the last render frame; simMs includes every catch-up tick. */
  simTickMs = 0;
  private readonly spawnFrustum = new Matrix4();
  private loading = false;
  private prefetchedMission: object | null = null;
  private completedAt: { target: string; at: number } | null = null;
  private renderedDistricts: SimWorld['districts'] = null;
  private levelQueue: Promise<void> = Promise.resolve();
  /** A heavy next level's immutable layout/nav assembly (LevelShell.heavyLoad), prepared behind the previous level's
   * loading card, then consumed once by the default handover. */
  private preparedNext: {
    id: string;
    source: { composition: LevelComposition; layouts: DistrictLayout[] };
    district: DistrictWorld;
  } | null = null;
  /** Level loaded behind the title/menus (load lane): consumed by the matching loadLevel. */
  private speculative: { id: string; seed: number } | null = null;
  /** A level's warm-up (LevelShell.warmup) runs once per page behind the loading card. */
  private pendingWarmup: {
    id: string;
    run: NonNullable<NonNullable<LevelPackage['shell']>['warmup']>;
    composition: LevelComposition;
    layouts: DistrictLayout[];
    seed: number;
  } | null = null;
  private readonly warmed = new Set<string>();
  private async warmUp(): Promise<void> {
    const pending = this.pendingWarmup;
    this.pendingWarmup = null;
    if (!pending || this.warmed.has(pending.id)) return;
    const start = performance.now();
    await pending.run(pending.composition, pending.layouts, pending.seed);
    this.warmed.add(pending.id);
    loadMeasure(`level:${pending.id}-warmup`, start);
  }
  private speculativeRunning = false;
  /** Focus/visibility loss paused the clock (AudioService host). The pause menu must show once the UI can take it: a loss during
   * a level load (UI on the loading card) used to leave a no-briefing level frozen at tick 0 with no Resume (P0 10-20). */
  private awayPaused = false;
  /** How the current mission level was started (restart replays it; campaign is the state at level start). */
  private levelStart: { id: string; seed?: number; tier?: Tier; campaign: CampaignSave | null; setup?: (world: SimWorld) => void } | null =
    null;
  /** A level pick may arrive before the menu preload finishes its layout/audio awaits. */
  private preloadForeground = false;
  /** Boot-time sound bank load that runs after the title is shown; awaited before the next audio reset. */
  private audioLoad: Promise<void> = Promise.resolve();
  constructor(readonly params: URLSearchParams) {
    const requested = params.get('quality') ?? 'auto';
    if (!['auto', 'high', 'low'].includes(requested)) throw new RangeError('Invalid quality setting');
    this.quality = new Quality(requested as QualitySetting, {
      userAgent: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
      memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    });
    this.clock = new Clock(__QA_HOOKS__ && params.get('test') === '1' ? 20 : 5, SIM_FRAME_BUDGET_MS);
    this.view = this.services.add(new GameView(this.world, this.quality.tier, __QA_HOOKS__ ? createViewQa(params) : null, levelViews));
    this.view.onMissionChange = () => {
      // Begin/retry is a UI handoff. Its synchronous work is not elapsed play
      // time, and the active ticker will render the changed scene next frame.
      this.ticker.reset();
      if (this.world.missions?.state.phase === 'playing') this.view.refreshMissionUI();
      else this.view.update(1);
    };
    this.input = this.services.add(
      new InputSystem(
        this.view.renderer.domElement,
        this.view.camera,
        delta => {
          this.telemetry?.zoom(delta);
          this.view.view.zoom(delta);
        },
        () => this.view.view.azimuth,
      ),
    );
    this.input.cursor.setHeightField((x, z) => this.world.districts?.pavingHeight(x, z) ?? 0);
    this.audio = this.services.add(
      new AudioService(
        this.world,
        {
          settingsChanged: patch => this.campaignSettings(patch),
          pause: () => {
            this.clock.pause();
            this.awayPaused = true;
            this.ui?.pause();
          },
          resume: () => {
            this.ticker.reset();
            this.clock.resume();
            this.ui?.show(null);
          },
          release: () => {
            this.input.clear();
            this.world.clearInput();
            this.ticker.reset();
          },
          readyForBackground: () => !this.loading && this.view.backgroundReady,
          offscreen: p => {
            const q = this.view.project(p.x, p.y ?? 0.7, p.z);
            return Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1 || q[2] > 1;
          },
          project: p => {
            const q = this.view.project(p.x, p.y ?? 0, p.z);
            return { x: (q[0] + 1) / 2, y: (1 - q[1]) / 2 };
          },
        },
        params,
        levelViews,
      ),
    );
    this.ui = new GameUI(this);
    this.transition = new LevelTransition(id => {
      void this.loadLevel(id).catch(() => {});
    });
    this.view.loadProgress = (done, total) => this.transition.shaders(done, total, this.world.scenario ?? '');
    this.audio.graph.setTier(this.quality.tier);
    this.quality.onChange(() => this.applyQuality());
    this.view.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    this.view.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestored);
    this.view.renderer.domElement.addEventListener(gpuDeviceLostEvent, this.deviceLost);
    this.view.renderer.domElement.addEventListener(gpuErrorEvent, this.gpuError);
    this.view.onRenderError = (kind, error) => this.renderError(kind, error);
    document.addEventListener('visibilitychange', this.visibility);
  }
  async init(): Promise<void> {
    await this.services.init();
    this.campaignUI = new CampaignUI(this);
    // The title backdrop does not wait for sound banks: they stream while the player reads the menu.
    const testMode = __QA_HOOKS__ && this.params.get('test') === '1';
    await this.loadScenario(testMode ? 'empty' : 'survivor', Number(this.params.get('seed') ?? 1), !testMode);
    this.world.player?.select(this.params.get('survivor') === 'male' ? 'male' : 'female', 0);
    this.view.update(1);
    this.ui.init();
    const saved = this.saves.load();
    if ((!this.ui.enabled && saved.status !== 'empty') || saved.status === 'error') this.campaignUI.showMenu(saved);
    this.ticker.events.on('frame', ({ seconds }) => {
      this.frameMs = seconds * 1000;
      if (!this.loading) this.campaignUI.update();
      if (!this.loading && this.renderedDistricts !== this.world.districts) this.refreshView();
      // While the warm-up runs behind the briefing only the mission UI updates; the clock waits.
      if (!this.loading && !this.view.contextLost && this.view.warming) this.view.update(1);
      else if (!this.loading && !this.view.contextLost) {
        if (document.hidden) this.clock.pause();
        if (!this.clock.paused) this.awayPaused = false;
        else if (this.awayPaused) this.ui.pause();
        if (!this.clock.paused && !this.inspect?.enabled)
          this.quality.observe(Math.max(this.frameMs, this.simulatedFrameMs), seconds, Boolean(this.world.missions?.state.cinematic));
        // E27 bullet time: big blasts near the player slow the presentation and the fixed-step clock together.
        const slow = this.clock.paused ? 1 : (this.view.vfx?.blasts.timeScale(seconds) ?? 1);
        if (!this.clock.paused) this.view.frame(seconds * slow);
        const start = performance.now(),
          tickBefore = this.world.tick;
        this.simWorldMs = 0;
        this.simTickMs = 0;
        this.clock.advance(seconds * slow, () => this.simTick());
        this.simMs = performance.now() - start;
        this.simTicks = this.world.tick - tickBefore;
        this.inspect?.update(seconds);
        const fade = this.world.level?.shell?.fade?.(this.world);
        this.screenFade.set(fade?.dark || (this.world.trapRescue?.fading ?? false), fade?.dark ? fade.outS : undefined, fade?.inS);
        if (!this.clock.paused || this.restoredWhilePaused || this.inspect?.enabled)
          this.view.update(this.clock.paused ? 1 : this.clock.alpha);
      }
      if (this.loading) this.view.presentLoading();
      if (!this.loading) {
        const level = this.world.level;
        if (level && level.shell?.takeHandOver?.(this.world)) void this.handOver(level.id);
        const mission = this.world.missions,
          next = mission && this.prefetchedMission !== mission ? nextLevelId(mission.def.id) : undefined;
        if (
          mission &&
          next &&
          (levelPackage(mission.def.id)?.shell?.prefetchNextEarly?.(this.world) ||
            ['result', 'progression'].includes(mission.state.phase) ||
            mission.def.finish.some(id => ['active', 'completed'].includes(mission.state.steps[id]?.status ?? '')))
        ) {
          this.prefetchedMission = mission;
          void prefetchLevel(next, 4, this.quality.tier);
        }
      }
      this.ui.update();
      this.overlay?.update(seconds);
    });
    if (__QA_HOOKS__ && this.params.has('perf')) this.overlay = new PerfOverlay(this);
    this.ticker.init();
    // While the player reads the menus, warm the HTTP cache with the level they will most likely start.
    // While the player reads the menus, load the level they will most likely start (a new or continuing
    // campaign) behind the title; other levels only warm the HTTP cache.
    const next = `L${saved.status === 'ok' ? saved.save.unlockedLevel : 1}`,
      first = levelIds[0];
    if (!(__QA_HOOKS__ && this.params.get('test') === '1'))
      void this.audioLoad.then(() =>
        this.preloadForeground
          ? undefined
          : next === first && (!__QA_HOOKS__ || this.params.get('preload') !== '0')
            ? ((this.speculativeRunning = true),
              this.loadLevel(first, { seed: Number(this.params.get('seed') ?? 1) }, undefined, true)
                .catch(error => console.warn(`Speculative ${first} load failed`, error))
                .finally(() => {
                  this.speculativeRunning = false;
                }))
            : prefetchLevel(next, 4, this.quality.tier),
      );
  }
  /** Serialize native-world changes so overlapping API loads cannot leak resources. */
  loadScenario(name: string | null, seed = 1, deferAudio = false): Promise<void> {
    if (name && performanceLevels[name]) return this.loadLevel(performanceLevels[name].level, { seed }, name);
    const load = this.levelQueue.then(async () => {
      this.preparedNext = null;
      this.speculative = null;
      this.levelStart = null;
      this.telemetry?.scenarioUnloaded();
      this.view.missionHidden = false;
      this.view.unfreeze();
      this.loading = true;
      this.restoredWhilePaused = false;
      try {
        await this.audioLoad;
        this.campaign = null;
        this.campaignUI.reset();
        this.audio.reset();
        this.ui.reset();
        if (this.driver instanceof LevelOneBot) this.driver.dispose();
        this.driver = null;
        this.input.reset();
        this.view.reset();
        this.world.reset();
        this.clock.reset();
        if (name !== null) {
          this.world.loadScenario(name, seed);
          if (name === 'survivor') this.world.player?.select(this.params.get('survivor') === 'male' ? 'male' : 'female', 0);
          this.quality.startLevel();
          this.applyQuality();
          if (name === 'mission-sandbox') this.world.loadMission(missionSandbox());
          await this.view.load();
        } else this.view.update();
        this.renderedDistricts = this.world.districts;
        if (deferAudio) this.audioLoad = this.audio.load().catch(error => console.error(error));
        else await this.audio.load();
        this.ui.loaded();
      } finally {
        this.loading = false;
        this.ticker.reset();
      }
    });
    this.levelQueue = load.catch(() => {});
    return load;
  }
  /** E10 composition plus E12 mission briefing; checkpoints restore reached state or reconstruct an authored graph prefix. */
  /** `source`/`setup` (Scene Lab): a prebuilt composition instead of the layout files, and a sim hook after assembly, before the view loads. */
  /** Handover data of a heavy next level (best effort). The layouts download and the synchronous DistrictWorld build run in idle
   * time while the level compiles its shaders (the main thread waits on native links), rather than after the warm-up. */
  private async prepareNext(id: string, level: LevelPackage): Promise<void> {
    const start = performance.now();
    try {
      const source = await loadLayouts(id, undefined, async url => {
        const response = await fetch(assetUrl(url));
        if (!response.ok) throw new Error(`Layout request failed: ${url}`);
        return response.json();
      });
      await new Promise<void>(resolve =>
        typeof requestIdleCallback === 'function' ? requestIdleCallback(() => resolve(), { timeout: 1000 }) : setTimeout(resolve, 0),
      );
      const prepare = level.hooks?.layout?.prepare;
      this.preparedNext = {
        id,
        source,
        district: new DistrictWorld(source.composition, prepare ? prepare(source.layouts, null) : source.layouts, 1),
      };
    } catch {
      /* Best effort: a later handover can use the normal loading path. */
    }
    loadMeasure(`level:${id}-prepare`, start);
  }
  loadLevel(
    id: string,
    opts?: {
      seed?: number;
      tier?: Tier;
      checkpoint?: string;
      progression?: ProgressionPreset;
      source?: { composition: LevelComposition; layouts: DistrictLayout[] };
      setup?: (world: SimWorld) => void;
      record?: boolean;
      resume?: { current: MissionCheckpoint; checkpoint: MissionCheckpoint };
    },
    performanceScenario?: string,
    speculative = false,
  ): Promise<void> {
    // The player picked a level while one loads behind the menus: finish it at full speed.
    if (!speculative) this.takeLoadForeground(id);
    const load = this.levelQueue.then(async () => {
      if (!speculative) {
        this.transition.begin(id);
        await transitionPaint();
      }
      try {
        await this.view.warming;
      } catch (error) {
        if (!speculative) this.transition.fail();
        throw error;
      }
      // A level already loaded behind the menus only needs the campaign, audio and UI steps it skipped.
      const ready = this.speculative;
      if (
        !speculative &&
        ready &&
        ready.id === id &&
        (opts?.seed ?? 1) === ready.seed &&
        !opts?.tier &&
        !opts?.checkpoint &&
        !opts?.progression &&
        !performanceScenario &&
        this.world.missions?.def.id === id
      ) {
        await this.enterPreparedLevel(id, opts);
        return;
      }
      this.speculative = null;
      const level = levelPackage(id),
        heavy = !!level?.shell?.heavyLoad,
        liveResume = !!level?.campaign.resume;
      // The opaque loading card owns this interval and the game clock is paused.
      // Preserve the old picture while using the foreground loading budget.
      if (!speculative && heavy) this.view.freeze();
      this.loading = true;
      this.restoredWhilePaused = false;
      try {
        const loaded = await this.loadLevelSim(id, opts, performanceScenario, speculative, level, heavy, liveResume);
        if (!loaded) return;
        const { start, data, sim, composition, layouts } = loaded;
        const warmup = level?.shell?.warmup;
        this.pendingWarmup = warmup && !this.warmed.has(id) ? { id, run: warmup, composition, layouts, seed: opts?.seed ?? 1 } : null;
        const warming = speculative ? undefined : this.warmUp();
        const nextId = nextLevelId(id),
          nextLevel = nextId && levelPackage(nextId);
        const preparing =
          nextId && nextLevel && nextLevel.shell?.heavyLoad && !opts?.source ? this.prepareNext(nextId, nextLevel) : undefined;
        if (!speculative) this.audio.prefetchLevelBanks();
        if (heavy) await transitionPaint();
        await this.view.load();
        await warming;
        this.renderedDistricts = this.world.districts;
        this.lastLoad = { dataMs: data - start, simMs: sim - data, viewMs: loadMeasure('level:view', sim) - sim };
        if (speculative) {
          this.speculative = { id, seed: opts?.seed ?? 1 };
          this.clock.pause();
        } else await this.loadLevelSound();
        if (preparing) await preparing;
        this.settleLoadedLevel(opts, performanceScenario, level, liveResume);
        if (!speculative) {
          await this.view.renderer.prepareWarmRender(() => {
            this.view.unfreeze();
            this.view.update(1);
          });
          await this.view.renderer.finishWarmUp();
          await transitionPaint();
          loadMeasure(`transition:${id}:first-frame`, start);
          this.firstLevelFrame(id);
        }
      } catch (error) {
        console.error('Level load failed', error);
        if (!speculative) this.transition.fail();
        this.view.unfreeze();
        this.view.missionHidden = false;
        throw error;
      } finally {
        this.loading = false;
        this.ticker.reset();
      }
    });
    this.levelQueue = load.catch(() => {});
    return load;
  }
  /** The foreground load's sound banks and HUD, measured. */
  private async loadLevelSound(): Promise<void> {
    this.transition.update(0.95, 'Preparing sound…');
    const audio = performance.now();
    await this.audio.load();
    loadMeasure('level:audio', audio);
    this.ui.loaded();
    const hud = performance.now();
    await this.ui.prepareHud();
    loadMeasure('level:hud', hud);
  }
  /** The player picked a level while one loads behind the menus: finish it at full speed (no background pacing). */
  private takeLoadForeground(id: string): void {
    this.transition.begin(id);
    if (this.completedAt?.target !== id) this.completedAt = null;
    this.clock.pause();
    this.preloadForeground = true;
    this.view.background = false;
    loadGate.background = false;
    // Still loading or warming: release the pacing; LOD0 streaming (after load) keeps its pacing.
    if (this.speculativeRunning || this.view.warming) loadGate.setPaced(false);
  }
  /** After the view loads: the performance spot, a view-time begin, QA resume snapshots, the restored zoom and the live resume save. */
  private settleLoadedLevel(
    opts: Parameters<Game['loadLevel']>[1],
    performanceScenario: string | undefined,
    level: ReturnType<typeof levelPackage>,
    liveResume: boolean,
  ): void {
    if (performanceScenario && performanceLevels[performanceScenario].spot) this.view.preset(performanceLevels[performanceScenario].spot);
    if (level?.campaign.autoBegin === 'view') this.world.missions?.begin();
    // QA fixtures (tests/fixtures/saves/qa): resume a captured mission snapshot at an arbitrary point (arenas). A level with a
    // live resume record restores that one instead.
    if (opts?.resume && !liveResume && this.world.missions) {
      this.world.missions.begin();
      this.world.missions.loadResume(opts.resume);
    }
    if (liveResume && this.campaign?.cureResume?.cameraZoom !== undefined && !opts?.checkpoint) {
      this.view.advance(0); // Apply the restored held weapon's cap before restoring its zoom.
      this.view.view.zoom(Math.log(this.campaign.cureResume.cameraZoom / this.view.view.getState().targetZoom), true);
      this.view.advance(0);
    }
    if (liveResume && this.campaign) {
      this.watchCampaign();
      this.saveCampaign();
    }
  }
  /** A level already loaded behind the menus only needs the campaign, audio and UI steps it skipped. */
  private async enterPreparedLevel(id: string, opts: Parameters<Game['loadLevel']>[1]): Promise<void> {
    this.speculative = null;
    this.noteLevelStart(id, opts);
    if (this.campaign) {
      this.applyCampaign();
      if (levelPackage(id)?.campaign.startsUnarmed) this.world.combat?.clearLoadout();
      this.watchCampaign();
    }
    this.quality.startLevel();
    this.applyQuality();
    this.view.missionHidden = false;
    await this.view.prepareCharacterVariant();
    await this.warmUp();
    await this.audio.load();
    this.ui.loaded();
    await this.ui.prepareHud();
    await this.view.renderer.prepareWarmRender(() => {
      this.view.unfreeze();
      this.view.update(1);
    });
    await this.view.renderer.finishWarmUp();
    await transitionPaint();
    this.firstLevelFrame(id);
  }
  /** Layouts, the world and its mission, quality and physics for a level load; null when a same-level checkpoint restore finished it. */
  private async loadLevelSim(
    id: string,
    opts: Parameters<Game['loadLevel']>[1],
    performanceScenario: string | undefined,
    speculative: boolean,
    level: ReturnType<typeof levelPackage>,
    heavy: boolean,
    liveResume: boolean,
  ) {
    const prepared = this.preparedNext?.id === id && !opts?.source && !opts?.tier && (opts?.seed ?? 1) === 1 ? this.preparedNext : null;
    this.preparedNext = null;
    if (opts?.progression) this.campaign = preset(opts.progression, this.campaign);
    if (liveResume && !this.campaign) this.campaign = preset(`${id}-default` as ProgressionPreset);
    if (!speculative && !(opts?.checkpoint && this.levelStart?.id === id)) this.noteLevelStart(id, opts, !!performanceScenario);
    if (opts?.checkpoint && this.world.missions?.def.id === id) {
      this.world.missions.loadCheckpoint(opts.checkpoint);
      // Restoring can reveal different actors/LODs. A GPU fence does not
      // wait for their queued asset loads; settle them behind the card.
      await this.view.ready();
      this.view.renderer.nextNodeFrame();
      this.view.update(1);
      await this.view.renderer.finishWarmUp();
      await transitionPaint();
      this.transition.finish();
      return null;
    }
    if (!speculative) this.campaignUI.reset();
    // Keep the current picture (title backdrop) on screen while the level loads and warms up.
    if (speculative) this.view.freeze();
    const start = performance.now();
    const { composition, layouts } =
      opts?.source ??
      prepared?.source ??
      (await loadLayouts(id, opts?.tier, async url => {
        const r = await fetch(assetUrl(url));
        if (!r.ok) throw new Error(`Layout request failed: ${url}`);
        return r.json();
      }));
    const data = loadMeasure('level:layouts', start);
    if (!speculative) this.transition.update(0.1, 'Building the neighborhood…');
    const cosmetic = this.world.entities.get(1)?.survivor;
    const audioWait = performance.now();
    await this.audioLoad;
    loadMeasure('level:boot-audio-wait', audioWait);
    this.audio.reset();
    if (!speculative) this.ui.reset();
    this.view.missionHidden = speculative;
    this.view.background = speculative && !this.preloadForeground;
    if (this.driver instanceof LevelOneBot) this.driver.dispose();
    this.driver = null;
    this.input.reset();
    this.view.reset(
      composition.districts
        .map(d => `${d.id}:${d.origin.join(',')}`)
        .sort()
        .join('|'),
    );
    this.world.reset();
    this.clock.reset();
    if (heavy) await transitionPaint();
    const worldStart = performance.now();
    const carry = level?.campaign.carryIn?.(this.campaign) ?? { aftermath: null };
    this.world.loadComposition(
      composition,
      layouts,
      opts?.seed ?? 1,
      carry.aftermath,
      carry.carriedSurvivors,
      carry.carriedCompanion,
      reservedCampaignIds(id, this.campaign ?? undefined),
      prepared?.district,
    );
    const missionStart = loadMeasure('level:world+nav', worldStart);
    if (heavy) await transitionPaint();
    const quality = this.campaign?.settings.quality ?? this.params.get('quality');
    // Restore the carried tier before assets and pipelines warm up. ui.loaded()
    // reapplies these settings after loading; a tier change there leaves the
    // actual gameplay graph cold (low warmed with the high-tier moon).
    if (quality === 'low' || quality === 'high' || quality === 'auto') this.quality.set(quality);
    if (cosmetic) this.world.player!.select(cosmetic.variant, cosmetic.gearTier);
    this.loadLevelMission(id, level, opts);
    opts?.setup?.(this.world);
    if (this.campaign && !liveResume) this.watchCampaign();
    this.quality.startLevel();
    this.applyQuality();
    if (performanceScenario) installPerformanceLevel(this.world, this.quality.tier, performanceScenario);
    this.world.missions?.prepare();
    // Restore actors/chunks before asset loading and shader warmup see the resident population.
    if (level?.campaign.autoBegin === 'world') this.world.missions?.begin();
    if (liveResume && this.campaign?.cureResume && !opts?.checkpoint) this.world.missions?.loadResume(this.campaign.cureResume);
    const physicsStart = loadMeasure('level:mission+cast', missionStart);
    this.world.physics.prepare();
    loadMeasure('level:physics-prepare', physicsStart);
    if (!speculative) {
      this.transition.update(0.2, 'Loading assets…');
      this.transition.watchAssets();
    }
    const sim = loadMeasure('level:sim', data);
    return { start, data, sim, composition, layouts };
  }
  /** The level package's combat, campaign rack (or its boundary rack) and mission, then its onLoaded hook. */
  private loadLevelMission(id: string, level: ReturnType<typeof levelPackage>, opts: Parameters<Game['loadLevel']>[1]): void {
    if (level) {
      this.world.combat ??= new Combat(this.world, {
        name: id,
        survivor: true,
        combat: true,
        ground: { width: 100, depth: 100 },
        player: { ...this.world.entities.get(1)!.transform },
      });
      if (this.campaign) this.applyCampaign();
      else if (!level.campaign.startsUnarmed) {
        // Direct QA starts have no save: use the level's boundary rack instead of Combat's sandbox weapons.
        const { size, LEFT, RIGHT } = campaignLoadout(preset(`${id}-default` as ProgressionPreset), Number(id.slice(1)));
        this.world.combat.rackCapacity = size;
        this.world.combat.setLoadout(LEFT, RIGHT);
      }
      if (level.campaign.startsUnarmed) this.world.combat.clearLoadout();
      const campaign = resolveCampaignMission(level.id, this.world.districts!);
      const mission = this.world.loadMission(campaign);
      if (opts?.checkpoint) mission.loadCheckpoint(opts.checkpoint);
    }
    if (level?.campaign.onLoaded) {
      level.campaign.onLoaded(this.world);
      this.world.missions!.begin();
    }
  }
  private firstLevelFrame(id: string): void {
    if (this.completedAt?.target === id) loadMeasure(`transition:${id}:complete-to-first-frame`, this.completedAt.at);
    this.completedAt = null;
    this.transition.finish();
    this.telemetry?.levelLoaded(
      this.levelStart
        ? { id: this.levelStart.id, seed: this.levelStart.seed, tier: this.levelStart.tier, campaign: this.levelStart.campaign }
        : null,
    );
  }
  private noteLevelStart(
    id: string,
    opts?: { seed?: number; tier?: Tier; source?: unknown; setup?: (world: SimWorld) => void; record?: boolean },
    perf = false,
  ): void {
    // Scene Lab / test setups are not player runs; the campaign handover's own setup (`record`) is, and a restart repeats it.
    this.levelStart =
      !perf && !opts?.source && (!opts?.setup || opts.record) && levelIds.includes(id as LevelId)
        ? {
            id,
            seed: opts?.seed,
            tier: opts?.tier,
            campaign: this.campaign ? structuredClone(this.campaign) : null,
            setup: opts?.record ? opts.setup : undefined,
          }
        : null;
  }
  get canRestartLevel(): boolean {
    return this.levelStart !== null && !this.loading;
  }
  /** Restart the current level from its very beginning: same level, campaign state and options as at level start (a seedless level draws a new run seed). */
  restartLevel(): Promise<void> {
    const start = this.levelStart;
    if (!start) return Promise.reject(new Error('No level to restart'));
    this.telemetry?.restarting();
    if (start.campaign) this.campaign = structuredClone(start.campaign);
    if (levelPackage(start.id)?.campaign.resume && this.campaign) delete this.campaign.cureResume;
    return this.loadLevel(start.id, { seed: start.seed, tier: start.tier, setup: start.setup, record: !!start.setup });
  }
  async startCampaign(character: SurvivorVariant): Promise<void> {
    this.campaign = newCampaign(character, Number(this.params.get('seed') ?? 1));
    this.campaign.settings = { ...this.audio.settings };
    this.saveCampaign();
    await this.loadLevel(levelIds[0]);
  }
  /** Late levels hand over directly: the next level when it exists, else the credits. */
  private async handOver(finished: LevelId): Promise<void> {
    const save = this.campaign,
      next = nextLevelAfter(Number(finished.slice(1)));
    if (!save) return;
    if (next && compositions[`L${next}`]) await this.continueCampaign(save, next);
    else this.campaignUI.credits(save);
  }
  async continueCampaign(save: CampaignSave, level?: Level): Promise<void> {
    this.campaign = structuredClone(save);
    if (save.pending) {
      completePending(this.campaign);
      this.saveCampaign();
    }
    // ?debug=1 starts locked levels from the level list (PO #76); the save's progress is not changed by it.
    if (level && level > save.unlockedLevel && !(__QA_HOOKS__ && debugFlagEnabled(this.params))) throw new Error('Level is locked');
    const settings = {
      ...save.settings,
      quality:
        save.settings.quality === 'auto'
          ? matchMedia('(pointer:coarse)').matches
            ? ('low' as const)
            : ('high' as const)
          : save.settings.quality,
    };
    this.view.settings(settings);
    this.audio.set(save.settings);
    // Settings can save the previous live world: clear its resume only after those updates.
    // An explicit level is a whole-level restart; the menu's Resume action omits it.
    if (level !== undefined) resetCampaignStoryForReplay(this.campaign);
    await this.loadLevel(`L${level ?? save.unlockedLevel}`);
    this.view.settings(settings);
  }
  applyCampaign(): void {
    if (this.campaign && this.world.player) {
      applyCampaign(this.world, this.campaign);
      this.appliedCampaign = this.campaign;
      this.view.update(1);
    }
  }
  saveCampaign(atCheckpoint = false): boolean {
    if (!this.campaign) return false;
    try {
      const liveCampaign = this.appliedCampaign === this.campaign && !!this.world.progression?.campaign;
      const held = this.world.entities.get(1)?.weapons,
        phase = this.world.missions?.state.phase;
      // New-game and Continue settings may save before their campaign owns the live world.
      if (
        liveCampaign &&
        !this.loading &&
        held &&
        this.world.scenario === `L${this.campaign.unlockedLevel}` &&
        (phase === 'playing' || phase === 'retry')
      ) {
        this.campaign.selectedAction = heldAction(held);
        this.campaign.racks = { LEFT: held.LEFT.rack.map(s => s.id), RIGHT: held.RIGHT.rack.map(s => s.id) };
        for (const id of [...this.campaign.racks.LEFT, ...this.campaign.racks.RIGHT])
          if (!this.campaign.ownedActions.includes(id)) this.campaign.ownedActions.push(id);
      }
      if (liveCampaign)
        levelPackage(this.world.scenario)?.campaign.liveSave?.(this.campaign, this.world, {
          atCheckpoint,
          cameraZoom: () => this.view.view.getState().targetZoom,
        });
      if (liveCampaign) {
        this.world.progression!.campaign = cloneData(this.campaign);
      }
      const saved = this.saves.write(this.campaign);
      if (!saved) console.error('Campaign save failed; continuing with the current game.');
      return saved;
    } catch (error) {
      // Validation and storage failures must not escape a gameplay event (notably
      // settings changes and mission autosaves). SaveStore leaves the previous
      // stored campaign untouched when a candidate is rejected.
      console.error('Campaign save failed; continuing with the current game.', error);
      return false;
    }
  }
  campaignSettings(patch: CampaignSettings): void {
    if (this.campaign) {
      Object.assign(this.campaign.settings, patch);
      this.saveCampaign();
    }
  }
  private watchCampaign(): void {
    const save = this.campaign!;
    const autosave = levelPackage(this.world.scenario)?.campaign.autosave;
    this.world.events.on('level.completed', event => {
      if (event.type !== 'level.completed' || !levelIds.includes(event.id as LevelId)) return;
      completeCampaignLevel(save, Number(event.id.slice(1)) as Level, event.result, this.world);
      this.saveCampaign();
      const next = Number(event.id.slice(1)) + 1;
      this.completedAt = compositions[`L${next}`] ? { target: `L${next}`, at: performance.now() } : null;
      if (compositions[`L${next}`]) void prefetchLevel(`L${next}`, 4, this.quality.tier);
    });
    this.world.events.on('checkpoint.set', () => {
      if (autosave?.checkpointSet) this.saveCampaign(true);
    });
    this.world.events.on('checkpoint.restored', () => {
      const restored = autosave?.checkpointRestored;
      if (restored === true) this.saveCampaign();
      else if (restored && this.world.progression?.campaign) {
        restored(save, this.world.progression.campaign);
        this.saveCampaign();
      }
    });
    this.world.events.on('mission.signal', event => {
      if (event.type === 'mission.signal' && autosave?.signal?.(event.name)) this.saveCampaign();
    });
    this.world.events.on('combat.attack', event => {
      if (event.type === 'combat.attack') save.usage[event.actionId] = (save.usage[event.actionId] ?? 0) + 1;
    });
    this.world.events.on('pickup.collected', event => {
      if (event.type === 'pickup.collected' && 'actionId' in event && !save.ownedActions.includes(event.actionId))
        save.ownedActions.push(event.actionId);
    });
  }
  /** Queue one presentation rebuild when a mission script changes decay. */
  private refreshView(): Promise<void> {
    if (this.loading || this.renderedDistricts === this.world.districts) return this.levelQueue;
    if (this.view.switchPreparedDistrict()) {
      this.renderedDistricts = this.world.districts;
      return this.levelQueue;
    }
    this.loading = true;
    const refresh = this.levelQueue.then(async () => {
      try {
        await this.view.load();
        this.renderedDistricts = this.world.districts;
        this.audio.refreshAcoustics();
      } finally {
        this.loading = false;
        this.ticker.reset();
      }
    });
    this.levelQueue = refresh.catch(() => {});
    return refresh;
  }
  async step(ticks: number): Promise<void> {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('Ticks must be a nonnegative integer');
    await this.levelQueue;
    if (!this.clock.paused) throw new Error('step requires pause()');
    if (!this.world.scenario) throw new Error('step requires a loaded scenario');
    for (let i = 0; i < ticks; i++) this.simTick();
    await this.refreshView();
    this.inspect?.update(0);
    this.view.update(1);
    this.ui.update();
  }
  private wasDead = false;
  private simTick(): void {
    this.input.setDriving(this.world.vehicles?.active != null && !this.world.hooks.courierMode?.(this.world, 'hatch'));
    this.input.setMountedGun(this.world.mountedGun?.mounted === true);
    const mission = this.world.missions,
      at = this.world.entities.get(1)?.transform;
    const missionInteract =
      !!mission &&
      !!at &&
      mission.def.steps.some(
        step =>
          step.type === 'interact' &&
          mission.state.steps[step.id].status === 'active' &&
          Math.hypot(at.x - mission.def.anchors[step.anchor].x, at.z - mission.def.anchors[step.anchor].z) <=
            mission.def.anchors[step.anchor].radius,
      );
    const gun = this.world.mountedGun;
    const gunInteract = !!gun && (gun.mounted || gun.canMount());
    // Retained campaign weapons use Pickups' stand-to-interact hold rather than
    // an Interactable entity. Offer the same action on touch within its 1.5 m reach.
    let pickupInteract = false;
    if (at && this.input.scheme === 'touch')
      for (const e of this.world.entities.iterate()) {
        const pickup = e.pickup;
        if (
          pickup &&
          'actionId' in pickup &&
          pickup.armed &&
          pickup.interactTicks &&
          Math.hypot(at.x - e.transform.x, at.z - e.transform.z) <= 1.5
        ) {
          pickupInteract = true;
          break;
        }
      }
    this.input.touch.setInteractable(
      this.world.vehicles?.canInteract() === true ||
        this.world.level?.shell?.touchInteract?.(this.world) === true ||
        this.world.interactables?.activeId != null ||
        missionInteract ||
        gunInteract ||
        pickupInteract,
    );
    const player = this.world.entities.get(1)?.transform;
    // PO: after a respawn, held buttons/targets/modifiers from the fight before death must not carry over.
    const dead = this.world.entities.get(1)?.survivor?.diedAt != null;
    if (this.wasDead && !dead) {
      this.input.release();
      this.world.controls.reset();
    }
    this.wasDead = dead;
    if (this.driver) {
      const frame = this.driver.sample();
      this.input.tap?.(frame, 'keyboard');
      this.world.applyInput(frame, 'keyboard');
    } else if (this.inspect?.enabled) this.world.clearInput();
    else if (player) {
      this.input.cursor.setGroundHeight(this.world.districts?.groundHeight(player.x, player.z) ?? 0);
      const frame = this.input.sample(player, 1 / 60, this.world.entities.iterate());
      if (frame.pause && this.ui.enabled) {
        this.ui.pause();
        return;
      }
      this.world.applyInput(frame, this.input.feed?.scheme ?? this.input.scheme);
    }
    if (this.world.infected) {
      // The director sees the tick pose of the follow rig, never a render-rate interpolated one and never presentation kicks
      // (pull/shake/roll): spawns must be a function of the recorded inputs alone (telemetry replays).
      const sim = this.view.view.simCamera;
      this.spawnFrustum.multiplyMatrices(sim.projectionMatrix, sim.matrixWorldInverse);
      this.world.infected.director.setFrustum(this.spawnFrustum.elements, sim.position);
    }
    const simStart = performance.now();
    this.world.update();
    const simDt = performance.now() - simStart;
    this.simWorldMs += simDt;
    this.simTickMs = Math.max(this.simTickMs, simDt);
    if (this.ui.enabled) this.ui.hud.onboarding.observe(this.world.inputFrame);
    this.view.advance(1 / 60);
  }
  async screenshotReady(): Promise<void> {
    await this.levelQueue;
    await this.refreshView();
    await this.view.synchronizeInteractions();
    await this.view.ready();
    for (let i = 0; i < 2; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      this.view.update(this.clock.paused ? 1 : this.clock.alpha);
    }
  }
  /** Last-frame counters. With `?profile`, `profile` groups submitted geometry by
   * crowd/buildings/props/other and non-view passes (shadows plus fullscreen FX).
   * CPU timers cover presentation updates and renderer submission/driver waits;
   * they are not GPU timer queries. Without profiling, the extra timers stay zero.
   * `infected.liveCount` is the director cap count (including reserved recoveries),
   * while `infected.count` also includes settled bodies still in the active pool.
   * `firstLiveId` and beat counters avoid full debug snapshots in frame probes. */
  perf() {
    const info = this.view.renderer.info;
    return {
      chunkResidency: this.world.chunks?.stats() ?? null,
      terrain: this.view.terrainPerf(),
      infected: this.world.infected
        ? {
            count: this.world.infected.active.length,
            liveCount: this.world.infected.population.living,
            firstLiveId: this.world.infected.active.find(e => e.health.current > 0)?.id ?? null,
            available: this.world.infected.pool.length,
          }
        : null,
      effects: this.view.effectPerf(),
      nodeBuildMaterials: { ...this.view.renderer.nodeBuildMaterials },
      crowdPreparation: { ...civilianBakeStats },
      nodeBuilds: this.view.renderer.nodeBuilds,
      profile: this.view.renderer.profile,
      profileAssets: this.view.renderer.profileAssets,
      updateCpuMs: this.view.updateCpuMs,
      renderCpuMs: this.view.renderCpuMs,
      propUploads: this.view.propUploads,
      awakeProps: this.world.props?.items.filter(p => p.awake).length ?? 0,
      fps: this.frameMs ? 1000 / this.frameMs : 0,
      frameMs: this.frameMs,
      simMs: this.simMs,
      simTicks: this.simTicks,
      simWorldMs: this.simWorldMs,
      simTickMs: this.simTickMs,
      uiMs: this.ui.updateMs,
      drawCalls: info.render.drawCalls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      entities: this.world.entities.size,
      backend: this.view.renderer.selectedBackend,
      loadTiming: this.lastLoad,
      quality: this.quality.snapshot(),
      renderedFrames: this.view.renderedFrames,
      renderErrors: this.view.renderErrors,
      lastRenderError: this.view.lastRenderError,
      contextLost: this.view.contextLost,
      paused: this.clock.paused,
      heapBytes: (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null,
      lighting: this.view.lightingPerf(),
    };
  }
  /** Debug-only synthetic GPU cost. It changes the quality observation, never sim time. */
  simulateFrameCost(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid frame cost');
    this.simulatedFrameMs = ms;
  }
  setQuality(setting: QualitySetting): void {
    this.quality.set(setting);
  }
  private applyQuality(): void {
    this.view.setQuality(this.quality.tier);
    this.audio.graph.setTier(this.quality.tier);
    // The simulation has no quality tier. These two refreshes are what a quality change always did to it (kept as is).
    this.world.chunks?.update();
    if (this.world.districts) this.world.npcs?.resetAmbient();
  }
  private readonly visibility = (): void => {
    if (document.hidden) {
      this.clock.pause();
      this.input.clear();
      this.world.clearInput();
      this.ticker.reset();
    }
  };
  private readonly contextLost = (event: Event): void => {
    event.preventDefault();
    this.view.contextLost = true;
    this.view.retireLostRenderer();
    this.clock.pause();
    this.awayPaused = true;
    this.input.clear();
    this.world.clearInput();
  };
  /** Q-197: a lost WebGPU device froze the view for good while the sim, HUD and radar ran on. Recover like a WebGL
   * context loss: pause, retire the renderer and build a new device on the same canvas. After a second loss in one
   * session, the rebuild uses WebGL2 (a GPU process that keeps dropping WebGPU devices would loop otherwise). */
  private deviceLosses = 0;
  private readonly deviceLost = (event: Event): void => {
    const detail = (event as CustomEvent<{ message?: string; reason?: string | null }>).detail;
    this.renderError('device-lost', new Error(`${detail?.reason ?? 'unknown'}: ${detail?.message ?? ''}`));
    if (this.view.contextLost) return;
    if (++this.deviceLosses >= 2) this.params.set('renderer', 'webgl');
    this.contextLost(event);
    this.contextRestored();
  };
  /** Uncaptured GPU errors drop that frame's whole command buffer. Repeating every frame for 2 s is a stuck view:
   * rebuild the renderer as after a device loss. Isolated errors are only reported. */
  private gpuErrors = { first: 0, count: 0, frames: 0 };
  private readonly gpuError = (event: Event): void => {
    const detail = (event as CustomEvent<{ type?: string; message?: string }>).detail;
    const now = performance.now(),
      errors = this.gpuErrors;
    if (now - errors.first > 2000) {
      errors.first = now;
      errors.count = 0;
      errors.frames = this.view.renderedFrames;
    }
    this.renderError('gpu-error', new Error(`${detail?.type ?? 'GPUError'}: ${detail?.message ?? ''}`));
    if (++errors.count >= 60 && this.view.renderedFrames - errors.frames >= 60 && !this.view.contextLost) {
      errors.first = 0;
      this.deviceLost(new CustomEvent(gpuDeviceLostEvent, { detail: { reason: 'stuck', message: detail?.message } }));
    }
  };
  private readonly reportedRenderErrors = new Set<string>();
  /** Render failures are logged once per kind and message and counted in telemetry; the frame loop always goes on. */
  private renderError(kind: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error),
      key = `${kind}:${message}`;
    if (this.reportedRenderErrors.has(key) || this.reportedRenderErrors.size > 50) return;
    this.reportedRenderErrors.add(key);
    // A lost device is recovered below (a warning); anything else is a real render bug.
    if (kind === 'device-lost') console.warn(`Render ${kind}, rebuilding the renderer:`, error);
    else console.error(`Render ${kind}:`, error);
    this.telemetry?.renderError(kind, message);
  }
  private readonly contextRestored = (): void => {
    const restore = this.levelQueue.then(async () => {
      this.loading = true;
      try {
        await this.view.restoreContext();
        this.restoredWhilePaused = true;
      } finally {
        this.loading = false;
        this.clock.pause();
        this.ticker.reset();
      }
    });
    this.levelQueue = restore.catch(error => console.error(error));
  };
  dispose(): void {
    this.inspect?.dispose();
    if (this.driver instanceof LevelOneBot) this.driver.dispose();
    this.campaignUI?.dispose();
    this.ui.dispose();
    this.transition.dispose();
    document.removeEventListener('visibilitychange', this.visibility);
    this.view.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    this.view.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestored);
    this.view.renderer.domElement.removeEventListener(gpuDeviceLostEvent, this.deviceLost);
    this.view.renderer.domElement.removeEventListener(gpuErrorEvent, this.gpuError);
    this.overlay?.dispose();
    this.quality.dispose();
    this.ticker.dispose();
    this.clock.dispose();
    this.services.dispose();
  }
}
