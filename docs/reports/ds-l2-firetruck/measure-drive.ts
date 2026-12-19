/**
 * Lane ds-l2-firetruck measurement: runs the native L2 mission (bot inputs only, no cheats) until the truck arrives and
 * reports the drive, presentation and timing metrics from the deterministic 60 Hz sim.
 * Usage: npx tsx docs/reports/ds-l2-firetruck/measure-drive.ts <out.json> [seed]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadLevel } from '../../../tools/sim-runner/load';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { LevelTwoBot } from '../../../src/debug/bot/levels/L2/bot';
import { l2TruckPath } from '../../../src/levels/L2/data';
import { vehicleDef } from '../../../src/data/vehicles';

const out = process.argv[2] ?? 'docs/reports/ds-l2-firetruck/measure.json';
const seed = Number(process.argv[3] ?? 1);
const world = await loadLevel('L2', seed, startCampaign('L2', seed));
const bot = new LevelTwoBot(world, 'complete', 'side');
const mission = world.systems.missions!;
const dt = 1 / 60;
type Row = {
  tick: number;
  x: number;
  z: number;
  yaw: number;
  s: number;
  v: number;
  steer: number;
  steeringAngle: number;
  physicsSpeed: number;
  forwardSpeed: number;
  wheelRot: number[];
  wheelSteer: number[];
  wheelSusp: number[];
  wheelContact: boolean[];
};
const rows: Row[] = [];
let departTick = 0,
  arriveTick = 0;
const maxTicks = 240 * 60;
for (let i = 0; i < maxTicks && !bot.finished; i++) {
  world.applyInput(bot.sample(), 'keyboard');
  world.update();
  const s = mission.state.l2!;
  if (s.departAt && (s.phase === 'ride' || (s.phase === 'arrived' && s.arrivedAt === world.tick))) {
    departTick = s.departAt;
    const car = world.systems.vehicles!.cars.get(s.truckId)!;
    const p = car.entity.transform,
      b = car.physics;
    rows.push({
      tick: world.tick,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      s: s.rideS,
      v: s.rideV,
      steer: car.entity.vehicle!.steer ?? 0,
      steeringAngle: b.steeringAngle,
      physicsSpeed: b.speed,
      forwardSpeed: b.forwardSpeed,
      wheelRot: b.wheels.map(w => w.rotation),
      wheelSteer: b.wheels.map(w => w.steer),
      wheelSusp: b.wheels.map(w => w.suspension),
      wheelContact: b.wheels.map(w => w.contact),
    });
  }
  if (s.phase === 'arrived') {
    arriveTick = s.arrivedAt;
    break;
  }
}
world.dispose();

// --- metrics
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yaw: number[] = [];
for (const r of rows) yaw.push(yaw.length ? yaw.at(-1)! + wrap(r.yaw - rows[yaw.length - 1]!.yaw) : r.yaw);
const yawRate = yaw.map((_, i) => (i === 0 || i === yaw.length - 1 ? 0 : (yaw[i + 1]! - yaw[i - 1]!) / (2 * dt)));
const accel = rows.map((_, i) => (i === 0 || i === rows.length - 1 ? 0 : (rows[i + 1]!.v - rows[i - 1]!.v) / (2 * dt)));
const accelFwd = rows.map((_, i) => (i === 0 ? 0 : (rows[i]!.v - rows[i - 1]!.v) / dt));
const jerk = accel.map((_, i) => (i < 2 || i > accel.length - 3 ? 0 : (accel[i + 1]! - accel[i - 1]!) / (2 * dt)));
const jerkFwd = accelFwd.map((_, i) => (i < 2 ? 0 : (accelFwd[i]! - accelFwd[i - 1]!) / dt));
const yawAccel = yawRate.map((_, i) => (i === 0 || i === yawRate.length - 1 ? 0 : (yawRate[i + 1]! - yawRate[i - 1]!) / (2 * dt)));
const latAccel = rows.map((r, i) => Math.abs(r.v * yawRate[i]!));
let maxJerk = 0,
  maxJerkFwd = 0,
  maxYawAccel = 0,
  maxLatAccel = 0,
  maxAccel = 0,
  maxDecel = 0,
  maxYawRate = 0;
for (let i = 0; i < rows.length; i++) {
  maxJerk = Math.max(maxJerk, Math.abs(jerk[i]!));
  maxJerkFwd = Math.max(maxJerkFwd, Math.abs(jerkFwd[i]!));
  maxYawAccel = Math.max(maxYawAccel, Math.abs(yawAccel[i]!));
  maxLatAccel = Math.max(maxLatAccel, latAccel[i]!);
  maxAccel = Math.max(maxAccel, accel[i]!);
  maxDecel = Math.max(maxDecel, -accel[i]!);
  maxYawRate = Math.max(maxYawRate, Math.abs(yawRate[i]!));
}
// heading direction reversals (yaw rate sign changes) and short oscillations
let yawSignChanges = 0,
  shortYawReversals = 0,
  lastSign = 0,
  turnAccum = 0;
for (let i = 0; i < rows.length; i++) {
  const yr = yawRate[i]!;
  if (Math.abs(yr) < 0.005) continue;
  const sign = Math.sign(yr);
  turnAccum += Math.abs(yr) * dt;
  if (lastSign && sign !== lastSign) {
    yawSignChanges++;
    if (turnAccum < 0.2) shortYawReversals++;
    turnAccum = 0;
  }
  lastSign = sign;
}
// speed reversals (accelerating/braking toggles) - smooth ramp should not chatter
let speedSignChanges = 0,
  speedSign = 0;
for (const a of accel) {
  if (Math.abs(a) < 0.05) continue;
  const sign = Math.sign(a);
  if (speedSign && sign !== speedSign) speedSignChanges++;
  speedSign = sign;
}
// step jumps
let maxJumpExcess = -Infinity,
  jumpViolations = 0,
  maxStep = 0;
const jumps: { tick: number; step: number; allowed: number }[] = [];
for (let i = 1; i < rows.length; i++) {
  const step = Math.hypot(rows[i]!.x - rows[i - 1]!.x, rows[i]!.z - rows[i - 1]!.z);
  const allowed = Math.max(rows[i]!.v, rows[i - 1]!.v) * dt + 0.01;
  maxStep = Math.max(maxStep, step);
  maxJumpExcess = Math.max(maxJumpExcess, step - allowed);
  if (step > allowed) {
    jumpViolations++;
    if (jumps.length < 5) jumps.push({ tick: rows[i]!.tick, step, allowed });
  }
}
// position-derived kinematics (what the renderer/sim transform actually shows)
const stepP = rows.map((r, i) => (i === 0 ? 0 : Math.hypot(r.x - rows[i - 1]!.x, r.z - rows[i - 1]!.z)));
const vP = stepP.map(v => v / dt);
const aP = vP.map((v, i) => (i === 0 ? 0 : (v - vP[i - 1]!) / dt));
const jP = aP.map((a, i) => (i < 2 ? 0 : (a - aP[i - 1]!) / dt));
const maxJerkPos = Math.max(...jP.map(Math.abs));
const maxAccelPos = Math.max(...aP);
const maxDecelPos = Math.max(...aP.map(v => -v));
const nonzeroSteps = stepP.map((v, i) => ({ i, v })).filter(x => x.v > 1e-9);
const lastMove = nonzeroSteps.at(-1);
// path curvature discontinuity at segment boundaries (sample-level)
let maxDeltaCurvature = 0,
  maxCurvature = 0,
  minRadius = Infinity;
for (let i = 1; i < l2TruckPath.length; i++) {
  const a = l2TruckPath[i - 1]!,
    b = l2TruckPath[i]!;
  if (Math.abs(b.curvature) > 0.001) minRadius = Math.min(minRadius, 1 / Math.abs(b.curvature));
  maxCurvature = Math.max(maxCurvature, Math.abs(b.curvature));
  if (a.section !== b.section) maxDeltaCurvature = Math.max(maxDeltaCurvature, Math.abs(b.curvature - a.curvature));
}
// wheels
const wheelTravel = rows.length
  ? [0, 1, 2, 3].map(i => rows.at(-1)!.wheelRot[i]! - rows[0]!.wheelRot[i]!)
  : [];
const travelled = rows.length ? rows.at(-1)!.s - rows[0]!.s : 0;
const maxWheelSteer = rows.length ? Math.max(...rows.map(r => Math.max(Math.abs(r.wheelSteer[0]!), Math.abs(r.wheelSteer[1]!)))) : 0;
const maxWheelSteerTgt = rows.length ? Math.max(...rows.map(r => Math.abs(r.steer))) : 0;
// final approach: last 2 s decel, stop position
const tail = rows.filter(r => rows.at(-1)!.tick - r.tick <= 120);
const maxTailDecel = Math.max(0, ...tail.slice(1).map((r, i) => (tail[i]!.v - r.v) / dt));
const report = {
  seed,
  departTick,
  arriveTick,
  rideSeconds: rows.length ? (rows.at(-1)!.tick - rows[0]!.tick) / 60 : 0,
  samples: rows.length,
  distanceM: travelled,
  maxSpeed: Math.max(...rows.map(r => r.v)),
  maxAccel,
  maxDecel,
  maxJerk,
  maxJerkFwd,
  maxJerkPos,
  maxAccelPos,
  maxDecelPos,
  lastMoveStep: lastMove ? { tick: rows[lastMove.i]!.tick, step: lastMove.v, speed: lastMove.v / dt } : null,
  maxYawRate,
  maxYawAccel,
  maxLatAccel,
  yawSignChanges,
  shortYawReversals,
  speedSignChanges,
  maxStep,
  maxJumpExcess,
  jumpViolations,
  jumps,
  path: { maxDeltaCurvature, maxCurvature, minRadius },
  wheels: {
    travelRad: wheelTravel,
    expectedTravelRad: travelled / vehicleDef('vehicle.fire-engine').wheelRadius,
    maxWheelSteer,
    maxWheelSteerTgt,
    finalWheelRot: rows.at(-1)?.wheelRot,
    contacts: rows.at(-1)?.wheelContact,
  },
  stop: { finalV: rows.at(-1)?.v, maxTailDecel, trailing: tail.slice(-3).map(r => ({ tick: r.tick, s: r.s, v: r.v })) },
  firstRows: rows.slice(0, 8).map(r => ({ tick: r.tick, s: +r.s.toFixed(4), v: +r.v.toFixed(4), yaw: +r.yaw.toFixed(4), steer: +r.steer.toFixed(4), wheelRot: r.wheelRot[0], wheelSteer: r.wheelSteer[0] })),
  lastRows: rows.slice(-6).map(r => ({ tick: r.tick, s: +r.s.toFixed(4), v: +r.v.toFixed(4) })),
  tailExact: rows.slice(-16).map((r, k) => {
    const i = rows.length - 16 + k,
      prev = rows[i - 1];
    return {
      tick: r.tick,
      s: +r.s.toFixed(6),
      v: +r.v.toFixed(5),
      x: +r.x.toFixed(6),
      z: +r.z.toFixed(6),
      step: prev ? +Math.hypot(r.x - prev.x, r.z - prev.z).toFixed(6) : 0,
    };
  }),
  ...(process.env.TRACE
    ? {
        series: rows.map((r, i) => ({
          tick: r.tick,
          s: +r.s.toFixed(3),
          v: +r.v.toFixed(3),
          yaw: +yaw[i]!.toFixed(3),
          lat: +latAccel[i]!.toFixed(3),
          x: +r.x.toFixed(2),
          z: +r.z.toFixed(2),
        })),
      }
    : {}),
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
