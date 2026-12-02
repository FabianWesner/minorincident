/** Owns the metro shutter pose through the small placement operations shared by its level view and Scene Lab. */
import type { Object3D } from 'three';
export interface MetroShutterView {
  eachPlacement(
    assetId: string,
    visit: (
      ref: Object3D,
      groups: readonly { slide(part: string, height: number, ref: Object3D): void }[],
      index: number,
    ) => boolean | void,
  ): void;
}
/** The metro entrance shutter (0 open .. 1 closed): the authored half-open leaf rises to 1.9 m clearance, then its bar
 * lowers onto the platform. Cached per placement so a late-streamed canopy still receives the current pose. */
export function poseMetroShutter(districts: MetroShutterView, closed: number): void {
  closed = Math.max(0, Math.min(1, closed));
  districts.eachPlacement('bld.metro-entrance', (ref, groups) => {
    if (ref.userData.metroShutterClosed === closed) return;
    ref.userData.metroShutterClosed = closed;
    for (const group of groups) group.slide('shutter', 0.7 - 1.9 * closed, ref);
  });
}
