import {
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three/webgpu';
import { attribute, texture, uv } from 'three/tsl';
import { groundDepth, groundLayers } from '../GroundLayers';
import type { DistrictDecal } from '../districtArt';

/** A district's decals (DistrictArt.decals): one atlas and one instanced draw for wall paint and spent casings. No per-frame
 * text, actors, lights or new physics. */
export class DistrictDecals extends Group {
  private readonly mesh: InstancedMesh;
  private readonly cells: InstancedBufferAttribute;
  private readonly transform = new Object3D();
  private focus = [Infinity, Infinity];
  private low = false;
  private shelterDestroyed = false;
  private shown: string[] = [];
  private readonly slots = new Map<DistrictDecal, number>();
  private readonly roofs: Mesh[] = [];
  static async load(rows: readonly DistrictDecal[], atlasUrl: string): Promise<DistrictDecals> {
    const atlas = await new TextureLoader().loadAsync(atlasUrl);
    atlas.colorSpace = SRGBColorSpace;
    return new DistrictDecals(rows, atlas);
  }
  constructor(
    private readonly rows: readonly DistrictDecal[],
    private readonly atlas: Texture,
    loose?: import('../loose/LooseView').LooseView,
  ) {
    super();
    const geometry = new PlaneGeometry(1, 1);
    this.cells = new InstancedBufferAttribute(new Float32Array(rows.length * 4), 4);
    geometry.setAttribute('storyAtlas', this.cells);
    const rect = attribute('storyAtlas', 'vec4'),
      sample = texture(atlas, uv().mul(rect.zw).add(rect.xy));
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, alphaTest: 0.08 });
    material.colorNode = sample.rgb.mul(0.72);
    material.opacityNode = sample.a;
    groundDepth(material, groundLayers.footprint);
    this.mesh = new InstancedMesh(geometry, material, rows.length);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.add(this.mesh);
    if (loose) this.bindPapers(loose);
    for (const row of rows.filter(r => r.roof)) {
      const roof = new Mesh(new PlaneGeometry(row.size[0] + 0.4, row.size[1] + 0.4), new MeshBasicNodeMaterial({ color: 0x493c2d }));
      roof.name = row.id;
      roof.rotation.x = -Math.PI / 2;
      roof.position.fromArray(row.position);
      roof.position.y -= 0.02;
      this.roofs.push(roof);
      this.add(roof);
    }
  }
  private bindPapers(loose: import('../loose/LooseView').LooseView): void {
    for (const row of this.rows) {
      if (!row.id.startsWith('paper-')) continue;
      loose.sheet(row.position[0], row.position[2], row.yaw, false, body => {
        body.position.toArray(row.position);
        row.yaw = 2 * Math.atan2(body.rotation.y, body.rotation.w);
        const slot = this.slots.get(row);
        if (slot === undefined) return;
        this.place(row, slot);
        this.mesh.instanceMatrix.needsUpdate = true;
      });
    }
  }
  private place(row: DistrictDecal, index: number) {
    this.transform.position.fromArray(row.position);
    this.transform.rotation.set(row.ground ? -Math.PI / 2 : 0, row.yaw, 0, 'YXZ');
    this.transform.scale.set(row.size[0], row.size[1], 1);
    this.transform.updateMatrix();
    this.mesh.setMatrixAt(index, this.transform.matrix);
  }
  update(focus: { x: number; z: number }, low: boolean, shelterDestroyed = false): void {
    if (low === this.low && shelterDestroyed === this.shelterDestroyed && Math.hypot(focus.x - this.focus[0], focus.z - this.focus[1]) < 3)
      return;
    this.focus = [focus.x, focus.z];
    this.low = low;
    this.shelterDestroyed = shelterDestroyed;
    this.shown = [];
    this.slots.clear();
    for (const roof of this.roofs)
      roof.visible = !shelterDestroyed && Math.hypot(roof.position.x - focus.x, roof.position.z - focus.z) < (low ? 60 : 90);
    let index = 0;
    for (const row of this.rows) {
      if (row.roof && shelterDestroyed) continue;
      if ((low && row.highOnly) || Math.hypot(row.position[0] - focus.x, row.position[2] - focus.z) > (low ? 60 : 90)) continue;
      this.slots.set(row, index);
      this.place(row, index);
      this.cells.setXYZW(index, (row.cell % 4) / 4, (3 - Math.floor(row.cell / 4)) / 4, 0.25, 0.25);
      this.shown.push(row.id);
      index++;
    }
    this.mesh.count = index;
    this.mesh.instanceMatrix.needsUpdate = this.cells.needsUpdate = true;
  }
  /** Native QA can inspect selection without launching a renderer. */
  visibleIds(): readonly string[] {
    return this.shown;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.dispose();
    for (const roof of this.roofs) {
      roof.geometry.dispose();
      (roof.material as MeshBasicNodeMaterial).dispose();
    }
    this.atlas.dispose();
    this.clear();
  }
}
