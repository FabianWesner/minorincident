import { fnv1a, Rng } from '../core/Rng';
import { mechanismBeats, swings, reportProfiles, type AudioCue } from '../data/audioCues';

const tau = Math.PI * 2;
type Layer = (time: number, noise: number, body: number, edge: number) => number;
const decay = (time: number, seconds: number) => Math.exp(-time / seconds);
const tone = (hz: number, time: number) => Math.sin(tau * hz * time);

function report(id: string, pitch: number, spread: number): Layer {
  const [hz, length, brightness, peak] = reportProfiles[id];
  const pellets = id === 'action.weapon.shotgun',
    plume = id === 'action.weapon.rocket-launcher';
  // The travelling sound owns sustained motion. Let the launch wash recede before contact.
  const washDuration = 0.37 * spread;
  return (t, noise, body, edge) => {
    const envelope = decay(t, length);
    const crack = decay(t, length * 0.39);
    const snap = edge * brightness * spread * decay(t, 0.008);
    const thud = tone(hz * pitch, t + 0.008 * (1 - decay(t, 0.003))) * envelope;
    const scatter = pellets ? 0.63 * noise * decay(Math.abs(t - 0.022), 0.014) : 0;
    const exhaust = plume ? body * 0.77 * Math.sin(Math.PI * Math.min(1, t / washDuration)) * decay(t, 0.31) : 0;
    const bloom = body * 0.68 * decay(t, length * 2.1) * (1 - decay(t, 0.014));
    const tick = edge * brightness * 0.5 * decay(Math.abs(t - length * 1.6), 0.004);
    return peak * Math.tanh(snap + 0.74 * thud + body * 1.28 * envelope + noise * brightness * crack + scatter + exhaust + bloom + tick);
  };
}

function swing([centre, width, hz, air]: readonly number[], pitch: number): Layer {
  let wind = 0;
  return (t, noise, body, edge) => {
    const rush = Math.exp(-(((t - centre) / width) ** 2));
    const sweep = tone(hz * pitch, t * (1.25 - t / (4 * centre)));
    wind += (0.04 + air * rush) * (body - wind);
    return rush * (2.1 * wind + air * (noise + edge * 0.45) + (hz > 300 ? 0.15 : 0.29) * sweep);
  };
}

function special(name: string, pitch: number): Layer {
  switch (name) {
    case 'ground-slam':
      return (t, n, b) => Math.tanh(0.9 * tone(54, t + 0.009 * (1 - decay(t, 0.01))) + b + n * decay(t, 0.022)) * decay(t, 0.12);
    case 'adrenaline':
      return (t, n) => (tone(88, t) + n * 0.08) * (decay(t, 0.035) + 0.64 * decay(Math.abs(t - 0.12), 0.026));
    case 'corgi-lure':
      return t => 0.33 * tone(1270, t + 0.18 * t * t) * (0.53 + 0.47 * tone(10, t));
    case 'shield-bubble':
      return (t, n, b) => (0.44 * tone(310, t + t * t) + 0.21 * tone(622, t) + b + 0.07 * n) * decay(t, 0.105);
  }
  const ring = name === 'molotov' ? 1840 : name === 'pipe-bomb' ? 315 : 810 * pitch;
  const hiss = /firecracker|smoke/.test(name);
  return (t, noise, body, edge) => {
    const toss = decay(Math.abs(t - 0.106), 0.045) * (body + edge * 0.22);
    const accent = hiss ? noise * 0.21 * decay(t, 0.18) : tone(ring, t) * 0.23 * decay(t, 0.042);
    return toss + accent + edge * decay(t, 0.009);
  };
}

function mechanism(id: string, pitch: number): Layer {
  const beats = mechanismBeats(id);
  return (t, noise, body, edge) => {
    let v = 0;
    for (let i = 0; i < beats.length; i++) {
      const dt = t - beats[i];
      if (dt < 0 || dt > 0.095) continue;
      const hz = (i % 2 ? 729 : 1560) * pitch * (1 + 0.073 * i);
      const tap = tone(hz, dt) * 0.14 + tone(hz * 1.79, dt) * 0.09 + edge * 0.65 + body;
      v += tap * decay(dt, i % 2 ? 0.015 : 0.007) * Math.min(1, dt * 3000);
    }
    return v + 0.25 * noise * decay(Math.abs(t - 0.055), 0.026);
  };
}

function contact(id: string, pitch: number): Layer {
  const car = id.endsWith('.car'),
    hard = id.endsWith('.hard');
  const hz = (car ? 177 : hard ? 642 : 79) * pitch;
  return (t, noise, body, edge) => {
    const hit = (edge * 0.53 + noise * 0.33) * decay(t, 0.012);
    const ring = tone(hz, t + 0.005 * (1 - decay(t, 0.008))) + 0.38 * tone(hz * 2.73, t);
    const rattle = (car || hard) ? (body + edge * 0.24) * decay(Math.abs(t - 0.013), 0.019) : 0;
    const splash = car || hard ? 0 : (body + 0.34 * noise) * decay(Math.abs(t - 0.028), 0.027);
    return Math.tanh(hit + (car || hard ? 0.27 : 0.61) * ring * decay(t, car ? 0.043 : 0.026) + splash + rattle);
  };
}

function reflection(zone: string): Layer {
  const taps =
    zone === 'interior'
      ? [0.046, 0.125, 0.225, 0.363, 0.49]
      : zone === 'cab'
        ? [0.008, 0.021, 0.034]
        : zone === 'street'
          ? [0.056, 0.117]
          : [0.132];
  return (t, noise, body) => {
    let value = 0;
    for (let i = 0; i < taps.length; i++) {
      const age = t - taps[i];
      if (age >= 0) value += (decay(age, 0.044) * Math.min(1, age * 500)) / (i + 1);
    }
    return (body * 1.7 + noise * 0.16) * value;
  };
}

function design(cue: AudioCue, rng: Rng): Layer {
  const id = cue.id.replace(/\.v\d+$/, '');
  const name = id.split('.').at(-1)!;
  const pitch = 0.84 + (fnv1a(id) % 39) / 100;
  if (id.startsWith('tail.')) return reflection(name);
  if (id.startsWith('weapon.impact.')) return contact(id, pitch);
  if (['reload', 'reload-rifle', 'dry', 'pump', 'equip'].includes(id.split('.')[1])) return mechanism(id, pitch);
  if (reportProfiles[id]) return report(id, 0.94 + 0.12 * rng.next(), 0.83 + 0.34 * rng.next());
  if (name === 'minigun-whir') return (t, n, b) => 0.18 * tone(125, t) + 0.08 * tone(375, t) + 0.27 * b + 0.029 * n;
  if (/flame|rocket-whoosh/.test(name)) {
    const rise = name === 'flame-ignite';
    return (t, n, b) => (b + 0.14 * n) * (0.8 + 0.17 * tone(14, t)) * (cue.loop ? 1 : decay(t, rise ? 0.19 : 0.09));
  }
  return swings[name] ? swing(swings[name], pitch) : special(name, pitch);
}

/** Bake once at load. Only native buffer playback, spatial filtering and gain run per voice. */
export function weaponWave(cue: AudioCue, rate: number): Float32Array {
  const rng = new Rng(fnv1a(cue.id), 'foley');
  const layer = design(cue, rng);
  const count = Math.round(cue.duration * rate);
  const blend = cue.loop ? Math.round(rate * 0.015) : 0;
  const samples = new Float32Array(count + blend);
  let body = 0,
    mid = 0;
  const low = 1 - decay(tau * 710, rate),
    high = 1 - decay(tau * 3400, rate);
  for (let i = 0; i < samples.length; i++) {
    const n = rng.next() * 2 - 1;
    body += low * (n - body);
    mid += high * (n - mid);
    const fade = cue.loop ? 1 : Math.min(1, i / (rate * 0.0006), (count - 1 - i) / (rate * 0.018));
    samples[i] = Math.max(-0.96, Math.min(0.96, layer(i / rate, n, body, n - mid))) * fade;
  }
  for (let i = 0; i < blend; i++) {
    const mix = i / blend;
    samples[i] = samples[i] * mix + samples[count + i] * (1 - mix);
  }
  return samples.subarray(0, count);
}
