import { storyCast } from '../../presentation/storyCast';
import { lineRules } from './lineRules';
import { dHypot } from '../../core/deterministicMath';
import { pedestrianBodies } from '../../data/npcs';
import { l10PursuitOf } from './services';
import {
  pursuitTelegraphSound,
  pursuitUsesAlphaMoves,
  pursuitTelegraphKind,
  pursuitLandingRing,
  pursuitTelegraphShape,
  pursuitTelegraphLength,
  pursuitAttackCue,
} from './mega/presentation';
import {
  pursuitMandatoryBar,
  pursuitBarDimensions,
  pursuitPhysicalAttack,
  pursuitOcclusionRadius,
  pursuitCourierOcclusion,
  pursuitThreatDistance,
} from './mega/presentation';
/**
 * Level 10 presentation: the wider road framing, the cure canister and its dispersal, the district set pieces
 * (billboard, hospital), the road dust, the quarantine gantry / zoo tunnel kept whole and the rifle torch.
 */
import { insideCureHangar } from './data/story';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LevelPresentation, Mission } from '../../presentation/levelPresentation';
import { cure } from './district';
import { finale, tripBreaker } from './data/finale';
import { cureFinaleText } from './LevelTenFinale';
import { hangarBriefingText } from './hangarBriefing';
import { cureWeaponPickups, cureEncounters, cureEncounterSlots, cureFindPassedM } from './encounters';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { alphaLooks } from '../../data/alphaLooks';

// The road sectors overlap at their hand-offs. Use the incoming sector's start.
const [, , , checkpointSector, researchSector] = cure.regions;
const checkpointStart = checkpointSector.envelope[0][0];
const researchStart = researchSector.envelope[0][0];

const inPersonSpeaker: Record<string, 'voss' | 'ruiz' | 'sam'> = {
  'L10.voss-intro': 'voss',
  'L10.voss-sample': 'voss',
  'L10.voss-cure': 'voss',
  'L10.voss-delivery': 'voss',
  'L10.voss-prototype': 'voss',
  'L10.voss-stay': 'voss',
  'L10.ruiz': 'ruiz',
  'L10.sam-coming': 'sam',
  'L10.sam-coming.reyes': 'sam',
  'L10.sam-delivery': 'sam',
  'L10.sam-delivery.reyes': 'sam',
};

function listeningInHangar(mission: Mission) {
  if (mission.state.steps.research?.status !== 'active') return false;
  const courier = mission.world?.entities.get(1);
  return !!courier && insideCureHangar(courier.transform);
}

/** Who waits in the hangar, on the way to it. */
const hangarCast = ['npc.lab-tech-b', 'npc.national-guard', 'npc.helicopter-pilot', 'npc.lab-guard'];
/** At a console resume the wave can immediately restore a crowd around the player. */
function consoleCrowd(world: SimWorld): readonly string[] {
  const at = world.entities.get(1)?.transform;
  const consoleAt = world.systems.missions?.def.anchors['cure-console'];
  if (!at || !consoleAt || dHypot(at.x - consoleAt.x, at.z - consoleAt.z) > finale.perimeterHalf * 2) return [];
  // The Mega first: it is he whom the release wakes.
  return ['inf.mega-alpha', ...pedestrianBodies, 'npc.national-guard', 'npc.paramedic'];
}

export const levelTenPresentation: LevelPresentation = {
  cast: storyCast(
    [
      { look: 'person.voss', matches: (world, e) => world.systems.missions?.state.actors['hangar-voss'] === e.id },
      { look: 'person.ruiz', matches: (world, e) => world.systems.missions?.state.actors['hangar-ruiz'] === e.id },
      {
        look: 'person.reyes',
        matches(world, e) {
          const state = world.systems.missions?.state;
          return e.civilian?.survivor?.key === 'reyes' || (state?.actors['hangar-sam'] === e.id && !state.states['sam-alive']);
        },
      },
      {
        look: 'person.bravo-two',
        matches: (world, e) =>
          !!world.systems.missions?.state.states['twist-bravo'] && !e.infected && l10PursuitOf(world)?.state.id === e.id,
      },
    ],
    world =>
      /^cure-(military|research-entry)$/.test(world.systems.missions?.state.checkpoint ?? '') ? hangarCast : consoleCrowd(world),
  ),
  actor: {
    telegraphSound: pursuitTelegraphSound,
    usesAlphaMoves: pursuitUsesAlphaMoves,
    telegraphKind: pursuitTelegraphKind,
    landingRing: pursuitLandingRing,
    telegraphShape: pursuitTelegraphShape,
    telegraphLength: pursuitTelegraphLength,
    attackCue: pursuitAttackCue,
    physicalAttack: pursuitPhysicalAttack,
    mandatoryBar: pursuitMandatoryBar,
    barDimensions: pursuitBarDimensions,
    occlusionRadius: pursuitOcclusionRadius,
    occludesCourier: pursuitCourierOcclusion,
    threatDistance: pursuitThreatDistance,
  },
  config: {
    district: {},
    loading: {
      openingPickup: 'weapon.machete',
      fullShaderWarmUp: true,
      destructionPrewarmBudget: 1,
      prewarmMedkits: true,
      tierSwapDelayS: 0,
      compileLanes: { webgpu: 24, webgl: 12 },
    },
    camera: {
      revealRadiusM: 18,
    },
    courier: {
      storyProp: 'prop.cure-canister',
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the crash site',
        'cure-crash': 'the crash site',
        'cure-residential': 'the residential district',
        'cure-fringe-mid': 'the farm road',
        'cure-industrial': 'the industrial district',
        'cure-military': 'the military zone',
        'cure-research-entry': 'the research campus',
        'cure-research': 'the research lab',
        'cure-corridor': 'the ruined corridor',
        'cure-complex': 'the dispersal complex',
        'l10-quarantine-gate': 'Quarantine Gate',
        'l10-convoy-7': 'Convoy 7',
        'l10-field-hospital': 'Field Hospital',
        'cure-disperse-ready': 'the dispersal console',
      },
    },
    effects: {
      // Cool, low fog sources on the farm road until the cure is released.
      groundFog: [
        [600, -18],
        [684, 48],
        [792, -28],
        [884, 42],
        [966, -40],
      ],
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states['mega-reveal-seen'] && !states['cure-released'],
      castOnly: true,
      regularInfectedCast: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      // Every future region/console encounter, not only the spawn chunk.
      // The bridge fire greyed him. He waits out of sight before the finale and breaks through its wall burning.
      megaLooks: [{ look: 'inf.mega-alpha-ember', state: 'mega-arrived' }, { look: 'inf.mega-alpha-ashen' }],
      castRoles: () => [
        ...cureEncounters.flatMap(group => cureEncounterSlots(group).map(slot => slot.archetype)),
        ...alphaLooks['inf.mega-alpha'],
        // The breach can substitute a butcher for its regular encounter slot.
        'infected.butcher',
        'inf.dog',
      ],
      // The crash encounter appears right after Begin, before its entities exist.
      openingModels: [...regularInfectedModels, 'infected.crawler'],
      // The laboratory's staff, the escort, the cured and the ending's guests.
      laterModels: ['npc.lab-tech-a', 'npc.lab-tech-b', 'npc.lab-guard', 'npc.national-guard', 'npc.helicopter-pilot', 'npc.paramedic'],
      fullLoadingTiers: true,
      preStreamWarmBudget: Infinity,
      sharedHumanSurface: true,
      sharedAlphaSurface: 'every-lod',
      nightFillVariantBudget: 3,
      runnerGait: { lurchScale: 0.35, maxLeanDeg: 38 },
    },
    audio: {
      beds: ['wind'],
      levelBanks: ['telegraph', 'music-L10-fx', 'voice-L10'],
      levelCues: ['cure.recording'],
      scareCues: ['l10.scare.0', 'l10.scare.1', 'l10.scare.2', 'l10.scare.3', 'l10.scare.4'],
      // The dispersal road; the underpass itself stays quiet.
    },
  },
  camera: {
    occlusion: (world, at) => {
      // The condenser, tanks and raised service deck are registered buildings.
      // Let the bounded foreground cut keep the floor under a mounted courier.
      const centre = world.systems.missions?.def.anchors['cure-console'];
      const insidePlant = centre && Math.max(Math.abs(at.x - centre.x), Math.abs(at.z - centre.z)) <= finale.perimeterHalf;
      const stair = finale.platformStair;
      const stairHalfWidthM = 0.81;
      const onSteps =
        centre &&
        Math.abs(at.z - centre.z - stair.at[1]) <= stairHalfWidthM &&
        at.x >= centre.x + stair.top[0] &&
        at.x <= centre.x + stair.at[0];
      if (onSteps) return { wholeBuildings: false, keepWhole: 'kit.dispersal-platform' };
      // Open checkpoints span both sides of the road. A whole-building fade
      // erases the lights' mounting towers even when the centre lane is clear.
      const byCheckpoints = at.x >= checkpointStart && at.x < researchStart;
      return {
        wholeBuildings: !insidePlant && !byCheckpoints,
        keepWhole: at.x >= 1166 && at.x <= 1185 ? 'prop.l10-quarantine-gantry' : 'kit.zoo-tunnel-mouth',
      };
    },
  },
  story: {
    line: (_world, id) => lineRules[id],
    speaking: (world, id) => {
      const subtitle = world.systems.missions?.state.subtitle;
      if (!subtitle) return false;
      if (subtitle.id === 'L10.twist-bravo') return l10PursuitOf(world)?.state.id === id;
      const speaker = subtitle.until > world.tick ? inPersonSpeaker[subtitle.id] : undefined;
      if (!speaker) return false;
      return world.systems.missions!.state.actors[`hangar-${speaker}`] === id;
    },
    ending: world => world.systems.missions?.state.epilogue,
  },
  objective: {
    marker: mission => {
      if (listeningInHangar(mission)) return null;
      const active = mission.state.counters['active-breaker'] ?? 0;
      if (active > 0) {
        const id = mission.state.actors[`arena-breaker-${tripBreaker(mission.world?.seed ?? 0, active - 1)}`],
          at = id === undefined ? undefined : mission.world?.entities.get(id);
        if (at) return { x: at.transform.x, z: at.transform.z };
      }
      if (mission.state.steps.mega?.status === 'active') return mission.def.anchors['cure-console'] ?? null;
      const marker = mission.state.marker;
      if (!marker) return undefined;
      const farm = mission.state.steps.farmstead?.status === 'active',
        courierX = mission.world?.entities.get(1)?.transform.x;
      const restricted = mission.state.steps['restricted-zone']?.status === 'active';
      // A find she has already walked past (the route runs east) no longer pulls the ring back behind her; guidance
      // moves on to the next find ahead, then to the step's own destination.
      const next = (farm ? cureWeaponPickups.slice(0, 4) : restricted ? cureWeaponPickups.slice(4) : []).find(
        p =>
          !mission.state.states[`found-${p.id}`] &&
          !(courierX !== undefined && (mission.def.anchors[p.anchor]?.x ?? Infinity) < courierX - cureFindPassedM),
      );
      if (next && mission.def.anchors[next.anchor]) return mission.def.anchors[next.anchor];
      // The Mega is a combat target, not a destination: the ring stays at the dispersal console.
      if (marker === 'cure-mega') return mission.def.anchors['cure-console'] ?? null;
      return undefined;
    },
    text: mission => cureFinaleText(mission) ?? hangarBriefingText(mission) ?? undefined,
  },
  hud: {
    survivorPanel: () => ({ kind: 'none' }),
  },
};
