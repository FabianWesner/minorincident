/**
 * The L2 fire engine's authored drive: curvature-continuous street corners, jerk-limited acceleration and an S-curve
 * stop at the market (PO 2026-12-19: "the firefighting car level 2 ... could be much more smoother"). Keeps the
 * route, departure and arrival window while guarding the measured smoothness and kinematic wheel presentation.
 */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { LevelTwoBot } from '../../../src/debug/bot/levels/L2/bot';
import { vehicleDef } from '../../../src/data/vehicles';

test('L2 fire engine drives smoothly, stops softly and rolls/steers its wheels', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1)),
    bot = new LevelTwoBot(world, 'complete', 'side'),
    mission = world.systems.missions!,
    truck = vehicleDef('vehicle.fire-engine');
  const rows: { tick: number; x: number; z: number; yaw: number; v: number; wheelRot: number[]; wheelSteer: number[]; steer: number }[] = [];
  let departTick = 0,
    arriveTick = 0;
  try {
    for (let i = 0; i < 240 * 60 && !bot.finished; i++) {
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
      const s = mission.state.l2!;
      if (s.departAt && (s.phase === 'ride' || (s.phase === 'arrived' && s.arrivedAt === world.tick))) {
        departTick = s.departAt;
        const car = world.systems.vehicles!.cars.get(s.truckId)!,
          p = car.entity.transform;
        rows.push({
          tick: world.tick,
          x: p.x,
          z: p.z,
          yaw: p.yaw,
          v: s.rideV,
          wheelRot: car.physics.wheels.map(w => w.rotation),
          wheelSteer: car.physics.wheels.map(w => w.steer),
          steer: car.entity.vehicle!.steer ?? 0,
        });
      }
      if (s.phase === 'arrived') {
        arriveTick = s.arrivedAt;
        break;
      }
    }
  } finally {
    world.dispose();
  }
  expect(arriveTick, `arrived after depart ${departTick}`).toBeGreaterThan(0);
  const dt = 1 / 60,
    yaw: number[] = [];
  for (const r of rows) yaw.push(yaw.length ? yaw.at(-1)! + Math.atan2(Math.sin(r.yaw - rows[yaw.length - 1]!.yaw), Math.cos(r.yaw - rows[yaw.length - 1]!.yaw)) : r.yaw);
  const yawRate = yaw.map((_, i) => (i === 0 || i === yaw.length - 1 ? 0 : (yaw[i + 1]! - yaw[i - 1]!) / (2 * dt)));
  const step = rows.map((r, i) => (i ? Math.hypot(r.x - rows[i - 1]!.x, r.z - rows[i - 1]!.z) : r.v * dt)),
    speedPos = step.map(s => s / dt),
    accelPos = speedPos.map((v, i) => (i ? (v - speedPos[i - 1]!) / dt : 0)),
    jerkPos = accelPos.map((a, i) => (i < 2 ? 0 : (a - accelPos[i - 1]!) / dt)),
    yawAccel = yawRate.map((w, i) => (i === 0 || i === yawRate.length - 1 ? 0 : (w - yawRate[i - 1]!) / dt));
  const rideSeconds = (arriveTick - departTick) / 60,
    maxLat = Math.max(...rows.map((r, i) => Math.abs(r.v * yawRate[i]!))),
    maxJerk = Math.max(...jerkPos.map(Math.abs)),
    maxYawAccel = Math.max(...yawAccel.map(Math.abs)),
    travel = rows.at(-1)!.wheelRot[0]! - rows[0]!.wheelRot[0]!,
    pathLength = rows.at(-1)!.wheelRot.map((r, i) => r - rows[0]!.wheelRot[i]!),
    maxSteer = Math.max(...rows.map(r => Math.max(...r.wheelSteer.slice(0, 2).map(Math.abs)))),
    maxSteerTarget = Math.max(...rows.map(r => Math.abs(r.steer)));
  // The ride is a film scene of about 10 s (PO 2026-12-31): it opens on the engine at speed on Juniper.
  expect(rideSeconds, 'ride duration').toBeGreaterThan(9);
  expect(rideSeconds, 'ride duration').toBeLessThan(12);
  expect(maxLat, 'lateral acceleration m/s²').toBeLessThanOrEqual(3);
  expect(maxYawAccel, 'yaw acceleration rad/s²').toBeLessThan(2);
  expect(maxJerk, 'position jerk m/s³').toBeLessThan(3);
  expect(Math.max(...rows.slice(1).map((r, i) => step[i + 1]! - Math.max(r.v, rows[i]!.v) * dt)), 'no position step beyond speed·dt + 1 cm').toBeLessThan(0.01);
  // No heading oscillation within a turn (the horizontal S-curve of the route is the only sustained reversal).
  let lastSign = 0,
    shortReversals = 0,
    turnAngle = 0;
  for (let i = 0; i < rows.length; i++) {
    const rate = yawRate[i]!;
    if (Math.abs(rate) < 0.005) continue;
    turnAngle += Math.abs(rate) * dt;
    const sign = Math.sign(rate);
    if (lastSign && sign !== lastSign) {
      if (turnAngle < 0.2) shortReversals++;
      turnAngle = 0;
    }
    lastSign = sign;
  }
  expect(shortReversals, 'heading oscillations inside turns').toBe(0);
  // Wheels roll by the actual travelled distance and the front pair steers with the path curvature.
  expect(travel, 'wheel rotation produced').toBeGreaterThan(1);
  expect(Math.max(...pathLength) - Math.min(...pathLength), 'all four wheels roll together').toBeLessThan(1e-6);
  const distance = rows.slice(1).reduce((sum, r, i) => sum + Math.hypot(r.x - rows[i]!.x, r.z - rows[i]!.z), 0);
  expect(Math.abs(travel * truck.wheelRadius - distance), 'wheel spin matches travelled distance').toBeLessThan(0.02);
  expect(maxSteer, 'front wheels steer').toBeGreaterThan(0.3);
  expect(Math.abs(maxSteer - maxSteerTarget), 'front wheels follow the commanded steer').toBeLessThan(0.02);
  // Final halt: almost no residual speed at the authored stop (soft arrival, not a hard clamp).
  expect(Math.abs(rows.at(-2)!.v), 'pre-arrival speed m/s').toBeLessThan(0.02);
});
