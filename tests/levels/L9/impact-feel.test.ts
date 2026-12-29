/** l9-impact-feel (PO 2026-12-17: "when I drive over things like that, it of course has to have a corresponding effect on a car. It has
 * to shake and so on, of course, and there have to be matching sounds. Also when I knock things over ... it of course has to bang
 * loudly"): native drive over the culvert jump, a boost/rumble strip and a bench, with the presentation-only ride feel (hull pose,
 * camera shake, sounds) fed exactly as the vehicle view and the audio service feed it. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { l9Course } from '../../../src/levels/L9/data';
import { placeCar } from '../../../src/levels/L9/driving/course';
import { emptyInput } from '../../../src/core/InputFrame';
import { VehicleBumps } from '../../../src/render/vehicles/vehicleBumps';
import { propCrash, VehicleRideAudio } from '../../../src/audio/vehicleRideAudio';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

function rig(world: SimWorld) {
  const bumps = new VehicleBumps(),
    audio = new VehicleRideAudio(),
    shakes: number[] = [],
    sounds: { cue: string; gain: number; tick: number }[] = [],
    loops = new Map<string, string>();
  const voice = { rate: 1, gain: { gain: { value: 0 } } };
  const host = {
    play: (cue: string, o: { gain?: number }) => (sounds.push({ cue, gain: o.gain ?? 1, tick: world.tick }), null),
    loop: (key: string, cue: string) => (loops.set(key, cue), voice as never),
    stopLoop: (key: string) => void loops.delete(key),
    haptic: () => {},
  };
  world.events.on('prop.impact', e => e.type === 'prop.impact' && propCrash(host, e, e.position, e.sourceId));
  return {
    bumps,
    shakes,
    sounds,
    loops,
    frame() {
      bumps.sync(world, world.tick + 0.5, { shake: s => void shakes.push(s) });
      audio.update(world, host);
    },
  };
}

test('L9 ride feel: landing thump + sink + shake after a jump, rumble buzz + drone on the strips, a rammed bench bangs and jolts', async () => {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      id = car.entity.id;
    const gas = emptyInput();
    // Straight along x toward (toward.x, toward.z), as the jump proof in fun-drive.test.ts drives.
    const toward = { x: 0, z: 0 };
    const drive = (ticks: number, until: () => boolean, each: () => void) => {
      for (let i = 0; i < ticks && !until(); i++) {
        const p = car.entity.transform,
          want = -Math.atan2(toward.z - p.z, toward.x - p.x),
          delta = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
        gas.drive = { throttle: 1, steer: Math.max(-1, Math.min(1, delta * 2)) };
        world.applyInput(gas, 'keyboard');
        world.update();
        each();
      }
    };
    // 1) Jump: the culvert ramp on the road at full throttle from 45 m back.
    const ramp = l9Course.ramps.find(r => r.id === 'culvert')!;
    Object.assign(toward, { x: ramp.x + 30, z: ramp.z });
    placeCar(d, car, ramp.x - 45, ramp.z, 0);
    let r = rig(world);
    let landedAt = -1,
      sink = 0;
    drive(
      900,
      () => landedAt > 0 && world.tick > landedAt + 30,
      () => {
        r.frame();
        const kick = r.bumps.kick(id);
        if (kick?.source === 'landing' && landedAt < 0) landedAt = world.tick;
        if (landedAt > 0) sink = Math.min(sink, r.bumps.pose(id)?.lift ?? 0);
      },
    );
    expect(landedAt, 'a landing is detected after the culvert jump').toBeGreaterThan(0);
    const landing = r.sounds.filter(s => s.tick === landedAt).map(s => s.cue);
    expect(landing, 'the landing is a layered crash').toEqual(
      expect.arrayContaining(['vehicle.crash', 'impact.thump', 'impact.body.metal']),
    );
    expect(sink, 'the drawn hull and cab eye sink on the springs').toBeLessThan(-0.05);
    expect(Math.max(...r.shakes), 'the camera jolts').toBeGreaterThan(0.3);
    // 2) Strip: the first road boost strip, from 40 m back.
    const strip = l9Course.boosts[0];
    Object.assign(toward, { x: strip.x + 40, z: strip.z });
    placeCar(d, car, strip.x - 40, strip.z, 0);
    r = rig(world);
    let rumble = 0,
      drone = false;
    const lifts: number[] = [];
    drive(
      240,
      () => car.entity.transform.x > strip.x + 12,
      () => {
        r.frame();
        rumble = Math.max(rumble, r.bumps.rumble(id));
        if (r.bumps.rumble(id) > 0.5) lifts.push(r.bumps.pose(id)?.lift ?? 0);
        drone ||= r.loops.get('vehicle:ride:rumble') === 'prop.roll';
      },
    );
    expect(rumble, 'the strip rumbles').toBeGreaterThan(0.5);
    expect(drone, 'with a rumble drone').toBe(true);
    expect(Math.max(...lifts) - Math.min(...lifts), 'the body buzzes').toBeGreaterThan(0.01);
    expect(r.loops.has('vehicle:ride:rumble'), 'the drone stops past the strip').toBe(false);
    // 3) Bench: a light prop 12 m ahead at speed.
    const p = car.entity.transform,
      bench = world.systems.vehicles!.obstacles.spawn('bench', { x: p.x + Math.cos(p.yaw) * 14, z: p.z - Math.sin(p.yaw) * 14 });
    r = rig(world);
    let kicked = false;
    drive(
      180,
      () => false,
      () => {
        r.frame();
        kicked ||= r.bumps.kick(id)?.source === 'prop';
      },
    );
    const item = world.systems.vehicles!.obstacles.items.find(o => o.entity.id === bench)!;
    expect(item.body, 'the bench was rammed').toBeTruthy();
    expect(kicked, 'the ram jolts the hull and camera').toBe(true);
    const cues = r.sounds.map(s => s.cue);
    expect(cues, 'wood crash layers').toEqual(expect.arrayContaining(['prop.break', 'impact.thump', 'vehicle.crash']));
    expect(Math.max(...r.sounds.filter(s => s.cue === 'prop.break').map(s => s.gain)), 'loud').toBeGreaterThan(1);
  } finally {
    world.dispose();
  }
}, 180_000);
