/** Civilian crowd streaming, model residency, hero selection and batch coordination. */
import type { QualityTier } from '../../core/Quality';
import { viewProbes } from '../../presentation/ViewQa';
import { viewConfigOf } from '../../presentation/levelPresentation';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
import { CrowdVisibility } from '../CrowdVisibility';
import { portraitPixels } from '../lodPolicy';
import { CrowdFootwork } from '../characters/CrowdFootwork';
import { InfectedMoves } from '../characters/InfectedMoves';
import { GaitPhase } from '../characters/GaitPhase';
import { Group, Vector3 } from 'three/webgpu';
import type { Materials } from '../Materials';
import { AssetRegistry } from '../assets/registry';
import { coreCivilianModels } from '../../data/npcs';
import type { SimWorld } from '../../sim/root/SimWorld';
import { RoutineProps } from './RoutineProps';
import { MotionPresentation, crowdTurnRate } from '../characters/MotionPresentation';
import { loadMeasure } from '../../assets/loadTiming';
import { keepsLook } from '../../sim/outbreak/appearance';
import type { EntitySnapshot } from '../../sim/world/types';
import { EntityCache } from '../EntityCache';
import { assetView } from '../../assets/viewTraits';
import { noFigures, ConversationPosition, crowdModelOf, lookModelOf } from './civilian/shared';
import { CivilianBatch } from './civilian/CivilianBatch';
export class CivilianCrowd extends Group {
  private readonly batches: CivilianBatch[];
  private readonly props: RoutineProps;
  set benchTime(seconds: number) { this.props.benchTime = seconds; }
  setPreferredProps(props: ReadonlyMap<number, import('../../sim/npc/types').CivilianProp>): void { this.props.preferred = props; }
  setConversationObstacles(points: ReadonlyMap<number, readonly { x: number; z: number }[]>): void { this.props.conversationObstacles = points; }
  setTalkGestures(gestures: ReadonlyMap<number, import('./RoutineProps').TalkGesture>): void { this.props.talkGestures = gestures; }
  setStagedMotions(motions: ReadonlyMap<number, import('./RoutineProps').StagedActorMotion>): void { this.props.stagedMotions = motions; }
  setStagedPoses(poses: ReadonlyMap<number, import('./RoutineProps').StagedPose>): void { this.props.stagedPoses = poses; }
  setIdleClips(clips: ReadonlyMap<number, import('./civilian/shared').Clip>): void { this.props.idleClips = clips; }
  setConversationParticipants(ids: ReadonlySet<number>): void { this.props.conversationParticipants = ids; }
  setConversationStarts(points: ReadonlyMap<number, readonly { x: number; z: number }[]>): void { this.props.conversationStarts = points; }
  setSpokenStoryClips(clips: ReadonlyMap<number, import('./RoutineProps').SpokenStoryClip>): void { this.props.spokenStoryClips = clips; }
  private propRegistry?: AssetRegistry;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  private readonly visibility = new CrowdVisibility(this.epoch);
  private readonly gait = new GaitPhase(this.epoch);
  /** Fully solved footwork figures per frame: every close pedestrian on desktop, the closest few on phones. */
  private readonly footwork = new CrowdFootwork(48, this.epoch);
  private readonly moves = new InfectedMoves(this.epoch);
  /** Shared across the near/far batches so a figure crossing the band keeps its displayed turn. */
  private readonly presentation = new MotionPresentation(crowdTurnRate, this.epoch);
  private readonly conversationPositions = new EntityCache<ConversationPosition>(this.epoch);
  private readonly figures = new Map<string, EntitySnapshot[]>();
  private low = false;
  setQuality(tier: 'high' | 'low'): void {
    this.low = tier === 'low';
    this.footwork.cap = this.low ? CivilianCrowd.solveSlots.low : CivilianCrowd.solveSlots.normal;
  }
  /** Bound close geometry independently of the size of the horde.
   * LOD0 costs about ten times as much as the fitted middle tier. */
  private static readonly closeBudget = { low: 4, high: 9 };
  private static readonly holdDistance = 0.75;
  static readonly lowNearBudget = 16;
  private readonly ranked: { id: number; score: number }[] = [];
  private budgetNear(): void {
    const v = this.visibility,
      demoted = v.demoted;
    if (!this.low) {
      demoted.clear();
      return;
    }
    this.ranked.length = 0;
    for (const e of this.world.entities.iterate()) {
      // Infected only, and not the police zombies: their officer-model LOD2 batch was first drawn at the fallback (a 70 ms hitch).
      if (
        e.corpse ||
        !e.infected ||
        e.health.current <= 0 ||
        !crowdModelOf(e) ||
        !!assetView(crowdModelOf(e)!)?.skipsInfectedHeroPrewarm ||
        !v.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)
      )
        continue;
      const pixels = v.pixels(e.transform.x, e.transform.y, e.transform.z, 1.8);
      this.ranked.push({ id: e.id, score: pixels * (demoted.has(e.id) ? 0.9 : 1) });
    }
    demoted.clear();
    if (this.ranked.length <= CivilianCrowd.lowNearBudget) return;
    this.ranked.sort((a, b) => b.score - a.score || a.id - b.id);
    for (let i = CivilianCrowd.lowNearBudget; i < this.ranked.length; i++) demoted.add(this.ranked[i].id);
  }
  constructor(
    private readonly world: SimWorld,
    shading?: Materials,
    private readonly accessories?: CrowdAccessories,
    private readonly warm?: (batch: Group) => Promise<void>,
    private readonly registry?: AssetRegistry,
    quality: QualityTier = 'high',
  ) {
    super();
    this.setQuality(quality);
    this.props = new RoutineProps(shading, this.epoch);
    this.add(this.props);
    viewProbes.figures?.routines(world, this.props);
    this.shading = shading;
    const crowd = viewConfigOf(world).crowd;
    this.matrixAutoUpdate = false;
    // Campaigns stage the visible cast below; isolated fixtures keep their full cast.
    const models = this.staged
      ? []
      : crowd.civilianModels === 'resident'
        ? [
            ...new Set(
              [...world.entities.iterate()].flatMap(e => {
                const model = lookModelOf(e);
                return model ? [model] : [];
              }),
            ),
          ]
        : (crowd.civilianModels ?? coreCivilianModels);
    for (const model of models) {
      this.known.add(model);
      if (!this.staged) this.farModels.add(model);
    }
    // The campaign camera chooses exact visible tiers in init.
    this.batches = models.flatMap(model => [this.batch(model, 'lod1'), this.batch(model, 'lod2')]);
    if (this.batches.length) this.add(...this.batches);
  }
  /** Campaign casts stream through the same visible-first path as the first level. Scene Lab
   * keeps its complete fixture barrier so capture readiness remains deterministic. */
  private get staged(): boolean {
    return /^L(?:[1-9]|10)$/.test(this.world.scenario ?? '') && !!this.world.systems.missions;
  }
  private streaming = false;
  private streamX = Infinity;
  private streamZ = Infinity;
  startStreaming(): void {
    this.streaming = true;
    this.discover();
  }
  private nearbyModels(radius: number, limit = Infinity): string[] {
    const player = this.world.entities.get(1)?.transform, models = new Set<string>();
    for (const entity of this.world.entities.iterate()) {
      if (models.size >= limit) break;
      const model = lookModelOf(entity);
      if (model && (!player || Math.hypot(entity.transform.x - player.x, entity.transform.z - player.z) <= radius)) models.add(model);
    }
    return [...models];
  }
  private readonly shading?: Materials;
  private batch(model: string, lod: 'lod0' | 'lod1' | 'lod2'): CivilianBatch {
    return new CivilianBatch(
      this.world,
      model,
      lod,
      this.visibility,
      this.shading,
      this.props,
      this.gait,
      this.footwork,
      this.moves,
      this.presentation,
      this.accessories,
      this.registry,
      this.conversationPositions,
      () => this.low,
    );
  }
  /** Share foreground slots between living and turned people. A falling
   * person holds their slot until the end of the animation. */
  private static readonly crowdReleaseFraction = 0.75;
  private static readonly solveSlots = { low: 4, crowded: 12, normal: 48 };
  private readonly heroLoads = new Map<string, Promise<void>>();
  private selectHeroes(camera?: import('three').Camera): void {
    // camera = the LOD camera (game camera while a free camera inspects)
    const v = this.visibility,
      previous = new Set(v.heroes);
    v.heroes.clear();
    if (!camera) {
      v.crowded = false;
      return;
    }
    let visible = 0;
    const focus = this.world.entities.get(1)?.transform ?? camera.position;
    const budget = CivilianCrowd.closeBudget[this.low ? 'low' : 'high'];
    const picks: { id: number; model: string; d: number }[] = [];
    for (const e of this.world.entities.iterate()) {
      if (e.corpse || e.hidden || e.infected?.hidden || e.civilian?.pet || e.civilian?.state === 'finished') continue;
      const turned = !e.civilian && !!e.infected && keepsLook(e);
      if (!turned && (!e.civilian || e.civilian.state === 'infected')) continue;
      const model = crowdModelOf(e);
      if (!model || !v.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)) continue;
      visible++;
      const pixels = v.pixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8);
      if (pixels <= (previous.has(e.id) ? portraitPixels.leave : portraitPixels.enter)) continue;
      if (v.demoted.has(e.id)) continue;
      picks.push({
        id: e.id,
        model,
        d:
          Math.hypot(e.transform.x - focus.x, e.transform.z - focus.z) -
          (previous.has(e.id) ? CivilianCrowd.holdDistance : 0),
      });
    }
    const limit = viewConfigOf(this.world).crowd.fullRateCastLimit ?? Infinity;
    v.crowded = visible > limit * (v.crowded ? CivilianCrowd.crowdReleaseFraction : 1);
    const slots = CivilianCrowd.solveSlots;
    this.footwork.cap = this.low ? slots.low : v.crowded ? slots.crowded : slots.normal;
    picks.sort((a, b) => a.d - b.d || a.id - b.id);
    for (const pick of picks.slice(0, budget)) {
      v.heroes.add(pick.id);
      this.loadHero(pick.model);
    }
  }
  /** Starts the LOD0 batch of a model once (the first hero of a model would otherwise hitch the frame it appears in). */
  private loadHero(model: string): void {
    if (this.heroLoads.has(model)) return;
    const hero = this.batch(model, 'lod0');
    this.heroLoads.set(
      model,
      hero.init().then(
        async () => {
          if (!this.disposed && this.world.systems.missions?.state.phase === 'playing') await this.warm?.(hero);
          if (this.disposed) {
            hero.dispose();
            return;
          }
          this.batches.push(hero);
          this.add(hero);
          this.resident(model, 'lod0');
          this.visibility.heroModels.add(model);
        },
        () => {},
      ),
    );
  }
  private disposed = false;
  private readonly known = new Set<string>();
  private readonly farModels = new Set<string>();
  private figureRevision = -1;
  private framesSinceFigureRefresh = 0;
  private offscreenMuzzleSolves = 0;
  /** Registers lod1/lod2 batches for model ids first seen on an entity (data-driven, once per id). */
  private discover(): void {
    // Campaign people spawn at Begin. Their close tiers must be ready before
    // the card closes, including officers who first appear at mission start.
    if (!this.staged && viewConfigOf(this.world).crowd.heroTiers) for (const model of this.known) this.loadHero(model);
    // Start the rest only after Begin, while the peaceful route gives the worker
    // queue time to finish before any lab exits or firefighter encounter. This also
    // covers models not represented by an entity until a story beat creates them.
    if (this.staged) {
      if (!this.streaming) return;
      const player = this.world.entities.get(1)?.transform;
      if (player) {
        this.streamX = player.x;
        this.streamZ = player.z;
      }
      const models = new Set([...viewConfigOf(this.world).crowd.stagedModels, ...this.nearbyModels(64)]);
      for (const model of models) {
        this.loadModel(model);
        this.loadHero(model);
      }
      return;
    }
    const crowd = viewConfigOf(this.world).crowd;
    const livingHeroModels = new Set<string>(), survivorHeroModels = new Set<string>();
    for (const e of this.world.entities.iterate()) {
      const model = lookModelOf(e);
      // Small, fixed cast includes the hidden survivors, lookout and wanderers.
      // Bake their close models before shader warm-up: meeting one during play must not parse/bake a rig.
      // Large escorts use the visible hero slots. Warming
      // every follower's LOD0 also retained rigs that never reached the close band.
      if (!model) continue;
      if (!e.corpse && (livingHeroModels.has(model) || livingHeroModels.size < crowd.livingHeroModelBudget)) livingHeroModels.add(model);
      if (e.civilian?.survivor && (survivorHeroModels.has(model) || survivorHeroModels.size < crowd.survivorHeroModelBudget))
        survivorHeroModels.add(model);
      if ((e.civilian?.survivor && survivorHeroModels.has(model)) || livingHeroModels.has(model)) this.loadHero(model);
      if (model) this.loadModel(model);
    }
  }
  private resident(model: string, lod: 'lod0' | 'lod1' | 'lod2'): void {
    let tiers = this.visibility.resident.get(model);
    if (!tiers) this.visibility.resident.set(model, (tiers = new Set()));
    tiers.add(lod);
  }
  private loadModel(model: string): void {
    this.loadTier(model, 'lod1');
    this.loadTier(model, 'lod2');
  }
  private loadTier(model: string, lod: 'lod1' | 'lod2'): void {
    const known = lod === 'lod1' ? this.known : this.farModels;
    if (!model.startsWith('npc.') || known.has(model)) return;
    known.add(model);
    const batch = this.batch(model, lod);
    this.heroLoads.set(
      `discover:${model}:${lod}`,
      batch.init().then(
        async () => {
          if (!this.disposed && this.world.systems.missions?.state.phase === 'playing') await this.warm?.(batch);
          if (this.disposed) {
            batch.dispose();
            return;
          }
          this.batches.push(batch);
          this.add(batch);
          this.resident(model, lod);
        },
        () => {},
      ),
    );
  }
  /** Visible detail plus people within a short walk of the spawn. The remaining
   * common tiers start first in the after-Begin queue, ahead of story actors. */
  private stageInitial(): void {
    const player = this.world.entities.get(1)?.transform;
    for (const e of this.world.entities.iterate()) {
      const model = lookModelOf(e);
      if (!model || e.hidden || e.infected?.hidden) continue;
      const visible = this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8);
      const imminent = player && Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= 8;
      if (!visible && !imminent) continue;
      if (visible && this.visibility.heroes.has(e.id)) {
        this.loadHero(model);
        continue;
      }
      const pixels = this.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8);
      this.loadTier(model, visible ? this.visibility.lod(e.id, pixels) : 'lod1');
    }
  }

  /** Hero LOD0 batches still loading (screenshots and tests wait for them). */
  async ready(): Promise<void> {
    await Promise.all(this.heroLoads.values());
  }
  async init(camera?: import('three').Camera): Promise<void> {
    const started = performance.now();
    await this.props.init(this.registry ?? (this.propRegistry ??= new AssetRegistry(() => {}, { materials: this.shading })));
    if (this.staged && camera) {
      this.visibility.begin(camera, typeof innerHeight === 'number' ? innerHeight : 900);
      this.selectHeroes(camera);
      this.stageInitial();
      // A level freezes every cast member in the far corpse tier. Stage its complete
      // authored cast before the loading draw so streamed actors cannot first
      // create their frozen corpse material after play begins.
      const crowd = viewConfigOf(this.world).crowd;
      const corpseTier = crowd.civilianCorpseLod[this.low ? 'low' : 'high'];
      for (const model of crowd.corpseTierModels) {
        if (corpseTier === 'lod0') this.loadHero(model);
        else this.loadTier(model, corpseTier);
      }
      if (__QA_HOOKS__ && viewProbes.figures) {
        for (const model of crowd.filmModels ?? []) {
          this.loadModel(model);
          this.loadHero(model);
        }
      }
      for (const model of crowd.loadingModels) this.loadModel(model);
      // A level opens in combat, with the launcher only a few steps away. Its
      // nearby escort/infected tiers (including frozen corpse pages) cannot
      // use the peaceful after-Begin queue: their graph builds overlap the
      // first pickup and rocket. Stage the same nearby set discover() streams.
      for (const model of this.nearbyModels(64, crowd.initialNearbyModelBudget)) {
        this.loadModel(model);
        this.loadHero(model);
      }
      await this.ready();
    }
    if (!this.staged && viewConfigOf(this.world).crowd.heroTiers) for (const model of this.known) this.loadHero(model);
    if (!this.staged)
      await Promise.all(
        this.batches.map(async b => {
          await b.init();
          this.resident(b.model, b.lod);
        }),
      );
    // Fixed close cast uses the same loading barrier as level preparation
    // in discover(); no first-use LOD0 bake/index/simplification during the war.
    if (!this.staged) for (const model of viewConfigOf(this.world).crowd.heroModels) this.loadHero(model);
    loadMeasure('view:civilian-crowd', started);
    this.update(1, this.staged ? camera : undefined);
  }
  update(alpha = 1, camera?: import('three').Camera, lodCamera = camera, street?: import('../GroundField').StreetHeight): void {
    this.offscreenMuzzleSolves = 0;
    // Cache the underlying look even while film draws a person. CivilianBatch checks
    // ownership per frame, so speaking or sitting needs no reload or membership refresh.
    // People retain their model through infection. EntityStore revisions
    // cover births, replacement and checkpoint restore; live poses still update.
    const membershipChanged = ++this.framesSinceFigureRefresh >= viewConfigOf(this.world).crowd.castRefreshFrames ||
      this.figureRevision !== this.world.entities.revision;
    for (const [id, position] of this.conversationPositions)
      if (!this.world.entities.get(id) || position.tick > this.world.tick) this.conversationPositions.delete(id);
    const player = this.world.entities.get(1)?.transform;
    const streamMoved = this.staged && this.streaming && player && Math.hypot(player.x - this.streamX, player.z - this.streamZ) >= 4;
    this.footwork.begin(Math.max(0, this.world.tick + alpha - 1) / 60);
    this.visibility.begin(camera, typeof innerHeight === 'number' ? innerHeight : 900, lodCamera);
    this.budgetNear();
    if (membershipChanged || streamMoved) this.discover();
    this.selectHeroes(lodCamera);
    if (this.staged && camera) this.stageInitial();
    this.props.begin();
    for (const [id, pose] of this.props.aiming)
      if (pose.until < this.world.tick || !this.world.entities.get(id)) this.props.aiming.delete(id);
    {
      // Each human belongs to one model (every scenario: the 5x hordes made the per-batch full scan the view cost). All its LOD batches share this frame's
      // list instead of rescanning every prop, light and other crowd model.
      if (membershipChanged) {
        for (const list of this.figures.values()) list.length = 0;
        for (const e of this.world.entities.iterate()) {
          const model = lookModelOf(e);
          if (!model) continue;
          let list = this.figures.get(model);
          if (!list) this.figures.set(model, (list = []));
          list.push(e);
        }
        this.figureRevision = this.world.entities.revision;
        this.framesSinceFigureRefresh = 0;
      }
      for (const b of this.batches) {
        b.street = street;
        b.update(alpha, this.low, undefined, this.figures.get(b.model) ?? noFigures);
      }
    }
    for (const e of this.world.entities.iterate()) if (e.droppedProp) this.props.dropped(e.droppedProp, e.transform);
    this.props.finish();
  }
  snapshot() {
    const states = this.batches.map(b => b.snapshot());
    return {
      instances: states.reduce((n, s) => n + s.instances, 0),
      draws: states.reduce((n, s) => n + s.draws, 0),
      figures: states.flatMap(s => s.figures),
      muzzles: [...this.props.muzzles].map(([id, position]) => ({ id, position: position.toArray() })),
      layouts: states.map(s => s.layout).filter(Boolean),
      source: 'glb',
    };
  }
  aimGun(id: number, direction: { x: number; y?: number; z: number }): void {
    this.props.aiming.set(id, { until: this.world.tick + 24, direction: { ...direction } });
  }
  shotMuzzle(id: number, direction: { x: number; y?: number; z: number }): Vector3 | null {
    this.aimGun(id, direction);
    const entity = this.world.entities.get(id);
    if (!entity) return null;
    // Firing and hearing remain simulation events. A fully off-screen
    // shooter needs no extra skeleton/footwork solve just to place its flash.
    if (this.low && !this.visibility.visible(entity.transform.x, entity.transform.y + 0.2, entity.transform.z, 1.8) &&
      this.offscreenMuzzleSolves++ >= viewConfigOf(this.world).crowd.lowOffscreenMuzzleBudget) return null;
    const model = crowdModelOf(entity);
    const drawn = this.props.counts();
    for (const batch of this.batches) if (batch.model === model) batch.update(1, this.low, id);
    this.props.restore(drawn);
    return this.muzzle(id);
  }
  muzzle(id: number): Vector3 | null {
    return this.props.muzzles.get(id)?.clone() ?? null;
  }
  /** Spout of the watering can a gardener is pouring from, as drawn this frame. */
  spout(id: number): Vector3 | null {
    return this.props.spouts.get(id)?.clone() ?? null;
  }
  gunMeshes() {
    return this.props.guns.filter(g => (this.props.aiming.get(g.entity)?.until ?? -1) >= this.world.tick);
  }
  heldProps() {
    return this.props.contacts;
  }
  drawnCorpses() {
    return this.batches.flatMap(b => b.drawnCorpses());
  }
  dispose(): void {
    this.disposed = true;
    this.props.dispose();
    void this.propRegistry?.dispose();
    this.batches.forEach(b => b.dispose());
    this.clear();
  }
}
