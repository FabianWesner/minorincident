import { anchor, type DistrictGameplay } from './types';
import { civilianRoutineLabels } from '../../data/npcs';
/* eslint-disable level/no-mission-id-literal -- these anchors belong to the shared D-GROVE district, populated by L1 and L4. */
/**
 * D-GROVE: gameplay-only data on the skeleton layout. Lane A refines the layout; lane E wires objectives and
 * interactions through the mission, with the morning population's stable routine and landmark anchors.
 */
export const gameplay: DistrictGameplay = {
  id: 'D-GROVE',
  companionSafe: true,
  morningTown: true,
  populationRoutines: civilianRoutineLabels,
  populationLandmarks: { garage: 'garage-door', lab: 'lab-door', fireStation: 'fire-bay-door' },
  populationClearAnchors: [
    'bike-start',
    'parcel-counter',
    'parcel-door',
    'lab-bike-rack',
    'lab-gate',
    'lab-door',
    'garage-door',
    'garage-bat',
    'fire-bay-door',
    'fire-bay-trigger',
    'carwash-start',
  ],
  playerStart: anchor('player-start'),
  spawns: [anchor('player-start')],
  spawnVolumes: [{ center: anchor('player-start'), radius: 1 }],
  triggers: [
    { id: 'lab-forecourt', position: anchor('lab-gate'), radius: 4 },
    { id: 'fire-bay', position: anchor('fire-bay-trigger'), radius: 0.65 },
  ],
  objectives: [
    { id: 'pickup', position: anchor('parcel-counter') },
    { id: 'deliver', position: anchor('lab-door') },
    { id: 'bat', position: anchor('garage-bat') },
    { id: 'fire-station', position: anchor('fire-bay-trigger') },
  ],
  interactables: [
    { id: 'parcel-counter', position: anchor('parcel-counter') },
    { id: 'lab-door', position: anchor('lab-door') },
    { id: 'garage-bat', position: anchor('garage-bat') },
  ],
  // PO 2026-10-07: 2-3 med packs at sensible, discoverable spots on the post-accident route (+50 % HP each, one-shot,
  // never respawned). Garage, Elm west sidewalk and station approach: reachable along the restored final leg.
  interactions: {
    pickups: [
      { kind: 'medkit', position: { x: 21.8, z: 37.8 } },
      { kind: 'medkit', position: { x: -19.25, z: 33.75 } },
      { kind: 'medkit', position: { x: -61.25, z: 33.75 } },
    ],
  },
  civilianRoutes: [[anchor('bus-stop'), anchor('cafe-patio'), anchor('parcel-door')]],
  safePoints: [anchor('fire-bay-trigger')],
  photoSpots: [
    ['l1-morning', [24, 28, 24]],
    ['l1-pickup', [18, 22, 18]],
    ['l1-facility', [22, 26, 22]],
    ['l1-accident', [18, 22, 18]],
    ['l1-escape', [22, 26, 22]],
    ['l1-spread', [22, 26, 22]],
    ['l1-garage', [18, 22, 18]],
    ['l1-horde', [24, 28, 24]],
    ['l1-safe', [16, 20, 16]],
  ].map(([name, offset]) => ({
    name: name as string,
    target: anchor(`photo-${name}`),
    offset: offset as [number, number, number],
  })),
  decay: [],
};
