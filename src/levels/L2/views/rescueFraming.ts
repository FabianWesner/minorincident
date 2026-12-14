import { MathUtils } from 'three';
import type { View } from '../../../render/View';
import { l2, l2Anchors, l2Station } from '../data';

// Radius and offset are in metres. The three wider compositions fall off
// continuously onto the existing follow path without turning screen north.
const apron = { x: l2Station.x + 5, z: l2Station.z - 0.65, radius: 5.2 };
const plaza = { x: l2Anchors['l2-forecourt'][0], z: l2Anchors['l2-forecourt'][1], radius: 4.5 };
const crossing = { x: l2.checkpoint.gateX + 4, z: (l2.checkpoint.gateZ[0] + l2.checkpoint.gateZ[1]) / 2, radius: 5 };
const approachM = 9;
const wideShot = { apron: 0.33, plaza: 0.18, crossing: 0.05 };
// The near row of garden trees grows along the south perimeter. Look
// down into the lane before the canopy reaches the centre of the frame.
const canopyPitch = MathUtils.degToRad(17);
const laneM = { startX: -39, endX: 75, edgeZ: 39 };
// The garden path meets a cross street. Frame the junction from either
// approach, then release the lens as the two subjects come together.
const junction = { x: 20, z: 48, clearM: 12, blendM: 12, focusShare: 0.5 };
const sightRadiusM = { opening: 32, close: 17, zoomSpan: 5 };
const stationPitch = MathUtils.degToRad(6.5);
const gateClearance = MathUtils.degToRad(11);
const streetPitch = MathUtils.degToRad(3.2);
const portraitAspect = 0.58;
const landscapeAspect = 1.36;

export function rescueFraming(view: View): NonNullable<View['composeFollow']> {
  return (camera, target, radius, zoom) => {
    const weight = (site: typeof apron) =>
      1 - MathUtils.smoothstep(Math.hypot(target.x - site.x, target.z - site.z), site.radius, site.radius + approachM);
    const bay = weight(apron),
      market = weight(plaza),
      bridge = weight(crossing);
    const landscape = MathUtils.smoothstep(camera.aspect, portraitAspect, landscapeAspect);
    const framing = wideShot.apron * bay + wideShot.plaza * market + wideShot.crossing * bridge;
    const widen = framing * (1 - 0.72 * MathUtils.smoothstep(zoom, 1, 1.6));
    const lane =
      MathUtils.smoothstep(target.z, laneM.edgeZ, laneM.edgeZ + 8) *
      MathUtils.smoothstep(target.x, laneM.startX, laneM.startX + approachM) *
      (1 - MathUtils.smoothstep(target.x, laneM.endX - approachM, laneM.endX));
    const dx = junction.x - target.x,
      dz = junction.z - target.z;
    const distance = Math.hypot(dx, dz);
    const near = 1 - MathUtils.smoothstep(distance, junction.clearM, junction.clearM + junction.blendM);
    const approach = MathUtils.smoothstep(Math.max(dx, dz), 0, 5);
    const corner = near * approach * landscape;
    const lead = corner * junction.focusShare * Math.min(1, junction.clearM / Math.max(distance, 1));
    const pulled = radius * (1 + widen);
    const span = MathUtils.smoothstep(distance, 0, junction.clearM);
    const minimum = MathUtils.lerp(sightRadiusM.close, sightRadiusM.opening + (zoom - 1) * sightRadiusM.zoomSpan, span);
    const reach = MathUtils.lerp(pulled, Math.max(pulled, minimum), corner);
    const pitch = view.polar + streetPitch + stationPitch * bay - gateClearance * bridge - canopyPitch * MathUtils.lerp(lane, 0.74, corner);
    target.x += lead * dx + landscape * (0.68 * bay - 1.35 * market - 0.49 * bridge);
    target.z += lead * dz - landscape * (2.34 * bay + 1.31 * market + 0.57 * bridge + 0.93 * lane * (1 - corner));
    target.y += 0.49 - 0.74 * corner + (0.92 + 0.65 * (1 - MathUtils.smoothstep(zoom, 0.65, 1))) * bay + 0.34 * market + 0.36 * bridge;
    camera.position.setFromSphericalCoords(reach, pitch, view.azimuth).add(target);
  };
}
