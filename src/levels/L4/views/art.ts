import { Mesh, type BufferGeometry, type Group, Object3D } from 'three/webgpu';
import { attribute, color, mix, positionWorld, varying, vec2 } from 'three/tsl';
import type { StaticCollider } from '../../../content/districts/types';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import type { DistrictArt, DistrictArtBuild } from '../../../render/districtArt';
import { runningBond } from '../../../render/district/surfacePaint';
import { Sculpt } from '../../../render/props/Sculpt';
import { noise } from '../../../render/SurfaceDetail';
import { levelFourPresentation } from '../presentation';
import { boulevards } from './boulevards';
import { revetments } from './revetments';

function paving(scene: Object3D, build: DistrictArtBuild) {
  // A multi-primitive glTF node loads as a Group of unnamed chunks.
  // Read each palette slot once, then replace the entire source geometry.
  const surfaces = new Map<string, Mesh>();
  const slots: Mesh[] = [];
  scene.traverse(o => {
    if (!(o instanceof Mesh)) return;
    slots.push(o);
    const key = o.name.startsWith('pal_') ? o.name : o.parent?.name;
    if (key && !surfaces.has(key)) surfaces.set(key, o);
  });
  if (!surfaces.has('pal_asphalt')) return [];
  const { roads, walks, lawns, lines } = boulevards(build.district.layout);
  const patches = new Map([
    ['pal_asphalt', roads],
    ['pal_sidewalk', walks],
    ['pal_grass', lawns],
    ['pal_picketWhite', lines],
  ]);
  const owned: BufferGeometry[] = [];
  for (const node of slots) node.removeFromParent();
  for (const [name, patch] of patches) {
    const source = surfaces.get(name);
    if (!source) continue;
    const mesh = new Mesh(patch.geometry(), patch === lines ? build.materials.fromVertexColors('avenue-marks') : source.material);
    mesh.name = name;
    mesh.receiveShadow = true;
    scene.add(mesh);
    owned.push(mesh.geometry);
  }
  return owned;
}

function lake(build: DistrictArtBuild) {
  const { materials, ownedMaterials } = build;
  const water = new Sculpt();
  // Separate the ripples from the hazard surface at the retaining wall.
  const tide = 0.048;
  const depth = 0.05;
  water.box(palette.denim, [0, tide - depth / 2, 82.5], [235, depth, 51]);
  const p = positionWorld.xz;
  const phase = materials.wind;
  const ripple = noise(p.mul(vec2(1.34, 8)).add(vec2(phase.mul(0.211), phase.mul(0.728))));
  const crest = noise(p.mul(vec2(2.94, 15)).sub(phase.mul(0.422))).add(ripple.mul(0.649));
  const streak = p.x.add(ripple.mul(12)).mul(0.18).sin().mul(0.221);
  const bed = mix(color(palette.tealDark), color(palette.poloLight), ripple);
  const light = crest.add(streak).smoothstep(1.18, 1.51);
  const material = materials.shaded(mix(bed, color(palette.canvasTan), light));
  ownedMaterials.push(material);
  const mesh = new Mesh(water.geometry(), material);
  mesh.name = 'lake';
  return mesh;
}

// The rail by Harbor Street and the rear of the walk-ups both look
// out onto the treeline. Keep the two road mouths and the quay clear.
function shelterBelt({ foliage, district }: DistrictArtBuild) {
  const canopy: Object3D[] = [];
  const rng = new Rng(119, 'park boundary');
  function coppice(x: number, z: number) {
    const crown = new Object3D();
    crown.position.set(x, 0.92 + rng.next() * 0.57, z);
    crown.scale.set(2.15 + rng.next() * 1.23, 1.76 + rng.next() * 2.49, 2.24 + rng.next() * 1.16);
    canopy.push(crown);
  }
  for (const distance of [3.45, 8.52]) {
    for (let x = -93; x < 132; x += 3.72) coppice(x + rng.next(), -65 - distance - rng.next());
    for (let z = -67; z < 57; z += 3.28) {
      if (Math.abs(z + 40) < 6 || Math.abs(z - 46) < 6) continue;
      coppice(-85 - distance - rng.next(), z);
    }
  }
  foliage.addCrowns(canopy, ['foliageDark', 'foliageLight'], district.origin);
}

function embankment(root: Group, build: DistrictArtBuild, walls: readonly StaticCollider[]) {
  shelterBelt(build);
  const water = lake(build);
  root.add(water);
  const ink = varying(attribute('color', 'vec3'));
  const brick = ink.r.greaterThan(ink.g.mul(3.9));
  const masonry = build.materials.shaded(brick.select(runningBond(ink), ink)).seeThrough();
  build.ownedMaterials.push(masonry);
  const owned: BufferGeometry[] = [water.geometry];
  for (const section of revetments(walls)) {
    const mesh = new Mesh(section.geometry(), masonry);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    owned.push(mesh.geometry);
  }
  return owned;
}

// The square, embankment and gate belong to the same site before and after the siege.
// The yard in a standalone district preview has its own cutaway.
export function civicSquare(other: DistrictArt, revisit: (build: DistrictArtBuild) => readonly StaticCollider[] | undefined): DistrictArt {
  const walls = (build: DistrictArtBuild) =>
    build.world.level?.presentation === levelFourPresentation ? build.district.layout.colliders : revisit(build);
  return {
    ...other,
    bakedLayout: (scene, build) => (walls(build) ? paving(scene, build) : (other.bakedLayout?.(scene, build) ?? [])),
    dressing(root, build) {
      const survey = walls(build);
      return survey ? embankment(root, build, survey) : (other.dressing?.(root, build) ?? []);
    },
  };
}
