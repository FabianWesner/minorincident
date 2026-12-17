import { attribute, setHidden, style } from './dom';
import { radarAxes, radarCssDeg, radarPctPerM, radarPlacement, radarYaw } from './radarScale';

const step = Math.PI / 360;

/**
 * Turns the HUD radar with the view this frame (PO 12-17 L10: radar and reality out of sync): returns the radar yaw, quantised to
 * 0.5 degrees against jitter, and moves the 'N' mark around the rim (CSS `--radar-n-x/y`, ui.css `.hud-map-n`).
 */
export function turnRadar(map: HTMLElement, camera: Parameters<typeof radarYaw>[0]): number {
  const yaw = Math.round(radarYaw(camera) / step) * step,
    north = radarAxes(0, -1, yaw);
  attribute(map, 'data-radar-yaw', yaw.toFixed(4));
  style(map, '--radar-n-x', north.right.toFixed(4));
  style(map, '--radar-n-y', north.down.toFixed(4));
  return yaw;
}

/** A world rectangle (the L8 arena) drawn on the radar: centred on its projection, sized in metres, turned with the radar. */
export function placeRadarArea(
  area: HTMLElement,
  zone: { x0: number; x1: number; z0: number; z1: number } | undefined,
  px: number,
  pz: number,
  factor: number,
  yaw: number,
): void {
  setHidden(area, !zone);
  if (!zone) return;
  const centre = radarPlacement((zone.x0 + zone.x1) / 2 - px, (zone.z0 + zone.z1) / 2 - pz, false, factor, yaw);
  style(area, 'width', `${(zone.x1 - zone.x0) * radarPctPerM(factor)}%`);
  style(area, 'height', `${(zone.z1 - zone.z0) * radarPctPerM(factor)}%`);
  style(area, 'left', `${centre.left}%`);
  style(area, 'top', `${centre.top}%`);
  style(area, 'transform', `translate(-50%,-50%) rotate(${radarCssDeg(yaw).toFixed(2)}deg)`);
}
