import { BufferAttribute, type BufferGeometry } from 'three/webgpu';
import { paint } from './signCanvas';

/** The farm kit has one full-height quad per plant at every LOD. Only
 * those quads need a cutout. The shorter folded blades keep their outline. */
export function maizeCards(geometry: BufferGeometry) {
  const pos = geometry.getAttribute('position');
  const index = geometry.index;
  const uv = new Uint8Array(pos.count * 2);
  const bladeLimitM = 1.5;
  for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
    const a = index?.getX(i) ?? i,
      b = index?.getX(i + 1) ?? i + 1,
      d = index?.getX(i + 2) ?? i + 2;
    const min = Math.min(pos.getX(a), pos.getX(b), pos.getX(d));
    const max = Math.max(pos.getX(a), pos.getX(b), pos.getX(d));
    const top = Math.max(pos.getY(a), pos.getY(b), pos.getY(d));
    const bottom = Math.min(pos.getY(a), pos.getY(b), pos.getY(d));
    if (max - min < 0.9 || top - bottom < bladeLimitM) continue;
    for (const j of [a, b, d]) {
      uv[j * 2] = pos.getX(j) > (min + max) / 2 ? 255 : 0;
      uv[j * 2 + 1] = pos.getY(j) > (top + bottom) / 2 ? 255 : 0;
    }
  }
  geometry.setAttribute('_maize', new BufferAttribute(uv, 2, true));
}

/** Transparent gaps between alternating folded leaves, pale silk on the
 * sunward edge. The bottom left texel is reserved for solid 3D blades. */
export function maizeMap() {
  return paint(128, 256, c => {
    c.fillStyle = '#ffdb75';
    c.fillRect(61, 31, 6, 225);
    for (let i = 0; i < 10; i++) {
      c.save();
      c.translate(64, 229 - i * 17);
      c.scale((i % 2 ? 1 : -1) * (1 - 0.032 * i), 1);
      const blade = c.createLinearGradient(0, 0, 50, -23);
      blade.addColorStop(0, '#54883b');
      blade.addColorStop(0.65, '#c3d546');
      blade.addColorStop(1, '#ffcb51');
      c.fillStyle = blade;
      c.beginPath();
      c.moveTo(0, 4);
      c.bezierCurveTo(22, -6, 38, -42, 63, -4);
      c.bezierCurveTo(56, -48, 23, -54, 0, -5);
      c.fill();
      c.strokeStyle = '#ffeb89';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(2, -4);
      c.quadraticCurveTo(41, -53, 61, -10);
      c.stroke();
      c.restore();
    }
    c.lineCap = 'round';
    for (let k = -2; k <= 2; k++) {
      c.strokeStyle = k % 2 ? '#ffb041' : '#ffe6a1';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(64, 40);
      c.lineTo(64 + k * 9, 4 + Math.abs(k) * 7);
      c.stroke();
    }
    c.fillStyle = '#cad556';
    c.fillRect(0, 252, 4, 4);
  });
}
