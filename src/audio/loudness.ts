import type { AudioCue } from '../data/audioCues';

const step = 1 / 40;
const curves = new WeakMap<AudioBuffer, Map<string, Float32Array>>();

/** The course of a recording, 40 values a second: 1 for its loud syllables, 0 for its pauses. */
export function loudnessCurve(samples: Float32Array, rate: number, offset: number, duration: number): Float32Array {
  const width = Math.max(1, Math.round(rate * step)),
    first = Math.round(offset * rate),
    curve = new Float32Array(Math.max(1, Math.ceil((duration * rate) / width)));
  for (let k = 0; k < curve.length; k++) {
    let sum = 0;
    const from = first + k * width,
      to = Math.min(samples.length, from + width);
    for (let i = from; i < to; i++) sum += samples[i] * samples[i];
    curve[k] = Math.sqrt(sum / width);
  }
  const loud = curve.slice().sort()[Math.floor(0.92 * (curve.length - 1))];
  if (loud > 0) for (let k = 0; k < curve.length; k++) curve[k] = Math.min(1, Math.max(0, (curve[k] / loud - 0.08) / 0.92));
  return curve;
}
/** How loud a cue is at this second of it, 0 to 1. */
export function loudness(cue: AudioCue, buffer: AudioBuffer, second: number): number {
  let known = curves.get(buffer);
  if (!known) curves.set(buffer, (known = new Map()));
  let curve = known.get(cue.id);
  if (!curve) known.set(cue.id, (curve = loudnessCurve(buffer.getChannelData(0), buffer.sampleRate, cue.offset, cue.duration)));
  const at = Math.max(0, second / step - 0.5),
    k = Math.floor(at),
    a = curve[k] ?? 0,
    b = curve[k + 1] ?? 0;
  return a + (b - a) * (at - k);
}
