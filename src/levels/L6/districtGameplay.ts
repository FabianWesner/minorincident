import { anchor, type DistrictGameplay } from '../../content/districts/types';

/** Subway district gameplay authored by the level. */
export const gameplay: DistrictGameplay = {
  id: 'D-SUBWAY',
  playerStart: anchor('player-start'),
  spawns: [],
  spawnVolumes: [],
  triggers: [],
  objectives: [{ id: 'exit', position: anchor('night-exit') }],
  interactables: [],
  civilianRoutes: [],
  safePoints: [],
  photoSpots: [],
  decay: [],
};
