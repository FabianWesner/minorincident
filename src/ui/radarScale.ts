/**
 * The HUD radar's one scale. PO 2026-12-16 ("Make sure the distance on the radar is the same on all levels"; orchestrator decision
 * 12-16, option a): the radar covers the same share of the visible ground on every level. At the standard follow framing
 * (zoom 1) `radarRangeM` world metres reach `radarEdgePct` percent of the map from its centre; the only input is the camera
 * factor (`View.groundWidthScale`: player zoom, level road framing such as L10's 1.3x, launcher zoom-out, driving), so the ratio
 * radar range : visible ground width is one constant. Every radar layer (threats, discoveries, objective/home pins, followers,
 * voice signs, the street sheet and the L8 arena outline) projects through here.
 */
export const radarRangeM = 30;
export const radarEdgePct = 44;

/** Radar range in metres for a camera factor (1 = standard framing at zoom 1). */
export function radarRange(cameraFactor = 1): number {
  return radarRangeM * (Number.isFinite(cameraFactor) && cameraFactor > 0 ? cameraFactor : 1);
}
/** Percent of the map per world metre. */
export function radarPctPerM(cameraFactor = 1): number {
  return radarEdgePct / radarRange(cameraFactor);
}

/** Map position (percent, centre 50/50, north-up) of a world offset; `clamp` pins anything beyond range to the edge ring. */
export function radarPlacement(dx: number, dz: number, clamp = false, cameraFactor = 1): { left: number; top: number; clamped: boolean } {
  const d = Math.hypot(dx, dz),
    clamped = clamp && d > radarRange(cameraFactor),
    scale = clamped ? radarEdgePct / d : radarPctPerM(cameraFactor);
  return { left: 50 + dx * scale, top: 50 + dz * scale, clamped };
}
