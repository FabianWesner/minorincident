/** Scene Lab rendered ground rays, tyre contact, chassis hub tracks and bicycle visibility probes. */
import { Mesh, Object3D, Vector3, type BufferAttribute, type InstancedMesh } from 'three';
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import { inside } from '../../content/districts/validate';
import { LabProbes } from './labTypes';
import type { LabState } from './LabState';
import type { LabServices } from './LabServices';
import type { LabFixtures } from './LabFixtures';

export class LabGrounding {
  constructor(
    private readonly state: LabState,
    private readonly game: Game,
    private readonly fixtures: LabFixtures,
    private readonly services: LabServices,
  ) {}
  private get world(): SimWorld {
    return this.game.world;
  }

  /** Height of the ground the district actually draws under (x, z): a ray against its static meshes (baked layout GLB roads,
   * paving, lawns, the Scene Lab slab and the backdrop). Instanced props, foliage and grass blades are not ground. */
  renderedGround(x: number, z: number, from = 1): number | null {
    if (!this.state.groundMeshes) {
      const list: Mesh[] = [];
      this.game.view.labControls().staging.districts?.traverse(o => {
        if ((o as Mesh).isMesh && !(o as InstancedMesh).isInstancedMesh && o.userData.assetId === undefined) list.push(o as Mesh);
      });
      this.state.groundMeshes = list;
    }
    const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    this.state.ray.set(this.state.point.set(x, from, z), new Vector3(0, -1, 0));
    this.state.ray.far = from + 1;
    const hit = this.state.ray.intersectObjects(this.state.groundMeshes, false).find(h => shown(h.object));
    return hit ? hit.point.y : null;
  }
  /** Clearance of every drawn tyre (bike and cars) over the rendered ground: the smallest height of its vertices above
   * the district's drawn height field (DistrictView.groundAt, the highest baked face over each point). Negative: the tyre
   * cuts into the road; positive: the whole wheel floats. A wheel climbing a kerb touches the kerb edge, not the road below
   * its lowest point, so it is taken per vertex. `rayCheckCm` is the worst disagreement between that field and a ray
   * against the drawn meshes at the lowest tyre point (the field must be what is rendered). */
  sampleWheels(): void {
    const probes = this.game.view.labControls().staging,
      sets: [string, Object3D[]][] = [],
      field = probes.districts;
    if (!field) return;
    const bike = [...this.state.vehicles].find(([, e]) => this.world.entities.get(e)?.bicycle);
    if (bike && probes.bicycle) sets.push([bike[0], probes.bicycle.wheelNodes()]);
    const cars = probes.vehicles?.wheelNodes();
    for (const [id, entity] of this.state.vehicles) {
      const nodes = cars?.get(entity);
      if (nodes) sets.push([id, nodes]);
    }
    const v = new Vector3(),
      lowest = new Vector3(),
      contact = new Vector3();
    for (const [id, nodes] of sets)
      nodes.forEach((node, index) => {
        node.updateWorldMatrix(true, true);
        let low = Infinity;
        const meshes: Mesh[] = [];
        node.traverse(n => {
          if ((n as Mesh).isMesh && n.visible) meshes.push(n as Mesh);
        });
        for (const mesh of meshes) {
          const position = mesh.geometry.getAttribute('position') as BufferAttribute;
          for (let i = 0; i < position.count; i++) {
            v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
            if (v.y < low) {
              low = v.y;
              lowest.copy(v);
            }
          }
        }
        const tyre = this.tyreGap(meshes, low, field, v, contact),
          ground = tyre.ground;
        let gap = tyre.gap;
        this.trackHub(`${id}|${index}`, node.getWorldPosition(v).y);
        if (!Number.isFinite(gap)) return;
        const ray = this.renderedGround(lowest.x, lowest.z, lowest.y + 0.5),
          drawn = field.groundAt(lowest.x, lowest.z);
        const rayCheck = ray !== null && drawn !== null ? Math.round(Math.abs(ray - drawn) * 1000) / 10 : 0;
        gap = Math.round(gap * 1000) / 10;
        const key = `${id}|${index}`,
          old = this.state.wheels.get(key),
          surface = this.surfaceAt(contact.x, contact.z);
        if (this.state.spec?.trace) {
          const list = this.state.wheelTrack.get(key) ?? [];
          this.state.wheelTrack.set(key, list);
          list.push([
            this.state.frame,
            +contact.x.toFixed(3),
            +contact.z.toFixed(3),
            +contact.y.toFixed(4),
            +ground.toFixed(4),
            gap,
            surface ?? '',
          ]);
        }
        const at = [+contact.x.toFixed(2), +contact.z.toFixed(2)];
        if (!old) {
          this.state.wheels.set(key, {
            vehicle: id,
            wheel: index,
            gapMinCm: gap,
            gapMaxCm: gap,
            minFrame: this.state.frame,
            maxFrame: this.state.frame,
            at,
            samples: 1,
            surface,
            rayCheckCm: rayCheck,
          });
          return;
        }
        old.samples++;
        old.rayCheckCm = Math.max(old.rayCheckCm, rayCheck);
        if (gap < old.gapMinCm) Object.assign(old, { gapMinCm: gap, minFrame: this.state.frame, at, surface });
        if (gap > old.gapMaxCm) Object.assign(old, { gapMaxCm: gap, maxFrame: this.state.frame });
      });
  }
  /** Is the courier bike drawn where the sim has it (it vanished after an infected knocked her off)? */
  /** The drawn tyre is its faces, not only its vertices (about 6 cm apart on the tread): sample the lower faces at
   * their corners, edge midpoints and centre, so a kerb corner between two vertices is still found. */
  tyreGap(
    meshes: Mesh[],
    low: number,
    field: NonNullable<LabProbes['districts']>,
    v: Vector3,
    contact: Vector3,
  ): { gap: number; ground: number } {
    let gap = Infinity,
      ground = 0;
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute('position') as BufferAttribute,
        index = mesh.geometry.index,
        count = index ? index.count : position.count;
      for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
        if (Math.min(a.y, b.y, c.y) > low + 0.1) continue;
        for (const [u, w] of [
          [1, 0],
          [0, 1],
          [0, 0],
          [0.5, 0.5],
          [0.5, 0],
          [0, 0.5],
          [1 / 3, 1 / 3],
        ]) {
          v.set(0, 0, 0)
            .addScaledVector(a, u)
            .addScaledVector(b, w)
            .addScaledVector(c, 1 - u - w);
          const g = field.groundAt(v.x, v.z);
          if (g !== null && v.y - g < gap) {
            gap = v.y - g;
            ground = g;
            contact.copy(v);
          }
        }
      }
    }
    return { gap, ground };
  }
  /** Wheel hub height history: the largest one-frame reversal (spike) and step. */
  trackHub(key: string, hub: number): void {
    const track = this.state.hubs.get(key) ?? { last: [], spikeCm: 0, spikeFrame: 0, stepCm: 0, stepFrame: 0 };
    this.state.hubs.set(key, track);
    track.last.push(hub);
    if (track.last.length > 3) track.last.shift();
    if (track.last.length === 3) {
      const [a, b, c] = track.last,
        d1 = b - a,
        d2 = c - b,
        spike = Math.sign(d1) !== Math.sign(d2) ? Math.min(Math.abs(d1), Math.abs(d2)) * 100 : 0;
      if (spike > track.spikeCm) Object.assign(track, { spikeCm: Math.round(spike * 10) / 10, spikeFrame: this.state.frame - 1 });
      if (Math.abs(d2) * 100 > track.stepCm)
        Object.assign(track, { stepCm: Math.round(Math.abs(d2) * 1000) / 10, stepFrame: this.state.frame });
    }
  }
  sampleBike(): void {
    const bike = [...this.state.vehicles].map(([, e]) => this.world.entities.get(e)).find(e => e?.bicycle),
      root = this.game.view.labControls().staging.bicycle?.drawnRoot();
    if (!bike) return;
    const q = this.game.view.project(bike.transform.x, bike.transform.y + 0.4, bike.transform.z);
    if (!(Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] < 1)) return;
    this.state.bike.inViewFrames++;
    let shown = !!root,
      o: Object3D | null = root ?? null;
    while (o) {
      if (!o.visible) shown = false;
      if (!o.parent && o.type !== 'Scene') shown = false;
      o = o.parent;
    }
    const off = root ? Math.hypot(root.position.x - bike.transform.x, root.position.z - bike.transform.z) : Infinity;
    if (Number.isFinite(off)) this.state.bike.maxOffsetCm = Math.max(this.state.bike.maxOffsetCm, Math.round(off * 1000) / 10);
    if (!shown || off > 0.6) {
      if (!shown) this.state.bike.missedFrames++;
      else this.state.bike.offFrames++;
      if (this.state.bike.firstMissedFrame < 0) this.state.bike.firstMissedFrame = this.state.frame;
    }
  }
  surfaceAt(x: number, z: number): string | null {
    let found: string | null = null;
    for (const d of this.world.systems.districts?.districts ?? [])
      for (const s of d.layout.surfaces)
        if (inside([x - d.origin[0], z - d.origin[1]], s.polygon)) found = s.surface + (s.height !== undefined ? `@${s.height}` : '');
    return found;
  }
}
