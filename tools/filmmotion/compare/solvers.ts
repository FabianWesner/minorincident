// The heroine as 16 bodies in three solvers, same masses, same joints, same planned pose (standing at attention, arms a little bent):
//   own         core/body.ts
//   joints      Rapier 0.21, ball joints with motors
//   multibody   Rapier 0.21, reduced coordinates, muscles as torques from outside (its ball joints have no motors there)
// node --import tsx tools/filmmotion/compare/solvers.ts
import RAPIER from '@dimforge/rapier3d-compat';
import { Body } from '../core/body';
import { qaxis, qlog, qmul, qrel, qrot, type Vec } from '../core/math';
import { bodies, N, parentOf } from '../core/skeleton';
import { World } from '../core/world';
import { load } from '../load';

await RAPIER.init();
const log = console.warn;
const { s } = load('heroine'), dt = 1 / 60;
const goal = Array.from({ length: N }, () => [0, 0, 0, 1]);
const bend = (b: number, x: number) => (goal[b] = qaxis([0, 0, 0, 1], 1, 0, 0, x) as number[]);
bend(4, -0.3), bend(7, -0.3), bend(5, -0.9), bend(8, -0.9), bend(6, -0.9), bend(9, -0.9);
const at: number[][] = [s.at[0].slice()];
for (let b = 1; b < N; b++) at[b] = (qrot([0, 0, 0], goal[parentOf[b]], s.offset[b]) as number[]).map((v, k) => v + at[parentOf[b]][k]);
const centre = at.map((p, b) => (qrot([0, 0, 0], goal[b], s.com[b]) as number[]).map((v, k) => v + p[k]));
const strength = s.load.map(l => l * 400 + 5);
type Sim = { step(): void; hit(b: number, v: number[]): void; limp(): void; pos(b: number): Vec; rot(b: number): Vec; gap(): number };

function own(): Sim {
  const b = new Body(s, new World());
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) (b.TQ[i * 4 + k] = goal[i][k]), k < 3 && (b.TX[i * 3 + k] = centre[i][k]);
  b.settle();
  b.torque.set(strength);
  b.muscle.fill(5);
  for (const i of [0, 12, 15]) (b.holdPlace[i] = 8), (b.holdTurn[i] = 8), (b.holdForce[i] = 2000);
  b.light.fill(1);
  return {
    step: () => b.step(dt), hit: (i, v) => b.hit(i, b.X.slice(i * 3, i * 3 + 3), v, 0),
    limp() {
      b.holdPlace.fill(0); b.holdTurn.fill(0); b.light.fill(0); b.muscle.fill(0.8); b.torque.set(strength.map(t => t * 0.05));
    },
    pos: i => b.X.subarray(i * 3, i * 3 + 3), rot: i => b.Q.subarray(i * 4, i * 4 + 4), gap: () => b.gap(),
  };
}
function rapier(multibody: boolean, iterations: number, parts = 1): Sim {
  const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  w.timestep = dt / parts;
  w.numSolverIterations = iterations;
  w.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(0.75));
  const made = centre.map((c, b) => {
    const [x, y, z, q] = goal[b];
    const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c[0], c[1], c[2]).setRotation({ x, y, z, w: q }).setCanSleep(true)), I = s.inertia[b];
    const shape = RAPIER.ColliderDesc.convexHull(Float32Array.from(s.points[b])) ?? RAPIER.ColliderDesc.ball(s.radius[b]);
    shape.setMassProperties(s.mass[b], { x: 0, y: 0, z: 0 }, { x: I, y: I, z: I }, { x: 0, y: 0, z: 0, w: 1 }).setFriction(0.75).setCollisionGroups(0x00020001);
    w.createCollider(shape, body);
    return body;
  });
  w.forEachCollider(c => !c.parent() && c.setCollisionGroups(0x00010002));
  const v3 = (a: number[]) => ({ x: a[0], y: a[1], z: a[2] });
  const motor = (hz: number, damp: number) => {
    for (let b = 1; b < N; b++) {
      const e = qlog([0, 0, 0], qrel([0, 0, 0, 1], goal[parentOf[b]], goal[b])), k = s.load[b] * (6.28 * hz) ** 2;
      for (const [i, axis] of [RAPIER.JointAxis.AngX, RAPIER.JointAxis.AngY, RAPIER.JointAxis.AngZ].entries()) {
        // 0.21 hands ball joints out without their motor methods; the raw set underneath has them.
        const j = joints[b] as unknown as { rawSet: Record<string, (...a: number[]) => void>; handle: number };
        j.rawSet.jointConfigureMotorModel(j.handle, axis, RAPIER.MotorModel.ForceBased);
        j.rawSet.jointConfigureMotorPosition(j.handle, axis, e[i], k, damp * 2 * s.load[b] * 6.28 * hz);
      }
    }
  };
  const joints: unknown[] = [];
  for (let b = 1; b < N; b++) {
    const p = parentOf[b], data = RAPIER.JointData.spherical(v3(s.offset[b].map((v, k) => v - s.com[p][k])), v3(s.com[b].map(v => -v)));
    joints[b] = multibody ? w.createMultibodyJoint(data, made[p], made[b], true) : w.createImpulseJoint(data, made[p], made[b], true);
  }
  let hz = 5, cap = 1, hold = true;
  if (!multibody) motor(5, 1);
  const read = (b: number) => made[b].translation(), turn = (b: number) => {
    const r = made[b].rotation();
    return [r.x, r.y, r.z, r.w];
  };
  return {
    // Hold of hip and feet as in the own solver, and the weight carried while standing. From outside, so its pace has to stay
    // well below the step (7.5 Hz needs four small steps, a whole one allows about 3).
    step() {
     for (let part = 0; part < parts; part++) {
      for (let b = 0; b < N; b++) {
        made[b].resetForces(true); made[b].resetTorques(true);
        if (hold) made[b].addForce({ x: 0, y: 9.81 * s.mass[b], z: 0 }, true);
      }
      if (hold)
        for (const b of [0, 12, 15]) {
          const p = read(b), v = made[b].linvel(), av = made[b].angvel(), m = s.mass[b] * (b ? 1 : 2), w0 = 6.28 * (parts > 1 ? 7.5 : 2.5), e = qlog([0, 0, 0], qmul([0, 0, 0, 1], goal[b], turn(b).map((x, k) => (k < 3 ? -x : x))));
          made[b].addForce({ x: m * (w0 * w0 * (centre[b][0] - p.x) - 2 * w0 * v.x), y: m * (w0 * w0 * (centre[b][1] - p.y) - 2 * w0 * v.y), z: m * (w0 * w0 * (centre[b][2] - p.z) - 2 * w0 * v.z) }, true);
          const I = s.inertia[b];
          made[b].addTorque({ x: I * (w0 * w0 * e[0] - 2 * w0 * av.x), y: I * (w0 * w0 * e[1] - 2 * w0 * av.y), z: I * (w0 * w0 * e[2] - 2 * w0 * av.z) }, true);
        }
      if (multibody)
        for (let b = 1; b < N; b++) {
          const p = parentOf[b], e = qlog([0, 0, 0], qmul([0, 0, 0, 1], qmul([0, 0, 0, 1], turn(p), qrel([0, 0, 0, 1], goal[p], goal[b])), turn(b).map((x, k) => (k < 3 ? -x : x))));
          const wa = made[p].angvel(), wb = made[b].angvel(), w0 = 6.28 * Math.min(hz, parts > 1 ? 5 : 2.5), t = [wb.x - wa.x, wb.y - wa.y, wb.z - wa.z].map((v, k) => s.inertia[b] * (w0 * w0 * e[k] - 2 * w0 * v)), l = Math.hypot(...t), g = Math.min(1, (strength[b] * cap) / (l || 1));
          made[b].addTorque({ x: t[0] * g, y: t[1] * g, z: t[2] * g }, true);
          made[p].addTorque({ x: -t[0] * g, y: -t[1] * g, z: -t[2] * g }, true);
        }
      w.step();
     }
    },
    hit: (b, v) => made[b].applyImpulse(v3(v), true),
    limp() {
      hold = false; hz = 0.8; cap = 0.05;
      if (!multibody) motor(0.8, 1);
    },
    pos: b => { const p = read(b); return [p.x, p.y, p.z]; }, rot: turn,
    gap() {
      let most = 0;
      for (let b = 1; b < N; b++) {
        const p = parentOf[b], a = qrot([0, 0, 0], turn(p), s.offset[b].map((v, k) => v - s.com[p][k])), c = qrot([0, 0, 0], turn(b), s.com[b].map(v => -v)), x = read(p), y = read(b);
        most = Math.max(most, Math.hypot(x.x + a[0] - y.x - c[0], x.y + a[1] - y.y - c[1], x.z + a[2] - y.z - c[2]));
      }
      return most;
    },
  };
}
const lowest = (sim: Sim) => {
  let y = 1;
  for (let b = 0; b < N; b++) for (let i = 0; i < s.points[b].length; i += 3) y = Math.min(y, qrot([0, 0, 0], sim.rot(b), s.points[b].slice(i, i + 3))[1] + sim.pos(b)[1]);
  return y;
};
const variants: [string, () => Sim][] = [['own, 6 substeps', own], ['rapier joints, 4 iterations', () => rapier(false, 4)], ['rapier joints, 12 iterations', () => rapier(false, 12)], ['rapier joints, 4 small steps', () => rapier(false, 4, 4)], ['rapier multibody', () => rapier(true, 4)], ['rapier multibody, 4 small steps', () => rapier(true, 4, 4)]];
for (const [name, make] of variants) {
  const sim = make(), r: Record<string, number | string> = { name };
  const error = () => Math.max(...centre.map((c, b) => Math.hypot(...c.map((v, k) => v - sim.pos(b)[k]))));
  let gap = 0, deep = 0;
  for (let i = 0; i < 120; i++) sim.step();
  r.standErrorMm = +(error() * 1000).toFixed(1);
  sim.hit(2, [0, 0, -25]);
  let swing = 0;
  for (let i = 0; i < 60; i++) sim.step(), (swing = Math.max(swing, error())), (gap = Math.max(gap, sim.gap()));
  r.pushSwingCm = +(swing * 100).toFixed(1);
  r.afterPushMm = +(error() * 1000).toFixed(1);
  r.gapMm = +(gap * 1000).toFixed(1);
  sim.limp();
  sim.hit(2, [10, 0, -70]);
  gap = 0;
  const last = Array.from({ length: N }, () => [0, 0, 0]);
  let tremble = 0, down = 0, jump = 0;
  for (let i = 0; i < 240; i++) {
    sim.step();
    gap = Math.max(gap, sim.gap());
    deep = Math.max(deep, -lowest(sim));
    if (!down && sim.pos(2)[1] < 0.25) down = i / 60;
    for (let b = 0; b < N; b++) {
      const p = [...sim.pos(b)], d = Math.hypot(...p.map((v, k) => v - last[b][k])) * 60;
      if (i > 180) tremble = Math.max(tremble, d);
      if (i > 0) jump = Math.max(jump, d);
      last[b] = p;
    }
  }
  Object.assign(r, { fallS: +down.toFixed(2), fallGapMm: +(gap * 1000).toFixed(1), sunkMm: +(deep * 1000).toFixed(1), topSpeed: +jump.toFixed(1), trembleMmS: +(tremble * 1000).toFixed(1) });
  // Cost while falling and lying, sleeping switched off by a small blow every tenth of a second.
  const list = Array.from({ length: 20 }, make);
  list.forEach(x => x.limp());
  for (let i = 0; i < 60; i++) list.forEach(x => x.step());
  const t0 = performance.now();
  for (let i = 0; i < 120; i++) list.forEach(x => (i % 6 || x.hit(2, [0.5, 0, 0.5]), x.step()));
  r.msPerFigure = +((performance.now() - t0) / 120 / 20).toFixed(4);
  log(JSON.stringify(r));
}
void bodies;
