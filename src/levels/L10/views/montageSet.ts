import { Mesh, PlaneGeometry, type Group } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { palette as ink } from '../../../data/palette';
import { paint } from '../../../render/district/signCanvas';
import type { Materials } from '../../../render/Materials';
import { Sculpt } from '../../../render/props/Sculpt';
import type { ShotDef } from './montage';

const extentM = 144;
const halfM = extentM / 2;
type Brush = CanvasRenderingContext2D;

function pavement(c: Brush, def: ShotDef, rng: Rng) {
  for (const { token, x, z, w, d } of def.patches ?? []) {
    const road = token === 'asphalt';
    const cross = w < d;
    const length = cross ? d : w,
      width = cross ? w : d;
    c.save();
    c.translate(x, z);
    if (cross) c.rotate(Math.PI / 2);
    c.fillStyle = ink[token];
    c.fillRect(-length / 2, -width / 2, length, width);
    c.fillStyle = ink.navy + '65';
    for (let i = -length / 2; i < length / 2; i += road ? 6 : 1.75) c.fillRect(i, -width / 2, 0.065, width);
    for (const side of [-1, 1]) {
      const kerb = (side * width) / 2;
      c.fillStyle = ink.navy + 'a8';
      c.fillRect(-length / 2, kerb, length, -side * 0.39);
      c.fillStyle = ink.shirt;
      c.fillRect(-length / 2, kerb, length, -side * 0.14);
    }
    if (road) {
      c.fillStyle = ink.windowGlow;
      for (let i = -length / 2; i < length / 2; i += 4) c.fillRect(i, 0, 2.1, 0.14);
      for (let i = 0; i < 8; i++) {
        c.fillStyle = ink.shirt;
        c.fillRect(-9.5, -width / 2 + (width * (i + 0.5)) / 8, 3, width / 16);
      }
    }
    c.restore();
  }
  if (def.water) {
    const [x, z, x1, z1] = def.water;
    c.fillStyle = ink.poloLight;
    c.fillRect(x, z, x1 - x, z1 - z);
    c.fillStyle = ink.shirt + 'aa';
    for (let i = 0; i < 330; i++) c.fillRect(x + rng.next() * (x1 - x), z + rng.next() * (z1 - z), rng.next() * 3, 0.12);
  }
}

function surface(c: Brush, def: ShotDef) {
  const rng = new Rng(184, 'home');
  c.scale(c.canvas.width / extentM, c.canvas.height / extentM);
  c.translate(halfM, halfM);
  c.fillStyle = def.ground === 'grass' ? ink.apronSage : ink.silver;
  c.fillRect(-halfM, -halfM, extentM, extentM);
  if (def.ground === 'sidewalk') {
    c.fillStyle = ink.denim + '75';
    for (let t = -halfM; t < halfM; t += 3) {
      c.fillRect(-halfM, t, extentM, 0.065);
      c.fillRect(t, -halfM, 0.065, extentM);
    }
  } else {
    for (let i = 0; i < 3400; i++) {
      c.fillStyle = (i % 2 ? ink.oliveSeam : ink.foliageLight) + '4d';
      c.beginPath();
      c.ellipse(rng.next() * extentM - halfM, rng.next() * extentM - halfM, 0.45 + rng.next() * 3, 0.8, -0.36, 0, Math.PI * 2);
      c.fill();
    }
  }
  pavement(c, def, rng);
  for (let i = 0; i < 16500; i++) {
    c.fillStyle = (i % 3 ? ink.uiDark : ink.shirt) + '42';
    c.fillRect(rng.next() * extentM - halfM, rng.next() * extentM - halfM, 0.5 * rng.next(), 0.12);
  }
  // The distant stage lies outside the dynamic shadow atlas.
  for (const [, x, z] of def.items) {
    c.save();
    c.translate(x, z);
    c.rotate(-0.4);
    c.scale(1.7, 1);
    const shade = c.createRadialGradient(0, 0, 0, -0.9, 0, 3.8);
    shade.addColorStop(0, ink.navy + 'b0');
    shade.addColorStop(1, ink.navy + '00');
    c.fillStyle = shade;
    c.fillRect(-5, -4, 9, 8);
    c.restore();
  }
}

// The nearest crown is 43 m from the camera. Spend the silhouette
// budget on overlapping crowns and ridges instead of hidden back faces.
export function skyline() {
  const crownSides = 8, farSides = 12, nearSides = 10;
  const s = new Sculpt(crownSides),
    rng = new Rng(135, 'ridgeline');
  for (let i = 0; i < 52; i++) {
    const angle = Math.PI * (i / 52 - 0.18);
    const x = -Math.sin(angle),
      z = -Math.cos(angle);
    const h = 9 + Math.sin(angle * 5) * 5 + rng.next() * 3;
    s.egg(ink.lavenderShadow, [x * 112, -3, z * 112], [35, h, 32], farSides);
    s.egg(ink.apronSage, [x * 73, -2, z * 73], [21, h * 0.52, 18], nearSides);
    if (rng.next() < 0.4) continue;
    const d = 43 + rng.next() * 12,
      height = 2.3 + rng.next() * 3.2;
    const trunkX = x * d,
      trunkZ = z * d;
    s.rod(ink.trouserSeam, [trunkX, 0, trunkZ], [trunkX, height, trunkZ], 0.26, 0.12);
    for (let n = 0; n < 6; n++) {
      const side = n * 2.39,
        span = 1.18 + rng.next();
      const crown = height + 1.6 - n * 0.38;
      s.egg(
        n < 2 ? ink.oliveLight : ink.apronOlive,
        [trunkX + Math.cos(side) * n * 0.42, crown, trunkZ + Math.sin(side) * n * 0.42],
        [span * 1.3, span * 0.82, span],
      );
    }
  }
  return s.geometry();
}

/** One continuous landscape for the cutaways. All actors, shadows and
 * objects stand on the same datum, including on the river bank. */
export function montageSet(materials: Materials, group: Group, def: ShotDef, low: boolean) {
  const sizePx = low ? 768 : 1536;
  const map = paint(sizePx, sizePx, c => surface(c, def));
  const plane = new Mesh(new PlaneGeometry(extentM, extentM), materials.fromTexture('ending:terrain', map));
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.015;
  plane.receiveShadow = true;
  group.add(plane);
  const owned = { geometry: plane.geometry, map };
  return owned;
}
