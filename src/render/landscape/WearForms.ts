import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Group,
} from 'three/webgpu';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { Aabb } from '../../content/districts/types';
import type { LodBatch } from '../district/DistrictBuild';
import type { InstancedGroup } from '../InstancedGroup';
import { formSpec, wearKind, type WearKind } from './wearRules';

export interface FormBatch {
  capacity: number;
  meshes: InstancedMesh[];
}
interface FormNode {
  node: Mesh;
  local: Matrix4;
  attrs: { name: string; size: number; attr: BufferAttribute }[];
  index: BufferGeometry['index'];
  count: number;
  cursor: number;
  out: number[][];
  outputs: InstancedMesh[];
}
interface FormTask {
  key: string;
  asset: string;
  form: string;
  source: InstancedGroup;
  nodes: FormNode[];
  cuts: Aabb[];
  widen: [number, number, number];
  capacity: number;
  node: number;
}
interface PendingForm {
  key: string;
  form: string;
  band: 'lod0' | 'lod1' | 'lod2';
  entry: LodBatch;
}
function formsFor(kind: WearKind): string[] {
  return kind === 'hedge' ? ['hedge|bite', 'hedge|flat'] : kind === 'fence' ? ['fence|gap1', 'fence|gap2'] : ['bed|broken'];
}

/** Cuts and warms the ready wear forms from asset prototypes and owns their instance meshes. */
export class WearForms {
  readonly forms = new Map<string, FormBatch>();
  private readonly tasks: FormTask[] = [];
  private readonly pending: PendingForm[] = [];
  private readonly queued = new Set<string>();
  private readonly undrawn: InstancedMesh[] = [];
  private readonly preparing = new Set<InstancedMesh>();
  private readonly scratch = new Matrix4();

  constructor(
    private readonly parent: Group,
    private readonly capacity: ReadonlyMap<string, number>,
  ) {}
  /** Queue one worn form for a loaded prototype source; no geometry is cut until a warm slice runs. */
  want(key: string, asset: string, form: string, source: InstancedGroup): void {
    if (this.forms.has(key) || this.queued.has(key)) return;
    this.queued.add(key);
    const spec = formSpec(form, worldAssets[asset].dimensions),
      prototype = source.sourceModel;
    prototype.updateWorldMatrix(true, true);
    const inverse = prototype.matrixWorld.clone().invert(),
      nodes: FormNode[] = [];
    prototype.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const geometry = node.geometry,
        attrs = (Object.entries(geometry.attributes) as [string, BufferAttribute][]).map(([name, attr]) => ({ name, size: attr.itemSize, attr }));
      if (!attrs.length || !geometry.getAttribute('position')) return;
      nodes.push({
        node,
        local: new Matrix4().multiplyMatrices(inverse, node.matrixWorld),
        attrs,
        index: geometry.index,
        count: (geometry.index?.count ?? geometry.getAttribute('position').count) / 3,
        cursor: 0,
        out: attrs.map(() => [] as number[]),
        outputs: [],
      });
    });
    if (!nodes.length) {
      this.queued.delete(key);
      return;
    }
    this.tasks.push({
      key,
      asset,
      form,
      source,
      nodes,
      cuts: spec.cuts,
      widen: spec.scale,
      capacity: Math.max(1, this.capacity.get(asset) ?? 16),
      node: 0,
    });
  }
  /** Cut at most `budgetMs` of triangles from queued forms. */
  warm(budgetMs: number, x: number, z: number): void {
    if (!this.pending.length) return;
    let kept = 0,
      last: LodBatch | undefined,
      near = false;
    for (const p of this.pending) {
      if (this.forms.has(p.key)) continue;
      const entry = p.entry;
      if (entry !== last) {
        last = entry;
        near = entry.refs.some(r => Math.abs(r.position.x + entry.origin[0] - x) < 34 && Math.abs(r.position.z + entry.origin[1] - z) < 34);
      }
      if (!this.queued.has(p.key)) {
        const ok = p.band === 'lod0' ? entry.loaded : entry.nearLoaded;
        if (ok && near) this.want(p.key, entry.id, p.form, p.band === 'lod0' ? entry.hero : entry.near);
      }
      this.pending[kept++] = p;
    }
    this.pending.length = kept;
    if (!this.tasks.length) return;
    const t0 = performance.now();
    while (this.tasks.length && performance.now() - t0 < budgetMs) this.slice(this.tasks[0], 72);
  }
  private slice(task: FormTask, limit: number): void {
    let left = limit;
    while (task.node < task.nodes.length && left > 0) {
      const n = task.nodes[task.node],
        start = n.cursor,
        end = Math.min(n.count, start + left),
        e = n.local.elements,
        sx = task.widen[0],
        sy = task.widen[1],
        sz = task.widen[2],
        pos = n.attrs.findIndex(a => a.name === 'position'),
        pAttr = n.attrs[pos].attr as unknown as { getX(i: number): number; getY(i: number): number; getZ(i: number): number };
      for (; n.cursor < end; n.cursor++) {
        const tri = n.cursor * 3;
        let kept = true;
        let cx = 0,
          cy = 0,
          cz = 0;
        const vi = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const v = n.index ? n.index.getX(tri + k) : tri + k;
          vi[k] = v;
          const px = pAttr.getX(v), py = pAttr.getY(v), pz = pAttr.getZ(v);
          cx += (e[0] * px + e[4] * py + e[8] * pz + e[12]) / 3;
          cy += (e[1] * px + e[5] * py + e[9] * pz + e[13]) / 3;
          cz += (e[2] * px + e[6] * py + e[10] * pz + e[14]) / 3;
        }
        if (cy > 0.17)
          for (const c of task.cuts) {
            if (cx > c.min[0] && cx < c.max[0] && cy > c.min[1] && cy < c.max[1] && cz > c.min[2] && cz < c.max[2]) {
              kept = false;
              break;
            }
          }
        if (!kept) continue;
        for (let k = 0; k < 3; k++) {
          const v = vi[k];
          for (let ai = 0; ai < n.attrs.length; ai++) {
            const at = n.attrs[ai],
              out = n.out[ai];
            for (let c = 0; c < at.size; c++) {
              let value = at.attr.getComponent(v, c);
              if (ai === pos) {
                const pe = e;
                const px = at.attr.getComponent(v, 0), py = at.attr.getComponent(v, 1), pz = at.attr.getComponent(v, 2);
                const world = c === 0 ? pe[0] * px + pe[4] * py + pe[8] * pz + pe[12] : c === 1 ? pe[1] * px + pe[5] * py + pe[9] * pz + pe[13] : pe[2] * px + pe[6] * py + pe[10] * pz + pe[14];
                value = world * (c === 0 ? sx : c === 1 ? sy : sz);
              }
              out.push(value);
            }
          }
        }
      }
      left -= n.cursor - start;
      if (n.cursor < n.count) break;
      const geometry = new BufferGeometry();
      for (let ai = 0; ai < n.attrs.length; ai++) {
        const at = n.attrs[ai];
        geometry.setAttribute(at.name, new Float32BufferAttribute(new Float32Array(n.out[ai]), at.size));
      }
      if (!geometry.getAttribute('position').count) {
        geometry.dispose();
      } else {
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const mesh = new InstancedMesh(geometry, n.node.material, task.capacity);
        mesh.name = 'wear:' + task.key + ':' + n.node.name;
        mesh.castShadow = n.node.castShadow;
        mesh.receiveShadow = n.node.receiveShadow;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        this.undrawn.push(mesh);
        this.parent.add(mesh);
        n.outputs.push(mesh);
      }
      n.out = n.attrs.map(() => []);
      task.node++;
    }
    if (task.node < task.nodes.length) return;
    const index = this.tasks.indexOf(task);
    if (index >= 0) this.tasks.splice(index, 1);
    this.queued.delete(task.key);
    const meshes = task.nodes.flatMap(n => n.outputs);
    // A short bush may have no triangles below the cut at this LOD.
    // That is a finished cut too. Falling back would restore the whole bush.
    if (meshes.length || task.form === 'hedge|flat') this.forms.set(task.key, { capacity: task.capacity, meshes });
  }
  /** Build every far (lod2) form during loading and list the closer forms to warm in quiet steps. */
  prewarm(entries: readonly LodBatch[]): void {
    for (const entry of entries) {
      const kind = wearKind(entry.id);
      if (!kind) continue;
      const forms = formsFor(kind);
      for (const form of forms) {
        const key = `${entry.id}|${form}|lod2`;
        this.want(key, entry.id, form, entry.far);
        while (this.tasks.length) this.slice(this.tasks[0], 1e9);
      }
      for (const form of forms)
        for (const band of ['lod0', 'lod1'] as const) this.pending.push({ key: `${entry.id}|${form}|${band}`, form, band, entry });
    }
  }
  /** The renderer builds a shader for every form the first time it is drawn (some 9 ms each). So each new form is drawn
   * once with one piece of no size, one form a tick, and goes out of the scene again as soon as a picture has shown it. */
  prepare(all = false): void {
    for (const mesh of this.preparing) {
      if (!mesh.userData.drawn) continue;
      this.preparing.delete(mesh);
      this.hide(mesh);
    }
    while (this.undrawn.length && (all || !this.preparing.size)) {
      const mesh = this.undrawn.shift()!;
      if (mesh.visible) continue;
      // WebGPURenderer calls no onAfterRender on a mesh. The shadow pass draws it too, so wait for the picture itself.
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        if ((camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera) mesh.userData.drawn = true;
      };
      this.preparing.add(mesh);
      this.hide(mesh);
    }
  }
  /** Out of the scene, or down to one piece of no size while its shader still has to be built. */
  hide(mesh: InstancedMesh): void {
    const waits = this.preparing.has(mesh);
    if (waits) {
      mesh.setMatrixAt(0, this.scratch.makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    }
    mesh.count = waits ? 1 : 0;
    mesh.visible = waits;
  }
  /** Cut a form now if it is not ready yet, for a damaged piece that is already on screen. */
  ensure(key: string, asset: string, form: string, source: InstancedGroup): FormBatch | undefined {
    let batch = this.forms.get(key);
    if (!batch) {
      this.want(key, asset, form, source);
      while (this.tasks.some(t => t.key === key)) this.slice(this.tasks.find(t => t.key === key)!, 1e9);
      batch = this.forms.get(key);
    }
    return batch;
  }
  use(mesh: InstancedMesh): void {
    this.preparing.delete(mesh);
  }
  dispose(): void {
    for (const batch of this.forms.values())
      for (const mesh of batch.meshes) {
        this.parent.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
      }
    this.forms.clear();
    this.tasks.length = 0;
    this.pending.length = 0;
    this.queued.clear();
    this.undrawn.length = 0;
    this.preparing.clear();
  }
}
