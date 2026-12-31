import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type BufferGeometry, type Texture, type Node } from 'three/webgpu';
import { viewProbes } from '../../presentation/ViewQa';
import type { LevelView, LevelViewHost } from '../levelView';
import { seeThroughKeep, seeThroughKeepHull } from '../SeeThrough';
import { texture } from 'three/tsl';
import { PaletteMaterial } from '../PaletteMaterial';
import type { Sculpt } from '../props/Sculpt';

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
    const trim = __QA_HOOKS__ && viewProbes.figures && this.host.view.perspective && !wall && !hull;
    if (hull !== 'whole') mat.seeThrough(hull ? 'hull' : trim ? 'trim' : true);
    const mesh = new Mesh(s.geometry(), mat);
    if (trim) mesh.geometry.computeBoundingBox();
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    mesh.rotation.y = yaw;
    this.object.add(mesh);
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
    if (nodes && lights) this.owned.push(mat);
    const mesh = new Mesh(geometry, mat);
    mesh.receiveShadow = true;
    this.object.add(mesh);
    return mesh;
  }

  protected sign(map: Texture, x: number, y: number, z: number, w: number, h: number, yaw: number, hull: boolean | 'whole' = false) {
    const material = new MeshBasicNodeMaterial({ map });
    if (hull !== 'whole') material.maskNode = hull ? seeThroughKeepHull() : seeThroughKeep();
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
