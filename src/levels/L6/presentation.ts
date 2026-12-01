/**
 * Level 6 presentation: the metro's own power circuits, the courier's headlamp, Northgate closing behind the escort,
 * the entry-door warning lights underground and the closing night cinematic that frames the courier where she stopped.
 */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l6Doors, l6Entries, l6CastModels } from './data';
import { pedestrianLooks } from '../../data/npcs';
import { l6GateIsCurrent } from '../../sim/missions/interaction';
import { LevelSixSubway } from './LevelSixSubway';
import { l6Of } from './access';
import { dHypot } from '../../core/deterministicMath';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const levelSixPresentation: LevelPresentation = {
  config: {
    loading: {
      scriptedCloudFog: true,
      fullShaderWarmUp: true,
      prewarmGates: true,
      routeLodPrepare: true,
      soloPreRender: true,
    },
    district: {
      decayReferences: true,
      townInstancing: true,
    },
    courier: {
      headlamp: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the shelter',
        shelter: 'the shelter',
        stop: 'the tunnel entrance',
        abandon: 'the tunnel entrance',
        retreat: 'the tunnel retreat',
        'mid-tunnel': 'the middle of the tunnel',
        exit: 'the night exit',
        'exit-platform': 'the station platform',
      },
      onboardingLessons: [7, 8],
    },
    actors: {
      /** The entry hatch is drawn by the hatch view; its close prompt has no body of its own. */
      bodilessArchetypes: ['l6.entry-switch'],
      companionFill: 8,
    },
    crowd: {
      castOnly: true,
      heroTiers: true,
      infectedOnlyCast: true,
      castRoles: () => ['infected.riot', 'infected.armored'],
      civilianModels: [...new Set([...l6CastModels, ...pedestrianLooks.models])],
      alliesShowGuns: true,
    },
    audio: { beds: ['hum'], extractionStinger: 'stinger.dawn', warpedDiegetics: ['jukebox', 'ice-cream'] },
  },
  camera: {
    // Escaped residents are hidden; the courier may stop anywhere beyond the stairs.
    cinematicFollowsCourier: (world, id) => world.missions?.def.id === 'L6' && id === 'night',
  },
  courier: {
    headlamp: world => {
      const metro = world.missions?.state.l6;
      return metro ? !!metro.flashlight : undefined;
    },
  },
  lighting: {
    lights: (world, preset) =>
      world.missions?.state.l6 && preset === 'subway'
        ? l6Entries.map(entry => {
            const door = l6Doors[entry.door];
            return {
              type: 'point' as const,
              color: entry.door % 2 ? 'light_neon_blue' : 'light_siren_red',
              intensity: 2,
              range: 2.3,
              flicker: 'damaged',
              position: [door.x, 2.4, door.z] as [number, number, number],
              direction: [0, -1, 0] as [number, number, number],
            };
          })
        : [],
  },
  district: {
    exitGateClosed: world => {
      const metro = world.missions?.state.l6;
      return metro ? metro.gateAt > 0 : undefined;
    },
  },
  story: {
    bubble: world => world.missions?.state.l6?.say,
  },
  objective: {
    text: (mission, fallback) => {
      const override = LevelSixSubway.text(mission);
      if (override) return override;
      const s = mission.state,
        w = mission.world;
      if (!s.l6) return undefined;
      const l6 = s.l6;
      if (l6.phase === 'shelter') return `${fallback} · rest while you can`;
      if (l6.phase === 'first' || l6.phase === 'fails') return `${fallback} · Retreat in ${clock(l6.breach2At + 900 - w.tick)}`;
      if (l6.phase === 'retreat') {
        const p = w.entities.get(1)!.transform;
        const gate = l6.gates.find(
          g => !g.closedAt && dHypot(p.x - LevelSixSubway.gateWait(g.x).x, p.z - LevelSixSubway.gateWait(g.x).z) < 5,
        );
        if (gate) return `${fallback} · ${l6Of(mission)!.gateStatus(gate.id)}`;
      }
      if (l6.phase === 'exit') {
        const total = l6.survivors.filter(r => r.status === 'out' || r.status === 'following').length;
        return `${fallback} · ${l6.survivors.filter(r => r.status === 'out').length}/${total} out`;
      }
      return undefined;
    },
    regroupTarget: mission => LevelSixSubway.regroupTarget(mission),
    resultCard: mission =>
      mission.def.id === 'L6'
        ? {
            title: 'Night. Still alive.',
            detail: 'The group is out of the tunnels. Above, Fairhaven burns.',
            button: 'Continue',
            campaignEnd: true,
          }
        : undefined,
  },
  hud: {
    serviceGate: (world, id) => {
      const gate = world.missions?.state.l6?.gates.find(g => g.id === id);
      return gate
        ? {
            closed: !!gate.closedAt,
            stand: LevelSixSubway.gateWait(gate.x),
            progress: gate.hold / 60,
            status: () => (l6GateIsCurrent(world.missions, id) ? l6Of(world.missions)?.gateStatus(id) : undefined),
          }
        : undefined;
    },
    alarm: world => world.missions?.state.l6?.alarm,
    survivorPanel: world => {
      const target = LevelSixSubway.regroupTarget(world.missions);
      return target ? { kind: 'wait', target } : undefined;
    },
  },
  audio: {
    underground: world => {
      const metro = world.missions?.state.l6;
      return metro ? { shelterRadio: metro.phase === 'shelter' } : undefined;
    },
  },
};
