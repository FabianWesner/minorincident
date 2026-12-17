import { radarCssDeg, radarPctPerM } from './radarScale';
import type { DistrictLayout } from '../content/districts/types';

// The HUD projects radarRangeM to radarEdgePct of the map (radarScale.ts). Paint once and scroll in
// fractions of the backing sheet so pin registration also holds on phones.
export function streetMap(layout: DistrictLayout, parent: HTMLElement) {
  const edge = document.createElement('div');
  edge.className = 'hud-atlas';
  edge.setAttribute('aria-hidden', 'true');
  const sheet = document.createElement('canvas');
  const width = 240,
    height = 180,
    scale = 4;
  sheet.width = width * scale;
  sheet.height = height * scale;
  const c = sheet.getContext('2d')!;
  c.scale(scale, scale);
  c.translate(width / 2, height / 2);
  c.fillStyle = '#153943';
  c.fillRect(-width / 2, -height / 2, width, height);
  const shade: Record<string, string> = { grass: '#487566', asphalt: '#dfba80', tile: '#71908a', gravel: '#72827b', wood: '#6e7667' };
  for (const s of layout.surfaces) {
    c.fillStyle = shade[s.surface] ?? shade.grass;
    c.beginPath();
    for (const [x, z] of s.polygon) c.lineTo(x, z);
    c.fill();
  }
  for (const {
    position: [x, , z],
    assetId,
  } of layout.placements)
    if (assetId.includes('tree')) {
      c.beginPath();
      c.arc(x, z, 1.52, 0, Math.PI * 2);
      c.fillStyle = '#315f53';
      c.fill();
    }
  c.strokeStyle = '#184552';
  c.lineWidth = 0.56;
  for (const {
    aabb: { min, max },
  } of layout.buildings) {
    const w = max[0] - min[0],
      h = max[2] - min[2];
    c.fillStyle = '#315261';
    c.fillRect(min[0], min[2], w, h);
    c.strokeRect(min[0], min[2], w, h);
    c.fillStyle = '#436477';
    c.fillRect(min[0] + 0.5, min[2] + 0.5, w - 1, h * 0.45);
  }
  let factor = 0;
  edge.append(sheet);
  parent.prepend(edge);
  return {
    move(x: number, z: number, cameraFactor = 1, yaw = 0) {
      // The whole round sheet turns with the view (screen-up = radar-up); the canvas offset stays in north-up sheet space.
      edge.style.rotate = radarCssDeg(yaw).toFixed(2) + 'deg';
      if (cameraFactor !== factor) {
        factor = cameraFactor;
        sheet.style.width = width * radarPctPerM(factor) + '%';
        sheet.style.height = height * radarPctPerM(factor) + '%';
      }
      sheet.style.transform = 'translate(' + (-50 - (100 * x) / width).toFixed(3) + '%,' + (-50 - (100 * z) / height).toFixed(3) + '%)';
    },
    dispose() {
      edge.remove();
    },
  };
}
