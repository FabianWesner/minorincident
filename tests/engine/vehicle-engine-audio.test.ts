// PO 12-16 (L9 APC drive): "What's missing here is engine noise." The engine cues were 80/160 Hz sines that small
// speakers cannot play; the diesel is now synthesised with audible harmonics and its pitch follows a geared RPM.
import { expect, test } from 'vitest';
import { audioCues } from '../../src/data/audioCues';
import { engineWave } from '../../src/audio/engineSynthesis';
import { drivetrain, engineMix, engineRpm } from '../../src/audio/vehicleEngine';

test('idle at a standstill, RPM climbs through each gear and dips at every upshift', () => {
  expect(engineRpm(0)).toEqual({ rpm: drivetrain.idleRpm, gear: 0 });
  let last = engineRpm(0);
  let shifts = 0;
  for (let v = 0.1; v <= 20; v += 0.1) {
    const now = engineRpm(v);
    if (now.gear === last.gear) expect(now.rpm).toBeGreaterThanOrEqual(last.rpm);
    else {
      shifts++;
      expect(now.gear).toBe(last.gear + 1);
      expect(now.rpm, `shift at ${v.toFixed(1)} m/s drops the revs`).toBeLessThan(last.rpm - 600);
    }
    expect(now.rpm).toBeLessThanOrEqual(drivetrain.shiftHighRpm);
    last = now;
  }
  expect(shifts).toBe(3);
});

test('pitch (playback rate) follows RPM; level and the bright load layer rise with revs and acceleration', () => {
  const idle = engineMix(0, 0),
    cruise = engineMix(4, 0),
    pulling = engineMix(4, 1);
  expect(idle.rate).toBeCloseTo(drivetrain.idleRpm / drivetrain.loopRpm);
  expect(cruise.rate).toBeGreaterThan(idle.rate);
  expect(cruise.rate).toBeCloseTo(engineRpm(4).rpm / drivetrain.loopRpm);
  expect(pulling.rate).toBe(cruise.rate);
  expect(pulling.idle + pulling.drive).toBeGreaterThan(cruise.idle + cruise.drive);
  expect(pulling.drive).toBeGreaterThan(cruise.drive);
  expect(idle.idle + idle.drive, 'idle is audible').toBeGreaterThan(0.5);
  expect(idle.idle).toBeGreaterThan(idle.drive);
  // The shift dip lowers the level for a moment, never the pitch.
  const dipped = engineMix(10, 0.5, 1);
  expect(dipped.rate).toBe(engineMix(10, 0.5).rate);
  expect(dipped.idle + dipped.drive).toBeLessThan(engineMix(10, 0.5).idle + engineMix(10, 0.5).drive);
});

test('the diesel loops carry their energy where speakers play it and join seamlessly', () => {
  const rate = 24_000;
  for (const id of ['vehicle.diesel-idle', 'vehicle.diesel-load']) {
    const cue = audioCues[id]!;
    expect(cue.loop).toBe(true);
    const wave = engineWave(cue, rate);
    expect(wave.length).toBe(rate);
    // Energy above 150 Hz (first difference as a crude high-pass) is a real share of the signal, unlike the old sine.
    let all = 0,
      high = 0;
    for (let i = 1; i < wave.length; i++) {
      all += wave[i]! ** 2;
      high += (wave[i]! - wave[i - 1]!) ** 2;
    }
    expect(high / all, id).toBeGreaterThan(0.02);
    // Seam: the jump from the last sample to the first is no larger than a typical step inside the loop.
    let steps = 0;
    for (let i = 1; i < wave.length; i++) steps += Math.abs(wave[i]! - wave[i - 1]!);
    expect(Math.abs(wave[0]! - wave.at(-1)!), id).toBeLessThan((steps / wave.length) * 6);
  }
});
