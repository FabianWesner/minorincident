/**
 * Level 10 presentation: the wider road framing, the cure canister and its dispersal, the district set pieces
 * (billboard, hospital), the road dust, the quarantine gantry / zoo tunnel kept whole and the rifle torch.
 */
import { checkpointName, type LevelPresentation } from '../../presentation/levelPresentation';
import { l10Framing, l10RoadFraming } from './cameraFraming';
import { cureFinaleText } from './LevelTenFinale';
import { cureWeaponPickups, cureEncounters, cureEncounterSlots } from './encounters';
import { cureHangar } from './data/story';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { alphaLooks } from '../../data/alphaLooks';
import { l10Closing, l10ClosingPose } from './closing';
import { l10EncountersOf } from './services';
import { l10Of } from './access';
import { dHypot } from '../../core/deterministicMath';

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

/** The dispersal console steps: the finale action and whether the ring asks for an explicit press. */
const consoleActions: Readonly<Record<string, { label: string; explicitPress: boolean }>> = {
  install: { label: 'Install cure', explicitPress: false },
  hold: { label: 'Activate dispersal console', explicitPress: true },
  release: { label: 'Release cure', explicitPress: true },
};

export const levelTenPresentation: LevelPresentation = {
  config: {
    loading: {
      openingPickup: 'weapon.machete',
      fullShaderWarmUp: true,
      crowdStreamAtLoad: true,
      prewarmDestruction: true,
      prewarmMedkits: true,
      skipPlayWarmup: true,
      compileLanes: { webgpu: 24, webgl: 12 },
    },
    district: {
      cornField: true,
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
      consoleSteps: true,
      minimapDiscoveries: true,
    },
    effects: {
      // Cool, low fog sources on the farm road until the cure is released.
      groundFog: [
        [600, -18],
        [702, 48],
        [875, -28],
        [1032, 42],
        [1164, -40],
      ],
    },
    crowd: {
      castOnly: true,
      regularInfectedCast: true,
      infectedOnlyCast: true,
      futureAlphas: true,
      // Every future region/console encounter, not only the spawn chunk.
      castRoles: () => [
        ...cureEncounters.flatMap(group => cureEncounterSlots(group).map(slot => slot.archetype)),
        ...alphaLooks['inf.mega-alpha'],
        'inf.dog',
      ],
      // The crash encounter appears right after Begin, before its entities exist.
      openingModels: [...regularInfectedModels, 'infected.crawler'],
      fullLoadingTiers: true,
      warmBeforeStreaming: true,
      warmCorpsePages: true,
      sharedHumanSurface: true,
      sharedAlphaSurface: 'every-lod',
      nightFillKey: true,
      runnerGait: { lurchScale: 0.35, maxLeanDeg: 38 },
    },
    audio: {
      levelBanks: ['telegraph', 'music-L10-fx'],
      scareCues: ['l10.scare.0', 'l10.scare.1', 'l10.scare.2', 'l10.scare.3', 'l10.scare.4'],
      // The dispersal road; the underpass itself stays quiet.
      sirenRoad: { fromX: 2960, toX: 3565, quiet: [3340, 3425], everyTicks: 2700 },
    },
  },
  camera: {
    // Wider road camera; QA builds pass `l10cam=<scale>,<fovDeg>` to compare framings.
    framing: (world, override) => {
      if (world.scenario !== 'L10') return null;
      const wide = override
        ? { scale: override.scale ?? l10RoadFraming.scale, fovDeg: override.fovDeg ?? l10RoadFraming.fovDeg }
        : l10RoadFraming;
      return (x, z) => {
        const state = world.systems.missions?.state;
        return l10Framing(x, z, !!state && (!!state.states['cure-installed'] || !!state.epilogue), wide);
      };
    },
    occlusion: (world, at) =>
      world.scenario === 'L10'
        ? { wholeBuildings: true, keepWhole: at.x >= 2990 && at.x <= 3025 ? 'prop.l10-quarantine-gantry' : 'kit.zoo-tunnel-mouth' }
        : undefined,
    // She sits on the platform steps facing the sunrise (east).
    closingSeat: world => {
      const seat = l10Closing.seat(world);
      return seat && { x: seat.x, z: seat.z, y: l10Closing.seatY, yaw: l10Closing.seatYaw };
    },
    closingPose: (world, e) => l10ClosingPose(world, e),
  },
  courier: {
    carriesStoryProp: world => {
      const state = world.systems.missions?.state;
      return (
        state?.id === 'L10' && state.items.includes('cure-canister') && !!state.states['cure-carried'] && !state.states['cure-installed']
      );
    },
    // The rifle carries a torch until the cure is released.
    weaponTorch: world => world.scenario === 'L10' && !world.systems.missions?.state.states['cure-released'],
  },
  story: {
    // Voss keeps the handoff props from masking her when the courier stands beside the canister.
    clearOf: (world, id) =>
      world.scenario === 'L10' && world.systems.missions?.state.actors['hangar-voss'] === id
        ? [cureHangar.canister, cureHangar.terminal]
        : undefined,
    // The researcher and guards occasionally take a short, clear step to a nearby work spot and back.
    workSpot: (world, id) => {
      const actors = world.systems.missions?.state.actors;
      return (
        world.scenario === 'L10' &&
        !!actors &&
        [actors['hangar-researcher'], actors['hangar-guard-west'], actors['hangar-guard-east']].includes(id)
      );
    },
    speaking: (world, id) => {
      const subtitle = world.systems.missions?.state.subtitle;
      if (world.scenario !== 'L10' || !subtitle) return false;
      const speaker = subtitle.until > world.tick ? inPersonSpeaker[subtitle.id] : undefined;
      if (!speaker) return false;
      return world.systems.missions!.state.actors[`hangar-${speaker}`] === id;
    },
    castMember: (world, id) => {
      if (world.scenario !== 'L10') return false;
      const actors = world.systems.missions?.state.actors;
      return !!actors && ['voss', 'ruiz', 'researcher', 'sam', 'guard-west', 'guard-east'].some(key => actors[`hangar-${key}`] === id);
    },
    // Keep the hangar speakers in the exchange across adjacent lines.
    joiningConversation: (world, id) => {
      const state = world.systems.missions?.state;
      if (world.scenario !== 'L10' || !state) return false;
      const player = world.entities.get(1)?.transform;
      if (
        state.actors['hangar-voss'] === id &&
        state.steps['research-hangar']?.status === 'active' &&
        player &&
        dHypot(player.x - cureHangar.entrance.x, player.z - cureHangar.entrance.z) < 18
      )
        return true;
      if (state.steps.research?.status !== 'active') return false;
      const line = state.counters['hangar-line'];
      return (
        (state.actors['hangar-voss'] === id && line >= 0 && line <= 8) ||
        (state.actors['hangar-ruiz'] === id && line >= 4 && line <= 5) ||
        (state.actors['hangar-sam'] === id && line >= 6 && line <= 9)
      );
    },
    ending: world => world.systems.missions?.state.epilogue,
    // The closing beat starts 45 s into the epilogue.
    closing: world => !!world.systems.missions?.state.epilogue && world.systems.missions.state.counters['epilogue-ticks'] >= 45 * 60,
    // Voss points east to the dispersal complex while she names it.
    pointing: world => {
      const lineTick = world.systems.missions?.state.counters['hangar-line-ticks'] ?? 0;
      return world.systems.missions?.state.subtitle?.id === 'L10.voss-delivery' && lineTick >= 300 && lineTick < 480
        ? Math.min(1, (lineTick - 300) / 30, (480 - lineTick) / 30)
        : undefined;
    },
  },
  objective: {
    marker: mission => {
      if (mission.def.id !== 'L10') return undefined;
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
          !(courierX !== undefined && (mission.def.anchors[p.anchor]?.x ?? Infinity) < courierX - 15),
      );
      if (next && mission.def.anchors[next.anchor]) return mission.def.anchors[next.anchor];
      // The Mega is a combat target, not a destination: the ring stays at the dispersal console.
      if (marker === 'cure-mega') return mission.def.anchors['cure-console'] ?? null;
      return undefined;
    },
    text: mission => cureFinaleText(mission) ?? undefined,
    checkpointToast: (world, id) => (world.scenario === 'L10' ? `Checkpoint — ${checkpointName(world.level, id)}` : undefined),
    skipCredits: world => l10Of(world.systems.missions)?.epilogue.skip(),
    consoleAction: (mission, step) => (mission.def.id === 'L10' ? consoleActions[step.id] : undefined),
  },
  hud: {
    missionActor: (world, role) => (role === 'trap-switch' ? world.systems.missions?.state.actors['arena-gate-switch'] : undefined),
    hasMissionItem: (world, role) => role === 'companion-toy' && !!world.systems.missions?.state.items.includes('corgi-toy'),
    missionItemId: (_world, role) => (role === 'companion-toy' ? 'corgi-toy' : undefined),
    drawsAsCrates: (world, id) => !!l10EncountersOf(world)?.state.convoyCrates?.includes(id),
    // The Mega's own bar once it can be hurt (cure installed).
    bossBar: world =>
      world.scenario === 'L10' &&
      world.systems.missions?.state.states['cure-installed'] &&
      !world.systems.missions.state.states['cure-released']
        ? world.systems.megaPursuit?.entity()
        : null,
    survivorPanel: world => (world.systems.missions?.def.id === 'L10' ? { kind: 'none' } : undefined),
    roadblockGates: world => Object.values(l10EncountersOf(world)?.state.roadblockGates ?? {}),
    pursuitBoss: world => (world.scenario === 'L10' ? world.systems.megaPursuit?.entity() : null),
    bossBarsLocked: world => world.scenario === 'L10' && !world.systems.missions?.state.states['cure-installed'],
  },
  effects: {
    tideSpreading: world => world.systems.missions?.def.id === 'L10' && !!world.systems.missions.state.cureFront,
    tide: world => world.systems.missions?.state.cureFront,
  },
};
