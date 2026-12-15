/** g-l9-runover (PO 2026-12-15: "L9, when driving over Zombie, I want sounds and the car should make a bump"): the run-over
 * thump pacing, the chassis layer of the procedural cue, and the presentation-only body bump. */
import { expect, test } from 'vitest';
import { VehicleHitPacer, vehicleHitPacing } from '../../src/audio/vehicleHitPacing';
import { infectedWave } from '../../src/audio/infectedSynthesis';
import { audioCues } from '../../src/data/audioCues';
import { bumpStrength, bumpTuning, VehicleBumps } from '../../src/render/vehicles/vehicleBumps';

test('a pack under the wheels is several distinct thumps, never a buzz', () => {
  const pacer = new VehicleHitPacer();
  const played = [0, 0.02, 0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.66].map(t => pacer.next(t));
  expect(played[0]).toEqual({ gain: 1, rate: 1 });
  expect(played[1], 'a second contact 20 ms later merges into the first').toBeNull();
  const heard = played.filter(p => p !== null);
  expect(heard.length, 'five thumps in the first 0.6 s, then the window reopens').toBe(vehicleHitPacing.max + 1);
  expect(played[7], 'the sixth in one window is dropped').toBeNull();
  expect(new Set(heard.slice(0, 5).map(p => p!.rate)).size, 'each thump in a pack has its own pitch').toBe(5);
  expect(Math.min(...heard.map(p => p!.gain)), 'later thumps stay clearly audible').toBeGreaterThan(0.6);
  pacer.reset();
  expect(pacer.next(0.67)).toEqual({ gain: 1, rate: 1 });
});

function lowShare(samples: Float32Array, rate: number, fromS: number, toS: number): { low: number; all: number } {
  let y = 0,
    low = 0,
    all = 0;
  const k = 1 - Math.exp((-2 * Math.PI * 120) / rate);
  for (let i = 0; i < samples.length; i++) {
    y += k * (samples[i] - y);
    if (i < fromS * rate || i >= toS * rate) continue;
    low += y * y;
    all += samples[i] * samples[i];
  }
  return { low, all };
}

test('the run-over cue carries a low chassis thump and the rear-axle second thump', () => {
  const rate = 24_000;
  for (const id of ['vehicle.zombie-hit', 'vehicle.zombie-runover']) {
    const wave = infectedWave(audioCues[id], rate);
    const head = lowShare(wave, rate, 0, 0.12);
    expect(head.low / head.all, `${id}: the first 120 ms is mostly a body-weight thump below 120 Hz`).toBeGreaterThan(0.35);
    expect(Math.max(...wave.map(Math.abs)), `${id}: peak-normalised`).toBeLessThanOrEqual(0.62);
  }
  const runOver = infectedWave(audioCues['vehicle.zombie-runover'], rate);
  const before = lowShare(runOver, rate, 0.22, 0.29).low,
    rear = lowShare(runOver, rate, 0.3, 0.37).low;
  expect(rear, 'the rear wheels hit the body a moment later').toBeGreaterThan(before * 2);
});

test('the drawn body lifts over each axle, scales with speed and size, and never exceeds a calm limit', () => {
  const base = { speed: 15, mass: 1200, wheelbase: 2.7, archetype: 'infected.runner', runOver: true };
  expect(bumpStrength(15, 6000, 'infected.runner'), 'a 6 t APC still feels it').toBeGreaterThan(0.6);
  expect(bumpStrength(15, 6000, 'infected.runner')).toBeLessThan(bumpStrength(15, 1200, 'infected.runner'));
  expect(bumpStrength(3, 1200, 'infected.runner')).toBeLessThan(bumpStrength(15, 1200, 'infected.runner'));
  expect(bumpStrength(15, 1200, 'infected.brute')).toBeGreaterThan(bumpStrength(15, 1200, 'infected.runner'));

  const bumps = new VehicleBumps();
  expect(bumps.pose(7, 0)).toBeNull();
  bumps.hit(7, { ...base, tick: 100 });
  expect(bumps.kick(7, 101)?.seq, 'the hit is one camera kick for this car').toBe(1);
  expect(bumps.kick(8, 101), 'another car has no kick').toBeUndefined();
  expect(bumps.kick(7, 100 + bumpTuning.passTicks), 'a stale hit never kicks a late camera').toBeUndefined();
  const front = bumps.pose(7, 106)!;
  expect(front.lift).toBeGreaterThan(0.04);
  expect(front.pitch, 'front wheels lift the nose').toBeGreaterThan(0);
  const rearTick = 100 + Math.round((base.wheelbase / base.speed) * 60);
  const rear = bumps.pose(7, rearTick + 6)!;
  expect(rear.pitch, 'then the rear wheels drop it').toBeLessThan(0);
  const settled = bumps.pose(7, rearTick + bumpTuning.passTicks + 1)!;
  expect(settled.lift, 'settles within a fraction of a second').toBe(0);
  expect(Math.abs(settled.pitch)).toBe(0);
  bumps.sync({ events: { on: () => () => {} } } as never, rearTick + bumpTuning.passTicks + 1);
  expect(bumps.pose(7), 'the frame sync drops finished passes').toBeNull();

  const back = new VehicleBumps();
  back.hit(7, { ...base, tick: 100, reversing: true });
  expect(back.pose(7, 106)!.pitch, 'reversing: the rear wheels meet the body first and drop the nose').toBeLessThan(0);
  expect(back.pose(7, rearTick + 6)!.pitch, 'then the front wheels lift it').toBeGreaterThan(0);

  const knock = new VehicleBumps();
  knock.hit(3, { ...base, runOver: false, tick: 0 });
  expect(knock.pose(3, 6)!.pitch, 'a frontal knock dips the nose').toBeLessThan(0);

  const pack = new VehicleBumps();
  for (let i = 0; i < 20; i++) pack.hit(1, { ...base, archetype: 'infected.brute', speed: 25, tick: 0 });
  const piled = pack.pose(1, 6)!;
  expect(piled.lift).toBeLessThanOrEqual(bumpTuning.maxLift);
  expect(Math.abs(piled.pitch)).toBeLessThanOrEqual(bumpTuning.maxPitch);
});
