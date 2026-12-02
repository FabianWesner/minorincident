/**
 * The finale arena set pieces once the arena is equipped: electric gate posts and wire 28 m south of the console
 * (sparks and armed lamps while the switch is on, dark once spent), the beacon over the switch until it is thrown and
 * the blast rings around the fuel tanks. Render only: they follow the mission state; the switch pedestal itself is an
 * interaction object (InteractionView).
 */
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, RingGeometry, SphereGeometry } from 'three/webgpu';
import type { Materials } from '../../../render/Materials';
import type { SimWorld } from '../../../sim/root/SimWorld';

export class L10Arena extends Group {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly led = new SphereGeometry(0.06, 8, 6);
  private readonly brush = new CylinderGeometry(0.18, 0.18, 2.2, 8);
  private readonly ringGeometries: RingGeometry[] = [];
  private readonly stripeMaterial = new MeshBasicNodeMaterial({ color: '#ffc533', toneMapped: false });
  private readonly wireOff = new MeshBasicNodeMaterial({ color: '#39414f' });
  private readonly wireOn = new MeshBasicNodeMaterial({ color: '#a6fbff', toneMapped: false });
  private readonly lampRed = new MeshBasicNodeMaterial({ color: '#ff3322', toneMapped: false });
  private readonly lampArmed = new MeshBasicNodeMaterial({ color: '#7dfff0', toneMapped: false });
  private readonly lampDark = new MeshBasicNodeMaterial({ color: '#2a2f3a' });
  private readonly hazardRing = new MeshBasicNodeMaterial({
    color: '#ff3a2a',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly beaconMaterial = new MeshBasicNodeMaterial({
    color: '#58ffe0',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    toneMapped: false,
  });
  private arena: { root: Group; wires: Mesh[]; sparks: Mesh[]; lamps: Mesh[]; rings: { id: number; mesh: Mesh }[]; beacon: Mesh } | null =
    null;
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
  ) {
    super();
    this.name = 'l10-arena-view';
  }
  private build(console: { x: number; z: number }): void {
    const root = new Group();
    root.name = 'l10-arena';
    this.add(root);
    const gate = { x: console.x, z: console.z + 28 },
      wires: Mesh[] = [],
      sparks: Mesh[] = [],
      lamps: Mesh[] = [];
    for (const side of [-1, 1]) {
      const post = new Mesh(this.box, this.materials.get('uiDark'));
      post.scale.set(0.7, 3.6, 0.7);
      post.position.set(gate.x + side * 4, 1.8, gate.z);
      post.castShadow = true;
      root.add(post);
      for (const y of [0.5, 1.0]) {
        const stripe = new Mesh(this.box, this.stripeMaterial);
        stripe.scale.set(0.74, 0.22, 0.74);
        stripe.position.set(gate.x + side * 4, y + 0.35, gate.z);
        root.add(stripe);
      }
      const lamp = new Mesh(this.led, this.lampRed);
      lamp.scale.setScalar(3);
      lamp.position.set(gate.x + side * 4, 3.85, gate.z);
      root.add(lamp);
      lamps.push(lamp);
    }
    for (const y of [0.9, 1.8, 2.7]) {
      const wire = new Mesh(this.box, this.wireOff);
      wire.scale.set(8, 0.06, 0.06);
      wire.position.set(gate.x, y, gate.z);
      root.add(wire);
      wires.push(wire);
    }
    for (let i = 0; i < 8; i++) {
      const spark = new Mesh(this.box, this.wireOn);
      spark.scale.set(0.18, 0.18, 0.18);
      spark.visible = false;
      root.add(spark);
      sparks.push(spark);
    }
    const beacon = new Mesh(this.brush, this.beaconMaterial);
    beacon.scale.set(0.5, 3, 0.5);
    beacon.renderOrder = 80;
    root.add(beacon);
    const rings: { id: number; mesh: Mesh }[] = [];
    for (const key of ['arena-fuel-0', 'arena-fuel-1']) {
      const id = this.world.systems.missions!.state.actors[key];
      if (id == null) continue;
      const geometry = new RingGeometry(4.7, 5, 48);
      this.ringGeometries.push(geometry);
      const mesh = new Mesh(geometry, this.hazardRing);
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 70;
      root.add(mesh);
      rings.push({ id, mesh });
    }
    this.arena = { root, wires, sparks, lamps, rings, beacon };
  }
  update(): void {
    const mission = this.world.systems.missions,
      c = mission?.def.anchors['cure-console'];
    if (!mission || !c || !mission.state.states['arena-equipped']) {
      if (this.arena) this.arena.root.visible = false;
      return;
    }
    if (!this.arena) this.build(c);
    const a = this.arena!,
      st = mission.state,
      tick = this.world.tick,
      switchId = st.actors['arena-gate-switch'];
    a.root.visible = true;
    const on = !!this.world.entities.get(switchId)?.interactable?.completed,
      spent = !!st.states['gate-spent'],
      live = on && !spent,
      gate = { x: c.x, z: c.z + 28 };
    const flick = live && tick % 5 < 3;
    for (const wire of a.wires) wire.material = flick ? this.wireOn : this.wireOff;
    for (const lamp of a.lamps)
      lamp.material = live ? (tick % 30 < 18 ? this.lampArmed : this.lampDark) : spent ? this.lampDark : this.lampRed;
    a.sparks.forEach((spark, i) => {
      spark.visible = live && (tick + i * 3) % 7 < 3;
      if (spark.visible)
        spark.position.set(
          gate.x + Math.sin(tick * 0.9 + i * 2.1) * 4,
          0.5 + ((tick * 7 + i * 13) % 27) / 10,
          gate.z + Math.cos(tick * 0.7 + i) * 0.3,
        );
    });
    const swEntity = this.world.entities.get(switchId);
    a.beacon.visible = !on && !!swEntity;
    if (swEntity) a.beacon.position.set(swEntity.transform.x, 3, swEntity.transform.z);
    for (const ring of a.rings) {
      const t = this.world.entities.get(ring.id);
      ring.mesh.visible = !!t?.hazard && !t.hazard.exploded;
      if (t)
        ring.mesh.position.set(
          t.transform.x,
          (this.world.systems.districts?.pavingHeight(t.transform.x, t.transform.z) ?? 0) + 0.07,
          t.transform.z,
        );
    }
    this.hazardRing.opacity = 0.35 + 0.25 * Math.sin(tick / 12);
  }
  dispose(): void {
    for (const geometry of [this.box, this.led, this.brush, ...this.ringGeometries]) geometry.dispose();
    for (const m of [
      this.stripeMaterial,
      this.wireOff,
      this.wireOn,
      this.lampRed,
      this.lampArmed,
      this.lampDark,
      this.hazardRing,
      this.beaconMaterial,
    ])
      m.dispose();
  }
}
