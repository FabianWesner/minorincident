import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Euler, Vector3 } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { Rng } from '../../../core/Rng';
import { roadSights, sightTick } from './roadSights';

const count = 11, flightS = 7;
const black = '#201d2c', sheen = '#3d3c5c', grain = '#ffd987';

function body() {
  const s = new Sculpt(7);
  s.egg(black, [0, 0, 0], [0.3, 0.13, 0.13]);
  s.egg(sheen, [0.27, 0.12, 0], [0.12, 0.1, 0.09]);
  s.rod('#6d6a72', [0.36, 0.11, 0], [0.52, 0.07, 0], 0.035, 0.008, 5);
  s.box(black, [-0.38, 0.03, 0], [0.3, 0.03, 0.16]);
  return s;
}
/** One wing, hinged at the origin and spread along +z. */
function wing() {
  const s = new Sculpt(6);
  s.box(sheen, [0.02, 0, 0.2], [0.24, 0.025, 0.4]);
  s.box(black, [-0.04, 0, 0.5], [0.17, 0.02, 0.26]);
  return s;
}

/** A sack that fell off a cart: flat enough to walk over, so it needs no collision. */
function spill() {
  const s = new Sculpt(10);
  s.egg('#c9a878', [-0.55, 0.09, 0], [0.36, 0.12, 0.23]);
  s.profile(grain, [0.3, 0, 0.05], [[0, 0.75, 0.5], [0.05, 0.5, 0.34], [0.1, 0, 0]], 12);
  s.profile(grain, [1.05, 0, -0.2], [[0, 0.4, 0.26], [0.035, 0, 0]], 9);
  return s;
}

/** Crows feed on spilled grain in the crash road. They fly up as the courier comes near and pull the eye to the fields. */
export class RoadsideCrows implements LevelView {
  readonly object = new Group();
  private readonly flock = new Group();
  private readonly parts: InstancedMesh[];
  private readonly sack: Mesh;
  private readonly birds;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly flap = new Quaternion();
  private readonly angles = new Euler();
  private readonly size = new Vector3(0.9, 0.9, 0.9);
  private readonly mirrored = new Vector3(0.9, 0.9, -0.9);
  private readonly pose = new Matrix4();
  constructor(private readonly host: LevelViewHost) {
    const material = host.materials!.fromVertexColors('cure:crows');
    this.parts = [body(), wing(), wing()].map(shape => {
      const mesh = new InstancedMesh(shape.geometry(), material, count);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.flock.add(mesh);
      return mesh;
    });
    this.sack = new Mesh(spill().geometry(), material);
    this.sack.receiveShadow = true;
    this.sack.position.set(roadSights.crows.x, 0.02, roadSights.crows.z);
    this.sack.rotation.y = 0.5;
    this.object.add(this.flock, this.sack);
    const rng = new Rng(1231, 'roadside-crows');
    this.birds = Array.from({ length: count }, (_, i) => {
      const a = i * 2.4 + rng.next(), r = 0.75 + rng.next() * 1.5;
      return {
        x: roadSights.crows.x + Math.cos(a) * r, z: roadSights.crows.z + Math.sin(a) * r, y: 0.24,
        yaw: rng.next() * 6.28, late: rng.next() * 0.5, climb: 1.5 + rng.next() * 0.9, course: -1.5 + (rng.next() - 0.5) * 1.3, beat: rng.next() * 6.28,
      };
    });
  }
  update(): void {
    const { world } = this.host, from = sightTick(world, 'crows'), since = from === undefined ? -1 : (world.tick - from) / 60;
    this.flock.visible = since <= flightS;
    if (!this.flock.visible) return;
    for (const [i, bird] of this.birds.entries()) {
      const t = Math.max(0, since - bird.late), flying = t > 0;
      const way = flying ? 5.2 * t + 0.5 * t * t : 0, c = Math.cos(bird.course), s = Math.sin(bird.course);
      const peck = flying ? 0 : Math.max(0, Math.sin(world.tick / 11 + bird.beat * 3)) * 0.5;
      this.at.set(bird.x + c * way, bird.y + bird.climb * t * Math.min(1, 0.45 + t * 0.4), bird.z + s * way);
      const settle = Math.min(1, t * 3);
      this.angles.set(0, flying ? -bird.course * settle + bird.yaw * (1 - settle) : bird.yaw, flying ? 0.28 : -peck, 'YZX');
      this.turn.setFromEuler(this.angles);
      this.parts[0].setMatrixAt(i, this.pose.compose(this.at, this.turn, this.size));
      // Folded along the back on the ground; deep strokes on the way up.
      const stroke = flying ? Math.sin(t * 21 + bird.beat) * 0.85 + 0.2 : -1.25;
      for (const side of [1, 2]) {
        this.angles.set(side === 1 ? -stroke : stroke, 0, 0);
        this.flap.setFromEuler(this.angles).premultiply(this.turn);
        this.parts[side].setMatrixAt(i, this.pose.compose(this.at, this.flap, side === 1 ? this.size : this.mirrored));
      }
    }
    for (const part of this.parts) part.instanceMatrix.needsUpdate = true;
  }
  dispose(): void {
    for (const part of this.parts) {
      part.geometry.dispose();
      part.dispose();
    }
    this.sack.geometry.dispose();
  }
}
