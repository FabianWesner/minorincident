import { bodyPose, removedJoints, stumpMask } from '../characters/combat/ChangedBody';
import { combatMotion } from '../characters/combat/CombatMotion';
import { faceElevation } from '../characters/facialMotion';
import {
  alphaStride,
  heavyGait as setHeavyGait,
  heavyAir,
  heavyClock,
  heavyLean,
  heavyLeap,
  heavyMove,
  heavySpecial,
  heavyStrike,
} from '../characters/heavyGait';
import type { CrowdLayers } from '../characters/crowdLayers';
import { portraitCode } from '../characters/portrait';
import { emotionField } from '../characters/emotion/field';
/** Infected figure selection, clip phases, placement and instance submission in frame order. */
import { crowdBakeId, residentAppearance } from '../crowdModels';
import { lookOf } from '../../sim/world/AgentKeys';
import { presentationOf } from '../../presentation/levelPresentation';
import { crowdLimbParts } from '../assets/crowdParts';
import { isMega } from '../../data/megaPresentation';
import { resolveCrowdAppearance, crowdShirt, writeCrowdAppearance, renderedCrowdLook } from '../characters/CrowdAppearance';
import { infectedContactDistance } from '../../sim/ai/CharacterSeparation';
import { closeBodyM, crowdLod, canHoldCrowdPose, crowdStandingLodHeight } from '../lodPolicy';
import { assetView, ownCadence } from '../../assets/viewTraits';
import { Color, MeshLambertNodeMaterial } from 'three/webgpu';
import { infectedTraits } from '../../data/infected';
import type { View } from '../View';
import { framesPerClip, infectedClips } from '../characters/bakeInfected';
import { alphaSilhouette, leapShare } from '../characters/AlphaMoves';
import { calmLids } from '../characters/emotion/infected';
import { ownsSpine } from '../characters/motion/slackBody';
import { strides } from '../characters/clips';
import { alphaLooks, alphaLookAssets } from '../../data/alphaLooks';
import {
  denseCrowdLod2,
  dogAsset,
  creamDogAsset,
  CrowdFigure,
  FigurePick,
  FigureState,
  FigureClip,
  AnimalClip,
  FigurePhase,
  FigurePlace,
  FigureLayers,
} from './shared';
import type { CrowdState } from './CrowdState';
import type { CrowdServices } from './CrowdServices';
export class CrowdFigures {
  private readonly shirt = new Color();
  constructor(
    private readonly state: CrowdState,
    private readonly services: CrowdServices,
  ) {}

  /** The figure's model, LOD and loaded batch (undefined: culled or not loaded yet). */
  figureBatch(e: CrowdFigure, view: View | undefined, heroes: ReadonlySet<number>, shareDogs: boolean) {
    const key = this.services.figureKey(e);
    const def = this.state.definitions.get(key)!;
    const dimensions = this.state.registry.definition(def.asset).dimensions;
    this.state.bounds.center.set(e.transform.x, e.transform.y - 0.7 + dimensions.y / 2, e.transform.z);
    this.state.bounds.radius = Math.hypot(dimensions.x, dimensions.y, dimensions.z) / 2 + 0.75;
    if (view && !e.corpse && !this.state.frustum.intersectsSphere(this.state.bounds)) return undefined;
    let lod: 'lod0' | 'lod1' | 'lod2' = this.state.low
      ? this.state.nearIds.has(e.id)
        ? 'lod1'
        : 'lod2'
      : e.health.current <= 0
        ? 'lod2'
        : (this.state.world.systems.infected?.active.length ?? 0) >= denseCrowdLod2
          ? this.state.nearIds.has(e.id)
            ? 'lod1'
            : 'lod2'
          : (this.state.roleLods.get(key) ?? 'lod2');
    // Recoverable downed bodies are still animated, rather than frozen pages.
    // Keep their close surface as detailed as the living figure beside them.
    if (
      e.health.current <= 0 &&
      !e.corpse &&
      crowdLod(
        this.state.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, Math.max(dimensions.y, crowdStandingLodHeight)),
        this.state.footBands.get(e.id),
      ) === 'lod1'
    )
      lod = 'lod1';
    if (heroes.has(e.id) || (e.corpse && alphaLookAssets.includes(def.asset))) lod = 'lod0';
    if (!this.state.batches.has(`${key}:${lod}`)) void this.services.requestBatch(def, lod);
    // Quality changes/streaming may not have the requested tier yet. Keep the loaded figure.
    let batch =
      this.state.batches.get(`${key}:${lod}`) ??
      this.state.batches.get(`${key}:lod1`) ??
      this.state.batches.get(`${key}:lod2`) ??
      this.state.batches.get(`${key}:lod0`);
    if (shareDogs && !e.corpse && lod !== 'lod0' && (!this.state.low || lod === 'lod1') && (key === dogAsset || key === creamDogAsset))
      batch = this.state.batches.get(`${dogAsset}:lod1`) ?? batch;
    if (!batch) return undefined;
    return { key, def, dimensions, batch };
  }
  /** The figure's sim state for this.state frame: body, special attack, feedback, ticks, motion, reaction and death pose. */
  figureState(e: CrowdFigure, { def }: FigurePick, alpha: number, distance: number) {
    const b = e.infected ?? {
      state: e.health.current <= 0 || e.civilian?.state === 'finished' ? 'dead' : e.combat.attacking ? 'attack' : 'idle',
      until: 0,
      deadAt: e.civilian?.entered ?? 0,
      legLost: false,
      special: '',
      detached: false,
      variant: '',
      dx: 0,
      dz: 0,
    };
    const specialAttack = e.infected?.specialAttack;
    const physical =
      specialAttack &&
      (presentationOf(this.state.world).actor?.traits?.(e)?.boss ||
        presentationOf(this.state.world).actor?.physicalAttack?.(e, specialAttack.move) ||
        [
          'alpha.charge',
          'alpha.ground-slam',
          'alpha.pounce',
          'alpha.grab-human',
          'alpha.shield-bash',
          'lion.pounce',
          'lion.flank',
          'lion.swipe',
          'lion.roar',
          'gorilla.pound',
          'gorilla.roar',
          'elephant.charge',
          'elephant.swipe',
          'zebra.stampede',
        ].includes(specialAttack.move))
        ? specialAttack
        : undefined;
    const feedback = this.state.feedback.get(e.id);
    const renderTick = Math.max(0, this.state.world.tick + alpha - 1);
    const tick = distance > 35 ? Math.floor(this.state.world.tick / 2) * 2 : this.state.world.tick;
    const motion = e.motion ?? this.state.motion.sample(e.id, tick, e.transform.x, e.transform.z),
      gaitDistance = Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60),
      reaction = e.combat.reaction;
    const age = reaction ? (this.state.world.tick - reaction.started) / 60 : Infinity;
    const death = infectedTraits(e.archetype)?.view?.deathClip ?? bodyPose(e);
    // A moving crawler (or legless body) crawls too; the upright shamble on a prone body slid 30 cm per step.
    const mega = isMega(e) || alphaLooks['inf.mega-alpha'].includes(def.asset);
    const broad = mega || !!assetView(def.asset)?.megaMoves;
    // Share of a leap already covered, in step with the drawn position.
    let flight = 0,
      struck = 0;
    if (specialAttack && (broad || specialAttack.move === 'alpha.pounce')) {
      const { area, target, attackId, stage } = specialAttack,
        covered = (e.transform.x - area.x) * area.dx + (e.transform.z - area.z) * area.dz - (motion.speed * (1 - alpha)) / 60;
      flight = Math.max(0, Math.min(1, covered / Math.max(0.1, Math.hypot(target.x - area.x, target.z - area.z))));
      let seen = this.state.struck.get(e.id);
      if (stage === 'recovery' && seen?.attack !== attackId) this.state.struck.set(e.id, (seen = { attack: attackId, tick: renderTick }));
      struck = seen?.tick ?? 0;
      if (stage === 'recovery') flight = leapShare(flight, renderTick - struck);
    }
    return {
      b,
      specialAttack,
      physical,
      feedback,
      renderTick,
      tick,
      motion,
      gaitDistance,
      reaction,
      age,
      death,
      mega,
      broad,
      flight,
      struck,
    };
  }
  /** Tint, presented and resting transform, the clinging monkey's pull and the pose blend. */
  figurePlace(
    e: CrowdFigure,
    { key, def, batch }: FigurePick,
    { b, specialAttack, reaction, renderTick }: FigureState,
    { clip, species, animalPose }: AnimalClip,
    { frame }: FigurePhase,
    alpha: number,
  ) {
    const appearance = residentAppearance(e);
    // A charred corpse (sim body.charred, PO 12-19) keeps the burnt tint without the legacy ash crumble.
    const tint =
      e.ashDeath || e.body?.charred
        ? this.state.ashTint
        : batch.animal
          ? batch.role === dogAsset && batch.lod === 'lod1'
            ? this.state.dogCoatTints[Number(key === creamDogAsset)]
            : batch.shirt
          : appearance
            ? this.shirt.set(appearance.tint)
            : crowdShirt(lookOf(e));
    const presented = this.state.presentation.sample(e.id, e.transform, this.state.world.tick, alpha);
    const resting =
      (b.state === 'dead' || e.squashed) && !e.knockbackSlide
        ? this.services.corpsePosition(
            e,
            b.deadAt,
            // Prone bodies (Alphas, the gorilla) reach past their feet; corpse placement keeps that strip clear.
            alphaLookAssets.includes(def.asset) || assetView(def.asset)?.proneDeath ? batch.poses.clip.deathReach : undefined,
          )
        : { ...e.transform, y: e.transform.y - 0.7 };
    const settle = e.squashed
      ? 1
      : b.state === 'dead' && !e.knockbackSlide
        ? reaction?.groundDeath
          ? 1
          : Math.max(0, Math.min(1, (this.state.world.tick - b.deadAt - 8) / 52))
        : 0;
    let x = presented.x + (resting.x - e.transform.x) * settle,
      z = presented.z + (resting.z - e.transform.z) * settle;
    // A clinging monkey hangs on the courier's flank (render-only pull from its contact spot onto her body).
    const clingTo =
      species === 'monkey' && animalPose?.airborne && !specialAttack
        ? this.state.world.entities.get(e.infected?.heardTargetId || 1)
        : undefined;
    if (clingTo) {
      const dx = clingTo.transform.x - x,
        dz = clingTo.transform.z - z,
        d = Math.hypot(dx, dz);
      if (d > 0.45) {
        x += (dx / d) * (d - 0.42);
        z += (dz / d) * (d - 0.42);
      }
    }
    // A pounce targets the hull centre, then simulation immediately assigns a
    // side slot. Clear the roof edge before lowering onto the rail.
    let boardingLift = 0;
    const roofClearance = 2.85;
    if (specialAttack?.move === 'alpha.pounce' && specialAttack.stage === 'active' && e.attachedTo === undefined) {
      const hull = this.state.world.entities.get(specialAttack.target.id);
      if (hull?.vehicle) {
        const distance = Math.hypot(x - hull.transform.x, z - hull.transform.z);
        const overRoof = Math.min(1, Math.max(0, (5 - distance) / 3));
        boardingLift = overRoof * Math.max(0, hull.transform.y + roofClearance - presented.y);
      }
    }
    if (e.infected?.alphaType === 'leaper' && e.attachedTo !== undefined && b.state !== 'dead') {
      const vehicle = this.state.world.entities.get(e.attachedTo);
      const slot = vehicle?.vehicle?.apcBoarders?.[e.id];
      if (vehicle && slot?.side) {
        const slideTicks = 12;
        const t = Math.min(1, Math.max(0, (renderTick - slot.startedAt) / slideTicks));
        const lateral = slot.side * (0.32 - 1.65 * (1 - t) ** 3);
        x += lateral * Math.sin(vehicle.transform.yaw);
        z += lateral * Math.cos(vehicle.transform.yaw);
        const drop = Math.max(0, (t - 0.35) / 0.65);
        boardingLift = Math.max(0, vehicle.transform.y + roofClearance - presented.y) * (1 - drop * drop * (3 - 2 * drop));
      }
    }
    const blend = batch.poses.sample(e.id, clip, frame, renderTick / 60);
    return { tint, presented, resting, settle, x, z, blend, boardingLift };
  }
  /** A body figure: its transform, then a frozen corpse page or the posed living instance. False = frozen (no contact shadow). */
  drawBody(
    e: CrowdFigure,
    distance: number,
    ashProgress: number,
    pick: FigurePick,
    s: FigureState,
    c: FigureClip,
    a: AnimalClip,
    p: FigurePhase,
    place: FigurePlace,
  ): boolean {
    const { b, feedback, reaction, age } = s;
    const { renderTick } = s;
    const { animalLift } = a;
    const { presented, resting, settle } = place;
    let { x, z } = place;
    this.state.transform.makeRotationY(
      (b.state === 'dead' || e.squashed ? resting.yaw : presented.yaw) +
        (e.civilian?.enclosureAnimal && e.infection ? Math.sin(renderTick * 0.5 + e.id) * 0.018 * e.infection.progress : 0),
    );
    this.state.transform.setPosition(
      x,
      (b.state === 'dead' || e.squashed
        ? (presented.y - 0.7) * (1 - settle) + resting.y * settle
        : Math.max(presented.y - 0.7, this.state.world.systems.districts?.pavingHeight(x, z) ?? 0)) +
        (!e.squashed && reaction?.heavy && age < 0.48 ? Math.max(0, 0.16 * (1 - Math.abs(age / 0.24 - 1))) : 0) +
        animalLift +
        leapOf(s) +
        place.boardingLift,
      z,
    );
    if (a.species === 'monkey') {
      this.state.animalMoves.monkeyDrop(e, b.state === 'dead', renderTick, this.state.transform);
      x = this.state.transform.elements[12];
      z = this.state.transform.elements[14];
    }
    const scale = pick.batch.standingScale * (presentationOf(this.state.world).actor?.traits?.(e)?.scale ?? 1);
    if (scale !== 1) this.state.transform.scale(this.state.arenaScale.setScalar(scale));
    // Type silhouette (Brute biggest, Thrower lanky, Screamer thin, Armoured bulky); presentation only.
    const alphaShape = e.infected?.alphaType ? alphaSilhouette[e.infected.alphaType] : undefined;
    if (alphaShape) this.state.transform.scale(this.state.silhouette.set(alphaShape[0], alphaShape[1], alphaShape[0]));
    // Cosmetic squash on every boss hit (<= 0.15 s), matrix only; sim pose, attacks and stagger are untouched.
    if (presentationOf(this.state.world).actor?.traits?.(e)?.boss && feedback && feedback.strength > 1) {
      const k = Math.max(0, 1 - (this.state.world.tick - feedback.at) / 9);
      if (k > 0) this.state.transform.scale(this.state.flinchScale.set(1 + 0.05 * k, 1 - 0.06 * k, 1 + 0.05 * k));
    }
    if (e.squashed) this.state.transform.scale(this.state.flinchScale.set(1.16, 0.08, 1.16));
    if (b.state === 'dead') this.state.deadFeet.set(e.id, { id: e.id, x, y: this.state.transform.elements[13], z });
    // Flying flamingos and leaping animals cast a contact shadow on the ground under them (reads height top-down).
    if (animalLift > 0.3 && this.state.shadows.count < 350) {
      const g = this.state.world.systems.districts?.groundHeight(x, z) ?? 0;
      this.state.shadowMatrix.makeTranslation(x, g + 0.02, z);
      this.state.shadows.setMatrixAt(this.state.shadows.count++, this.state.shadowMatrix);
      this.state.shadows.instanceMatrix.needsUpdate = true;
    }
    if (e.corpse && !e.ashDeath) {
      this.freezeCorpse(e, pick, s, place);
      return false;
    }
    if (e.ashDeath) {
      this.state.transform.elements[13] -= 0.38 * ashProgress;
      this.state.transform.scale(this.state.silhouette.set(1 - 0.18 * ashProgress, 1 - 0.72 * ashProgress, 1 - 0.18 * ashProgress));
    }
    const posed = this.figureLayers(e, pick, s, c, a, p, place);
    this.submitFigure(e, distance, ashProgress, pick, s, c, a, p, place, posed);
    return true;
  }
  /** A permanent corpse freezes into a static corpse page (with its near-detail source and the crawler's lost legs). */
  freezeCorpse(e: CrowdFigure, { key, def, batch, dimensions }: FigurePick, { b, death, mega }: FigureState, { tint }: FigurePlace): void {
    // Start with the intact corpse source; ordinary limb severance is
    // applied below, while the Mega keeps its complete creature outline.
    const look = resolveCrowdAppearance(e),
      source = this.state.corpseGeometry.get(key) ?? batch.mesh.geometry.userData.inlineBody ?? batch.mesh.geometry;
    // A far victim can settle while the last live draw uses a different tier.
    // Unshared materials carry their atlas directly, so use the source batch too.
    const retained = this.state.batches.get(`${key}:${source.userData.crowdLod}`) ?? batch;
    const frozenSource = !batch.animal
      ? (this.state.accessories?.corpseSource(e, source, def.asset, retained.poses.clip.parts.indexOf('head')) ?? source)
      : source;
    const tier = this.state.nearCorpseTier(key, def.asset, !batch.animal && !alphaLookAssets.includes(def.asset));
    const preferred = tier && this.state.batches.get(`${key}:${tier}`);
    const nearBatch = preferred ?? (tier === 'lod0' && !batch.animal ? this.state.batches.get(`${key}:lod1`) : undefined);
    const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
    const near = nearBatch
      ? {
          fallback: !preferred,
          footprint: batch.animal ? (tier === 'lod0' ? Math.max(1, dimensions.x, dimensions.z) : undefined) : 14 / closeBodyM,
          source: batch.animal
            ? this.state.registry.definition(def.asset).corpseLod === tier
              ? frozenSource
              : nearBatch.mesh.geometry
            : (this.state.accessories?.corpseSource(e, nearBatch.mesh.geometry, def.asset, nearBatch.poses.clip.parts.indexOf('head')) ??
              nearBatch.mesh.geometry),
          material: nearBatch.mesh.material as MeshLambertNodeMaterial,
          clip: nearBatch.poses.clip,
          frame,
        }
      : undefined;
    // Read cut roots on every tier. The old leg bit remains a fallback for legacy saves.
    const mask = this.state.goreEnabled && b.legLost && !mega ? 4 : 0;
    const hidden = e.body?.missing.length
      ? removedJoints(e.body.missing)
      : crowdLimbParts(batch.animal).flatMap((names, bit) => (mask & (1 << bit) ? names : []));
    this.state.staticCorpses.place(
      e,
      `${key}:${death}:${e.body?.missing.length ? hidden.join(',') : mask}`,
      frozenSource,
      retained.mesh.material as MeshLambertNodeMaterial,
      retained.poses.clip,
      frame,
      this.state.transform,
      tint,
      [0, 0, 0],
      String(e.id),
      hidden,
      !batch.animal ? look : undefined,
      near,
    );
    this.state.k9Vest?.place(e, batch.poses, frame, [0, 1], this.state.transform);
  }
  /** The move-set layers and foot style: animal and Alpha clips own the body, the Mega's heavy gait, lean limits and contact space. */
  figureLayers(
    e: CrowdFigure,
    { batch, dimensions, def }: FigurePick,
    { b, specialAttack, feedback, renderTick, motion, mega, broad, flight, struck }: FigureState,
    { heavy }: FigureClip,
    { clip, species, animalPose, alphaMove, heavyGait }: AnimalClip,
    { phase }: FigurePhase,
    { presented, x, z }: FigurePlace,
  ) {
    // Close pixel band (hysteresis): the courier's footwork plus the zombie move set; further out stance plants only.
    const band = crowdLod(
      this.state.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, dimensions.y),
      this.state.footBands.get(e.id),
    );
    this.state.footBands.set(e.id, band);
    const view = infectedTraits(e.archetype)?.view;
    const crawling = b.legLost || !!view?.crawls || clip === 'crawl',
      moving = !!strides[clip] && motion.speed > 0.06;
    const gait = view?.lurchGait ? this.state.crowd.runnerGait : undefined;
    const { layers, style } = this.state.moves.sample(
      e,
      b.state,
      b.until,
      batch.windup,
      renderTick,
      presented.yaw,
      motion.speed,
      moving ? clip : undefined,
      gait?.lurchScale ?? 1,
      this.state.world,
    );
    if (species) {
      // Animal clips own the spine and gait; humanoid attack/hunch layers would rotate a horizontal body upright.
      layers.lean = layers.roll = layers.lunge = layers.lurch = 0;
      layers.attack = undefined;
    }
    // The authored Alpha clip owns the whole body; the generic coil/lunge/arm-raise layers would fight it.
    if (alphaMove) {
      layers.lean = layers.lunge = layers.throwPose = 0;
    }
    // The Leaper runs low (its look cue: crouched); the clip owns it when it stands or pounces.
    else if (moving && e.infected?.alphaType === 'leaper' && !heavy) layers.lean = -0.24;
    if (broad && b.state !== 'dead') layers.heavyBody = true;
    style.stepRate = ownCadence(def.asset, motion.speed);
    if (broad && !heavy && b.state !== 'dead' && specialAttack && heavyMove(specialAttack.move)) {
      const { move } = specialAttack;
      heavySpecial(layers, style, move, heavyClock(move, specialAttack, flight, struck, renderTick), moving, batch.standingScale);
      const leap = leapOf({ broad, specialAttack, flight });
      if (leap) {
        layers.heavyAir = heavyAir(leap);
        style.pelvisHeight = undefined;
      }
    }
    const blow = broad && !heavy && !specialAttack && b.state !== 'dead' ? heavyStrike(clip, phase) : undefined;
    if (blow !== undefined) heavySpecial(layers, style, 'strike', blow, moving, batch.standingScale);
    else if (heavyGait) {
      setHeavyGait(layers, style, motion.speed, moving, phase, batch.standingScale, clip);
      if (!mega) alphaStride(style, motion.speed, phase, batch.standingScale);
      layers.roll = Math.max(-0.2, Math.min(0.2, -this.state.presentation.turnRate(e.id) * 0.025));
    }
    if (gait && moving && !heavy) layers.maxBodyLean = (gait.maxLeanDeg * Math.PI) / 180;
    // G-17: standing and walking infected never lean past the 42 degree acceptance limit (idle hunch read 45-52 degrees on the womanB/manB rigs); attacks and crawlers keep their authored reach.
    if (!species && !heavy && !specialAttack && !alphaMove && !crawling && b.state !== 'dead' && b.state !== 'attack')
      layers.maxBodyLean = Math.min(layers.maxBodyLean ?? Infinity, (40 * Math.PI) / 180);
    this.keepDistance(e, layers, { x, z }, !species && !heavy && !specialAttack && !alphaMove && b.state !== 'dead');
    // Arm pivots travel with each swing. Bound the spine against the head
    // instead, including charge windups and the rail leaper's attack.
    if (!heavy && !crawling && b.state !== 'dead' && (broad || e.infected?.alphaType === 'leaper') && !ownsSpine(assetView(def.asset)?.slackCollapse, clip)) {
      layers.maxBodyLean = broad ? heavyLean : ((specialAttack || b.state === 'attack' ? 32 : 14) * Math.PI) / 180;
    }
    layers.faceElevation = !species && !heavy && !crawling && !e.infectionRise && b.state !== 'dead' ? faceElevation(crowdBakeId(def)) : undefined;
    layers.animal = animalPose;
    if (species && presentationOf(this.state.world).actor?.traits?.(e)?.boss && feedback && feedback.strength > 1) {
      // Boss hit: a short recoil away from the courier on every hit (the matrix squash above stays).
      const k = Math.max(0, 1 - (this.state.world.tick - feedback.at) / 12);
      if (k > 0 && !layers.flinch) {
        layers.flinch = k;
        layers.hitX = -1;
        layers.hitZ = 0;
      }
    }
    const layered = (
      crawling
        ? layers.attack !== undefined || !!layers.flinch
        : layers.animal ||
          layers.maxBodyLean ||
          layers.lean ||
          layers.lunge ||
          layers.attack !== undefined ||
          layers.flinch ||
          layers.lurch ||
          layers.chestBeat ||
          layers.throwPose ||
          layers.shieldBreak ||
          layers.heavyGait ||
          layers.heavyBody
    )
      ? layers
      : undefined;
    return { band, moving, layered, style };
  }
  /** The added lunge and lean yield to a victim within reach, and those of a body on its own feet (`free`) to a wall, hull or body beside it. */
  private keepDistance(e: CrowdFigure, layers: CrowdLayers, { x, z }: { x: number; z: number }, free: boolean): void {
    // The baked hunch already reaches toward the victim. Keep the added pelvis/torso lunge
    // inside the reserved contact space; distant windups retain their full coil and extension.
    const target = this.state.world.entities.get(e.infected?.heardTargetId || e.infected?.human?.targetId || 1);
    if (target?.survivor && Math.hypot(x - target.transform.x, z - target.transform.z) < infectedContactDistance(e.combat!.radius) + 0.15)
      layers.lunge = Math.min(layers.lunge ?? 0, 0.04);
    if (
      free &&
      this.state.world.solids?.clear(e.transform, e.combat!.radius + 0.6, e.id) === false
    ) {
      // Keep the baked attack hunch over its planted feet at a hull, wall or body.
      // Combat reach is unchanged; only the added forward body throw yields.
      layers.lunge = Math.min(layers.lunge ?? 0, 0);
      layers.lean = -0.25;
      layers.lurch = 0;
    }
  }
  /** Locomotion (feet), K9 vest, accessories, probe and the instance write, plus the limb caps. */
  submitFigure(
    e: CrowdFigure,
    distance: number,
    fade: number,
    { key, batch }: FigurePick,
    { b, specialAttack, feedback, renderTick, motion }: FigureState,
    { heavy }: FigureClip,
    { clip, species, cycle }: AnimalClip,
    { phase, frame: atlasFrame }: FigurePhase,
    { tint, blend }: FigurePlace,
    { band, moving, layered, style }: FigureLayers,
  ): void {
    const { state } = this;

    let frame = atlasFrame;
    // Match the low gait budget to its sixteen closest detailed bodies.
    // Contact-range actors and action poses keep the full leg solve; other
    // moving runners retain the existing procedural ground-contact solver.
    const detailedFeet =
      state.low && moving && distance > state.crowd.lowPoseHoldDistanceM && canHoldCrowdPose(e, state.world.tick)
        ? state.nearIds.has(e.id)
        : band === 'lod1' || distance <= 12 || !moving || !!specialAttack || !!e.infected?.roar;
    const distantHold =
      state.low &&
      moving &&
      distance > state.crowd.lowPoseHoldDistanceM &&
      !state.nearIds.has(e.id) &&
      canHoldCrowdPose(e, state.world.tick);
    {
      const pose = batch.locomotion.presentation;
      pose.frame = frame;
      pose.blend = blend;
      pose.clip = clip;
      // Idle leaper crouches share the flight atlas but retain standing sole anchors.
      pose.contactClip =
        clip === 'alpha-pounce' && !specialAttack && !heavy && e.infected?.alphaType === 'leaper' && motion.speed <= 0.06
          ? 'idle'
          : undefined;
      pose.phase = phase;
      pose.contactPhase = species === 'zebra' && clip === 'zebra-stampede' ? cycle : undefined;
      pose.instance = state.transform;
      pose.scale = batch.strideScale;
      pose.speed = motion.speed;
      pose.travel = e.motion?.velocity;
      pose.time = renderTick / 60;
      pose.near = detailedFeet;
      pose.layers = layered;
      pose.style = style;
      pose.procedural = true;
      pose.cadence = state.low && canHoldCrowdPose(e, state.world.tick) ? 2 : 1;
      pose.holdDistanceM = distantHold ? 0.08 : 0.05;
      frame = batch.locomotion.present(e.id, batch.poses, pose);
    }
    frame = combatMotion.get(state.world)?.crowd(e, batch.poses, frame, blend, state.transform, batch.animal) ?? frame;
    state.k9Vest?.place(e, batch.poses, frame, blend, state.transform);
    if (!batch.animal && !batch.mesh.geometry.userData.inlineAccessories)
      state.accessories?.place(
        e,
        batch.lod as 'lod0' | 'lod1' | 'lod2',
        batch.poses,
        frame,
        blend,
        state.transform,
        !!((feedback?.mask ?? 0) & 16) || e.body?.missing.includes('head'),
      );
    batch.probe.add(
      e.id,
      clip,
      phase,
      state.transform,
      batch.poses,
      frame,
      ...blend,
      batch.mesh.geometry,
      (feedback?.mask ?? 0) | (b.legLost && !e.body?.missing.length ? 4 : 0),
    );
    const figure = batch.probe.figures.at(-1);
    if (batch.probe.details && figure?.id === e.id && !batch.animal && !e.civilian?.enclosureAnimal)
      figure.appearance = renderedCrowdLook(
        lookOf(e),
        crowdBakeId(state.definitions.get(key)!),
        batch.mesh.geometry,
        tint,
        state.accessories?.drawnSlot(e, batch.lod as 'lod0' | 'lod1' | 'lod2') ?? null,
      );
    this.writeFigureInstance(e, batch, frame, tint, blend, b, feedback, fade);
  }
  private writeFigureInstance(
    e: CrowdFigure,
    batch: FigurePick['batch'],
    frame: number,
    tint: FigurePlace['tint'],
    blend: FigurePlace['blend'],
    b: FigureState['b'],
    feedback: FigureState['feedback'],
    fade: number,
  ): void {
    const { state, services } = this;
    batch.mesh.setMatrixAt(batch.count, state.transform);
    const row = batch.count;
    const mask = (feedback?.mask ?? 0) | (batch.poses.clip.neckCut && e.body?.missing.includes('head') ? 16 : 0) | stumpMask(e.body, batch.poses.clip);
    batch.poses.publish(row, frame, ...blend);
    writeCrowdAppearance(
      batch.tint,
      batch.count,
      lookOf(e),
      tint,
      state.accessories?.slot(e),
      state.accessories?.hidesHair(e, batch.lod),
      !!e.ashDeath || !!e.body?.charred,
      portraitCode(e.id) + (e.infected ? emotionField(state.world).infectedFace(e) : calmLids(e, state.world.tick)),
    );
    batch.state.setXYZW(
      batch.count++,
      row,
      Number(b.detached && state.goreEnabled),
      // Whole numbers in this channel are cut limbs: a finished change (1) would hide the left foreleg.
      e.civilian?.enclosureAnimal ? Math.min(e.infection?.progress ?? 0, 0.999) : mask,
      services.flashStrength(e, feedback) + Math.round(fade * 255) * 2,
    );
    if (e.body?.missing.length) combatMotion.get(state.world)?.parts.donor(e, batch.poses.clip, batch.mesh, row);
    this.drawLimbCaps(e, batch, feedback?.mask ?? 0);
  }

  /** Severed-limb caps: textured bodies count them (the atlas draws them), the others get a cap instance per limb. */
  drawLimbCaps(e: CrowdFigure, batch: FigurePick['batch'], mask: number): void {
    for (let limb = 0; limb < 5; limb++)
      if (mask & (1 << limb)) {
        if (batch.mesh.geometry.userData.crowdAtlas) this.state.texturedCaps++;
        else {
          const p = this.services.limbPosition(e.id, limb)!;
          this.state.transform.makeRotationY(e.transform.yaw);
          this.state.transform.setPosition(p.x, p.y + (limb === 4 ? -0.17 : 0.18), p.z);
          this.state.caps.setMatrixAt(this.state.caps.count++, this.state.transform);
        }
      }
  }
}

/** Height of a broad body's pounce: the sim keeps it on the ground plane. */
function leapOf({ broad, specialAttack, flight }: Pick<FigureState, 'broad' | 'specialAttack' | 'flight'>): number {
  return broad && specialAttack && specialAttack.stage !== 'telegraph' ? heavyLeap(specialAttack.move, flight) : 0;
}
