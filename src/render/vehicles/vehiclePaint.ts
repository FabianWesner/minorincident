import {
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  type Material,
  type Node,
  type NodeMaterial,
  type Object3D,
} from 'three/webgpu';
import { color, mix, positionGeometry, sin, uniform } from 'three/tsl';
import { paletteTokens } from '../../data/palette';
import type { Materials } from '../Materials';
import { PaletteMaterial } from '../PaletteMaterial';
import type { CarState, VehicleRecord } from './types';

/** Gives one car its own copies of the materials of a shell (blood, soot, the hull mask); the list of those that take blood. */
export function paintVehicle(
  model: Object3D,
  materials: Materials,
  copies: CarState['paintCopies'],
  mask: Node,
): VehicleRecord['paint'] {
  const paint: VehicleRecord['paint'] = [];
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const convert = (material: Material) => {
      const emissive =
        material.name.startsWith('emi_') || material.userData.emissiveStrength > 0 || material instanceof MeshBasicNodeMaterial;
      if (
        !(material instanceof PaletteMaterial) &&
        !(material instanceof MeshLambertNodeMaterial) &&
        !(material instanceof MeshBasicNodeMaterial)
      )
        return material;
      let copy = copies.get(material);
      if (!copy) {
        if (emissive)
          copy =
            material instanceof PaletteMaterial ? material.frozenCopy() : Object.assign(material.clone(), { bloodCoverage: uniform(0) });
        else if (material instanceof PaletteMaterial) {
          const token = material.name.startsWith('pal_') ? material.token : paletteTokens[materials.nearest(material.color)];
          copy = materials.uniqueWorld(token, material.vertexColors);
          copy.transparent = material.transparent;
          copy.opacity = material.opacity;
          copy.depthWrite = material.depthWrite;
          copy.forceSinglePass = material.forceSinglePass;
          copy.side = material.side;
          (copy as PaletteMaterial).fade.value = material.fade.value;
        } else {
          const owned = Object.assign(material.clone(), { bloodCoverage: uniform(0), char: uniform(0) });
          const grain = sin(positionGeometry.x.mul(127.1).add(positionGeometry.y.mul(311.7)).add(positionGeometry.z.mul(74.7)))
            .mul(43758.5453)
            .fract();
          // Retain imported color, vertex colors and lighting while adding the surface mask.
          owned.colorNode = mix(
            mix(uniform(owned.color), color('#b3121f'), grain.lessThan(owned.bloodCoverage).select(1, 0)),
            color('#1d1a18'),
            owned.char,
          );
          copy = owned;
        }
        // Include unlit lenses/trim and install once before warm-up. A uniform
        // switches every retained LOD without rebuilding programs in play.
        (copy as unknown as NodeMaterial).maskNode = mask;
        copies.set(material, copy);
      }
      if (!emissive && !paint.includes(copy)) paint.push(copy);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material);
  });
  return paint;
}
