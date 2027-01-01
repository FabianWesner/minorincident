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

/**
 * The radar's camera factor for a view. PO 2026-12-17 ("radar is the same everywhere"; scale-unify decision): a first-person lens
 * (L6 platform view, L9 cab) shows no ground width to follow, and its follow rig still widens on ramp jumps and drive speed
 * (L9 measured 41-46 m). Under a play lens the radar keeps the fixed 30 m range, the same on-screen feel as the top-down levels
 * at default zoom; the follow camera keeps its ground-width factor.
 */
export function radarCameraFactor(view: { readonly playLens?: unknown; readonly groundWidthScale: number }): number {
  return view.playLens ? 1 : view.groundWidthScale;
}

/** Radar range in metres for a camera factor (1 = standard framing at zoom 1). */
export function radarRange(cameraFactor = 1): number {
  return radarRangeM * (Number.isFinite(cameraFactor) && cameraFactor > 0 ? cameraFactor : 1);
}
/** Percent of the map per world metre. */
export function radarPctPerM(cameraFactor = 1): number {
  return radarEdgePct / radarRange(cameraFactor);
}

/**
 * Radar orientation. PO 2026-12-17 (L10, verbatim): "Radar und Realität sind out of sync. Ich stehe links von dem Checkpoint, aber im
 * Radar stehe ich bereits rechts vom Checkpoint." The radar was drawn north-up (world -Z up) while the follow camera looks along its
 * fixed azimuth (pi/4: screen-up is world (-1, -1)), so every pin sat 45 degrees off what the screen shows, and pins ahead of
 * the courier crossed sides. Orchestrator decision: the radar turns with the view, screen-up = radar-up; the 'N' mark moves
 * around the rim to show north. `yaw` is the azimuth of screen-up on the ground: up = (-sin yaw, -cos yaw), as the movement keys
 * read it (0 = north-up, pi/4 = the follow camera). Lenses at her height (eyes, behind, L9 cab) give their view direction.
 */
export function radarYaw(camera: { readonly matrixWorld: { readonly elements: ArrayLike<number> } }): number {
  const e = camera.matrixWorld.elements;
  // Screen-up on the ground: the view direction (-Z column) plus the camera's up (Y column), both flattened. Their sum holds
  // for any pitch, from straight down (forward flat = 0) to eye level (up flat = 0); a roll-free camera has them parallel.
  const x = -e[8] + e[4],
    z = -e[10] + e[6];
  return Math.hypot(x, z) < 1e-6 ? 0 : Math.atan2(-x, -z);
}

/** A world offset turned into radar axes: `right` toward the screen's right, `down` toward the screen's bottom (metres). */
export function radarAxes(dx: number, dz: number, yaw = 0): { right: number; down: number } {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  return { right: dx * c - dz * s, down: dx * s + dz * c };
}

/** Map position (percent, centre 50/50, screen-up = radar-up for `yaw`) of a world offset; `clamp` pins anything beyond range
 * to the edge ring. */
export function radarPlacement(
  dx: number,
  dz: number,
  clamp = false,
  cameraFactor = 1,
  yaw = 0,
): { left: number; top: number; clamped: boolean } {
  const d = Math.hypot(dx, dz),
    clamped = clamp && d > radarRange(cameraFactor),
    scale = clamped ? radarEdgePct / d : radarPctPerM(cameraFactor),
    { right, down } = radarAxes(dx, dz, yaw);
  return { left: 50 + right * scale, top: 50 + down * scale, clamped };
}

/** The same turn as a CSS rotation (clockwise degrees) for drawn layers: the street sheet, the arena outline, the player arrow. */
export function radarCssDeg(yaw: number): number {
  return (yaw * 180) / Math.PI;
}
