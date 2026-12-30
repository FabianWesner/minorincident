import type { Transform } from '../../../sim/world/types';
import { marketFronts } from './shopDisplays';
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, Vector3 } from 'three/webgpu';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { pryHeight, pryReach } from '../../../render/characters/motion/prying';

/** Front doors (east face) and loading door (south face) of Grove Market: outer face of the L2Props storefront wall. */
const halfPane = 0.1;
const DOORS = marketFronts.map(({ east, x, z }) =>
  east ? { axis: 'z' as const, face: x + halfPane, centre: z } : { axis: 'x' as const, face: z + halfPane, centre: x },
);
const CHAIN_Y = 1.05;
const SPARKS = 9;
const hash = (n: number): number => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

/**
 * E20 rescue set piece code art, driven by the L2 sim state: the chains across Grove
 * Market's glass doors (walls and doors are L2Props'), jerking and spitting sparks while the crew heaves on their halligan
 * bars and dropping to the ground as the doors open. */
export class L2RescueProps extends Group {
  readonly crewPoses = new Map<number, Transform>();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly frameMat = new MeshBasicNodeMaterial({ color: '#2c3036' });
  private readonly chainMat = new MeshBasicNodeMaterial({ color: '#8d9399' });
  private readonly lockMat = new MeshBasicNodeMaterial({ color: '#c9a338' });
  private readonly sparkMat = new MeshBasicNodeMaterial({ color: '#ffd77a' });
  private readonly barMat = new MeshBasicNodeMaterial({ color: '#4a4f57' });
  private readonly frames: InstancedMesh;
  private readonly chains: InstancedMesh;
  private readonly locks: InstancedMesh;
  private readonly sparks: InstancedMesh;
  private readonly bars: InstancedMesh;
  private readonly m4 = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly sv = new Vector3();
  private readonly dir = new Vector3();
  private readonly xAxis = new Vector3(1, 0, 0);
  constructor(private readonly world: SimWorld) {
    super();
    this.name = 'l2-rescue-props';
    const mesh = (material: MeshBasicNodeMaterial, count: number) => {
      const m = new InstancedMesh(this.box, material, count);
      m.count = 0;
      m.frustumCulled = false;
      this.add(m);
      return m;
    };
    this.frames = mesh(this.frameMat, 4);
    this.chains = mesh(this.chainMat, 48);
    this.locks = mesh(this.lockMat, 2);
    this.sparks = mesh(this.sparkMat, SPARKS * 2 * 2);
    this.bars = mesh(this.barMat, 6);
    this.update();
  }
  /** Axis-aligned box on a door face: `u` along the face, `y` up, `n` outward offset from the face. */
  private faceBox(
    target: InstancedMesh,
    i: number,
    door: (typeof DOORS)[number],
    u: number,
    y: number,
    n: number,
    su: number,
    sy: number,
    sn: number,
  ): void {
    if (door.axis === 'z') {
      this.v.set(door.face + n, y, u);
      this.sv.set(sn, sy, su);
    } else {
      this.v.set(u, y, door.face + n);
      this.sv.set(su, sy, sn);
    }
    this.m4.compose(this.v, this.q.identity(), this.sv);
    target.setMatrixAt(i, this.m4);
  }
  /** A thin box from a to b (chain link, halligan bar). */
  private segment(target: InstancedMesh, i: number, a: Vector3, b: Vector3, thickness: number): void {
    this.dir.subVectors(b, a);
    const length = this.dir.length() || 1e-3;
    this.q.setFromUnitVectors(this.xAxis, this.dir.multiplyScalar(1 / length));
    this.m4.compose(this.v.addVectors(a, b).multiplyScalar(0.5), this.q, this.sv.set(length, thickness, thickness));
    target.setMatrixAt(i, this.m4);
  }
  update(): void {
    const s = this.world.systems.missions?.state.l2,
      tick = this.world.tick;
    if (s?.phase !== 'doors') this.crewPoses.clear();
    this.visible = !!s;
    if (!s) return;
    const open = s.doorsOpenAt > 0 ? Math.min(1, (tick - s.doorsOpenAt) / 30) : 0;
    const forcing = s.phase === 'doors' && s.atDoorsAt > 0,
      t = (tick - s.atDoorsAt) / 60;
    let f = 0,
      c = 0,
      sp = 0;
    for (const [d, door] of DOORS.entries()) {
      // Push-bar handles the chain runs through.
      if (!open)
        for (const side of [-1, 1]) this.faceBox(this.frames, f++, door, door.centre + side * 0.22, CHAIN_Y, 0.16, 0.05, 0.5, 0.05);
      // The chain: an X of links through both handles and a padlock; it jerks on each heave and lies on the ground once cut.
      const heave = forcing ? Math.max(0, Math.sin((t * Math.PI * 2) / 0.9 + d)) : 0,
        jerk = forcing ? Math.sin(tick * 1.7 + d * 3) * 0.03 * heave : 0;
      const at = (u: number, y: number, n: number) =>
        door.axis === 'z' ? new Vector3(door.face + n, y, u) : new Vector3(u, y, door.face + n);
      if (!open) {
        for (const [y0, y1] of [
          [CHAIN_Y + 0.22, CHAIN_Y - 0.2],
          [CHAIN_Y - 0.2, CHAIN_Y + 0.22],
        ]) {
          for (let k = 0; k < 8; k++) {
            const u0 = door.centre - 0.2 + k * 0.05,
              u1 = u0 + 0.05,
              sag = Math.sin((k / 7) * Math.PI) * 0.03;
            this.segment(
              this.chains,
              c++,
              at(u0 + jerk, y0 + ((y1 - y0) * k) / 8 - sag, 0.22 + heave * 0.05),
              at(u1 + jerk, y0 + ((y1 - y0) * (k + 1)) / 8 - sag, 0.22 + heave * 0.05),
              0.035,
            );
          }
        }
        this.v.copy(at(door.centre + jerk, CHAIN_Y - 0.14, 0.25 + heave * 0.05));
        this.m4.compose(this.v, this.q.identity(), this.sv.set(0.12, 0.15, 0.12));
        this.locks.setMatrixAt(d, this.m4);
      } else {
        for (let k = 0; k < 8; k++)
          this.segment(
            this.chains,
            c++,
            at(door.centre - 0.4 + k * 0.1, 0.03, 0.5 + (k % 2) * 0.08),
            at(door.centre - 0.32 + k * 0.1, 0.03, 0.55 - (k % 2) * 0.06),
            0.035,
          );
        this.v.copy(at(door.centre + 0.3, 0.06, 0.6));
        this.m4.compose(this.v, this.q.identity(), this.sv.set(0.12, 0.1, 0.14));
        this.locks.setMatrixAt(d, this.m4);
      }
      // Sparks at the chain on each heave: short ballistic bursts.
      if (forcing)
        for (let k = 0; k < SPARKS; k++)
          for (let burst = 0; burst < 2; burst++) {
            const period = 28,
              phase = tick + d * 11 + burst * 14,
              born = phase - (phase % period),
              age = (phase % period) / 60;
            if (age > 0.32) continue;
            const h = hash(born * 31 + k * 7 + d),
              out = 0.3 + h * 1.4,
              side = (hash(born + k * 13) - 0.5) * 2.2,
              upV = 0.6 + hash(k + born * 3) * 1.6;
            const p = at(door.centre + side * age, CHAIN_Y + upV * age - 4.9 * age * age, 0.25 + out * age);
            this.m4.compose(p, this.q.identity(), this.sv.setScalar(0.045 * (1 - age * 2)));
            this.sparks.setMatrixAt(sp++, this.m4);
          }
    }
    const b = forcing ? this.halliganBars(s, tick) : 0;
    this.frames.count = f;
    this.chains.count = c;
    this.locks.count = 2;
    this.sparks.count = sp;
    this.bars.count = b;
    for (const m of [this.frames, this.chains, this.locks, this.sparks, this.bars]) m.instanceMatrix.needsUpdate = true;
  }
  /** Halligan bars: from each heaving firefighter's hands to the chain at their door; returns the bar count. */
  private halliganBars(s: NonNullable<NonNullable<SimWorld['systems']['missions']>['state']['l2']>, tick: number): number {
    let b = 0;
    for (const id of s.crewIds) {
      const e = this.world.entities.get(id);
      const story = e?.civilian?.story;
      if (!e || e.hidden || (story?.clip !== 'ff-pry' && story?.clip !== 'npc-stand-back')) {
        this.crewPoses.delete(id);
        continue;
      }
      // The approach can end with the actor facing along the pavement.
      // Keep the actual foot position and face the same chain as the bar.
      const { x, y, z } = e.transform;
      const door = x > marketFronts[0].x ? DOORS[0] : DOORS[1];
      const chain =
        door.axis === 'z'
          ? new Vector3(door.face + 0.2, CHAIN_Y, door.centre + (z - door.centre) * 0.25)
          : new Vector3(door.centre + (x - door.centre) * 0.25, CHAIN_Y, door.face + 0.2);
      const yaw = Math.atan2(z - chain.z, chain.x - x);
      const pose = this.crewPoses.get(id) ?? { x, y, z, yaw };
      pose.x = x;
      pose.y = y;
      pose.z = z;
      pose.yaw = yaw;
      this.crewPoses.set(id, pose);
      if (story.clip !== 'ff-pry') continue;
      const reach = pryReach(tick, story.start);
      const hands = new Vector3(x + Math.cos(yaw) * reach, pryHeight, z - Math.sin(yaw) * reach);
      this.segment(this.bars, b++, hands, chain, 0.05);
    }
    return b;
  }
  dispose(): void {
    this.crewPoses.clear();
    this.box.dispose();
    for (const m of [this.frameMat, this.chainMat, this.lockMat, this.sparkMat, this.barMat]) m.dispose();
  }
}
