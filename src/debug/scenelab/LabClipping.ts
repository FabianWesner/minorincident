import { sceneLayoutRules } from '../../sim/level/labFixture';
/** Scene Lab placement triangle loading, static clipping and placement LOD inspection. */
import { Matrix4, Mesh, MeshBasicMaterial, Object3D, Vector3, type BufferAttribute, type InterleavedBufferAttribute } from 'three';
import { addHighwayRailJoints } from '../../render/assets/highwayRailJoints';
import { openFireStationBays } from '../../render/assets/fireStationBays';
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import { buildingDoors } from '../../data/buildingDoors';
import { boxOf, staticClipping, type TriangleSet } from './geometry';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabClipping {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  /** World triangles of every placement, from the shipped LOD0 GLB under the placement transform. */
  async prepareClipping(): Promise<void> {
    if (this.state.staticSets || !this.state.built) return;
    const layoutRules = sceneLayoutRules(this.state.spec ?? {});
    const sets: TriangleSet[] = [],
      matrix = new Matrix4(),
      v = new Vector3();
    for (const p of this.state.built.placements) {
      const root = await this.state.registry.loadAsset(p.assetId, 'lod0');
      openFireStationBays(p.assetId, root);
      if (layoutRules.protectedLights.some(rule => rule.railJoints && rule.assetId === p.assetId && rule.id === p.lightGroup))
        addHighwayRailJoints(root, new MeshBasicMaterial());
      const holder = new Object3D();
      holder.position.fromArray(p.position);
      holder.rotation.y = p.yaw;
      holder.scale.fromArray(p.scale);
      holder.add(root);
      holder.updateMatrixWorld(true);
      const tris: number[] = [],
        shutterTris: number[] = [],
        leaves = buildingDoors[p.assetId]?.leaves.map(l => l.node) ?? [];
      root.traverse(node => {
        if (!(node instanceof Mesh) || !node.visible || node.name.startsWith('stump_')) return;
        // Animated door leaves swing at runtime: the door gate (metrics.doors) checks them, not the rest pose.
        for (let q: Object3D | null = node; q; q = q.parent) if (leaves.includes(q.name)) return;
        let shutter = false;
        for (let q: Object3D | null = node; q; q = q.parent) if (p.assetId === 'bld.metro-entrance' && q.name === 'shutter') shutter = true;
        const position = node.geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute,
          index = node.geometry.index;
        matrix.copy(node.matrixWorld);
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i++) {
          v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
          (shutter ? shutterTris : tris).push(v.x, v.y + (shutter ? 0.7 - 1.9 * this.state.metroClosed : 0), v.z);
        }
      });
      if (shutterTris.length) {
        const leaf = new Float32Array(shutterTris);
        sets.push({ id: `${p.id}/shutter`, assetId: p.assetId, tris: leaf, box: boxOf(leaf) });
      }
      const array = new Float32Array(tris);
      if (array.length) sets.push({ id: p.id, assetId: p.assetId, tris: array, box: boxOf(array) });
    }
    this.state.staticSets = sets;
  }
  /** Mesh-level static clipping (placement vs placement) plus the bone hits gathered so far. */
  async clipping() {
    await this.prepareClipping();
    const ignore = this.state.spec?.clipping?.ignore ?? [];
    const foliage = (t: TriangleSet) =>
      this.state.spec?.clipping?.ignoreFoliage === true && /^prop\.(street-tree|garden-bush|hedge)/.test(t.assetId);
    const skip = (a: TriangleSet, b: TriangleSet) =>
      (!this.state.spec?.clipping?.sameAsset && a.assetId === b.assetId) ||
      foliage(a) ||
      foliage(b) ||
      ignore.some(
        ([x, y]) =>
          ([a.id, a.assetId].includes(x) && [b.id, b.assetId].includes(y)) ||
          ([a.id, a.assetId].includes(y) && [b.id, b.assetId].includes(x)),
      );
    this.state.staticClips ??= staticClipping(this.state.staticSets!, skip);
    const actors = [...this.state.hits.values()].sort((a, b) => Number(b.crossing) - Number(a.crossing) || a.clearanceCm - b.clearanceCm);
    return {
      static: this.state.staticClips,
      actors,
      gunBodies: [...this.state.gunBodyHits.values()],
      heldProps: [...this.state.heldPropClips.values()],
      summary: {
        gunBodyHits: this.state.gunBodyHits.size,
        staticPairs: this.state.staticClips.length,
        heldPropHits: this.state.heldPropClips.size,
        actorHits: actors.length,
        piercing: actors.filter(h => h.crossing).length,
      },
    };
  }
  /** Placement LOD bands this frame (from DistrictView), matched back to placement ids. */
  lods() {
    const state = this.game.view.labControls().staging.districts?.lodState() ?? [];
    const out: Record<string, string> = {};
    for (const p of this.state.built?.placements ?? []) {
      const s = state.find(
        s =>
          s.assetId === p.assetId &&
          Math.hypot(s.position[0] + s.origin[0] - p.position[0], s.position[2] + s.origin[1] - p.position[2]) < 0.01,
      );
      out[p.id] = s?.lod ?? 'n/a';
    }
    return out;
  }
}
