import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  Vector3,
  type Object3D,
} from 'three/webgpu';
import { corpseStencil } from '../characters/figureStencil';
import { timeOfDay } from '../../data/timeOfDay';
import { partColliders } from '../../content/assets/destructionModel';
import { assetCategory } from '../../content/assets/worldDefinitions';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import { cutFootprint, placedWall, type Wall, type Strip } from './cutFootprint';

/** Slate foundation with a light stone cap. Opaque depth-tested geometry, below
 * shin height, inset into the blocked area. No outlines in the shadow pass. */
function foundation() {
  const geometry = new BoxGeometry(1, 1, 1, 1, 5, 1);
  geometry.clearGroups();
  const colors: number[] = [];
  const normal = geometry.attributes.normal,
    position = geometry.attributes.position;
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    color.set(normal.getY(i) > 0 ? '#ead4a6' : y > 0.31 ? '#cca47a' : y > 0 ? '#68463e' : '#332934');
    color.multiplyScalar(normal.getX(i) === 0 ? 1 : 0.76);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Only buildings and structures own a cut-away foundation outline. */
const outlinesFoundation = (assetId: string | undefined): boolean => assetCategory(assetId) === 'building';

interface Plan {
  damage?: { revision: number };
  revision?: number;
  walls: Wall[];
  feet: number;
  strips: Strip[];
}

/** One draw for all current cuts. Static plans survive LOD changes. The render
 * reference owns visibility, while the actual contact boxes own the dimensions. */
export class CutawayWalls extends Group {
  private readonly geometry = foundation();
  private readonly material = new MeshBasicNodeMaterial({ vertexColors: true });
  private mesh: InstancedMesh;
  private readonly transform = new Matrix4();
  private readonly dimensions = new Vector3();
  private readonly plans = new WeakMap<Object3D, Plan>();
  private readonly segments: Strip[] = [];
  private readonly byPlacement = new Map<string, Wall[]>();
  private readonly placementAssets = new Map<string, string>();
  constructor(private readonly district: DistrictWorld) {
    super();
    // Like the ground bodies, draw late and yield every living silhouette,
    // including the courier's shoes against the far side of the cap.
    corpseStencil(this.material);
    // Scene warm-up traverses hidden leaves. Keep the actual instance buffer
    // resident so the first obstructed view needs no new graph or pipeline.
    this.mesh = this.createMesh(64);
    this.visible = false;
    const mood = timeOfDay[district.composition.timeOfDay];
    this.material.color.setScalar(mood.sunUp ? 0.62 : 0.68 - 0.38 * (mood.practical ?? 0));
    for (const d of district.districts) {
      const assets = new Map<string, string>();
      for (const p of d.decay.placements ?? []) {
        assets.set(p.id, p.assetId);
        this.placementAssets.set(`${d.id}/${p.id}`, p.assetId);
      }
      for (const { id, aabb, walkable } of d.decay.colliders) {
        if (walkable || aabb.navOnly) continue;
        const placement = id.split('/')[0],
          asset = assets.get(placement);
        if (asset && !outlinesFoundation(asset)) continue;
        const key = d.id + '/' + placement;
        const boxes = this.byPlacement.get(key) ?? [];
        boxes.push(placedWall(aabb, d.origin));
        this.byPlacement.set(key, boxes);
      }
    }
  }

  private createMesh(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.name = 'cutaway-foundations';
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    this.add(mesh);
    return mesh;
  }

  private plan(ref: Object3D, world: SimWorld, feet: number): Strip[] {
    const key = ref.userData.placementId;
    // Baked GLB names are one-based exporter markers, not layout IDs.
    // Resolve by the asset and local anchor so runtime edits cannot shift the match.
    let id: string = key,
      markerAsset: string | undefined;
    const marker = /^(.*?)\/inst:(.*):\d+$/.exec(key);
    if (marker) {
      const d = this.district.districts.find(d => d.id === marker[1]);
      const p = d?.decay.placements?.find(
        p =>
          p.assetId === marker[2] && Math.abs(p.position[0] - ref.position.x) < 0.001 && Math.abs(p.position[2] - ref.position.z) < 0.001,
      );
      if (p) id = marker[1] + '/' + p.id;
      markerAsset = p?.assetId ?? marker[2];
    }
    const prop = ref.userData.propEnabled !== undefined;
    // Visual facade damage keeps the same blockers. A part-owned swap can open a
    // passage. Rebuild only its surviving strips, including on checkpoint restore.
    const swapped = !prop && ref.userData.destructed && !world.systems.combat?.scenery.damage?.states.has(key);
    const owner = swapped ? world.systems.destruction?.objects.find(o => o.id === key) : undefined;
    if (swapped && !owner?.present) return [];
    // Vehicles, wrecks, props and furniture still fade for visibility, but only
    // buildings and structures draw a foundation outline.
    const assetId = prop
      ? (this.placementAssets.get(id) ??
        markerAsset ??
        world.systems.props?.items.find(item => item.entityId === ref.userData.propEntityId)?.assetId)
      : (owner?.placement.assetId ?? this.placementAssets.get(id) ?? markerAsset);
    if (!outlinesFoundation(assetId)) return [];
    if (prop) {
      const wall = world.systems.props?.navWalls.get(ref.userData.propEntityId);
      return wall ? cutFootprint([{ yaw: 0, ...wall, ...wall.navFootprint }], feet) : [];
    }
    const damage = owner?.state;
    let plan = this.plans.get(ref);
    if (!plan || plan.damage !== damage || plan.revision !== damage?.revision) {
      let walls = owner ? undefined : this.byPlacement.get(id);
      // Destructible structures replace layout collision with owned part boxes.
      if (!walls) {
        const object = owner ?? world.systems.destruction?.objects.find(o => o.id === id);
        walls = [];
        if (object) {
          const { placement: p, parts, home } = object;
          const c = Math.cos(p.yaw),
            s = Math.sin(p.yaw);
          for (const { box, part } of partColliders(p.assetId, parts)) {
            if (object.state.hp[part] <= 0) continue;
            const b = placedWall(box, [0, 0]),
              x = b.x * p.scale[0],
              z = b.z * p.scale[2];
            walls.push({
              x: home.p[0] + c * x + s * z,
              y: home.p[1] + b.y * p.scale[1],
              z: home.p[2] - s * x + c * z,
              halfX: b.halfX * p.scale[0],
              halfY: b.halfY * p.scale[1],
              halfZ: b.halfZ * p.scale[2],
              yaw: p.yaw,
            });
          }
        }
      }
      plan = { damage, revision: damage?.revision, walls, feet, strips: cutFootprint(walls, feet) };
      this.plans.set(ref, plan);
    }
    if (feet !== plan.feet) {
      plan.strips = cutFootprint(plan.walls, feet);
      plan.feet = feet;
    }
    return plan.strips;
  }

  update(world: SimWorld, cuts: ReadonlySet<Object3D>, hulls: ReadonlySet<number>, enabled: boolean) {
    const player = world.entities.get(1);
    this.visible = false;
    if (!enabled || !player || (!cuts.size && !hulls.size)) return;
    const feet = player.transform.y - 0.7;
    const segments = this.segments;
    segments.length = 0;
    for (const ref of cuts) {
      const data = ref.userData;
      if (!data.occluder || data.interiorHidden || data.propEnabled === false || data.deckSurface) continue;
      segments.push(...this.plan(ref, world, feet));
    }
    for (const id of hulls) {
      const actor = world.entities.get(id);
      if (!actor) continue;
      const walls: Wall[] = [];
      world.solids.visitSolids({ ...actor.transform, y: player.transform.y }, 1, player, (box, owner) => {
        if (owner === id) walls.push({ yaw: 0, ...box });
      });
      segments.push(...cutFootprint(walls, feet));
    }
    if (!segments.length) return;
    if (this.mesh.instanceMatrix.count < segments.length) {
      this.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = this.createMesh(segments.length * 2);
    }
    this.visible = true;
    this.mesh.count = segments.length;
    for (let i = 0; i < segments.length; i++) {
      const { x, z, halfX, halfZ, yaw } = segments[i];
      const base = Math.min(feet + 0.04, this.district.pavingHeight(x, z));
      this.transform
        .makeRotationY(yaw)
        .scale(this.dimensions.set(2 * halfX, 0.24, 2 * halfZ))
        .setPosition(x, base + 0.09, z);
      this.mesh.setMatrixAt(i, this.transform);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
