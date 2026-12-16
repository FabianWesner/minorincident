/**
 * The HUD radar's one scale (PO 2026-12-16: "Make sure the distance on the radar is the same on all levels"): `radarRangeM` world
 * metres reach `radarEdgePct` percent of the map from its centre, on every level, at every camera zoom and framing. No level,
 * zoom or weapon view changes it; every radar layer (threats, discoveries, objective/home pins, followers, voice signs, the
 * street sheet and the L8 arena outline) projects through here.
 */
export const radarRangeM = 30;
export const radarEdgePct = 44;
/** Percent of the map per world metre. */
export const radarPctPerM = radarEdgePct / radarRangeM;

/** Map position (percent, centre 50/50, north-up) of a world offset; `clamp` pins anything beyond range to the edge ring. */
export function radarPlacement(dx: number, dz: number, clamp = false): { left: number; top: number; clamped: boolean } {
  const d = Math.hypot(dx, dz),
    clamped = clamp && d > radarRangeM,
    scale = clamped ? radarEdgePct / d : radarPctPerM;
  return { left: 50 + dx * scale, top: 50 + dz * scale, clamped };
}
