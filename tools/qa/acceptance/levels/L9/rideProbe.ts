/** l9-impact-feel: per-tick wheel suspension/contact, vertical speed and prop events of the APC over a jump, a boost strip and the
 * roadside clutter (native, seed 1). Prints compact rows for tuning the presentation-only ride feel (src/render/vehicles/vehicleRide.ts). */
import { loadLevel } from '../../../../sim-runner/load';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { l9Of } from '../../../../../src/levels/L9/access';
import { l9Course } from '../../../../../src/levels/L9/data';
import { placeCar } from '../../../../../src/levels/L9/driving/course';
import { busRoadTarget } from '../../../../../src/levels/L9/driving/bus';
import { emptyInput } from '../../../../../src/core/InputFrame';

const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
const l9 = l9Of(world.systems.missions!)!,
  d = l9.driving;
world.systems.missions!.begin();
for (let i = 0; i < 5; i++) world.update();
world.systems.combat!.damage.god = true;
const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
const from = Number(process.argv[2] ?? -470),
  to = Number(process.argv[3] ?? -300);
const at = busRoadTarget(d, from),
  next = busRoadTarget(d, from + 5);
placeCar(d, car, at.x, at.z, -Math.atan2(next.z - at.z, next.x - at.x));
const gas = emptyInput();
world.events.on('prop.impact', e => e.type === 'prop.impact' && console.log(`  prop.impact t${e.tick} ${e.material} impulse ${e.impulse.toFixed(1)}`));
for (let i = 0; i < 1800 && car.entity.transform.x < to; i++) {
  const p = car.entity.transform,
    aim = busRoadTarget(d, p.x + 10),
    want = -Math.atan2(aim.z - p.z, aim.x - p.x),
    delta = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
  gas.drive = { throttle: 1, steer: Math.max(-1, Math.min(1, delta * 2)) };
  world.applyInput(gas, 'keyboard');
  world.update();
  const w = car.physics.wheels,
    pw = car.physics.previousWheels,
    ds = w.map((x, k) => Math.abs(x.suspension - pw[k].suspension)),
    vy = car.physics.body.linvel().y;
  console.log(
    `${world.tick} x${p.x.toFixed(1)} y${p.y.toFixed(2)} v${car.physics.speed.toFixed(1)} vy${vy.toFixed(2)} c${w.map(x => (x.contact ? 1 : 0)).join('')} s${w.map(x => x.suspension.toFixed(3)).join(',')} ds${Math.max(...ds).toFixed(4)}`,
  );
}
console.log('ramps', JSON.stringify(l9Course.ramps.slice(5, 7)), 'boosts', JSON.stringify(l9Course.boosts.slice(0, 2)));
world.dispose();
