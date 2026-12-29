import { positionGeometry, uniform, vec4 } from 'three/tsl';
import { assetView } from '../../../../src/assets/viewTraits';
import { PaletteMaterial } from '../../../../src/render/PaletteMaterial';
import { BoxGeometry, Group, Mesh, MeshLambertNodeMaterial, TorusGeometry, type Material, type Object3D } from 'three/webgpu';
import { rides, type Cab } from './rides';

/** The parked shells have painted windows and no interior. Only while a
 * film driver occupies one, put the controls behind translucent panes.
 * All geometry belongs to this courier and is reused across shell swaps. */
export class CabTrim {
  private seat?: Object3D;
  private readonly cut: Material[] = [];
  private readonly panels = new Map<Mesh, Material>();
  private readonly glass = new MeshLambertNodeMaterial({ color: '#548894', transparent: true, opacity: 0.18, depthWrite: false });
  private readonly trim = new MeshLambertNodeMaterial({ color: '#28303a' });
  private readonly box = new BoxGeometry();
  private readonly ring = new TorusGeometry(1, 0.14, 8, 24).rotateY(Math.PI / 2);
  private readonly wheel = new Mesh(this.ring, this.trim);
  private readonly bench = new Group();
  private readonly hinge = new Group();
  private readonly side = uniform(1);
  private halfWidth = 0;
  private readonly step = new Mesh(this.box, this.trim);

  constructor() {
    this.wheel.name = 'filmWheel';
    const base = new Mesh(this.box, this.trim), back = new Mesh(this.box, this.trim), column = new Mesh(this.box, this.trim);
    base.scale.set(0.44, 0.1, 0.48);
    base.position.set(0.1, -0.13, 0);
    back.scale.set(0.09, 0.5, 0.48);
    back.position.set(-0.15, 0.08, 0);
    this.bench.add(base, back);
    this.wheel.add(column);
    this.step.scale.set(0.72, rides.gun.step, 0.68);
    this.step.position.set(-rides.gun.back, rides.gun.step / 2 - 0.95, 0);
  }

  update(cab?: Cab, pivot?: Object3D) {
    if (pivot && this.step.parent !== pivot) pivot.add(this.step);
    if (!pivot) this.step.removeFromParent();
    if (this.seat !== cab?.seat) this.fit(cab);
    if (!this.hinge.parent) return;
    const door = cab?.door ?? 0;
    this.hinge.visible = !!door;
    this.side.value = Math.sign(door);
    this.hinge.position.z = this.halfWidth * this.side.value;
    this.hinge.rotation.y = door * 1.15;
    for (const panel of this.hinge.children) panel.position.z = -this.hinge.position.z;
  }

  private fit(cab?: Cab) {
    this.hinge.removeFromParent().clear();
    this.seat = cab?.seat;
    for (const [mesh, material] of this.panels) mesh.material = material;
    this.panels.clear();
    for (const copy of this.cut.splice(0)) copy.dispose();
    this.bench.removeFromParent();
    this.wheel.removeFromParent();
    if (!cab?.driver || !cab.model || cab.kind === 'coach' || cab.kind === 'vehicle.military-apc') return;
    const profile = assetView(cab.model.userData.assetId)?.carProfileM;
    const def = rides[cab.kind], door = 'door' in def ? def.door : undefined;
    if (door && profile) {
      this.halfWidth = profile[3];
      this.hinge.position.set(door[1], 0, 0);
      cab.model.add(this.hinge);
    }
    const inverse = cab.model.matrixWorld.clone().invert();
    cab.model.getObjectByName('body')?.traverse(node => {
      if (!(node instanceof Mesh) || !(node.material instanceof PaletteMaterial)) return;
      const original = node.material;
      if (!profile || !door) {
        if (original.token === 'backpackTeal') {
          this.panels.set(node, original);
          node.material = this.glass;
        }
        return;
      }
      // These shells have only a painted door. Split the panel from the
      // same triangles so the two sides match exactly when it closes.
      const basis = inverse.clone().multiply(node.matrixWorld);
      const local = uniform(basis).mul(vec4(positionGeometry, 1));
      const cap = local.y.sub(profile[4]).abs().lessThan(0.018)
        .and(local.x.sub(cab.seat.position.x).abs().lessThan(0.74))
        .and(local.z.abs().lessThan(profile[3] - 0.1));
      const moving = local.z.mul(this.side).greaterThan(profile[3] - 0.23)
        .and(local.x.greaterThan(door[0])).and(local.x.lessThan(door[1]))
        .and(local.y.greaterThan(door[2])).and(local.y.lessThan(profile[5] - 0.06));
      const make = () => original.token === 'backpackTeal' ? this.glass.clone() : original.frozenCopy();
      const fixed = make(), leaf = make();
      fixed.maskNode = moving.or(cap).not();
      leaf.maskNode = moving.and(cap.not());
      this.panels.set(node, original);
      this.cut.push(fixed, leaf);
      node.material = fixed;
      const panel = new Mesh(node.geometry, leaf);
      panel.applyMatrix4(basis);
      panel.position.x -= door[1];
      this.hinge.add(panel);
    });
    const { wheel: [x, y, radius], slide, fit } = rides[cab.kind];
    this.bench.position.x = slide;
    this.bench.scale.setScalar(fit);
    cab.seat.add(this.bench);
    if (!cab.wheel) {
      this.wheel.position.set(x, y, 0);
      this.wheel.scale.setScalar(radius);
      this.wheel.children[0].scale.set(0.24 / radius, 0.05 / radius, 0.055 / radius);
      this.wheel.children[0].position.x = 0.1 / radius;
      cab.seat.add(this.wheel);
    }
  }

  dispose() {
    this.update();
    for (const part of [this.box, this.ring, this.glass, this.trim]) part.dispose();
  }
}
