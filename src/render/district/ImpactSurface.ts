import { InstancedMesh, Matrix3, type Matrix4, Mesh, Raycaster, Sphere, Vector3, type Intersection, type Object3D } from 'three/webgpu';
import { paletteTokens } from '../../data/palette';
import semantic from '../../data/destructionParts.json' with { type: 'json' };
import { groundHit } from '../OcclusionGeometry';
import { InstancedGroup } from '../InstancedGroup';

export const finishes = {
  plaster: [0xffe6bc, 0xb45939, 0x502f27],
  brick: [0xf8c595, 0xa9442d, 0x432820],
  stone: [0xffefd0, 0x998e81, 0x443d39],
  metal: [0xfff3cf, 0x84969e, 0x182635],
  wood: [0xffdc92, 0xb37337, 0x4b261d],
  glass: [0xf2ffff, 0x97e2ef, 0x24455a],
  hedge: [0xcfe86c, 0x628b39, 0x203622],
  cloth: [0xffdca9, 0xb18968, 0x412b33],
  earth: [0xe8c384, 0xa37548, 0x513524],
  water: [0xeeffff, 0xa2e9fa, 0x35788b],
} as const;
export type Finish = keyof typeof finishes;

/** Named model parts win over the placement's primary finish. */
export function surfaceFinish(asset: string, part = ''): Finish {
  const name = part.toLowerCase();
  if (/glass|window|windshield|pane\b/.test(name)) return 'glass';
  if (/awning|fabric|canvas|curtain/.test(name)) return 'cloth';
  if (/door|shutter|timber|plank|wood/.test(name) && !asset.startsWith('veh.')) return 'wood';
  if (/steel|rail|iron|metal|balcony|pipe/.test(name)) return 'metal';
  if (/pond|river-water|pool|water-surface/.test(name + ' ' + asset)) return 'water';
  if (/foliage|leaves|hedge|bush|reeds|flower/.test(name + ' ' + asset)) return 'hedge';
  if (/gravel|grass|dirt|soil|earth|mud/.test(name + ' ' + asset)) return 'earth';
  if (/picket|privacy|wood|barn|timber|shed|crate|bench|chair|[.-]tree|pole|stall|table|log-|feeder|pallet|barricade|cross$/.test(asset))
    return 'wood';
  if (/sandbag|tent|stretcher|laundry|umbrella|cloth/.test(asset)) return 'cloth';
  if (/brick|collapsed-facade|apartment|storefront/.test(asset + ' ' + name)) return 'brick';
  if (/stone|concrete|pillar|rock|wall|bridge|rubble|jersey|tunnel|metro|crater/.test(asset + ' ' + name)) return 'stone';
  if (/glass/.test(asset)) return 'glass';
  return asset.startsWith('bld.') ? 'plaster' : 'metal';
}

export interface Contact {
  point: Vector3;
  normal: Vector3;
  finish: Finish;
  rail?: boolean;
  owner?: Object3D;
  motion?: (out: Matrix4) => Matrix4 | undefined;
  id?: string;
}

/** Query the current partition including just the live indices of a sliced instance. The broad phase
 * runs once per volley. No cloning of a placement, no persistent copies of streamed meshes. */
export class ImpactSurface {
  private readonly ray = new Raycaster();
  private readonly probe = new Mesh();
  private readonly scratch = new Vector3();
  private readonly sphere = new Sphere();
  private readonly hits: Intersection[] = [];
  private readonly surfaces: { mesh: Mesh; asset: string; group?: InstancedGroup }[] = [];
  private scene?: Object3D;
  collect(scene: Object3D, ridden?: number | null): void {
    this.scene = scene;
    this.surfaces.length = 0;
    scene.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const group = node.parent instanceof InstancedGroup ? node.parent : undefined;
      const asset = group?.name.startsWith('inst:') ? group.name.slice(5) : node.userData.scenery;
      // A hatch gun can fire from inside its own hull.
      if (!asset || (ridden != null && node.userData.sceneryVehicle === ridden)) return;
      if (!group && node.matrixWorldAutoUpdate) node.updateWorldMatrix(true, false);
      this.surfaces.push({ mesh: node, asset, group });
    });
  }
  trace(origin: Vector3, direction: Vector3, range: number): Contact | undefined {
    const { ray, probe, sphere, hits } = this;
    ray.set(origin, direction);
    ray.far = range;
    let contact: Contact | undefined;
    for (const { mesh, asset, group } of this.surfaces) {
      const instanced = mesh instanceof InstancedMesh;
      if (instanced && !mesh.count) continue;
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (instanced && mesh.boundingSphere && !this.close(sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld))) continue;
      probe.geometry = geometry;
      probe.material = mesh.material;
      const count = instanced ? mesh.count : 1;
      for (let index = 0; index < count; index++) {
        if (instanced) {
          mesh.getMatrixAt(index, probe.matrixWorld);
          probe.matrixWorld.premultiply(mesh.matrixWorld);
        } else probe.matrixWorld.copy(mesh.matrixWorld);
        if (!this.close(sphere.copy(geometry.boundingSphere!).applyMatrix4(probe.matrixWorld))) continue;
        if (!instanced) {
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          const local = ray.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
          if (!local.intersectBox(geometry.boundingBox!, this.scratch)) continue;
        }
        hits.length = 0;
        const ground = instanced ? undefined : groundHit(mesh, ray);
        if (ground === undefined) probe.raycast(ray, hits);
        else if (ground) hits.push(ground);
        for (const hit of hits) {
          if (!hit.face || hit.distance > ray.far) continue;
          const normal = hit.face.normal.clone().applyMatrix3(new Matrix3().getNormalMatrix(probe.matrixWorld)).normalize();
          if (normal.dot(direction) > 0) normal.negate();
          const owner: Object3D | undefined = group?.referenceFor(mesh, index) ?? mesh.userData.sceneryOwner;
          ray.far = hit.distance;
          // Static batching merges doors and windows with the shell. Recover their authored
          // semantic zone in prototype space and consult the original per-vertex swatch.
          const zones = semantic[asset as keyof typeof semantic];
          const model = owner && group ? group.matrixWorld.clone().multiply(owner.matrixWorld) : probe.matrixWorld;
          const local = zones && hit.point.clone().applyMatrix4(model.clone().invert()).toArray();
          const zone = zones?.find(z => z.min.every((v, i) => local[i] >= v - 0.01 && local[i] <= z.max[i] + 0.01));
          const token = paletteTokens[geometry.getAttribute('_palette')?.getX(hit.face.a)];
          const detail = zone?.name ?? (asset.startsWith('bld.') || asset.startsWith('veh.') ? token : '');
          const finish = surfaceFinish(asset, mesh.name + ' ' + (detail ?? ''));
          contact = {
            point: hit.point,
            normal,
            finish,
            rail: finish === 'metal' && (/fence|rail/.test(asset) || asset === 'metal'),
            owner,
            motion: owner && group ? group.impactPose(mesh, owner) : this.meshMotion(mesh),
            id: owner?.userData.placementId,
          };
        }
      }
    }
    hits.length = 0;
    return contact;
  }
  /** Loose interaction meshes can move, close or be replaced independently of the district batches. */
  private meshMotion(mesh: Mesh): Contact['motion'] {
    if (!mesh.matrixWorldAutoUpdate || mesh instanceof InstancedMesh) return;
    const scene = this.scene;
    return out => {
      for (let node: Object3D = mesh; node !== scene; node = node.parent) {
        if (!node.visible || !node.parent) return;
      }
      mesh.updateWorldMatrix(true, false);
      return out.copy(mesh.matrixWorld);
    };
  }
  private close(sphere: Sphere): boolean {
    const ray = this.ray;
    return (
      sphere.radius > 0 &&
      ray.ray.origin.distanceToSquared(sphere.center) < (ray.far + sphere.radius) ** 2 &&
      ray.ray.intersectsSphere(sphere)
    );
  }
  clear(): void {
    this.scene = undefined;
    this.surfaces.length = 0;
  }
}
