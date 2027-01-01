/** Weapon pickup markers and streamed models, scoped to the current entity restore epoch. */
import { DoubleSide, Group, Mesh, MeshBasicNodeMaterial, RingGeometry, type Object3D } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import { EntityCache } from '../EntityCache';
import { restingPickup } from './restingPickup';

export class ActionPickups {
  private readonly pickups = new EntityCache<Object3D>(
    () => this.world.entities.restoreEpoch,
    model => model.removeFromParent(),
  );
  private readonly pickupRingGeometry = new RingGeometry(0.58, 0.63, 48).rotateX(-Math.PI / 2);
  private readonly pickupRingMaterial = new MeshBasicNodeMaterial({
    color: '#ffd166',
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    side: DoubleSide,
  });
  private prewarmedPickupMarker?: Mesh;
  constructor(
    private readonly world: SimWorld,
    private readonly parent: Group,
    private readonly model: (id: string) => Object3D | null,
    private readonly ground: (x: number, z: number) => number | null,
  ) {}
  collectActions(needed: Set<string>, opening?: string): void {
    // The crash pickup is created on the first mission tick, after init scans
    // resident entities. Load its model before the loading draw.
    if (opening) needed.add(opening);
    for (const entity of this.world.entities.iterate())
      if (entity.pickup && 'actionId' in entity.pickup) needed.add(entity.pickup.actionId);
  }
  modelAt(id: number): Object3D | undefined {
    return this.pickups.get(id)?.getObjectByName('pickup-rest');
  }
  prewarm(group: Group): void {
    this.prewarmedPickupMarker = new Mesh(this.pickupRingGeometry, this.pickupRingMaterial);
    this.prewarmedPickupMarker.renderOrder = 94;
    group.add(this.prewarmedPickupMarker);
  }
  update(): void {
    for (const entity of this.world.entities.iterate())
      if (entity.pickup && 'actionId' in entity.pickup) {
        const { x, z } = entity.transform;
        const support = this.ground(x, z) ?? this.world.systems.districts?.pavingHeight(x, z) ?? 0;
        const owner = `${entity.pickup.actionId}|${entity.pickup.survivorOnly ? 1 : 0}|${entity.pickup.reachM ?? ''}`;
        let pickup = this.pickups.get(entity.id, owner);
        if (!pickup) {
          const group = new Group();
          // The street
          // firearms that only survivors take lie on the street without the yellow ring.
          if (!entity.pickup.survivorOnly) {
            const marker = this.prewarmedPickupMarker ?? new Mesh(this.pickupRingGeometry, this.pickupRingMaterial);
            this.prewarmedPickupMarker = undefined;
            marker.renderOrder = 94;
            marker.position.y = 0.018;
            if (entity.pickup.reachM) marker.scale.setScalar(2.4);
            if (entity.pickup.surfaceY !== undefined && entity.pickup.surfaceY > support + 0.05) marker.scale.setScalar(0.5);
            group.add(marker);
          }
          pickup = group;
          this.pickups.set(entity.id, pickup, owner);
          this.parent.add(pickup);
        }
        // The marker is usable while the weapon GLB streams; loading art must not hide the pickup.
        if (!pickup.getObjectByName('pickup-rest')) {
          const source = this.model(entity.pickup.actionId);
          if (source) pickup.add(restingPickup(source));
        }
        // In the corgi's mouth (PO 12-17 fetch hand-over): drawn at the carried height, not on the ground.
        pickup.position.set(x, entity.pickup.carriedBy !== undefined ? entity.transform.y - 0.15 : (entity.pickup.surfaceY ?? support), z);
        pickup.rotation.y = entity.transform.yaw;
      }
    for (const [id, model] of this.pickups) {
      const pickup = this.world.entities.get(id)?.pickup;
      if (!pickup || !('actionId' in pickup)) {
        model.removeFromParent();
        this.pickups.delete(id);
      }
    }
  }
  /** Read-only QA view: drawn pickup groups and their mesh visibility (acceptance ledger markers). */
  diagnostics(): { id: number; visible: boolean; children: { isMesh: boolean; visible: boolean }[] }[] {
    return [...this.pickups].map(([id, group]) => ({
      id,
      visible: group.visible,
      children: group.children.map(child => ({ isMesh: (child as { isMesh?: boolean }).isMesh === true, visible: child.visible })),
    }));
  }
  dispose(): void {
    this.pickupRingGeometry.dispose();
    this.pickupRingMaterial.dispose();
    this.pickups.clear();
  }
}
