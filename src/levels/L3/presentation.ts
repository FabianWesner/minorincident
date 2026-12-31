/** Level 3 presentation: the army barrier boom and the corridor view switches. */
import { lineRules } from './lineRules';
import { storyCast } from '../../presentation/storyCast';
import type { LevelPresentation } from '../../presentation/levelPresentation';
import { l3EvacuationText } from './LevelThreeCollapse';
import { pedestrianBodies } from '../../data/npcs';
import { onSide } from './responsePosts';
import { l3, l3SmokePlumes } from './data';
import { livingSquadSpeaker } from './collapse/squad';

/** The complete cast: all corridor pedestrians, officers and checkpoint soldiers (laboratory, depot and firefighter
 * batches are discovered if a future authored entity needs them). */
const castModels = [...pedestrianBodies, 'npc.police-officer', 'npc.national-guard'];

// Keep smoke on alternating verges. The centre of each road and the
// alleys must stay readable when the camera travels through a plume.
const streetLines = Object.values(l3.map.streets);
const vergeM = 4;
const spacingM = 13;
const intersectionClearanceM = 7;
const crossStreets = [-120, -55, 40, 128, -90, -15, 85];
const vergeScale = 0.62;
const kerbSmoke = l3SmokePlumes.filter(({ x, z }) =>
  crossStreets.every(at => Math.abs(x - at) > intersectionClearanceM) &&
  streetLines.some(centre => Math.abs(z - centre) === vergeM && (x + (z > centre ? 4 : 0)) % spacingM === 0),
).map(plume => ({ ...plume, size: plume.size * vergeScale }));

export const levelThreePresentation: LevelPresentation = {
  // The soldiers who hold the gate at the end of the corridor.
  cast: storyCast([], world => (/^segment-3/.test(world.systems.missions?.state.checkpoint ?? '') ? ['npc.national-guard'] : [])),
  config: {
    loading: {
      fullShaderWarmUp: true,
      pacedLoadHigh: true,
      soloPreRender: true,
    },
    district: {
      // Shop glass starts at grade. Road debris already has its surface height.
      modelBaseOffsetsM: {
        'decay.broken-glass': { atGrade: 0.13 },
        'decay.looted-store': 0.13,
        'decal.blood-trail': 0.074,
        'wpn.police-baton': 0.13,
        'prop.tear-gas-canister': 0.05,
      },
      modelAssets: { 'decay.blown-sandbags': 'decay.breached-line', 'wpn.police-baton': 'prop.lost-truncheon' },
      // Retaining panels, steel coping and a narrow amber harbour stripe.
      boundaryRails: [
        {
          token: 'navySeam',
          heightScale: 1,
          heightOffset: -0.14,
          centerScale: 0.5,
          centerOffset: -0.07,
          widthExtra: 0.037,
          depthExtra: 0.037,
        },
        { token: 'khaki', heightScale: 0, heightOffset: 0.181, centerScale: 1, centerOffset: -0.118, widthExtra: 0.101, depthExtra: 0.101 },
        {
          token: 'schoolBusYellow',
          heightScale: 0,
          heightOffset: 0.094,
          centerScale: 1,
          centerOffset: -0.37,
          widthExtra: 0.048,
          depthExtra: 0.048,
        },
      ],
      vehiclesOnSide: onSide,
      lowBatchShadowsOff: true,
      lowMergedShadowBudget: 0,
      decayReferences: true,
      townInstancing: true,
    },
    hud: {
      /** Player-facing labels of the retry checkpoints (after "Retry from"). */
      checkpointNames: {
        start: 'the police station',
        armory: 'the armory',
        fallback: 'the police station',
        'segment-2': 'the shopping street',
        'segment-2b': 'the shopping street',
        'segment-3': 'the main road',
        'segment-3b': 'the army checkpoint',
      },
      onboardingLessons: [7, 8],
    },
    effects: {
      // Wreck smoke columns stand along the streets east of the station.
      smokePlumes: { fromX: -126, plumes: kerbSmoke },
    },
    crowd: {
      civilianAlarm: ({ states }) => !!states.attack && !states.crossed,
      castOnly: true,
      heroTiers: true,
      // Warm the same detailed bodies used when a falling pedestrian settles.
      civilianModels: castModels,
      corpseTierModels: castModels,
    },
  },
  camera: {
    // At the shop row the foreground roofs can span both the squad and
    // the dog. Fade the obstructing building as one piece on this stretch.
    occlusion: (_world, at) => ({
      wholeBuildings: at.z < l3.map.streets.blvd + 7 && at.x > l3.map.corridor[0] && at.x < l3.map.corridor[1],
    }),
  },
  story: {
    line: (_world, id) => lineRules[id],
    /** In-person and radio speakers the authored lines omit. */
    caption: (_world, id, text) =>
      id === 'L3.sergeant' || id === 'L3.handgun'
        ? `Sergeant: ${text}`
        : id === 'L3.dispatch' || id === 'L3.alone'
          ? `Radio: ${text}`
          : undefined,
    // A living squad officer delivers the sergeant's lines; if the squad has fallen the short alternate line is radio-only.
    speaking: (world, id) => {
      const state = world.systems.missions?.state;
      return (
        world.scenario === 'L3' &&
        (state?.subtitle?.id === 'L3.sergeant' || state?.subtitle?.id === 'L3.handgun') &&
        livingSquadSpeaker(world) === id
      );
    },
  },
  objective: {
    text: mission => l3EvacuationText(mission) ?? undefined,
  },
};
