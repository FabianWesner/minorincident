import { Rng, fnv1a } from '../core/Rng';
import type { AudioCue } from '../data/audioCues';

/**
 * Procedural diesel engine (original, no recordings), built once per context like the weapon bank. The earlier engine
 * cues were plain 80/160 Hz sines that small speakers cannot reproduce (PO 12-16: "What's missing here is engine noise.").
 *
 * The loops (`vehicle.diesel-idle`, `vehicle.diesel-load`) are exactly one second of a four-cylinder firing pattern at
 * `cue.frequency` Hz (32 pulses: eight whole engine cycles), so they repeat seamlessly and playbackRate sets the RPM:
 * every pulse rings a block/exhaust resonance plus a short combustion knock, cylinders differ slightly (the diesel lope).
 * The load layer is brighter (harder knock, higher resonances, turbo whine). `diesel-start` cranks and catches,
 * `diesel-stop` runs down and shudders.
 */
const tau = 2 * Math.PI;
const lope = [1, 0.8, 0.93, 0.74];

interface Voice {
  /** Pulse amplitude envelope decay (1/s). */
  decay: number;
  /** Resonances (Hz) and their weights. */
  ring: readonly (readonly [number, number])[];
  /** Combustion knock (filtered noise per pulse) weight and decay (1/s). */
  knock: number;
  knockDecay: number;
  /** Steady low rumble (fundamental + second harmonic). */
  rumble: number;
  /** Turbo whine (Hz, weight). */
  whine?: readonly [number, number];
}
const idle: Voice = { decay: 38, ring: [[96, 0.55], [192, 0.35], [352, 0.22]], knock: 0.32, knockDecay: 140, rumble: 0.28 };
const load: Voice = {
  decay: 30,
  ring: [[128, 0.45], [256, 0.4], [544, 0.3], [992, 0.12]],
  knock: 0.55,
  knockDecay: 110,
  rumble: 0.3,
  whine: [1760, 0.035],
};

/** One firing pulse train over `samples`, `pulseHz` (constant or per-sample function), returns the summed voice. */
function render(samples: Float32Array, sampleRate: number, voice: Voice, pulseAt: (i: number) => number, level: (t: number) => number, rng: Rng) {
  let lastPulse = -1,
    sincePulse = 1,
    pulse = 0,
    hp = 0,
    lp = 0,
    phase = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate,
      hz = pulseAt(i);
    phase += hz / sampleRate;
    const index = Math.floor(phase);
    if (index !== lastPulse) {
      lastPulse = index;
      sincePulse = 0;
      pulse = lope[((index % 4) + 4) % 4]!;
    } else sincePulse += 1 / sampleRate;
    const envelope = pulse * Math.exp(-sincePulse * voice.decay);
    let value = 0;
    for (const [f, w] of voice.ring) value += Math.sin(tau * f * sincePulse) * w * envelope;
    // High-passed noise burst: the diesel clatter.
    const n = rng.next() * 2 - 1;
    lp += 0.35 * (n - lp);
    hp = n - lp;
    value += hp * voice.knock * pulse * Math.exp(-sincePulse * voice.knockDecay);
    value += voice.rumble * (Math.sin(tau * phase) * 0.6 + Math.sin(tau * 2 * phase) * 0.4) * 0.5;
    if (voice.whine) value += Math.sin(tau * voice.whine[0] * t) * voice.whine[1];
    samples[i] = value * level(t);
  }
}

export function engineWave(cue: AudioCue, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(cue.duration * sampleRate)),
    rng = new Rng(fnv1a(cue.id), 'engine-synthesis'),
    layer = cue.id.split('.').at(-1),
    f = cue.frequency;
  if (layer === 'diesel-start') {
    // Starter whine and slow cranking (0-0.55 s), then the engine catches and settles to idle.
    const catchAt = 0.55;
    render(samples, sampleRate, idle, i => {
      const t = i / sampleRate;
      return t < catchAt ? 9 + 6 * (t / catchAt) : f * (1 + 0.35 * Math.exp(-(t - catchAt) * 5));
    }, t => (t < catchAt ? 0.45 : 1) * Math.min(1, t * 40, (cue.duration - t) * 12), rng);
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      if (t < catchAt + 0.05) samples[i] += Math.sin(tau * (420 + 90 * t) * t) * 0.06 * Math.min(1, (catchAt + 0.05 - t) * 20);
    }
  } else if (layer === 'diesel-stop') {
    // Fuel cut: the pulses slow to a stop with a last shudder.
    render(samples, sampleRate, idle, i => {
      const t = i / sampleRate;
      return Math.max(4, f * Math.exp(-t * 2.6));
    }, t => Math.max(0, 1 - t / cue.duration) * Math.min(1, t * 60), rng);
  } else {
    render(samples, sampleRate, layer === 'diesel-load' ? load : idle, () => f, () => 1, rng);
    // Every periodic part (pulses, rumble, whine) completes whole cycles in the second, so the loop joins seamlessly;
    // the clatter is noise and has no seam to hear.
  }
  // Normalise to a common peak so the mixer gains stay meaningful.
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < samples.length; i++) samples[i]! /= peak / 0.8;
  return samples;
}
