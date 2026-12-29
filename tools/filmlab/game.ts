// The same figure with the game's look today: the game's own lighting, palette material and final grade.
import { Mesh, PlaneGeometry, Scene, type PerspectiveCamera, type Texture, type WebGPURenderer } from 'three/webgpu';
import { Lighting } from '../../src/render/Lighting';
import { Materials } from '../../src/render/Materials';
import { PostFx } from '../../src/render/PostFx';
import { courierFace } from '../../src/render/characters/courierFace';
import type { Figure } from './figure';

export async function gameStage(renderer: WebGPURenderer, camera: PerspectiveCamera, preset: 'morning' | 'night', f: Figure, id: string) {
  // As SceneDistricts does; without it the picture has no cast shadows at all.
  renderer.shadowMap.enabled = true;
  const scene = new Scene(),
    lighting = new Lighting(scene);
  lighting.set(preset);
  lighting.setQuality('high');
  await lighting.loadCanopy();
  const materials = new Materials(lighting);
  const heroine = id.includes('courier');
  const coat = materials.fromTexture(id, f.albedo as Texture, undefined, undefined, heroine ? () => courierFace(materials).surface(f.albedo!, 'female') : undefined);
  coat.movingFigure.value = 1;
  if (heroine) {
    coat.heroFigure.value = 1;
    coat.heroNightLift.value = 1;
    lighting.hero.value.set(0, 0, 0);
  } else {
    // As CrowdMaterials.batchMaterial and CivilianMaterial set them for textured figures.
    lighting.hero.value.set(1000, -100, 1000);
    coat.figureRim.value = 0.25;
    coat.figureFill.value = 2;
    coat.figureNightLift.value = 1;
    coat.figureFillNeutral.value = 1;
  }
  for (const m of f.meshes) {
    m.material = coat;
    m.castShadow = m.receiveShadow = true;
  }
  const road = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), materials.get('asphalt'));
  road.receiveShadow = true;
  scene.add(road, f.root);
  const sun = lighting.sun;
  // As Lighting.follow, around one figure instead of a street.
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 50 });
  sun.position.copy(lighting.direction.value).multiplyScalar(20);
  sun.shadow.camera.updateProjectionMatrix();
  const post = new PostFx(renderer, scene, camera, 'high', lighting.look, false, preset === 'morning' ? 12 : 0);
  post.setDof(false);
  return () => post.render();
}
