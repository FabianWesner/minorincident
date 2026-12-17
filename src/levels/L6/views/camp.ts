import { Float32BufferAttribute, Mesh } from 'three/webgpu';
import { attribute, vec3, positionGeometry, sin } from 'three/tsl';
import { palette } from '../../../data/palette';
import { anchorsFor, placeAnchor, placedLightId } from '../../../data/placedLights';
import { viewConfigOf } from '../../../presentation/levelPresentation';
import type { LevelViewHost } from '../../../render/levelView';
import type { LampPowerView } from '../../../render/lighting/LampPowerView';
import { Sculpt } from '../../../render/props/Sculpt';

/** Retain the walkable deck and storm lamps where the standard four beds
 * would occupy the bench rows or the medics' treatment area. */
export function deckGeometry(world: LevelViewHost['world'], lamps: LampPowerView) {
  const district = world.systems.districts!.districts[0];
  const ids = viewConfigOf(world).district.dressedPlacements;
  const s = new Sculpt(10);
  const lenses: { start: number; end: number; address: number }[] = [];
  for (const p of district.decay.placements) {
    if (!ids?.includes(p.id)) continue;
    const { min, max } = district.layout.colliders.find(c => c.id === p.id + '/fixed-0')!.aabb;
    const x = (min[0] + max[0]) / 2,
      z = (min[2] + max[2]) / 2;
    const width = max[0] - min[0],
      depth = max[2] - min[2];
    s.box(palette.navy, [x, (min[1] + max[1]) / 2, z], [width, max[1] - min[1], depth]);
    for (const k of [-1, 1]) {
      s.box(palette.brass, [x, max[1], z + k * (depth / 2 - 0.06)], [width, 0.004, 0.05]);
      s.box(palette.brass, [x + k * (width / 2 - 0.06), max[1], z], [0.05, 0.004, depth]);
    }
    // Removable non-slip treatment mats lie flush with the walkable deck.
    for (const side of [-1, 1]) {
      const centre = x + side * width * 0.235;
      s.box(palette.backpackTeal, [centre, max[1] + 0.003, z], [width * 0.44, 0.006, depth - 0.42]);
      for (const end of [-1, 1]) {
        s.box(palette.navy, [centre + end * (width * 0.22 - 0.05), max[1] + 0.007, z], [0.045, 0.004, depth - 0.43]);
        const edge = z + end * (depth / 2 - 0.48);
        s.box(palette.bandage, [centre, max[1] + 0.008, edge], [0.44, 0.005, 0.13]);
        s.box(palette.bandage, [centre, max[1] + 0.008, edge], [0.13, 0.005, 0.44]);
      }
    }
    const anchors = anchorsFor(p.assetId);
    const base = lamps.base(placedLightId(district.id, district.origin, p.id, anchors[0].name), anchors);
    anchors.forEach((a, i) => {
      const [u, y, v] = placeAnchor(a, p.position, p.yaw, p.scale).position;
      s.rod(palette.navy, [u, max[1], v], [u, y - 0.17, v], 0.23, 0.19);
      s.rod(palette.navy, [u, y + 0.16, v], [u, y + 0.27, v], 0.23, 0.13);
      for (const k of [-1, 1]) {
        s.rod(palette.brass, [u + k * 0.18, y - 0.19, v], [u + k * 0.18, y + 0.18, v], 0.024);
        s.rod(palette.navy, [u + k * 0.18, y + 0.21, v], [u + k * 0.12, y + 0.53, v], 0.018);
      }
      s.box(palette.brass, [u, y + 0.53, v], [0.27, 0.05, 0.05]);
      const first = s.vertexCount;
      s.rod(palette.brass, [u, y - 0.17, v], [u, y + 0.16, v], 0.15);
      lenses.push({ start: first, end: s.vertexCount, address: base + i });
    });
  }
  const geometry = s.geometry();
  const addresses = new Float32Array(s.vertexCount);
  for (const lens of lenses) addresses.fill(lens.address, lens.start, lens.end);
  geometry.setAttribute('lampAddress', new Float32BufferAttribute(addresses, 1));
  return geometry;
}

/** Fold shadows and warp threads in local metres, shared by the mats and bedding. */
export function canvasCloth() {
  const { x, z } = positionGeometry;
  const seam = sin(z.mul(16)).abs().smoothstep(0, 0.12);
  const thread = sin(x.mul(210)).mul(sin(z.mul(182)));
  const fold = sin(z.mul(34).add(sin(x.mul(13))));
  return attribute('color', 'vec3').mul(seam.mul(0.23).add(0.71).add(thread.mul(0.09)).add(fold.mul(0.075)));
}

export function treatmentDecks(host: LevelViewHost) {
  const materials = host.materials!;
  const geometry = deckGeometry(host.world, materials.lamps);
  const address = attribute('lampAddress', 'float');
  const glow = vec3(3, 1.65, 0.55).mul(address.min(1)).mul(materials.lamps.sample(address));
  const mesh = new Mesh(geometry, materials.shaded(canvasCloth(), glow));
  mesh.receiveShadow = true;
  return mesh;
}
