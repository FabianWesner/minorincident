// What has been cut off stays where it lies for the whole level, and whoever walks, kicks or blows it up drives it on.
import { Matrix4, Vector3 } from 'three/webgpu';
import { PartMotion, type MovablePart } from '../../../../src/render/characters/combat/PartMotion';
import type { LoosePart } from '../../../../src/sim/combat/BodyDamage';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { Gore, Piece, Place } from '../../page/gore';

type Owner = { d: { gore: Gore } };
/** There is no cut at the wrist: a hand goes with half its forearm. */
const limbOf = (part: string) => part.replace('hand', 'foreArm');
const one = new Vector3(1, 1, 1);
/** Farther from her nothing touches a piece but a blast, and that is not seen. */
const reach = 30;

export class Severed {
  /** Where the pieces lay of those who are out of the picture, by the tick of the cut: a checkpoint may bring another cut. */
  private readonly left = new Map<number, Map<string, Place & { tick?: number }>>();
  private readonly moving = new WeakMap<Piece, MovablePart>();
  private readonly motion: PartMotion;
  private readonly stop: () => void;
  constructor(private readonly world: SimWorld) {
    this.motion = new PartMotion(world);
    this.stop = world.events.on('explosion', e => { if (e.type === 'explosion') this.motion.blast(e); }, 0);
  }
  dispose() { this.stop(); }
  private record(owner: number, limb: string): LoosePart | undefined {
    return this.world.systems.combat?.damage.body.parts.find(r => r.owner === owner && limbOf(r.part) === limb);
  }
  leave(owner: number, gore: Gore) {
    if (!gore.pieces.length) return;
    this.left.set(owner, new Map(gore.pieces.map(p => [p.limb, { x: p.x.clone(), q: p.q.clone(), lies: p.still > 0, tick: this.record(owner, p.limb)?.tick }])));
  }
  /** Where a limb lies that somebody lost before he came into the picture; nothing for the dead a level is dressed with. */
  find(owner: number, limb: string): Place | undefined {
    const r = this.record(owner, limb), was = this.left.get(owner)?.get(limb);
    if (was && (!r || r.tick === was.tick)) return was;
    if (!r) return;
    const speed = Math.hypot(r.vx, r.vz) || 1, far = speed * 0.35;
    const free = this.world.systems.combat?.query.clearDistance(r, { x: r.vx / speed, z: r.vz / speed }, far) ?? far, t = Math.max(0, Math.min(far, free - 0.1)) / speed;
    return { x: new Vector3(r.x + r.vx * t, r.y, r.z + r.vz * t), lies: false };
  }
  /** Once a picture in which time went on. */
  step(all: Iterable<Owner>) {
    const { world, motion } = this, player = world.entities.get(1);
    if (!player) return;
    motion.begin(player);
    for (const { d: { gore } } of all) for (const p of gore.pieces) {
      if (Math.abs(p.x.x - player.transform.x) + Math.abs(p.x.z - player.transform.z) > reach) continue;
      let part = this.moving.get(p);
      if (!part) this.moving.set(p, (part = { source: { part: p.limb, tick: world.tick } as LoosePart, matrix: new Matrix4() }));
      part.matrix.compose(p.x, p.q, one);
      part.flight?.velocity.copy(p.v);
      if (motion.push(part)) gore.drive(p, part.flight!.velocity);
      if (p.still <= 0.5) motion.block(p.x, p.v, p.limb === 'head' ? 0.17 : 0.08, player);
    }
    motion.end();
  }
}
