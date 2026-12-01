/** Level 8 district art for D-ZOO: the exit gate leaves split from the baked silver mesh (posed by the L8 views). */
import type { DistrictArt } from '../../../render/districtArt';
import { zooExitGate } from './zooExitGate';

/** Key of the gate leaves kept for the level views (`DistrictView.artParts`). */
export const zooGateLeavesKey = 'zoo-exit-leaves';

export const zooArt: DistrictArt = {
  bakedLayout(scene, { keep }) {
    const gate = zooExitGate(scene);
    for (const leaf of gate.leaves) keep(zooGateLeavesKey, leaf);
    return gate.geometry;
  },
};
