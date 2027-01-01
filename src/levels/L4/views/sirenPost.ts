/**
 * The siren she rings at the Lakeshore post: a hand-cranked one on a steel post, red drum, two horns over it and a crank at her
 * height. While she holds the ring she steps up to it and turns the crank with both hands; it runs on as long as the wail lasts.
 */
import { Group, Mesh } from 'three/webgpu';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { header } from '../../../render/district/plazaTiles';
import { paint } from '../../../render/district/signCanvas';
import { Sculpt } from '../../../render/props/Sculpt';
import type { LevelViewHost } from '../../../render/levelView';
import { ticks } from '../../../core/maths';
import { l4, l4Anchors } from '../data';

const red = '#d2392c',
  darkRed = '#8f231c',
  steel = '#56646b',
  cream = '#ffefcf',
  mouth = '#2a3034',
  brass = '#f5ba4a';
/** The crank's shaft before the post, how far its handle goes round, and how far apart her hands are on it. */
const shaft = { y: 0.98, z: 0.3 },
  round = 0.13,
  apartM = 0.2;
/** She stands this far before the post and walks there from wherever in the ring she holds it, m/s; a short way takes `onS`.
 * `stepM`: from the far edge of the ring; somebody who runs off is not held back farther than that. */
const standsM = 0.68,
  walkMs = 3,
  stepM = 2.2,
  onS = 0.3;

function post(low: boolean): Sculpt {
  const s = new Sculpt(low ? 8 : 14);
  s.box(steel, [0, 0.05, 0], [0.5, 0.1, 0.5]);
  s.rod(steel, [0, 0.08, 0], [0, 2.5, 0], 0.07, 0.06);
  // The drum, seen from its side: dark slots between two brass rims.
  s.rod(red, [-0.24, 1.5, 0], [0.24, 1.5, 0], 0.27, 0.27, low ? 10 : 18);
  for (const x of [-0.25, 0.25]) s.rod(brass, [x - 0.02, 1.5, 0], [x + 0.02, 1.5, 0], 0.29, 0.29, low ? 10 : 18);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 2 * Math.PI;
    s.rod(mouth, [-0.17, 1.5 + 0.262 * Math.sin(a), 0.262 * Math.cos(a)], [0.17, 1.5 + 0.262 * Math.sin(a), 0.262 * Math.cos(a)], 0.024, 0.024, 6);
  }
  // Two horns, back to back.
  for (const k of [-1, 1]) {
    s.rod(red, [k * 0.08, 2.3, 0], [k * 0.7, 2.36, 0], 0.09, 0.31, low ? 10 : 18);
    s.rod(cream, [k * 0.69, 2.36, 0], [k * 0.74, 2.364, 0], 0.32, 0.33, low ? 10 : 18);
    s.rod(mouth, [k * 0.72, 2.362, 0], [k * 0.745, 2.365, 0], 0.27, 0.27, low ? 10 : 18);
  }
  s.box(darkRed, [0, 2.3, 0], [0.24, 0.26, 0.24]);
  // Gear case with the two bearings of the crank.
  s.box(red, [0, shaft.y, 0.06], [0.3, 0.32, 0.22], 0.02);
  for (const x of [-0.17, 0.17]) s.box(steel, [x, shaft.y, shaft.z / 2 + 0.04], [0.03, 0.07, shaft.z]);
  return s;
}
function crank(): Sculpt {
  const s = new Sculpt(8);
  s.rod(steel, [-0.2, 0, 0], [0.2, 0, 0], 0.022, 0.022);
  for (const x of [-0.2, 0.2]) s.rod(steel, [x, 0, 0], [x, round, 0], 0.02, 0.02);
  s.rod(cream, [-0.22, round, 0], [0.22, round, 0], 0.03, 0.03);
  return s;
}

export class SirenPost extends DistrictDressing {
  private readonly crank = new Group();
  private readonly yaw: number;
  private turned = 0;
  private spin = 0;
  private weight = 0;
  private last = 0;
  private staged = false;
  constructor(private readonly view: LevelViewHost) {
    super(view, 'fairhaven-siren-post');
    this.object.name = 'Fairhaven • hand siren';
    const { x, z } = l4.opening.sirenMast,
      [ax, az] = l4Anchors['l4-siren'];
    // Its crank faces the ring.
    this.yaw = Math.atan2(ax - x, az - z);
    this.model(post(view.quality() === 'low'), x, z, this.yaw, 'whole');
    const mesh = new Mesh(crank().geometry(), view.materials!.fromVertexColors('fairhaven-siren-post:crank'));
    mesh.castShadow = true;
    this.crank.add(mesh);
    this.crank.position.set(...this.at(0, shaft.y, shaft.z));
    this.crank.rotation.order = 'YXZ';
    this.crank.rotation.y = this.yaw;
    this.object.add(this.crank);
    const plate = paint(480, 150, c => header(c, 'SIREN'));
    this.sign(plate, ...this.at(0, 1.93, 0.09), 0.72, 0.225, this.yaw, 'whole');
  }
  /** From the post's own frame (its crank towards +z) into the world. */
  private at(x: number, y: number, z: number): [number, number, number] {
    const { x: px, z: pz } = l4.opening.sirenMast,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return [px + x * c + z * s, y, pz - x * s + z * c];
  }
  /** She holds the ring and does nothing else, or has just rung it. */
  private rings(): boolean {
    const { world } = this.view,
      mission = world.systems.missions,
      s = mission?.state.l4,
      step = mission?.state.steps.siren,
      she = world.entities.get(1)!,
      { move, left, right } = world.inputFrame;
    if (!s || she.health.current <= 0 || she.survivor?.attack || she.survivor?.knockdown || move.x || move.z || left.held || right.held) return false;
    return step?.status === 'active' ? step.interaction > 0 : !!s.sirenAt && world.tick - s.sirenAt < ticks(0.9);
  }
  update(): void {
    const { world } = this.view,
      s = world.systems.missions?.state.l4,
      time = world.tick / 60,
      dt = Math.max(0, Math.min(0.1, time - this.last)),
      on = this.rings(),
      sounds = !!s?.sirenAt && !!s.sirenUntil && world.tick < s.sirenUntil;
    this.last = time;
    const she = world.entities.get(1)!.transform,
      [sx, , sz] = this.at(0, 0, standsM),
      dx = sx - she.x,
      dz = sz - she.z,
      far = Math.hypot(dx, dz) || 1;
    this.weight = Math.max(0, Math.min(1, this.weight + (on ? dt / Math.max(onS, far / walkMs) : -dt / onS)));
    // It gathers speed under her hands and runs down by itself.
    this.spin += ((on && this.weight === 1 ? 9 : sounds ? 5 : 0) - this.spin) * Math.min(1, dt * 3);
    this.turned = (this.turned + this.spin * dt) % (2 * Math.PI);
    this.crank.rotation.x = this.turned;
    if (!this.weight) return this.release();
    const w = this.weight * this.weight * (3 - 2 * this.weight),
      k = (Math.min(far, stepM) / far) * w,
      hand = (side: number) => {
        const [x, y, z] = this.at((side * apartM) / 2, shaft.y + round * Math.cos(this.turned), shaft.z + round * Math.sin(this.turned));
        return { x, y, z };
      };
    this.staged = true;
    this.view.presentCourierStage({
      pose: world.entities.get(1)!.survivor!,
      stowed: true,
      facingYaw: this.yaw + Math.PI / 2,
      exchange: { step: { x: dx * k, z: dz * k, weight: w } },
      // Facing the post her left hand is on the side of its right.
      hold: { left: hand(-1), right: hand(1), weight: w, lean: 0.16 * w },
    });
  }
  private release(): void {
    if (!this.staged) return;
    this.staged = false;
    this.view.presentCourierStage(undefined);
  }
  dispose(): void {
    this.release();
    super.dispose();
  }
}
