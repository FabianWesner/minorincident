import '../../src/levels/audio';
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

test('fire-engine siren/air-brake synthesis loops cleanly and parameter curves are step-bounded', async () => {
  const { audioCues } = await import('../../src/data/audioCues');
  const { airBrakeWave, fireSirenCycles, fireSirenHz, fireSirenWave, sirenHighHz, sirenLowHz } = await import(
    '../../src/audio/sirenSynthesis'
  );
  const { emergencyEngineSlew, emergencyEngineStart, stepEmergencyEngine } = await import('../../src/audio/emergencyEngine');
  const sirenCue = audioCues['vehicle.fire-siren']!,
    brakeCue = audioCues['vehicle.air-brake']!;
  expect(sirenCue.loop).toBe(true);
  expect(brakeCue.loop).toBe(false);
  // Seamless siren loop: whole-cycle analytic phase and a seam step no larger than the loop's typical step.
  const cycles = fireSirenCycles(sirenCue.duration);
  expect(cycles).toBeCloseTo(Math.round(cycles), 9);
  for (const rate of [24_000, 48_000]) {
    const wave = fireSirenWave(sirenCue, rate);
    expect(wave.length).toBe(Math.ceil(sirenCue.duration * rate));
    let peak = 0,
      steps = 0;
    for (let i = 0; i < wave.length; i++) {
      peak = Math.max(peak, Math.abs(wave[i]!));
      if (i) steps += Math.abs(wave[i]! - wave[i - 1]!);
    }
    expect(peak).toBeGreaterThan(0.7);
    expect(peak).toBeLessThanOrEqual(0.81);
    expect(Math.abs(wave[0]! - wave[wave.length - 1]!)).toBeLessThan((steps / wave.length) * 6);
  }
  // Pitch sweeps are continuous and bounded per 60 Hz frame (the fast yelp sweep sets the bound).
  let previous = fireSirenHz(0),
    maxPitchStep = 0;
  for (let frame = 1; frame <= 60 * 9; frame++) {
    const hz = fireSirenHz(frame / 60);
    expect(hz).toBeGreaterThanOrEqual(sirenLowHz - 1e-6);
    expect(hz).toBeLessThanOrEqual(sirenHighHz + 1e-6);
    maxPitchStep = Math.max(maxPitchStep, Math.abs(hz - previous));
    previous = hz;
  }
  expect(maxPitchStep).toBeLessThan(((sirenHighHz - sirenLowHz) * Math.PI) / (0.32 * 60) + 0.5);
  // Air-brake hiss is a clean one-shot: zero endpoints, bounded peak, decaying tail.
  const brake = airBrakeWave(brakeCue, 24_000);
  expect(brake.length).toBe(Math.ceil(brakeCue.duration * 24_000));
  expect(brake[0]).toBe(0);
  expect(brake.at(-1)).toBe(0);
  let brakePeak = 0,
    early = 0,
    late = 0;
  for (let i = 0; i < brake.length; i++) {
    expect(Number.isFinite(brake[i]!)).toBe(true);
    brakePeak = Math.max(brakePeak, Math.abs(brake[i]!));
    if (i < brake.length * 0.15) early += brake[i]! ** 2;
    if (i > brake.length * 0.7) late += brake[i]! ** 2;
  }
  expect(brakePeak).toBeGreaterThan(0.7);
  expect(late / brake.length).toBeLessThan(early / (brake.length * 0.15));
  // Engine rig curve: accelerate through both upshifts and brake back down; slew limits hold every frame.
  const rig = emergencyEngineStart(0),
    dt = 1 / 60;
  let prevRate = rig.rate,
    prevIdle = rig.idle,
    prevDrive = rig.drive,
    maxRateStep = 0,
    maxIdleStep = 0,
    maxDriveStep = 0,
    maxRate = rig.rate;
  for (let frame = 1; frame <= 60 * 8; frame++) {
    const t = frame * dt,
      speed = t <= 4 ? (t / 4) * 9 : t <= 5.5 ? 9 : Math.max(0, 9 * (1 - (t - 5.5) / 2.5)),
      throttle = 0.2 + 0.25 * Math.min(1, speed / 9) + (speed > 0.5 && t <= 4 ? 0.45 : 0);
    stepEmergencyEngine(rig, speed, throttle, dt);
    maxRateStep = Math.max(maxRateStep, Math.abs(rig.rate - prevRate));
    maxIdleStep = Math.max(maxIdleStep, Math.abs(rig.idle - prevIdle));
    maxDriveStep = Math.max(maxDriveStep, Math.abs(rig.drive - prevDrive));
    maxRate = Math.max(maxRate, rig.rate);
    prevRate = rig.rate;
    prevIdle = rig.idle;
    prevDrive = rig.drive;
  }
  expect(maxRateStep).toBeLessThanOrEqual(emergencyEngineSlew.rate * dt + 1e-9);
  expect(maxIdleStep).toBeLessThanOrEqual(emergencyEngineSlew.idle * dt + 1e-9);
  expect(maxDriveStep).toBeLessThanOrEqual(emergencyEngineSlew.drive * dt + 1e-9);
  expect(maxRate).toBeGreaterThan(1.5);
  const easy = emergencyEngineStart(4),
    hard = emergencyEngineStart(4);
  for (let i = 0; i < 120; i++) {
    stepEmergencyEngine(easy, 4, 0.1, dt);
    stepEmergencyEngine(hard, 4, 1, dt);
  }
  expect(hard.idle + hard.drive).toBeGreaterThan(easy.idle + easy.drive);
});
