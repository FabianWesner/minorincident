/** Courier-bike GLB metres at the runtime toy scale; measured in assets/veh.courier-bike/report.json. */
export const bicycleGeometry = {
  scale: 0.6,
  minX: -1.385681 * 0.6,
  maxX: 1.411812 * 0.6,
  halfWidth: 0.380008 * 0.6,
  height: 1.204 * 0.6,
  rearWheel: -0.94 * 0.6,
  frontWheel: 1.035 * 0.6,
  /** While mounted the saddle is centred on the player capsule. */
  mountOffset: 0.65 * 0.6,
  edgeClearance: 0.1,
} as const;
