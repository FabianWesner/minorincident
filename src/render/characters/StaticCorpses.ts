import { charred } from './combat/Burning';
import { refineCorpse } from './corpseDetail';
import { portraitCode } from './portrait';
import { lookOf } from '../../sim/world/AgentKeys';
import { premultiplyRow, skinnedVertexMatrix, skinnedWoundNormal } from './skinnedCrowd';
import { interleaveCrowdSurface, crowdSurfaceBindings } from './crowdTexture';
import { writeCrowdAppearance, renderedCrowdLook, resolveCrowdAppearance } from './CrowdAppearance';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Sphere,
  type Frustum,
  Vector3,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  MeshLambertNodeMaterial,
} from 'three/webgpu';
import { normalViewGeometry } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CrowdClip } from '../assets/crowd';
import type { EntitySnapshot } from '../../sim/world/types';
import { CrowdFigureProbe } from './CrowdFigureProbe';
import { PaletteMaterial } from '../PaletteMaterial';
import { staticInstanceAttributes } from '../StaticInstanceAttributes';
import { SpatialHash } from '../../sim/spatial/SpatialHash';
import { corpseLod, distantBodyM } from '../lodPolicy';
import { appendBodyContact } from '../ContactShadows';
import { corpseStencil } from './figureStencil';

const CELL = 40;
// Share the frozen shader across civilian pools. Each page owns its geometry and appearance buffers.
const sharedFrozenMaterials = new WeakMap<PaletteMaterial, { material: PaletteMaterial; users: number }>();
const interleavedSurfaces = new WeakMap<BufferGeometry, Record<string, BufferGeometry['attributes'][string]>>();
const corpseNormal = skinnedWoundNormal(normalViewGeometry);
interface Chunk {
  mesh: InstancedMesh;
  tint: InstancedBufferAttribute;
  overlay: InstancedBufferAttribute;
  probe: CrowdFigureProbe;
  keys: string[];
  spheres: Sphere[];
}
interface CorpseSurface {
  /** A streamed fallback cannot share the prepared page of the full mesh. */
  fallback?: boolean;
  footprint?: number;
  source: BufferGeometry;
  material: MeshLambertNodeMaterial;
  clip: CrowdClip;
  frame: number;
}
interface DetailBody {
  e: EntitySnapshot;
  key: string;
  far: CorpseSurface;
  near: CorpseSurface;
  x: number;
  z: number;
  detailed: boolean;
  tint: Color;
  overlay: number[];
  hiddenParts: readonly string[];
  look?: ReturnType<typeof resolveCrowdAppearance>;
}
/** The source posed at one frame of its clip (hidden parts and, under headwear, hair removed), with skinned positions/normals. */
function posedGeometry(
  source: BufferGeometry,
  clip: CrowdClip,
  frame: number,
  hiddenParts: readonly string[],
  hidesHair: boolean,
): BufferGeometry {
  const geometry = new BufferGeometry();
  const parts = source.getAttribute('_parts');
  const hidden = new Set(hiddenParts.map(name => clip.parts.indexOf(name)));
  const capNames = ['head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR'];
  const visible = (i: number) =>
    parts.getZ(i) <= 1.5 &&
    (parts.getW(i) >= 1024
      ? hiddenParts.includes(capNames[parts.getW(i) - 1024]) && !hidden.has(parts.getX(i))
      : !hidden.has(parts.getX(i))) &&
    !(hidesHair && !source.userData.headwearMorph && (parts.getY(i) === -2 || (parts.getW(i) % 128 >= 4 && parts.getW(i) % 128 < 8)));
  const kept = keptVertices(source, parts, visible);
  const frameOffset = Math.floor(frame) * clip.parts.length * 16,
    skin = source.getAttribute('_skin'),
    skinMatrix = new Float32Array(16);
  // A frozen pose reuses each joint × inverse bind for every vertex.
  const skinPose = new Float32Array(clip.parts.length * 16);
  premultiplyRow(clip.matrices, skinPose, clip.binds!, frameOffset, clip.parts.length, 0);
  // GPU backends may pad normals to vec4; frozen surfaces retain xyz.
  const normals = source.getAttribute('normal'),
    normalData = new Float32Array(kept.length * 3);
  for (const name of ['position', 'color', '_parts', ...(source.hasAttribute('uv') ? ['uv'] : [])]) {
    const original = source.getAttribute(name),
      coveredScalp = name === 'position' && hidesHair && source.userData.headwearMorph ? source.getAttribute('_gripPosition') : undefined;
    const size = name === 'position' ? 3 : original.itemSize;
    const data = new Float32Array(kept.length * size);
    for (let output = 0; output < kept.length; output++) {
      const i = kept[output];
      if (name === 'position') {
        // Blend the premultiplied joint matrices of this vertex.
        const matrices = skinnedVertexMatrix(clip, frameOffset, parts, skin, i, skinMatrix, skinPose);
        const sample = coveredScalp && parts.getX(i) === clip.parts.indexOf('head') ? coveredScalp : original;
        const m = 0,
          x = sample.getX(i),
          y = sample.getY(i),
          z = sample.getZ(i);
        let nx = matrices[m] * x + matrices[m + 4] * y + matrices[m + 8] * z;
        let ny = matrices[m + 1] * x + matrices[m + 5] * y + matrices[m + 9] * z;
        let nz = matrices[m + 2] * x + matrices[m + 6] * y + matrices[m + 10] * z;
        nx += matrices[m + 12];
        ny += matrices[m + 13];
        nz += matrices[m + 14];
        let scale = 1 / (matrices[m + 3] * x + matrices[m + 7] * y + matrices[m + 11] * z + matrices[m + 15]);
        data[output * 3] = nx * scale;
        data[output * 3 + 1] = ny * scale;
        data[output * 3 + 2] = nz * scale;
        // The normal uses the same weighted skin matrix as the position.
        // Reuse it instead of blending all four joints again per vertex.
        const ax = normals.getX(i),
          ay = normals.getY(i),
          az = normals.getZ(i);
        nx = matrices[m] * ax + matrices[m + 4] * ay + matrices[m + 8] * az;
        ny = matrices[m + 1] * ax + matrices[m + 5] * ay + matrices[m + 9] * az;
        nz = matrices[m + 2] * ax + matrices[m + 6] * ay + matrices[m + 10] * az;
        scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        normalData[output * 3] = nx * scale;
        normalData[output * 3 + 1] = ny * scale;
        normalData[output * 3 + 2] = nz * scale;
      } else for (let c = 0; c < size; c++) data[output * size + c] = original.getComponent(i, c);
    }
    geometry.setAttribute(name, new BufferAttribute(data, size));
    if (name === 'position') geometry.setAttribute('normal', new BufferAttribute(normalData, 3));
  }
  // The shared crowd geometry is indexed: keep triangles whose vertices all survive, renumbered.
  const index = source.getIndex();
  if (index) {
    const renumber = new Int32Array(parts.count).fill(-1),
      triangles: number[] = [];
    for (let i = 0; i < kept.length; i++) renumber[kept[i]] = i;
    for (let i = 0; i < index.count; i += 3) {
      const a = renumber[index.getX(i)],
        b = renumber[index.getX(i + 1)],
        c = renumber[index.getX(i + 2)];
      if (a >= 0 && b >= 0 && c >= 0) triangles.push(a, b, c);
    }
    geometry.setIndex(kept.length > 65535 ? new Uint32BufferAttribute(triangles, 1) : new Uint16BufferAttribute(triangles, 1));
  }
  if (source.userData.portraitAtlas || source.userData.crowdLod === 'lod1') refineCorpse(geometry, clip.parts);
  return geometry;
}
/** Colour tags may differ at vertices of one triangle. Keep whole triangles in triangle soup; indexed geometry is filtered
 * through its index (posedGeometry). */
function keptVertices(
  source: BufferGeometry,
  parts: ReturnType<BufferGeometry['getAttribute']>,
  visible: (i: number) => boolean,
): number[] {
  const kept: number[] = [];
  if (source.index) {
    for (let i = 0; i < parts.count; i++) if (visible(i)) kept.push(i);
  } else for (let i = 0; i + 2 < parts.count; i += 3) if (visible(i) && visible(i + 1) && visible(i + 2)) kept.push(i, i + 1, i + 2);
  return kept;
}
/** Frozen infected retain the complete head surface, but the packed emissive flag is live-only: dead eyes must not glow. */
function quenchDeadEyes(geometry: BufferGeometry): void {
  const flags = geometry.getAttribute('_parts'),
    colors = geometry.getAttribute('color');
  if (colors?.itemSize >= 3)
    for (let i = 0; i < colors.count; i++) {
      const red = colors.getX(i),
        green = colors.getY(i),
        blue = colors.getZ(i),
        gray = red * 0.2126 + green * 0.7152 + blue * 0.0722;
      colors.setXYZ(i, gray + (red - gray) * 0.45, gray + (green - gray) * 0.45, gray + (blue - gray) * 0.45);
      if (flags?.itemSize >= 3 && flags.getZ(i) > 0) {
        colors.setXYZ(i, gray * 0.12, gray * 0.12, gray * 0.12);
        flags.setZ(i, 0);
      }
    }
}
/** Frozen, baked death geometry in growing 128-body pages within 40 m cells. No per-frame pose
 * texture uploads, AI, physics or population cap for settled bodies. */
export class StaticCorpses extends Group {
  /** Frozen membership invalidates caller actor lists after placement, unload or restore. */
  revision = 0;
  // The entity pool can reassign a record between rendered frames. Retire
  // its slot and spatial entry under the ID used when it was frozen.
  private readonly bodies = new Map<string, { id: number; entity: EntitySnapshot }>();
  private readonly slots = new Map<string, { page: Chunk; index: number }>();
  private readonly moved = new Matrix4();
  private readonly movedScale = new Vector3();
  private readonly placedSphere = new Sphere();
  private readonly chunks = new Map<string, Chunk[]>();
  private readonly frozen = new Map<string, { geometry: BufferGeometry; material: MeshLambertNodeMaterial }>();
  private readonly frozenMaterials = new Map<MeshLambertNodeMaterial, MeshLambertNodeMaterial>();
  private readonly detailBodies = new Map<number, DetailBody>();
  private readonly detailSpatial = new SpatialHash();
  private readonly detailed = new Set<number>();
  private readonly detailNeighbors: number[] = [];
  private readonly detailQuery = { x: Infinity, z: Infinity, r: distantBodyM };
  private detailDirty = false;
  has(id: number): boolean {
    return this.bodies.has(String(id));
  }
  /** Scene Lab probe: where each frozen body is drawn (matrix translation = the figure's feet). */
  drawn(): { id: number; x: number; y: number; z: number }[] {
    const out: { id: number; x: number; y: number; z: number }[] = [],
      m = new Matrix4();
    for (const [key, body] of this.bodies) {
      const slot = this.slots.get(key);
      if (!slot) continue;
      slot.page.mesh.getMatrixAt(slot.index, m);
      out.push({ id: body.id, x: m.elements[12], y: m.elements[13], z: m.elements[14] });
    }
    return out;
  }
  /** Scene Lab probe including animated dead feet, with frozen positions taking precedence. */
  drawnWithAnimated(
    deadFeet: Iterable<{ id: number; x: number; y: number; z: number }>,
    get: (id: number) => EntitySnapshot | undefined,
  ): { id: number; x: number; y: number; z: number }[] {
    const frozen = this.drawn(),
      ids = new Set(frozen.map(c => c.id));
    return [...frozen, ...[...deadFeet].filter(c => !ids.has(c.id) && (get(c.id)?.health.current ?? 1) <= 0)];
  }
  begin(
    get: (id: number) => EntitySnapshot | undefined,
    resting?: (body: EntitySnapshot) => { x: number; y?: number; z: number; yaw?: number },
  ): void {
    // Checkpoint restore replaces the records (revives a body or re-uses its ID at a new pose): rebuild. A body that is
    // hidden or deleted (level unload or restart) leaves its page alone: swap-remove, no frozen-geometry rebuild (frame hitch).
    let gone: string[] | null = null;
    let movedPages: Set<InstancedMesh> | null = null;
    for (const [key, { id, entity: body }] of this.bodies) {
      const current = get(id);
      if (current && current !== body) {
        this.clearBodies();
        gone = null;
        movedPages = null;
        break;
      }
      if (!current || current.hidden || body.id !== id) {
        (gone ??= []).push(key);
        continue;
      }
      // The layout caches settled poses. Revisit deferred landings and cure
      // reflow even while the courier stands still, without rebuilding pages.
      const pose = resting?.(body) ?? (body.corpseThrown ? body.transform : undefined);
      if (pose) {
        const slot = this.slots.get(key)!;
        slot.page.mesh.getMatrixAt(slot.index, this.moved);
        const y = pose.y ?? (body.corpseThrown ? body.transform.y - 0.7 : this.moved.elements[13]);
        const rotated =
          pose.yaw !== undefined &&
          Math.abs(
            Math.atan2(
              Math.sin(pose.yaw - Math.atan2(-this.moved.elements[2], this.moved.elements[0])),
              Math.cos(pose.yaw - Math.atan2(-this.moved.elements[2], this.moved.elements[0])),
            ),
          ) > 1e-6;
        if (rotated) {
          this.movedScale.setFromMatrixScale(this.moved);
          this.moved.makeRotationY(pose.yaw!);
          this.moved.scale(this.movedScale);
        }
        if (
          rotated ||
          this.moved.elements[12] !== Math.fround(pose.x) ||
          this.moved.elements[13] !== Math.fround(y) ||
          this.moved.elements[14] !== Math.fround(pose.z)
        ) {
          this.moved.setPosition(pose.x, y, pose.z);
          slot.page.mesh.setMatrixAt(slot.index, this.moved);
          slot.page.mesh.instanceMatrix.needsUpdate = true;
          const detail = this.detailBodies.get(body.id);
          if (detail) {
            detail.x = pose.x;
            detail.z = pose.z;
            this.detailSpatial.set(body.id, detail.x, detail.z);
            this.detailDirty = true;
          }
          slot.page.spheres[slot.index].copy(slot.page.mesh.geometry.boundingSphere!).applyMatrix4(this.moved);
          (movedPages ??= new Set()).add(slot.page.mesh);
        }
      }
    }
    if (movedPages) for (const pages of this.chunks.values()) for (const page of pages) if (movedPages.has(page.mesh)) this.bounds(page);
    if (gone) for (const key of gone) this.drop(key);
    for (const pages of this.chunks.values()) for (const page of pages) for (const figure of page.probe.figures) figure.drawn = false;
  }
  place(
    e: EntitySnapshot,
    key: string,
    source: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    instance: Matrix4,
    tint: Color,
    overlay: number[],
    instanceKey = String(e.id),
    hiddenParts: readonly string[] = [],
    look?: ReturnType<typeof resolveCrowdAppearance>,
    near?: CorpseSurface,
  ): void {
    if (this.bodies.has(instanceKey)) return;
    this.bodies.set(instanceKey, { id: e.id, entity: e });
    this.revision++;
    if (near) {
      const x = instance.elements[12],
        z = instance.elements[14];
      this.detailQuery.r = Math.max(this.detailQuery.r, distantBodyM * (near.footprint ?? 1));
      this.detailBodies.set(e.id, {
        e,
        key,
        far: { source, material, clip, frame },
        near,
        x,
        z,
        detailed: false,
        tint: tint.clone(),
        overlay: overlay.slice(),
        hiddenParts,
        look,
      });
      this.detailSpatial.set(e.id, x, z);
      this.detailDirty = true;
    }
    this.insert(e, key, source, material, clip, frame, instance, tint, overlay, instanceKey, hiddenParts, look);
  }
  private insert(
    e: EntitySnapshot,
    key: string,
    source: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    instance: Matrix4,
    tint: Color,
    overlay: number[],
    instanceKey: string,
    hiddenParts: readonly string[],
    look?: ReturnType<typeof resolveCrowdAppearance>,
  ): void {
    // Keep distant bodies in separate bounds so ordinary frustum culling skips their geometry. 40 m cells (l4-collapse-2; was 16 m): every
    // page is its own InstancedMesh and three builds a node program per InstancedMesh (its uuid is in the cache key), so each new page
    // compiled mid-fight (~60 builds in the war, the line-break hitches).
    // Accessory identity splits pages only when its geometry is retained.
    // Plain bodies can share the same remaining hair mask.
    const appearanceKey =
      source.userData.corpseAccessory && look?.accessory ? `${key}:${look.accessory}` : look?.hidesHair ? `${key}:hairless` : key;
    const cellKey = `${appearanceKey}/${Math.floor(instance.elements[12] / CELL)}/${Math.floor(instance.elements[14] / CELL)}`;
    const prepared = this.chunks.get(appearanceKey);
    if (!this.chunks.has(cellKey) && prepared?.every(page => page.keys.length === 0)) {
      this.chunks.delete(appearanceKey);
      this.chunks.set(cellKey, prepared);
    }
    let page = this.chunks.get(cellKey)?.find(page => page.keys.length < 128);
    if (!page || page.keys.length >= 128) {
      page = this.createPage(cellKey, source, material, clip, frame, hiddenParts, look?.hidesHair);
    }
    const index = page.keys.length;
    page.mesh.count = index + 1;
    page.mesh.visible = true;
    this.slots.set(instanceKey, { page, index });
    page.keys[index] = instanceKey;
    page.mesh.setMatrixAt(index, instance);
    writeCrowdAppearance(page.tint, index, lookOf(e), tint, look?.slot, look?.hidesHair, charred(e), portraitCode(e.id));
    if (page.mesh.instanceColor) {
      page.mesh.instanceColor.setXYZ(index, 0.64, 0.64, 0.64);
      page.mesh.instanceColor.needsUpdate = true;
    }
    page.overlay.setXYZ(index, overlay[0], overlay[1], overlay[2]);
    page.mesh.instanceMatrix.needsUpdate = page.tint.needsUpdate = page.overlay.needsUpdate = true;
    // Frozen pages need no per-frame bounds work. Cover every joining body's
    // final death vertices so culling cannot drop a visible body.
    // Append the new body's stored (float32) transform to the same sphere union
    // used by computeBoundingSphere. Re-scanning the page for every joining
    // blast victim made a simultaneous settlement quadratic in body count.
    page.mesh.getMatrixAt(index, this.moved);
    this.placedSphere.copy(page.mesh.geometry.boundingSphere!).applyMatrix4(this.moved);
    page.spheres[index] = this.placedSphere.clone();
    if (index === 0) (page.mesh.boundingSphere ??= new Sphere()).copy(this.placedSphere);
    else page.mesh.boundingSphere!.union(this.placedSphere);
    if (page.probe.recording)
      page.probe.figures.push({
        id: e.id,
        instanceKey,
        lod: page.probe.lod,
        clip: 'death-back',
        phase: 1,
        drawn: false,
        feet: [],
        ...(look ? { appearance: renderedCrowdLook(lookOf(e), look.model, source, tint, look.accessory) } : {}),
      });
  }
  /** Drop one body: the page's last instance moves into its slot (matrix, tint, overlay), bounds refit. */
  private drop(instanceKey: string): void {
    const body = this.bodies.get(instanceKey);
    if (body && this.detailBodies.delete(body.id)) {
      this.detailSpatial.delete(body.id);
      this.detailed.delete(body.id);
    }
    this.bodies.delete(instanceKey);
    if (this.removeSlot(instanceKey)) this.revision++;
  }
  /** Swap-remove only the GPU slot. Detail changes preserve frozen membership and the caller's actor list. */
  private removeSlot(instanceKey: string): boolean {
    const slot = this.slots.get(instanceKey);
    this.slots.delete(instanceKey);
    if (!slot) return false;
    const { page, index } = slot,
      mesh = page.mesh,
      last = page.keys.length - 1;
    if (index !== last) {
      mesh.getMatrixAt(last, this.moved);
      mesh.setMatrixAt(index, this.moved);
      for (const attribute of [page.tint, page.overlay, page.mesh.instanceColor].filter((a): a is InstancedBufferAttribute => !!a))
        for (let c = 0; c < attribute.itemSize; c++)
          attribute.array[index * attribute.itemSize + c] = attribute.array[last * attribute.itemSize + c];
      const moved = page.keys[last];
      page.keys[index] = moved;
      this.slots.get(moved)!.index = index;
      page.spheres[index] = page.spheres[last];
      if (page.probe.recording) page.probe.figures[index] = page.probe.figures[last];
    }
    page.keys.length = page.spheres.length = last;
    if (page.probe.recording) page.probe.figures.length = last;
    mesh.count = last;
    mesh.visible = last > 0;
    mesh.instanceMatrix.needsUpdate = page.tint.needsUpdate = page.overlay.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (last > 0) this.bounds(page);
    return true;
  }
  private bounds(page: Chunk): void {
    const visible = page.mesh.count;
    page.mesh.count = page.keys.length;
    page.mesh.computeBoundingSphere();
    page.mesh.count = visible;
  }
  /** Retain every corpse, submitting only instances whose complete posed bounds intersect the camera. */
  cull(frustum: Frustum): void {
    for (const pages of this.chunks.values())
      for (const page of pages) {
        let visible = 0,
          changed = false;
        for (let i = 0; i < page.keys.length; i++)
          if (frustum.intersectsSphere(page.spheres[i])) {
            if (i !== visible) {
              for (const attribute of [page.mesh.instanceMatrix, page.tint, page.overlay, page.mesh.instanceColor].filter(
                (a): a is InstancedBufferAttribute => !!a,
              ))
                for (let c = 0; c < attribute.itemSize; c++) {
                  const a = i * attribute.itemSize + c,
                    b = visible * attribute.itemSize + c,
                    value = attribute.array[a];
                  attribute.array[a] = attribute.array[b];
                  attribute.array[b] = value;
                }
              [page.keys[i], page.keys[visible]] = [page.keys[visible], page.keys[i]];
              [page.spheres[i], page.spheres[visible]] = [page.spheres[visible], page.spheres[i]];
              if (page.probe.recording)
                [page.probe.figures[i], page.probe.figures[visible]] = [page.probe.figures[visible], page.probe.figures[i]];
              this.slots.get(page.keys[i])!.index = i;
              this.slots.get(page.keys[visible])!.index = visible;
              changed = true;
            }
            visible++;
          }
        page.mesh.count = visible;
        page.mesh.visible = visible > 0;
        if (changed) page.mesh.instanceMatrix.needsUpdate = page.tint.needsUpdate = page.overlay.needsUpdate = true;
      }
  }
  /** Only nearby cells and the previously detailed bodies need work as the player moves. Sources are frozen during load. */
  updateDetail(focus: { x: number; z: number }, detailBudget = Infinity): void {
    if (detailBudget <= 0) {
      for (const id of this.detailed) this.switchDetail(this.detailBodies.get(id)!, false);
      this.detailDirty = true;
      return;
    }
    if (!this.detailBodies.size || (!this.detailDirty && this.detailQuery.x === focus.x && this.detailQuery.z === focus.z)) return;
    this.detailDirty = false;
    this.detailQuery.x = focus.x;
    this.detailQuery.z = focus.z;
    this.detailSpatial.query(this.detailQuery, this.detailNeighbors, false);
    const candidates = this.detailNeighbors
      .map(id => this.detailBodies.get(id)!)
      .filter(body => {
        const distance = Math.hypot(body.x - focus.x, body.z - focus.z);
        return corpseLod(distance, body.detailed ? 'lod1' : 'lod2', body.near.footprint) === 'lod1';
      })
      .sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z));
    const detailed = new Set(candidates.slice(0, detailBudget).map(body => body.e.id));
    for (const id of this.detailed) if (!detailed.has(id)) this.switchDetail(this.detailBodies.get(id)!, false);
    for (const body of candidates.slice(0, detailBudget)) if (!body.detailed) this.switchDetail(body, true);
  }
  /** A broad fallen animal keeps its ground contact on the same pooled
   * shadow draw. Centre the patch under the posed bounds, not the feet. */
  addGroundContacts(shadows: InstancedMesh, diameterM: number) {
    for (const id of this.detailed) {
      if (shadows.count >= shadows.instanceMatrix.count) break;
      const body = this.detailBodies.get(id);
      if (!body?.near.footprint) continue;
      const slot = this.slots.get(String(id));
      if (!slot || slot.index >= slot.page.mesh.count) continue;
      appendBodyContact(shadows, diameterM, slot.page.mesh, slot.index, this.moved, this.movedScale);
    }
  }
  private switchDetail(body: DetailBody, near: boolean): void {
    body.detailed = near;
    if (near) this.detailed.add(body.e.id);
    else this.detailed.delete(body.e.id);
    // A single retained surface can gain or lose its soft contact in place.
    if (body.near.source === body.far.source) return;
    const instanceKey = String(body.e.id),
      slot = this.slots.get(instanceKey)!;
    // removeSlot uses its own scratch matrix during swap-removal.
    const instance = new Matrix4();
    slot.page.mesh.getMatrixAt(slot.index, instance);
    this.removeSlot(instanceKey);
    const surface = near ? body.near : body.far;
    this.insert(
      body.e,
      near ? `${body.key}:${surface.fallback ? 'fallback' : 'near'}` : body.key,
      surface.source,
      surface.material,
      surface.clip,
      surface.frame,
      instance,
      body.tint,
      body.overlay,
      instanceKey,
      body.hiddenParts,
      body.look,
    );
  }
  /** Prepare a cast member's frozen death page before shader warm-up. */
  prepare(
    key: string,
    source: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    headwear = false,
    hiddenParts: readonly string[] = [],
  ): InstancedMesh {
    if (headwear) this.frozenPose(source, material, clip, frame, hiddenParts, true);
    const existing = [...this.chunks].find(([k]) => k === key || k.startsWith(`${key}/`))?.[1][0];
    return (existing ?? this.createPage(key, source, material, clip, frame, hiddenParts)).mesh;
  }
  private frozenPose(
    source: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    hiddenParts: readonly string[],
    hidesHair = false,
  ) {
    if (!clip.binds || !source.hasAttribute('_skin')) throw new Error('Frozen crowd bodies require the v2 skinned contract');
    const frozenKey = `${source.uuid}/${material.uuid}/${frame}/${hiddenParts.join(',')}/${hidesHair}`;
    let frozen = this.frozen.get(frozenKey);
    if (!frozen) {
      const base = source.userData.corpseBody as BufferGeometry | undefined,
        accessory = source.userData.corpseAccessory as BufferGeometry | undefined;
      let geometry: BufferGeometry;
      if (base && accessory) geometry = this.mergeBodyAndAccessory(base, accessory, material, clip, frame, hiddenParts, hidesHair);
      else geometry = posedGeometry(source, clip, frame, hiddenParts, hidesHair);
      quenchDeadEyes(geometry);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const frozenMaterial = this.frozenMaterialFor(material);
      frozen = { geometry, material: frozenMaterial };
      this.frozen.set(frozenKey, frozen);
    }
    return frozen;
  }
  /** The large body has already been posed behind the loading card: pose the accessory and merge both. */
  private mergeBodyAndAccessory(
    base: BufferGeometry,
    accessory: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    hiddenParts: readonly string[],
    hidesHair: boolean,
  ): BufferGeometry {
    const pieces = [
      this.frozenPose(base, material, clip, frame, hiddenParts, hidesHair).geometry,
      this.frozenPose(accessory, material, clip, frame, hiddenParts, hidesHair).geometry,
    ];
    // The body keeps the backend's colour layout; give the small piece the same itemSize so the attributes merge.
    for (const name of ['position', 'normal', 'color', '_parts']) {
      const want = pieces[0].getAttribute(name).itemSize,
        have = pieces[1].getAttribute(name);
      if (have.itemSize === want) continue;
      const values = new Float32Array(have.count * want);
      for (let i = 0; i < have.count; i++)
        for (let c = 0; c < want; c++) values[i * want + c] = c < have.itemSize ? have.getComponent(i, c) : 1;
      pieces[1].setAttribute(name, new BufferAttribute(values, want));
    }
    if (pieces[0].hasAttribute('uv') && !pieces[1].hasAttribute('uv'))
      pieces[1].setAttribute('uv', new BufferAttribute(new Float32Array(pieces[1].getAttribute('position').count * 2), 2));
    const indexed = pieces.map(piece => {
      if (piece.index) return piece;
      const wrapper = new BufferGeometry();
      for (const name of Object.keys(piece.attributes)) wrapper.setAttribute(name, piece.getAttribute(name));
      wrapper.setIndex(Array.from({ length: piece.getAttribute('position').count }, (_, i) => i));
      return wrapper;
    });
    const geometry = mergeGeometries(indexed)!;
    geometry.boundingSphere = pieces[0].boundingSphere!.clone().union(pieces[1].boundingSphere!);
    indexed.forEach((piece, i) => {
      if (piece !== pieces[i]) piece.dispose();
    });
    return geometry;
  }
  /** One frozen material per source material: every death frame / gore mask shares its shader (l4-collapse-2: a copy per mask
   * compiled a new pipeline mid-fight for each new dismemberment combination). */
  private frozenMaterialFor(material: MeshLambertNodeMaterial): MeshLambertNodeMaterial {
    let frozenMaterial = this.frozenMaterials.get(material);
    if (!frozenMaterial) {
      if (material instanceof PaletteMaterial) {
        let shared = sharedFrozenMaterials.get(material);
        if (!shared) {
          const copy = material.frozenCopy(true);
          copy.name = `corpse_${material.name}`;
          copy.positionNode = null;
          copy.normalNode = null;
          copy.maskNode = material.userData.frozenSurfaceMask ?? null;
          shared = { material: copy, users: 0 };
          sharedFrozenMaterials.set(material, shared);
        }
        shared.users++;
        frozenMaterial = shared.material;
      } else {
        // Plain fallback materials retain their per-pool value snapshot.
        frozenMaterial = new MeshLambertNodeMaterial().copy(material);
        frozenMaterial.positionNode = null;
        frozenMaterial.normalNode = null;
        frozenMaterial.maskNode = material.userData.frozenSurfaceMask ?? null;
      }
      frozenMaterial.normalNode = corpseNormal;
      corpseStencil(frozenMaterial);
      this.frozenMaterials.set(material, frozenMaterial);
    }
    return frozenMaterial;
  }
  private createPage(
    key: string,
    source: BufferGeometry,
    material: MeshLambertNodeMaterial,
    clip: CrowdClip,
    frame: number,
    hiddenParts: readonly string[],
    hidesHair = false,
  ): Chunk {
    let pages = this.chunks.get(key);
    if (!pages) {
      pages = [];
      this.chunks.set(key, pages);
    }
    const frozen = this.frozenPose(source, material, clip, frame, hiddenParts, hidesHair);
    // Static vertex buffers and shader are shared; only instance attributes differ per spatial page.
    const geometry = new BufferGeometry();
    for (const name of ['position', 'normal', 'color', '_parts', ...(frozen.geometry.hasAttribute('uv') ? ['uv'] : [])])
      geometry.setAttribute(name, frozen.geometry.getAttribute(name));
    geometry.setIndex(frozen.geometry.getIndex());
    geometry.boundingSphere = frozen.geometry.boundingSphere!.clone();
    // Frozen pages also bind placement, colour and three instance channels: keep the immutable surface (textured or
    // not) in one buffer so every page stays within WebGPU's eight with headroom. Pages of one pose share it.
    const shared = interleavedSurfaces.get(frozen.geometry);
    if (shared) for (const [name, attribute] of Object.entries(shared)) geometry.setAttribute(name, attribute);
    else {
      interleaveCrowdSurface(geometry);
      interleavedSurfaces.set(frozen.geometry, { ...geometry.attributes });
    }
    const state = new InstancedBufferAttribute(new Float32Array(128 * 4), 4);
    const colors = new InstancedBufferAttribute(new Float32Array(128 * 4), 4);
    const stains = new InstancedBufferAttribute(new Float32Array(128 * 4), 4); // crowd overlay layout (w: pose row, unused when frozen)
    geometry.setAttribute('_state', state);
    geometry.setAttribute('_variant', colors);
    geometry.setAttribute('_overlay', stains);
    const mesh = new InstancedMesh(geometry, frozen.material, 128);
    mesh.count = 0;
    mesh.visible = false;
    mesh.name = `corpses:${key}`;
    // World and living figures draw first. The stencil keeps corpses off visible living silhouettes;
    // ordinary depth still orders each corpse's own surfaces and the surrounding walls/ground.
    mesh.renderOrder = 2;
    if (frozen.material instanceof PaletteMaterial) {
      // Spatial/death/gore pages share the layout, while their matrices,
      // appearance and bounds remain independent. Avoid a node build per UUID.
      frozen.material.userData.batchFeatures = 'corpses';
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(128 * 3).fill(1), 3);
      if (staticInstanceAttributes(mesh)) geometry.dispose();
    }
    // Placement lives in instance matrices. The page transform is permanently identity;
    // avoid composing it again for every retained spatial/appearance page each frame.
    mesh.matrixAutoUpdate = false;
    // Identity roots opt out of world composition too; placement stays in
    // the instance matrices. Other levels retain normal parent transforms.
    mesh.matrixWorldAutoUpdate = this.matrixWorldAutoUpdate;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.preRenderSolo = true;
    const surface = crowdSurfaceBindings.get(source);
    if (surface) {
      crowdSurfaceBindings.set(mesh.geometry, surface);
      const before = mesh.onBeforeRender;
      mesh.onBeforeRender = function (...args) {
        before.apply(this, args);
        surface.bind();
      };
    }
    mesh.userData.preRenderTextures = surface?.textures ?? material.userData.preRenderTextures ?? [];
    const probe = new CrowdFigureProbe();
    probe.lod = source.userData.crowdLod ?? 'lod2';
    if (probe.recording)
      mesh.onAfterRender = () => {
        for (let i = 0; i < mesh.count && i < probe.figures.length; i++) probe.figures[i].drawn = true;
      };
    const page = {
      mesh,
      tint: mesh.geometry.getAttribute('_variant') as InstancedBufferAttribute,
      overlay: mesh.geometry.getAttribute('_overlay') as InstancedBufferAttribute,
      probe,
      keys: [] as string[],
      spheres: [] as Sphere[],
    };
    pages.push(page);
    this.add(mesh);
    return page;
  }
  snapshot() {
    return {
      instances: this.bodies.size,
      draws: [...this.chunks.values()].reduce((n, pages) => n + pages.filter(page => page.mesh.count > 0).length, 0),
      figures: [...this.chunks.values()].flatMap(pages => pages.flatMap(page => page.probe.figures)),
    };
  }
  /** Checkpoint restore and gore changes replace body membership. Retain warmed
   * surfaces/pages so the next death cannot rebuild their shaders. */
  clearBodies(): void {
    this.revision++;
    for (const pages of this.chunks.values())
      for (const page of pages) {
        page.mesh.count = 0;
        page.mesh.visible = false;
        page.keys.length = page.spheres.length = page.probe.figures.length = 0;
      }
    this.bodies.clear();
    this.slots.clear();
    this.detailBodies.clear();
    this.detailSpatial.reset();
    this.detailQuery.r = distantBodyM;
    this.detailed.clear();
    this.detailDirty = false;
  }
  reset(): void {
    this.revision++;
    for (const pages of this.chunks.values())
      for (const { mesh } of pages) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    for (const frozen of this.frozen.values()) frozen.geometry.dispose();
    for (const [source, material] of this.frozenMaterials) {
      if (!(source instanceof PaletteMaterial)) {
        material.dispose();
        continue;
      }
      const shared = sharedFrozenMaterials.get(source)!;
      if (--shared.users === 0) {
        material.dispose();
        sharedFrozenMaterials.delete(source);
      }
    }
    this.frozen.clear();
    this.frozenMaterials.clear();
    this.chunks.clear();
    this.bodies.clear();
    this.slots.clear();
    this.clear();
    this.detailBodies.clear();
    this.detailSpatial.reset();
    this.detailQuery.r = distantBodyM;
    this.detailed.clear();
    this.detailDirty = false;
  }
  dispose(): void {
    this.reset();
  }
}
