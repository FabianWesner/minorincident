import { AdditiveBlending, Box3, Group, Mesh, MeshBasicNodeMaterial, Quaternion, SphereGeometry, Vector3, type Object3D } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { SurvivorState } from '../../data/survivor';

// The toss clip contacts one tick after the zero-windup action starts.
const releaseDelay = 1;
const blendTicks = 6;
const flightCopies = 4;

export function emptyThrowHand(attack: SurvivorState['attack'], id: string, tick: number) {
  return attack?.actionId === id && tick >= attack.activeAt + releaseDelay && tick < attack.endsAt;
}

/** Carry the held appearance into flight. Sim coordinates remain authoritative
 * after the short transition from the palm, including on very short throws. */
class ThrownProps {
  private readonly models = new Map<string, Group[]>();
  private readonly active: Group[] = [];
  private readonly release = new Vector3();
  private readonly rotation = new Quaternion();
  private last = -Infinity;
  private start = -Infinity;

  register(parent: Object3D, id: string, model: Object3D, scale: number) {
    const floor = -new Box3().setFromObject(model).min.y * scale;
    const pool = Array.from({ length: flightCopies }, () => {
      const holder = new Group();
      holder.add(model.clone(true));
      holder.scale.setScalar(scale);
      holder.userData.floor = floor;
      holder.visible = false;
      parent.add(holder);
      return holder;
    });
    this.models.set(id, pool);
  }

  begin(tick: number) {
    for (let i = 0; i < this.active.length; i++) this.active[i].visible = false;
    this.active.length = 0;
    if (tick < this.last) this.start = -Infinity;
    this.last = tick;
  }

  draw(asset: string, activeAt: number, duration: number, position: Vector3, socket?: Object3D) {
    const age = this.last - activeAt - releaseDelay;
    if (age < 0) return true;
    const pool = this.models.get(asset);
    if (!pool) return false;
    let i = 0;
    while (i < pool.length && pool[i].visible) i++;
    const holder = pool[i];
    if (!holder) return false;
    this.active.push(holder);
    holder.visible = true;
    holder.position.copy(position);
    holder.position.y = Math.max(holder.position.y, holder.userData.floor);
    holder.quaternion.identity();
    const span = Math.min(blendTicks, duration - releaseDelay);
    if (age < span && socket) {
      if (this.start !== activeAt) {
        this.start = activeAt;
        socket.getWorldPosition(this.release);
        socket.getWorldQuaternion(this.rotation);
      }
      const t = age / span;
      const remaining = 1 - t * t * (3 - 2 * t);
      holder.position.lerp(this.release, remaining);
      holder.quaternion.slerp(this.rotation, remaining);
    }
    return true;
  }
}

type Projectiles = NonNullable<SimWorld['systems']['combat']>['projectiles'];

export class ActionProjectiles {
  private readonly projectileGeometry = new SphereGeometry(0.1, 8, 6);
  private readonly projectileMaterial = new MeshBasicNodeMaterial({ color: '#fff1b0', toneMapped: false, fog: false });
  private readonly exhaustMaterial = new MeshBasicNodeMaterial({
    color: '#ff6b27',
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  readonly thrown = new ThrownProps();
  private readonly projectiles: Mesh[] = [];
  private readonly projectileExhausts: Mesh[] = [];
  private readonly projectileAxis = new Vector3(0, 0, 1);
  private readonly projectileDirection = new Vector3();
  private readonly projectileRotation = new Quaternion();

  constructor(parent: Object3D) {
    for (let i = 0; i < 32; i++) {
      const mesh = new Mesh(this.projectileGeometry, this.projectileMaterial),
        exhaust = new Mesh(this.projectileGeometry, this.exhaustMaterial);
      mesh.visible = exhaust.visible = false;
      this.projectiles.push(mesh);
      this.projectileExhausts.push(exhaust);
      parent.add(mesh, exhaust);
    }
  }

  update(projectiles: Projectiles | undefined, tick: number, socket?: Object3D) {
    this.thrown.begin(tick);
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = projectiles?.[i],
        mesh = this.projectiles[i],
        exhaust = this.projectileExhausts[i];
      // Gun rounds already have a fast pooled VFX streak. Keep these body meshes
      // for rockets/throwables, rather than also drawing the MG as slow orange balls.
      mesh.visible = !!p && (p.attack.def.category !== 'ranged' || !!p.attack.def.splash);
      exhaust.visible = !!p?.destination && !!p.attack.def.rocket;
      if (p) {
        mesh.position.set(p.x, p.y, p.z);
        if (p.attack.sourceId === 1 && p.attack.def.category === 'throwable') {
          mesh.visible = !this.thrown.draw(p.attack.def.viewAssetId, p.attack.activeAt, p.flightTicks, mesh.position, socket);
        }
        if (exhaust.visible && p.destination) {
          this.projectileDirection.set(p.destination.x - p.x, p.destination.y - p.y, p.destination.z - p.z).normalize();
          this.projectileRotation.setFromUnitVectors(this.projectileAxis, this.projectileDirection);
          mesh.quaternion.copy(this.projectileRotation);
          mesh.scale.set(0.8, 0.8, 3.2);
          exhaust.position.copy(mesh.position).addScaledVector(this.projectileDirection, -0.25);
          exhaust.quaternion.copy(this.projectileRotation);
          exhaust.scale.set(0.52, 0.52, 3.8);
        } else mesh.scale.setScalar(1);
      }
    }
  }

  dispose() {
    this.projectileGeometry.dispose();
    this.projectileMaterial.dispose();
    this.exhaustMaterial.dispose();
  }
}
