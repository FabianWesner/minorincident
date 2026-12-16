/** Mission and camera anchor names for the Fairhaven camp. */
import { campLandmarks, l4FuelTruck } from '../../content/districts/fairhaven/camp';

type P = readonly [number, number];

/** Named world points authored into the L4 layout copy (resolved through the ordinary mission anchor lookup). */
export const l4Anchors: Record<string, P> = {
  'l4-start': [-84, 47.9],
  'l4-quartermaster': [-23.2, 0.6],
  'l4-qm-npc': [-26.6, 0.6],
  'l4-registration': [-26, -8],
  // PO 2026-12-16 opening flow: the cellar key at the armoury truck (Harbor Street behind the town hall, through the north alley), the
  // siren control at the army post by the Lakeshore gap (south-east), and the siren horns on the town hall the lure pulls the horde to.
  'l4-armoury': [-30, -38.7],
  'l4-siren': [-3.5, 24.8],
  'l4-siren-horn': [-21, -18.5],
  'l4-plaza': campLandmarks.pairs.plaza,
  'l4-cellar-door': [0, 0], // replaced by the layout's kessler-cellar-door at load (see levelFourLayouts)
  'l4-brace': [0, 0], // replaced from the cellar placement
  'l4-fuel': [l4FuelTruck.x, l4FuelTruck.z],
  'l4-hmg-1': campLandmarks.guns[0],
  'l4-hmg-2': campLandmarks.guns[1],
  'l4-tank-stop': [-20, 27.5],
  'photo-l4-convoy-arrival': [-6, 3],
  'photo-l4-plaza-safe': [-20, 4],
  'photo-l4-harbor-street-safe': [-12, -38],
  'photo-l4-metro-entrance-safe': [57, -42],
  'photo-l4-first-turn': [-26, -4],
  'photo-l4-war-line': [-22, 4],
  'photo-l4-tank': [-18, 22],
  'photo-l4-collapse': [4, -6],
  'photo-l4-basement': [75, -4],
  'pair-plaza': campLandmarks.pairs.plaza,
  'pair-harbor-street': campLandmarks.pairs.harbor,
  'pair-metro-entrance': campLandmarks.pairs.metro,
  'pair-kessler-lane': campLandmarks.pairs.kessler,
};
