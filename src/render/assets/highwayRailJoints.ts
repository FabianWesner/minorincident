import { Mesh, type BufferGeometry, type Material, type Object3D } from 'three';
import { highwayJointSegments } from '../../content/districts/highwayRamp';
import { palette } from '../../data/palette';
import { Sculpt, type Point } from '../props/Sculpt';

const railHeight = 0.95;
const postPitch = 1.21;
const deckHeight = 5.7;

/** The through span and short mitred joins use the same steel profile.
 * The centre is the centre of the authored collision envelope. */
export function highwayRail(s: Sculpt, [x, centre, z]: Point, length: number) {
  const { navySeam, navy, silver, schoolBusYellow, picketWhite } = palette;
  const base = centre - railHeight / 2;
  s.box(navySeam, [x, base + 0.049, z], [length, 0.201, 0.56]);
  s.box(silver, [x, base + 0.194, z], [length, 0.177, 0.387]);
  s.box(navy, [x, base + 0.728, z], [length, 0.179, 0.214]);
  s.box(schoolBusYellow, [x, base + 0.881, z], [length, 0.121, 0.189]);
  s.box(silver, [x, base + 0.492, z], [length, 0.065, 0.061]);
  const count = Math.ceil(length / postPitch);
  for (let i = 0; i < count; i++) {
    const u = x - length / 2 + ((i + 0.5) * length) / count;
    s.box(navy, [u, base + 0.515, z], [0.125, 0.828, 0.243]);
    s.box(silver, [u, base + 0.769, z], [0.144, 0.164, 0.257]);
    for (const k of [-1, 1]) {
      s.box(picketWhite, [u, base + 0.749, z + k * 0.135], [0.101, 0.073, 0.028]);
      s.rod(navy, [u, base + 0.109, z + k * 0.227], [u, base + 0.675, z + k * 0.067], 0.047, 0.047, 5);
    }
  }
}

/** Short angled runs close the gap between each curved rail and the deck.
 * Preserve the named static placement bindings used by streamed tiers. */
export function addHighwayRailJoints(root: Object3D, material: Material): BufferGeometry[] {
  material.userData.batchFeatures = '0:0:0';
  return highwayJointSegments.flatMap(joint => {
    const name = `highway-joint-${joint.side}`;
    if (root.getObjectByName(name)) return [];
    const s = new Sculpt();
    highwayRail(s, [0, 0, 0], joint.length);
    const mesh = new Mesh(s.geometry(), material);
    mesh.name = name;
    mesh.position.set(joint.x, deckHeight + railHeight / 2, joint.z);
    mesh.rotation.y = joint.yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return [mesh.geometry];
  });
}
