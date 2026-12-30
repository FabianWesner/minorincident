import { ConeGeometry, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, type Camera } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';

const maxMarkers = 32;
/** Small amber downward pins over infected currently held by a companion lure (the courier locator pin family). */
export class LureMarkers extends Group {
  private readonly geometry = new ConeGeometry(0.11, 0.26, 4);
  private readonly backingMaterial = new MeshBasicNodeMaterial({
    color: '#2a1a0c',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  private readonly faceMaterial = new MeshBasicNodeMaterial({
    color: '#ffd166',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  private readonly backing: InstancedMesh;
  private readonly face: InstancedMesh;
  private readonly scratch = new Matrix4();
  private visibleCount = 0;
  constructor(private readonly world: SimWorld) {
    super();
    this.name = 'lure-markers';
    this.geometry.rotateX(Math.PI);
    this.backing = new InstancedMesh(this.geometry, this.backingMaterial, maxMarkers);
    this.face = new InstancedMesh(this.geometry, this.faceMaterial, maxMarkers);
    this.backing.name = 'lure-marker-backing';
    this.face.name = 'lure-marker';
    for (const mesh of [this.backing, this.face]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 1001;
      mesh.count = 0;
      this.add(mesh);
    }
    this.face.renderOrder = 1002;
  }
  get count(): number {
    return this.visibleCount;
  }
  update(camera?: Camera, street = false): boolean {
    if (this.faceMaterial.depthTest !== street) {
      for (const material of [this.backingMaterial, this.faceMaterial]) {
        material.depthTest = street;
        material.needsUpdate = true;
      }
    }
    const tick = this.world.tick;
    let n = 0;
    for (const e of this.world.entities.iterate()) {
      if (n >= maxMarkers) break;
      const lure = e.noiseTarget;
      if (
        !e.infected ||
        e.health.current <= 0 ||
        e.hidden ||
        e.infected.hidden ||
        e.corpse ||
        !lure ||
        tick >= lure.until ||
        !this.world.entities.get(lure.id)?.companion
      )
        continue;
      const brain = e.infected.human;
      if (brain && brain.mode !== 'lured') continue;
      const x = e.transform.x,
        y = e.transform.y + 1.35 + Math.sin((tick + e.id * 7) * 0.11) * 0.035,
        z = e.transform.z,
        scale = camera
          ? Math.max(0.55, Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z) * 0.036)
          : 0.7;
      this.scratch.makeScale(scale * 1.32, scale * 1.32, scale * 1.32).setPosition(x, y, z);
      this.backing.setMatrixAt(n, this.scratch);
      this.scratch.makeScale(scale * 0.82, scale * 0.82, scale * 0.82).setPosition(x, y, z);
      this.face.setMatrixAt(n, this.scratch);
      n++;
    }
    this.visibleCount = n;
    for (const mesh of [this.backing, this.face]) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }
    return n > 0;
  }
  dispose(): void {
    this.geometry.dispose();
    this.backingMaterial.dispose();
    this.faceMaterial.dispose();
    this.backing.dispose();
    this.face.dispose();
  }
}
