import { humanKnockdown } from '../../data/motionTimings';
import { alphaCadence, chargeCadence, heavyCadence, heavyFall, heavyMove } from '../characters/heavyGait';
import { presentationOf } from '../../presentation/levelPresentation';
import { ownCadence } from '../../assets/viewTraits';
import { animalSpecies } from '../characters/AnimalMoves';
import { InfectedMoves, getUpSpan, reactionClipSeconds } from '../characters/InfectedMoves';
import { infectedTraits } from '../../data/infected';
import { framesPerClip } from '../characters/bakeInfected';
import { alphaCrowdClips } from '../characters/crowdClipNames';
import { gallopCadence } from '../characters/knuckleArms';
import { elephantCadence } from '../characters/motion/elephantPoses';
import { lionCadence, lionMove, lionRows } from '../characters/motion/lionPoses';
import { authoredClips, contactGait, strides } from '../characters/clips';
import { tierGait, CrowdClip, CrowdFigure, FigurePick, FigureState, FigureClip, AnimalClip } from './shared';
import type { CrowdState } from './CrowdState';

/** Which clip an infected figure plays, and how far it is in it: body state, reactions, special attacks and the species' own moves. */
export class FigureClips {
  constructor(private readonly state: CrowdState) {}

  /** The clip from the body state, reactions, special attacks, zoo animals and the dog pounce. */
  figureClip(e: CrowdFigure, { batch }: FigurePick, s: FigureState) {
    const { b, specialAttack, physical, renderTick, tick, motion, reaction, age, death, mega } = s;
    const movingClip =
      motion.speed > 2
        ? mega
          ? 'infected-sprint'
          : tierGait(b as { speed?: number; tier?: string; human?: { tier: string } })
        : motion.speed > 0.06
          ? mega
            ? 'infected-lurch'
            : 'shamble'
          : null;
    let clip: (typeof alphaCrowdClips)[number] =
      b.state === 'dead'
        ? death
        : b.legLost || !!infectedTraits(e.archetype)?.view?.crawls
          ? 'crawl'
          : b.state === 'attack' && !e.infected?.strike && motion.speed <= 0.06
            ? this.state.world.tick < b.until
              ? 'windup'
              : 'swing'
            : (movingClip ??
              ((b.state as string) === 'search' || (b.state as string) === 'attracted' ? 'infected-search' : 'infected-idle'));
    // Heavy reactions (deaths, finishers, kicks, blasts) knock down and get up, also while knocked back; light hits only flinch (InfectedMoves).
    const heavy = !!reaction?.heavy && tick < reaction.until && b.state !== 'dead';
    const stagger =
      !batch.animal &&
      !b.legLost &&
      !infectedTraits(e.archetype)?.view?.crawls &&
      !infectedTraits(e.archetype)?.alpha &&
      !mega &&
      motion.speed <= 0.06
        ? InfectedMoves.staggerClip(e, renderTick, e.transform.yaw)
        : undefined;
    if (stagger) clip = stagger;
    if (heavy && e.body?.lying) clip = age < 0.7 + (reaction!.downS ?? 0) ? 'knockdown' : 'get-up';
    else if (heavy)
      clip = age < 0.48 ? (reaction!.index % 2 ? 'knockdown' : 'flung') : age < 0.7 + (reaction!.downS ?? 0) ? 'knockdown' : 'get-up';
    if (physical?.stage === 'telegraph') clip = 'windup';
    else if ((physical?.move === 'alpha.ground-slam' || physical?.move === 'gorilla.pound') && physical.stage === 'recovery')
      clip = 'swing';
    else if (physical?.move === 'elephant.swipe' && physical.stage === 'recovery') clip = 'swing';
    if (e.civilian?.enclosureAnimal)
      clip =
        e.civilian.state === 'finished'
          ? death
          : e.infection
            ? 'idle'
            : e.civilian.enclosureAnimal === 'monkey' && motion.speed > 1.3
              ? 'run'
              : motion.speed > 0.06
                ? 'walk'
                : 'idle';
    const primateStory = e.civilian?.enclosureAnimal === 'monkey' && !e.infection && e.health.current > 0 ? e.civilian.story : null;
    if (primateStory?.clip === 'swing' || primateStory?.clip === 'windup') clip = primateStory.clip;
    if (e.infectionRise) clip = 'infection-rise';
    if (b.special === 'dive') clip = 'run';
    // E32 dog: authored gallop while it runs, authored gather / spring / snap during the pounce (telegraph = the gather).
    const dogRig = !!infectedTraits(e.archetype)?.dogLook;
    const dogPounce = dogRig && b.state === 'attack' && !heavy && !e.infectionRise;
    if (dogRig && b.state !== 'dead' && !heavy && !e.infectionRise) {
      if (dogPounce) clip = 'dog-lunge-bite';
      else if (motion.speed > 3) clip = 'dog-gallop';
    }
    if (e.infected?.specialAttack?.stage === 'telegraph') clip = 'windup';
    if (specialAttack?.move === 'zebra.kick') clip = 'zebra-rear-kick';
    if (specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'active') clip = 'zebra-stampede';
    if (specialAttack?.move === 'flamingo.dive' && specialAttack.stage === 'active') clip = 'run';
    return { clip: clip as CrowdClip, heavy, primateStory };
  }
  /** Species poses (lift/flight phase), the Alpha move set and the Mega gait refine the clip. */
  animalClip(e: CrowdFigure, { batch, def }: FigurePick, s: FigureState, baseClip: FigureClip['clip'], heavy: boolean) {
    const { b, specialAttack, renderTick, motion, gaitDistance, broad } = s;
    let clip: CrowdClip = baseClip;
    // Species poses (lift/flight phase) are sampled once per figure and drive a few clip choices.
    const species = !e.corpse ? animalSpecies(e) : undefined;
    if (species === 'zebra' && !heavy && b.state !== 'dead') {
      // Herd gallop (authored stampede loop) at speed and for the stampede's 1 s dust telegraph (pawing, weight back).
      if ((specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'telegraph') || (!specialAttack && motion.speed > 4.5))
        clip = 'zebra-stampede';
    }
    // The infected lion plays a signature move or its pin whole on one row.
    const beastMove = !heavy && !e.infectionRise ? lionMove(e, renderTick) : undefined;
    if (beastMove) clip = beastMove.clip;
    // Consume this frame's distance once, with the same stride as the foot solver.
    const cycle = species
      ? this.state.gait.sample(
          e.id,
          gaitDistance,
          contactGait(batch.locomotion.fourLegs, strides[clip] ? clip : 'corgi-trot'),
          batch.strideScale,
          motion.speed,
          species === 'gorilla' ? gallopCadence(motion.speed) : species === 'monkey' ? ownCadence(def.asset, motion.speed) : species === 'elephant' ? elephantCadence(motion.speed, def.asset === 'amb.elephant') : lionRows.has(def.asset) ? lionCadence(motion.speed) : undefined,
        )
      : undefined;
    const animalPose = species
      ? this.state.animalMoves.sample(e, renderTick, motion.speed, cycle!, presentationOf(this.state.world).actor?.traits?.(e))
      : undefined;
    const dogPhase = species === 'dog' && !heavy && !e.infectionRise ? this.state.animalMoves.dogPhase : -1;
    if (dogPhase >= 0) clip = 'dog-lunge-bite';
    const animalLift = species
        ? Math.max(
            0,
            this.state.animalMoves.lift -
              Math.max(0, e.transform.y - 0.7 - (this.state.world.systems.districts?.pavingHeight(e.transform.x, e.transform.z) ?? 0)),
          )
        : 0,
      flightPhase = species ? this.state.animalMoves.flightPhase : -1;
    if (species === 'flamingo' && animalPose?.airborne && b.state !== 'dead') clip = 'run';
    // Each humanoid Alpha type plays its own authored telegraph/strike/recovery, and the ordinary strike stays
    // visible after the sim's strike tick (shipped atlases older than the move set keep the shared clips).
    // A broad body acts its signature moves itself (heavySpecial), over the shared windup and run clips.
    const usesAlphaMoves =
      presentationOf(this.state.world).actor?.usesAlphaMoves?.(e) !== false && !(broad && specialAttack && heavyMove(specialAttack.move));
    if (!usesAlphaMoves) this.state.alphaMoves.clear(e);
    const alphaMove =
      usesAlphaMoves && !heavy && !e.infectionRise && batch.poses.clip.frames >= alphaCrowdClips.length * framesPerClip
        ? this.state.alphaMoves.sample(e, renderTick, batch.windup, motion.speed, s.flight)
        : undefined;
    if (alphaMove) clip = alphaMove.clip;
    if (
      e.health.current > 0 &&
      // Pinned, a crawler stays down: the stagger rows would stand him up.
      !infectedTraits(e.archetype)?.view?.crawls &&
      e.combat.statuses.some(status => status.kind === 'pinned' && status.expires > this.state.world.tick) &&
      motion.speed <= 0.06
    )
      clip = Math.floor(renderTick / 14) % 2 ? 'stagger-left' : 'stagger-right';
    // The recovered row blends from the actual corpse. A two-legged get-up would lift both stumps off the ground.
    if (b.legLost && b.state !== 'dead') clip = 'crawl';
    // The Alpha's crawl and turning fall keep their authored rows, not the squat.
    const heavyGait = broad && (s.mega || !(clip === 'crawl' || heavyFall(clip))) && !heavy && !specialAttack && b.state !== 'attack' && b.state !== 'dead';
    return { clip: clip as CrowdClip, species, cycle, animalPose, dogPhase, animalLift, flightPhase, alphaMove, heavyGait, beastMove };
  }
  /** The clip phase and the atlas frame. */
  figurePhase(e: CrowdFigure, { batch, def }: FigurePick, s: FigureState, { primateStory }: FigureClip, a: AnimalClip) {
    const { b, specialAttack, renderTick, motion, gaitDistance, reaction, age } = s;
    const { clip, species, dogPhase, flightPhase, alphaMove, heavyGait, beastMove } = a;
    const duration = authoredClips.get(clip)?.duration ?? 1;
    const dogWindupTicks = Math.ceil(batch.windup * 60),
      dogBiteT = renderTick - (b.until - dogWindupTicks);
    const phase = alphaMove
      ? alphaMove.phase
      : beastMove
        ? beastMove.phase
      : primateStory
        ? Math.max(0, (renderTick - primateStory.start) / 96) % 1
        : clip === 'dog-lunge-bite'
          ? dogPhase >= 0
            ? dogPhase
            : Math.max(
                0,
                Math.min(1, dogBiteT < dogWindupTicks ? (0.4 * dogBiteT) / dogWindupTicks : 0.4 + (0.6 * (dogBiteT - dogWindupTicks)) / 24),
              )
          : clip === 'zebra-rear-kick' && specialAttack
            ? Math.min(1, (renderTick - specialAttack.startTick) / (specialAttack.activeTick - specialAttack.startTick + 36))
            : clip === 'zebra-stampede' && specialAttack
              ? 0.5 + (a.cycle ?? 0) / 3
              : e.infectionRise
                ? Math.min(1, (this.state.world.tick - e.infectionRise.started) / (e.infectionRise.until - e.infectionRise.started))
                : b.state === 'dead'
                  ? (reaction?.groundDeath
                      ? 1
                      : Math.min(1, Math.max(0, renderTick - b.deadAt) / 60 / (e.body?.lying ? humanKnockdown.fallS : duration))) -
                    InfectedMoves.stir(e, renderTick, duration)
                  : clip === 'windup'
                    ? e.infected?.specialAttack
                      ? Math.min(
                          1,
                          (renderTick - e.infected.specialAttack.startTick) /
                            (e.infected.specialAttack.activeTick - e.infected.specialAttack.startTick),
                        )
                      : Math.max(0, Math.min(1, 1 - (b.until - this.state.world.tick) / (batch.windup * 60)))
                    : reaction && clip === 'get-up'
                      ? Math.min(1, (age - 0.7 - (reaction.downS ?? 0)) / getUpSpan(reaction))
                      : reaction && ['flung', 'knockdown', 'stagger-left', 'stagger-right'].includes(clip)
                        ? Math.min(1, age / reactionClipSeconds(!!e.body?.lying, reaction, clip))
                        : strides[clip]
                          ? (a.cycle ??
                            this.state.gait.sample(
                              e.id,
                              gaitDistance,
                              contactGait(batch.locomotion.fourLegs, clip),
                              batch.strideScale,
                              motion.speed,
                              heavyGait
                                ? (s.mega ? heavyCadence : alphaCadence)(motion.speed)
                                : s.broad && specialAttack?.move === 'alpha.charge'
                                  ? chargeCadence
                                  : ownCadence(def.asset, motion.speed),
                            ))
                          : ((renderTick / 60 + e.id * 0.137) / duration) % 1;
    const zebraTell =
      species === 'zebra' && clip === 'zebra-stampede' && specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'telegraph';
    const animalPhase =
      flightPhase >= 0 && clip === 'run'
        ? flightPhase
        : zebraTell
          ? 0.5 *
            Math.min(1, (renderTick - specialAttack!.startTick) / Math.max(1, specialAttack!.activeTick - specialAttack!.startTick)) *
            (0.8 - 0.2 * Math.cos(((renderTick - specialAttack!.startTick) * Math.PI) / 9))
          : species === 'zebra' && clip === 'zebra-stampede' && !specialAttack
            ? 0.5 + (a.cycle ?? 0) / 3
            : -1;
    const frame = alphaCrowdClips.indexOf(clip) * framesPerClip + (animalPhase >= 0 ? animalPhase : phase) * (framesPerClip - 1);
    return { phase, frame };
  }
}
