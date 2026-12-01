/**
 * Level 5 presentation: the cellar grade, the sunset gloom, the Metro entrance (kept whole while the group is on its
 * stairs, revealed objective point, rolling shutter) and Sam's blinking bus light.
 */
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l5 as l5Rescue, l5Survivors } from './data';
import { l5Of } from './access';
import { l5MusicReady } from '../../data/musicBeats';
import { dHypot } from '../../core/deterministicMath';

export const levelFivePresentation: LevelPresentation = {
  config: {
    loading: {
      fullShaderWarmUp: true,
      prewarmMedkits: true,
      pacedLoadHigh: true,
    },
    district: {
      decayReferences: true,
      townInstancing: true,
    },
    lighting: {
      indoorGrade: true,
    },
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
      castOnly: true,
      heroTiers: true,
      futureAlphas: true,
      castRoles: () => ['infected.butcher'],
      heroWholeCast: true,
      waitingIdles: true,
    },
    // The silent city: ambience until the first find, then the calm recording; no stems.
    audio: { storyGatedScore: true, quietDb: l5Rescue.audio.quietDb, signOfLifeRangeM: l5Rescue.survivors.cueMaxM },
  },
  camera: {
    occlusion: (world, at) => {
      if (world.scenario !== 'L5') return undefined;
      const mission = world.missions,
        step = mission?.def.steps.find(item => item.id === 'metro' && mission.state.steps[item.id]?.status === 'active');
      const anchor = step && mission?.def.anchors[step.anchor],
        l5 = mission?.state.l5;
      // The cut clears the Metro kiosk only while the group is on its stairs: on the approach it reads as the entrance,
      // and once the shutter rolls the closing leaf stays drawn through the result.
      const keepWhole = l5 && (step || l5.shutterAt) && !(l5.metroAt && !l5.shutterAt) ? 'bld.metro-entrance' : null;
      const reveal = anchor && !l5?.shutterAt && dHypot(anchor.x - at.x, anchor.z - at.z) <= 35 ? anchor : undefined;
      return { keepWhole, reveal };
    },
  },
  lighting: {
    indoor: world => world.scenario === 'L5' && world.missions?.state.l5?.phase === 'cellar',
    gloom: world => world.missions?.state.l5?.gloom,
    // Sam hides in the bus: its interior light blinks until she is found.
    lights: world => {
      const sam = world.missions?.state.l5?.survivors.find(r => r.key === 'sam');
      const bus = world.missions?.def.anchors['l5-ring-sam'];
      if (sam?.status !== 'hidden' || !bus || world.tick % 90 >= 45) return [];
      return [
        {
          type: 'point',
          color: 'light_led_white',
          intensity: 8,
          range: 5,
          flicker: 'none',
          shadow: 'none',
          position: [bus.x, 1.2, bus.z],
          direction: [0, -1, 0],
        },
      ];
    },
  },
  story: {
    speaking: (world, id) => {
      const state = world.missions?.state,
        line = state?.subtitle?.id;
      if (world.scenario !== 'L5' || !line?.startsWith('L5.found.')) return false;
      const key = line.slice('L5.found.'.length);
      return state?.l5?.survivors.some(row => row.key === key && row.id === id) ?? false;
    },
  },
  objective: {
    // The search spots are unmarked (found by sound), but once the first survivor follows, guidance points at the next
    // one on the first-rescue route (Mr. Okafor in the church) until he is found; before anyone is found it points at
    // the first survivor on the route (Mia), so the opening search has a direction.
    marker: mission => {
      if (mission.def.id !== 'L5' || mission.state.steps.look?.status !== 'active') return undefined;
      const l5 = mission.state.l5,
        [first, next] = l5Rescue.firstRescue.route;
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
      return metro ? `${fallback} · ${metro}` : undefined;
    },
    markerDone: mission => !!mission.state.l5?.shutterAt,
  },
  hud: {
    alarm: world => world.missions?.state.l5?.alarm,
    pingCue: world => {
      const l5 = world.missions?.state.l5;
      return l5 && l5.phase !== 'cellar'
        ? { cue: l5.cue ?? undefined, rangeM: l5Rescue.survivors.cueRangeM, pingS: l5Rescue.survivors.pingS }
        : undefined;
    },
    survivorsFound: world => world.missions?.state.l5?.found,
    survivorCard: (world, key) => world.missions?.state.l5?.survivors.find(r => r.key === key),
    // No pin, place name or distance to a hiding place; the sign-of-life sounds lead the search.
    survivorPanel: (world, at) => {
      const mission = world.missions,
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
      };
    },
  },
  audio: {
    scoreReady: world => l5MusicReady(world.missions?.state),
  },
};
