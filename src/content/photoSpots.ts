/**
 * Photo spots of the level compositions (src/content/compositions.ts): spot name and camera offset; the target is the
 * district anchor `photo-<name>` (or the `pair-*` anchor itself). Content, like the anchors they frame: the level packages
 * and the layout tools read them from here.
 */
type Spots = readonly (readonly [string, readonly [number, number, number]])[];
import { subwayExitViewAnchorId } from './districts/D-SUBWAY';

/** Photo spots (section 6): name and camera offset, same framing scale as the L2 spots. */
export const l3PhotoSpots: Spots = [
  ['l3-station-yard', [16, 20, 16]],
  ['l3-station-attack', [18, 22, 18]],
  ['l3-squad-strong', [16, 20, 16]],
  ['l3-oak-avenue', [18, 22, 18]],
  ['l3-commerce-street', [18, 22, 18]],
  ['l3-grove-boulevard', [14, 17, 14]],
  ['l3-alone', [16, 20, 16]],
  ['l3-army-checkpoint', [18, 22, 18]],
];

/** Photo spots (section 6): name and camera offset, same framing scale as the L2/L3 spots. */
export const l4PhotoSpots: Spots = [
  ['l4-convoy-arrival', [18, 22, 18]],
  ['l4-plaza-safe', [20, 24, 20]],
  ['l4-harbor-street-safe', [16, 19, 16]],
  ['l4-metro-entrance-safe', [14, 17, 14]],
  ['l4-first-turn', [14, 17, 14]],
  ['l4-war-line', [22, 26, 22]],
  ['l4-tank', [20, 24, 20]],
  ['l4-collapse', [-26, 28, 26]],
  ['l4-basement', [9, 11, 9]],
  // E23: Harbor Street and Kessler Lane are seen from where the rooflines do not hide them (down the street from the west; from the north-west over the lane).
  // The shared W0/W5 plaza overview includes the surrounding burning blocks:
  // the old tight pose framed only one of L5's thirteen smoke-column tops.
  ['pair-plaza', [50, 40, 50]],
  ['pair-harbor-street', [-22, 13, 4]],
  ['pair-metro-entrance', [14, 17, 14]],
  ['pair-kessler-lane', [-14, 17, -14]],
];

/** Photo spots (section 6): the four L4 pair cameras (same anchors and framing) plus the L5 ones. */
export const l5PhotoSpots: Spots = [
  ...l4PhotoSpots.filter(([name]) => name.startsWith('pair-')),
  ['l5-basement-exit', [-9, 12, -9]],
  ['l5-sign-of-life', [14, 17, 14]],
  ['l5-group-of-five', [-28, 24, 0]],
  ['l5-metro-shelter', [0, 28, -34]],
  ['l5-metro-doors', [0, 10, 10]],
];

/** L6 spots: name, anchor ground point [x, z], and an optional shared district anchor. */
export const l6PhotoSpots = [
  ['l6-shelter-calm', [0, -2]],
  ['l6-first-breach', [-10, -14]],
  ['l6-shelter-fails', [0, -4]],
  ['l6-tunnel-retreat', [110, 15]],
  ['l6-chokepoint', [150, 15]],
  ['l6-straggler', [130, 15]],
  ['l6-exit-night', [268, 15], subwayExitViewAnchorId],
] as const;
