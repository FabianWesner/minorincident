/**
 * Level 6 presentation: the metro's own power circuits, the courier's headlamp, Northgate closing behind the escort,
 * the entry-door warning lights underground and the closing night cinematic that frames the courier where she stopped.
 */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l6CastModels } from './data';
import { pedestrianBodies } from '../../data/npcs';
import { LevelSixSubway } from './LevelSixSubway';
import { l6Of } from './access';
import { lineRules } from './lineRules';
import { retreatAt } from './subway/waves';
import { dHypot } from '../../core/deterministicMath';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const levelSixPresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
      initialRouteRadiusM: { webgl: Infinity, webgpu: Infinity },
      initialLodPrefetchRadiusM: Infinity,
      soloPreRender: true,
    },
    district: {
      tiledWalls: ['int.metro-station', 'int.metro-exit', 'kit.metro-tunnel', 'kit.maintenance-corridor'],
      // PO 2027-01-01, the view from above: the station, the bore and the stairs to Northgate without their ceilings.
      section: {
        floor: 0.6,
        stair: { x: [249.3, 255.5], rise: 3.3 },
        over: 3.25,
        nearOver: 0.45,
        near: [
          [-40, 246.5, 18.05, 40],
          // Keep the near rail and the full width of the gatepost cut down to the landing.
          // The post cap extends beyond the header at z = 18.35.
          [246.4, 258.2, 15.65, 40],
          [255.55, 256.5, 13.7, 18.1],
          [14.3, 15.5, -20, 2.3],
          [29.3, 31, -20, 11.5],
          // The name boards that hang across the platform.
          [-17.4, -16.6, 3.2, 8.8],
          [16.6, 17.4, 3.2, 8.8],
        ],
        openX: 258.3,
      },
      decayReferences: true,
      dressedPlacements: ['l6-25', 'l6-26', 'l6-30'],
      townInstancing: true,
    },
    courier: {
      headAccessories: [{ id: 'acc.headlamp', name: 'courier-headlamp', materialKey: 'headlamp', fits: {
        texturedFemale: { position: [0.04, 0.14, 0], scale: [0.95, 0.85, 0.9] },
        female: { position: [0.08, 0.3, 0], scale: [1.3, 1, 1.2] },
        male: { position: [0.04, 0.19, 0], scale: [1.1, 1, 1] },
      } }],
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the shelter',
        shelter: 'the shelter',
        defence: 'the knocking at the doors',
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
      civilianAlarm: ({ states }) => !!states.breached && !states.exited,
      castOnly: true,
      heroTiers: true,
      civilianCorpseLod: { low: 'lod1', high: 'lod0' },
      corpseTierModels: l6CastModels,
      infectedOnlyCast: true,
      castRoles: () => ['infected.riot', 'infected.armored'],
      civilianModels: [...new Set([...l6CastModels, ...pedestrianBodies])],
    },
    audio: { beds: ['hum'], extractionStinger: 'stinger.dawn', warpedDiegetics: ['jukebox', 'ice-cream'] },
  },
  story: {
    bubble: world => world.systems.missions?.state.l6?.say,
    line: (_world, id) => lineRules[id],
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
      if (l6.phase === 'first' || l6.phase === 'fails') return `${l6.overrunAt ? 'The hall is lost' : fallback} · Retreat in ${clock(retreatAt(l6) - w.tick)}`;
      if ((l6.phase === 'retreat' || l6.phase === 'exit') && !l6.survivors.some(r => r.status === 'following' || r.status === 'out'))
        return 'Reach the street';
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
    resultCard: mission => ({
      title: 'Night. Still alive.',
      detail: mission.state.l6?.survivors.some(r => r.status === 'out')
        ? 'The group is out of the tunnels. Above, Fairhaven burns.'
        : 'Above, Fairhaven burns.',
      button: 'Continue',
      campaignEnd: true,
    }),
    // The group is who the player can lose underground (dead or turned), not the street crowd.
    resultStats: mission => {
      const rows = mission.state.l6?.survivors;
      return rows ? { savedOf: rows.length, lost: rows.filter(row => row.status === 'dead' || row.status === 'turned').length } : undefined;
    },
  },
  hud: {
    alarm: world => world.systems.missions?.state.l6?.alarm,
    survivorPanel: world => {
      const target = LevelSixSubway.regroupTarget(world.systems.missions);
      return target ? { kind: 'wait', target } : undefined;
    },
  },
};
