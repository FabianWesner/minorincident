import { MathUtils, Vector3, Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type BufferGeometry, type Texture, type Node } from 'three/webgpu';
import { viewProbes } from '../../presentation/ViewQa';
import type { LevelView, LevelViewHost } from '../levelView';
import { screenNoise, seeThrough, seeThroughKeep, seeThroughKeepHull } from '../SeeThrough';
import { sectionHeight } from '../SectionCut';
import { texture, uniform } from 'three/tsl';
import { PaletteMaterial } from '../PaletteMaterial';
import type { Sculpt } from '../props/Sculpt';

/** Fade a small overhead sign as a unit as the vehicle passes under it.
 * A disc through individual letters can leave a floating scrap of text. */
function overheadSign(width: number) {
  const centre = new Vector3();
  const coverage = uniform(-1).onObjectUpdate(({ camera, object }) => {
    const retain = seeThrough.retain.value;
    const front = seeThrough.front.value;
    if (!camera || !object || !retain || (!front.x && !front.y)) return -1;
    object.getWorldPosition(centre);
    if (centre.x * front.x + centre.z * front.y + front.z <= width / 2) return -1;
    centre.applyMatrix4(camera.matrixWorldInverse);
    if (centre.z <= seeThrough.depth.value || centre.z >= 0) return 1;
    centre.applyMatrix4(camera.projectionMatrix);
    const projection = camera.projectionMatrix.elements;
    const target = seeThrough.center.value;
    const distance = Math.hypot((0.5 + centre.x * 0.5 - target.x) * projection[5] / projection[0], 0.5 - centre.y * 0.5 - target.y);
    const radius = seeThrough.solidRadius.value;
    const fade = 1 - MathUtils.smoothstep(distance, radius * 0.65, radius * 1.15);
    return 1 - fade * (1 - retain) * seeThrough.strength.value;
  });
  return coverage.lessThan(0).select(seeThroughKeep(), coverage.greaterThan(screenNoise()));
}

type PavingNodes = {
  wallMap?: Texture;
  tint?: Node<'vec3'>;
  glow?: Node<'vec3'>;
  road?: Node<'float'>;
  ashSweep?: Node<'float'>;
  shadowReceiver?: Node<'float'>;
};

/** Batched paint, solid trim and enamel signs on top of existing street geometry.
 * The view owns the canvases and meshes. Lit materials belong to Materials. */
export class DistrictDressing implements LevelView {
  readonly object = new Group();
  private maps: Texture[] = [];
  private owned: (MeshBasicNodeMaterial | PaletteMaterial)[] = [];
  constructor(
    private host: LevelViewHost,
    private key: string,
  ) {}

  protected model(s: Sculpt, x: number, z: number, yaw: number, hull: boolean | 'whole' = false, wall = false) {
    const mat = this.host.materials!.fromVertexColors(
      hull ? this.key + (hull === 'whole' ? ':whole' : ':hull') : this.key + ':facade',
      wall,
    );
    if (hull === 'whole') mat.sawn(this.host.materials!.section, true);
    const trim = __QA_HOOKS__ && viewProbes.figures && this.host.view.perspective && !wall && !hull;
    if (hull !== 'whole') mat.seeThrough(hull ? 'hull' : trim ? 'trim' : true);
    const mesh = new Mesh(s.geometry(), mat);
    if (trim) mesh.geometry.computeBoundingBox();
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    mesh.rotation.y = yaw;
    this.object.add(mesh);
    return mesh;
  }

  protected floor(id: string, map: Texture, x: number, z: number, w: number, d: number, y: number, yaw: number, nodes?: PavingNodes) {
    const mesh = this.paving(id, map, new PlaneGeometry(w, d), nodes);
    mesh.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
    mesh.position.set(x, y, z);
    return mesh;
  }

  protected paving(id: string, map: Texture, geometry: BufferGeometry, nodes?: PavingNodes) {
    this.maps.push(map);
    const lights = this.host.lighting(),
      materials = this.host.materials!;
    const mat =
      nodes && lights
        ? new PaletteMaterial('picketWhite', materials.texture, lights, 0, undefined, false, {
            base: nodes.tint ? texture(map).rgb.mul(nodes.tint) : texture(map).rgb,
            ...nodes,
          })
        : materials.fromTexture(this.key + ':' + id, map);
    if (nodes?.wallMap) mat.sawn(materials.section, false, false);
    if (nodes && lights) this.owned.push(mat);
    const mesh = new Mesh(geometry, mat);
    mesh.receiveShadow = true;
    this.object.add(mesh);
    return mesh;
  }

  protected sign(map: Texture, x: number, y: number, z: number, w: number, h: number, yaw: number, hull: boolean | 'whole' = false) {
    const material = new MeshBasicNodeMaterial({ map });
    if (hull === true) material.maskNode = seeThroughKeepHull();
    else if (!hull) material.maskNode = y - h / 2 > 3 && w <= 4 && h <= 2 ? overheadSign(w) : seeThroughKeep();
    // A board that the cut would go through is left out as a whole.
    const section = this.host.materials?.section;
    if (section && y + h / 2 > sectionHeight(section, x, z) + 0.05) material.maskNode = seeThrough.section.lessThan(0.5);
    this.owned.push(material);
    this.maps.push(map);
    const mesh = new Mesh(new PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    this.object.add(mesh);
  }

  dispose() {
    this.object.traverse(child => {
      if (child instanceof Mesh) child.geometry.dispose();
    });
    for (const map of new Set(this.maps)) map.dispose();
    for (const material of this.owned) material.dispose();
  }
}
