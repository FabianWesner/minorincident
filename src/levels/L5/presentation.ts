/**
 * Level 5 presentation: the cellar grade, the sunset gloom, the Metro entrance (kept whole while the group is on its
 * stairs, revealed objective point, rolling shutter) and Sam's blinking bus light.
 */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { storyCast } from '../../presentation/storyCast';
import { l5 as l5Rescue, l5Survivors } from './data';
import { l5Of } from './access';
import { dHypot } from '../../core/deterministicMath';
import { voiceSigns } from './voiceSigns';

export const levelFivePresentation: LevelPresentation = {
  // The hidden residents can turn before the courier reaches their hiding places.
  cast: storyCast([], () => l5Survivors.map(s => s.model)),
  config: {
    effects: { ashOpacity: 0.21 },
    loading: {
      fullShaderWarmUp: true,
      prewarmMedkits: true,
      pacedLoadHigh: true,
    },
    district: {
      modelAssets: { 'decay.damaged-sign': 'decay.bent-waymark' },
      decayReferences: true,
      townInstancing: true,
      copingStone: 'asphalt',
    },
    lighting: { indoorGrade: true },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the neighborhood',
        outside: 'the safe house',
        'survivor-1': 'the first survivor',
        'survivor-2': 'the second survivor',
        'survivor-3': 'the third survivor',
        'survivor-4': 'the fourth survivor',
        'survivor-5': 'the fifth survivor',
      },
      onboardingLessons: [7, 8],
    },
    // The small fixed cast (hidden survivors, lookout, wanderers) bakes its close models before the shader warm-up;
    // the shielded subway responder joins the streamed cast plan.
    crowd: {
      civilianAlarm: ({ states }) => !!states.searching && !states.sheltered,
      castOnly: true,
      heroTiers: true,
      futureAlphas: true,
      castRoles: () => ['infected.butcher'],
      livingHeroModelBudget: Infinity,
      waitingIdles: true,
    },
    // The silent city: quiet ambient one-shots and radio (its score waits for the first find: views/audio.ts).
    audio: { quietDb: l5Rescue.audio.quietDb, signOfLifeRangeM: l5Rescue.survivors.cueMaxM },
  },
  camera: {
    occlusion: (world, at) => {
      if (world.scenario !== 'L5') return undefined;
      const mission = world.systems.missions,
        step = mission?.def.steps.find(item => item.id === 'metro' && mission.state.steps[item.id]?.status === 'active');
      const anchor = step && mission?.def.anchors[step.anchor],
        l5 = mission?.state.l5;
      // The cut clears the Metro kiosk only while the group is on its stairs: on the approach it reads as the entrance,
      // and once the shutter rolls the closing leaf stays drawn through the result.
      const entrance = l5 && (step || l5.shutterAt) && !(l5.metroAt && !l5.shutterAt);
      // The remote platform is a cutaway with a playable deck. A whole
      // building fade here would make the platform vanish under the crowd.
      const keepWhole = entrance ? 'bld.metro-entrance' : 'int.metro-station';
      // Unioning a distant stair with the courier moves the reveal disc
      // past the ruined frontage. Include it only on the final approach.
      const stairApproachM = 12;
      const reveal = anchor && !l5?.shutterAt && dHypot(anchor.x - at.x, anchor.z - at.z) <= stairApproachM ? anchor : undefined;
      // The tall broken shells leave isolated triangles when cut at eye
      // depth. Dissolve the obstructing shell, preserving the stair sequence.
      return { keepWhole, reveal, wholeBuildings: !reveal };
    },
  },
  lighting: {
    indoor: world => world.scenario === 'L5' && world.systems.missions?.state.l5?.phase === 'cellar',

  },
  story: {
    speaking: (world, id) => {
      const state = world.systems.missions?.state,
        line = state?.subtitle?.id;
      if (world.scenario !== 'L5' || !line?.startsWith('L5.found.')) return false;
      const key = line.slice('L5.found.'.length);
      return state?.l5?.survivors.some(row => row.key === key && row.id === id) ?? false;
    },
  },
  objective: {
    // Saved of the five named survivors; lost = the ones who died or turned (the street crowd is not the rescue).
    resultStats: mission => {
      const rows = mission.state.l5?.survivors;
      return rows ? { savedOf: rows.length, lost: rows.filter(row => row.status === 'dead' || row.status === 'turned').length } : undefined;
    },
    // The search spots are unmarked (found by sound), but once the first survivor follows, guidance points at the next
    // one on the first-rescue route (Mr. Okafor in the church) until he is found; before anyone is found it points at
    // the first survivor on the route (Mia), so the opening search has a direction.
    marker: mission => {
      const l5 = mission.state.l5;
      if (!l5 || mission.state.steps.look?.status !== 'active') return undefined;
      const [first, next] = l5Rescue.firstRescue.route;
      if (
        l5 &&
        first &&
        next &&
        l5.survivors.find(r => r.key === first)?.status === 'following' &&
        l5.survivors.find(r => r.key === next)?.status === 'hidden'
      ) {
        const ring = mission.def.anchors[`l5-ring-${next}`];
        if (ring) return ring;
      }
      if (l5 && first && l5.survivors.find(r => r.key === first)?.status === 'hidden' && !l5.survivors.some(r => r.status !== 'hidden')) {
        const ring = mission.def.anchors[`l5-ring-${first}`];
        if (ring) return ring;
      }
      return undefined;
    },
    text: (mission, fallback) => {
      const metro = l5Of(mission)?.metroStatus();
      if (metro) return `${fallback} · ${metro}`;
      const s = mission.state.l5;
      return s?.found && s.phase === 'search' ? `${fallback} · ${s.found} of ${s.survivors.length} found` : undefined;
    },
  },
  hud: {
    alarm: world => world.systems.missions?.state.l5?.alarm,
    // No pin, place name or distance to a hiding place; the sign-of-life sounds lead the search.
    survivorPanel: (world, at) => {
      const mission = world.systems.missions,
        l5 = mission?.state.l5;
      if (!mission || !l5 || l5.phase === 'cellar') return undefined;
      let prompt = '';
      for (const r of l5.survivors) {
        const ring = mission.def.anchors[`l5-ring-${r.key}`];
        if (
          r.status === 'hidden' &&
          ring &&
          dHypot(ring.x - at.x, ring.z - at.z) <= ring.radius &&
          (l5.phase === 'search' || l5.phase === 'metro')
        )
          prompt = ` · ${l5Survivors.find(s => s.key === r.key)!.prompt}`;
      }
      return {
        kind: 'search',
        visible: true,
        countHidden: !!l5Of(mission)?.metroStatus(),
        count: ` · Survivors found ${l5.found}/5`,
        cue: l5.cue ?? undefined,
        prompt,
        signs: voiceSigns(l5, key => mission.def.anchors[`l5-ring-${key}`], world.tick, at),
      };
    },
  },
};
