import { Rng, fnv1a } from '../core/Rng';
import type { AudioCue } from '../data/audioCues';

/**
 * Original procedural emergency-vehicle cues (self-made, MIT): a US-style wail/yelp siren loop and an air-brake release
 * hiss. Both are synthesised into the cached `vehicle-engine` procedural bank at runtime (no recordings).
 *
 * The siren loop is 4.4 s: one slow wail sweep (2.8 s) then five fast yelp sweeps (5 x 0.32 s). Every pitch segment is
 * one complete cosine cycle from 600 Hz to 1420 Hz and back, and the analytic phase closes at exactly 4444 cycles, so
 * the loop joins with matching phase, pitch and amplitude (no click/zipper at the seam).
 */
export const sirenWailS = 2.8,
  sirenYelpCycleS = 0.32,
  sirenYelpCycles = 5,
  sirenYelpS = sirenYelpCycleS * sirenYelpCycles,
  sirenDurationS = sirenWailS + sirenYelpS,
  sirenLowHz = 600,
  sirenHighHz = 1420;

const sweep = sirenHighHz - sirenLowHz;
const tau = 2 * Math.PI;

/** Siren pitch (Hz) at `t` seconds; periodic over the loop, continuous with zero slope at every join. */
export function fireSirenHz(t: number): number {
  const u = ((t % sirenDurationS) + sirenDurationS) % sirenDurationS;
  const v = u < sirenWailS ? u : u - sirenWailS,
    period = u < sirenWailS ? sirenWailS : sirenYelpCycleS;
  return sirenLowHz + sweep * (0.5 - 0.5 * Math.cos((tau * v) / period));
}

/** Unwrapped analytic phase (cycles) at `t`; exactly integer cycles at the loop duration. */
export function fireSirenCycles(t: number): number {
  if (t <= sirenWailS) return sirenLowHz * t + sweep * (t / 2 - (sirenWailS / (4 * Math.PI)) * Math.sin((tau * t) / sirenWailS));
  const v = t - sirenWailS;
  return (
    (sirenLowHz + sweep / 2) * sirenWailS +
    sirenLowHz * v +
    sweep * (v / 2 - (sirenYelpCycleS / (4 * Math.PI)) * Math.sin((tau * v) / sirenYelpCycleS))
  );
}
/** Wrapped loop phase (cycles) at `t` seconds. */
export function fireSirenPhase(t: number): number {
  const u = ((t % sirenDurationS) + sirenDurationS) % sirenDurationS;
  return fireSirenCycles(u);
}

/** Additive mechanical-siren waveform: fundamental plus decaying upper harmonics, normalised and loop-seamless. */
export function fireSirenWave(cue: AudioCue, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(cue.duration * sampleRate)),
    harmonics = [1, 0.45, 0.3, 0.2, 0.13, 0.085],
    mod = 0.04;
  let peak = 0;
  // Analytic phase closes the loop at exactly 4444 cycles; scale the cue duration phase so any authored loop length
  // still ends on a whole cycle.
  const cycles = fireSirenCycles(cue.duration);
  const scale = Math.round(cycles) / (cycles || 1);
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate,
      phase = fireSirenPhase(t) * scale,
      wobble = 1 + mod * Math.sin((tau * 2 * t) / cue.duration);
    let value = 0;
    for (let k = 0; k < harmonics.length; k++) value += harmonics[k]! * Math.sin(tau * phase * (k + 1));
    samples[i] = value * wobble;
    peak = Math.max(peak, Math.abs(samples[i]!));
  }
  if (peak > 0)
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i]! / peak) * 0.8;
  return samples;
}

/** One-shot compressed-air brake release: burst noise + low reservoir thump, fast attack, smooth tail to silence. */
export function airBrakeWave(cue: AudioCue, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(cue.duration * sampleRate)),
    rng = new Rng(fnv1a(cue.id), 'air-brake'),
    fadeIn = 0.008,
    fadeOut = 0.12;
  let lp = 0,
    peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate,
      n = rng.next() * 2 - 1;
    lp += 0.24 * (n - lp);
    const hiss = n - lp,
      envelope =
        Math.min(1, t / fadeIn) * (0.62 * Math.exp(-t * 5.5) + 0.38 * Math.exp(-t * 1.8)) * Math.max(0, Math.min(1, (cue.duration - t) / fadeOut)),
      thump = (Math.sin(tau * 108 * t) * 0.22 + Math.sin(tau * 221 * t) * 0.1) * Math.exp(-t * 28);
    const value = (hiss * 0.85 + (n - lp * 0.5) * 0.15 + thump) * envelope;
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  if (peak > 0)
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i]! / peak) * 0.8;
  // Exact zero endpoints keep the one-shot free of start/stop clicks.
  samples[0] = 0;
  samples[samples.length - 1] = 0;
  return samples;
}
