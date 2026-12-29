import { fnv1a, Rng } from '../core/Rng';
import type { AudioCue } from '../data/audioCues';

// Fundamental, open-mouth resonances (Hz), turbulent fraction and syllable count.
type Throat = readonly [number, number, number, number, number];
const throats: Record<string, Throat> = {
  runner: [112, 610, 1420, 0.34, 1],
  sprinter: [149, 740, 1830, 0.46, 2],
  crawler: [81, 420, 1630, 0.62, 2],
  brute: [62, 375, 860, 0.24, 1],
  butcher: [75, 560, 1030, 0.26, 2],
  screamer: [313, 1050, 2620, 0.17, 1],
  bloated: [76, 325, 750, 0.42, 4],
  firefighter: [93, 490, 1090, 0.69, 2],
  hazmat: [124, 370, 1250, 0.78, 1],
  riot: [85, 520, 1350, 0.39, 2],
  armored: [69, 415, 950, 0.38, 2],
  nurse: [186, 680, 2150, 0.4, 1],
  alpha: [68, 440, 1040, 0.21, 1],
  dog: [144, 635, 1590, 0.32, 2],
  lion: [57, 310, 730, 0.31, 1],
  gorilla: [89, 355, 770, 0.18, 3],
  elephant: [326, 825, 1610, 0.12, 1],
  monkey: [506, 1270, 2640, 0.2, 4],
  flamingo: [382, 890, 2020, 0.38, 3],
  zebra: [238, 740, 1840, 0.28, 2],
};
const tau = Math.PI * 2;
const bell = (x: number) => Math.sin(Math.PI * Math.max(0, Math.min(1, x)));

// Damped vocal-tract resonance. Move its centre as the jaw opens, at control rate.
function resonance(rate: number, bandwidth: number) {
  const r = Math.exp((-Math.PI * bandwidth) / rate);
  let y = 0,
    prev = 0,
    a = 0;
  return (input: number, hz: number, index: number) => {
    if (!(index % 32)) a = 2 * r * Math.cos((tau * hz) / rate);
    const next = input * (1 - r) + a * y - r * r * prev;
    prev = y;
    y = next;
    return y;
  };
}

function call(out: Float32Array, start: number, length: number, rate: number, rng: Rng, name: string, state: string) {
  const [base, first, second, air, beats] = throats[name] ?? throats.runner;
  const dying = state === 'death' || state === 'down';
  const breath = state === 'chase' || (state === 'tell' && name === 'screamer');
  const sharp = ['attack', 'hurt', 'alert', 'stagger'].includes(state);
  const pain = state === 'hurt' || state === 'stagger';
  const notice = state === 'alert' || state === 'tell';
  // Keep the high trumpet for a charge. Repeated damage and pursuit get a low exhalation.
  const rumble = name === 'elephant' && (pain || breath || dying);
  const brass = name === 'elephant' && !rumble;
  const bird = name === 'flamingo';
  const bark = name === 'dog';
  const cat = name === 'lion';
  const pitch = (rumble ? 72 : base) * (0.88 + rng.next() * 0.24) * (sharp ? 1.28 : state === 'idle' ? 0.81 : 1);
  const chest = resonance(rate, 91),
    mouth = resonance(rate, 184),
    rasp = resonance(rate, 480);
  const vibrato = 4 + rng.next() * 5;
  let cycle = 0,
    jitter = 1,
    sub = 1,
    noise = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate,
      x = i / length;
    const jaw = bell(Math.pow(x, pain ? 0.31 : sharp ? 0.48 : notice ? 0.68 : 1.12));
    const gape = dying ? 1 - x : notice ? Math.min(1, x * 2.4) : pain ? 0.95 - 0.4 * x : jaw;
    const syllable = bell(((x + 0.026 * Math.sin(tau * x)) * (breath ? 2 : beats)) % 1);
    const bend = dying ? 1.47 - 1.12 * x : pain ? 1.76 - 1.35 * Math.sqrt(x) : notice ? 0.58 + 1.03 * x : 0.78 + 0.41 * jaw;
    const animalBend = brass
      ? 0.45 + 1.35 * jaw
      : bird
        ? 0.94 + 0.38 * syllable
        : bark
          ? 1.62 - ((x * beats) % 1)
          : name === 'monkey'
            ? 0.65 + 0.72 * syllable
            : bend;
    cycle += (pitch / rate) * jitter * animalBend * (1 + 0.058 * Math.sin(tau * vibrato * t));
    if (cycle >= 1) {
      cycle -= 1;
      sub = -sub;
      jitter = 1 + (rng.next() - 0.5) * (brass || bird ? 0.025 : base > 200 ? 0.08 : 0.45);
    }
    const hiss = rng.next() * 2 - 1;
    noise += 0.24 * (hiss - noise);
    const folds = (Math.exp(-cycle * 17) - 0.059) * (1 + sub * 0.39);
    const drive = folds * (breath ? 0.07 : dying ? 1 - x : 1) + noise * (breath ? 1.7 : cat ? 0.85 : air * (pain ? 1.8 : 1));
    let sound =
      chest(drive, first * (0.55 + 0.53 * gape), i) +
      mouth(drive, second * (pain ? 1.52 : notice ? 0.83 + 0.44 * x : 1.18 - 0.31 * gape), i) * 1.25 +
      rasp(hiss, 2900 - 750 * x, i) * (breath ? 0.26 : 0.085);
    if (brass || bird) {
      const buzz = Math.sin(tau * cycle + (brass ? 1.42 : 0.67) * Math.sin(tau * cycle * 2));
      sound = sound * 0.29 + buzz * 0.19 + noise * 0.08;
    }
    if (cat || rumble) sound += noise * 0.16 * (1 + Math.sin(tau * 28 * t));
    const pulse = beats === 1 && !breath ? 0.91 : (bark ? 0.01 : 0.13) + 0.87 * syllable;
    const release = pain ? Math.exp(-x * 3.4) : dying ? 0.62 + 0.38 * Math.cos(tau * (x + 0.25)) : 1;
    out[start + i] += Math.tanh(sound * 2.4) * pulse * jaw * release;
  }
}

// A heavy contact followed by uneven, much smaller wet pops or hard fragments.
function contact(out: Float32Array, rate: number, rng: Rng, id: string) {
  const stamp = /down|pound|stampede|gorilla|step|slam|impact/.test(id);
  const dry = stamp || /bone|rip|footstep|armored|riot/.test(id);
  const count = stamp ? 3 : dry ? 6 : 19;
  const wet = !dry && !id.includes('throw-whoosh');
  for (let j = 0; j < count; j++) {
    const start = Math.floor(out.length * (stamp ? j / count : j === 0 ? 0 : rng.next() ** 1.5 * 0.84));
    const hz = stamp ? 61 : (dry ? 620 : j ? 240 : 88) * (0.65 + rng.next());
    let low = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate;
      low += (dry ? 0.42 : 0.08) * (rng.next() * 2 - 1 - low);
      out[i] +=
        (Math.sin(tau * hz * t * (1 + t * (stamp ? -1 : wet ? 18 : 7))) * (wet && j ? 0.31 : 0.45) + low) *
        Math.exp(-t * (stamp ? 23 : wet ? 56 : 88)) *
        Math.min(1, t * 850);
    }
  }
}

// The hull's side of a vehicle contact (PO 2026-12-15: run-overs must be heard from the cab): a low chassis thump that
// drops in pitch, a few dry bone cracks right on it, and for a run-over the rear axle's second, smaller thump.
function chassis(out: Float32Array, rate: number, rng: Rng, axles: 1 | 2) {
  const thumps: readonly (readonly [number, number])[] =
    axles === 2
      ? [
          [0, 1],
          [0.3, 0.7],
        ]
      : [[0, 0.85]];
  for (const [at, amp] of thumps) {
    const start = Math.floor(at * rate);
    let phase = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate;
      phase += (tau * (38 + 34 * Math.exp(-t * 30))) / rate;
      out[i] += Math.sin(phase) * amp * 0.9 * Math.exp(-t * 16) * Math.min(1, t * 600);
    }
    for (let j = 0; j < 4; j++) {
      const crack = start + Math.floor((0.004 + rng.next() * 0.05) * rate);
      let low = 0;
      for (let i = crack; i < Math.min(out.length, crack + Math.floor(0.03 * rate)); i++) {
        const t = (i - crack) / rate;
        low += 0.55 * (rng.next() * 2 - 1 - low);
        out[i] += low * amp * 0.5 * Math.exp(-t * 140);
      }
    }
  }
}

// Match the old voice bank at equal cue gain. Breaths have a higher
// sustained level than short calls. Leave physical impacts at their own peak.
function voiceTrimDb(kind: string, family: string, action?: string) {
  const state = action ?? family;
  if (state === 'chase') return -8;
  if (state === 'alert') return -7.5;
  if (kind === 'telegraph' || state === 'tell') return -5.3;
  if (state === 'vocal' || state === 'idle') return -4;
  return -5;
}

export function infectedWave(cue: AudioCue, rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(cue.duration * rate));
  const rng = new Rng(fnv1a(cue.id), 'throat');
  const id = cue.id.replace(/\.v\d+$/, '');
  const [kind, family, action] = id.split('.');
  const crowd = family === 'horde';
  const impact = /^(gore|vehicle|footstep)\.|\.(bite|step|impact|rip|slam|pound|stampede|throw-whoosh)$/.test(id);
  if (id === 'mega.throw-whoosh') {
    call(out, 0, out.length, rate, rng, 'brute', 'chase');
  } else if (!impact) {
    const name =
      kind === 'screamer' || id === 'telegraph.alpha.roar'
        ? 'screamer'
        : kind === 'mega'
          ? 'alpha'
          : family === 'lioness'
            ? 'lion'
            : family;
    const state = kind === 'telegraph' ? 'tell' : kind === 'mega' ? 'attack' : (action ?? (family === 'vocal' ? 'idle' : family));
    if (crowd) {
      for (const throat of ['brute', 'runner', 'nurse', 'crawler', 'riot', 'sprinter']) {
        const start = Math.floor(rng.next() * out.length * 0.4);
        call(out, start, Math.floor(out.length * (0.38 + rng.next() * 0.22)), rate, rng, throat, 'idle');
      }
    } else call(out, 0, out.length, rate, rng, name, state);
  }
  if ((impact && id !== 'mega.throw-whoosh') || /\.(down|gorilla\.roar|riot|armored)$/.test(id)) contact(out, rate, rng, id);
  if (cue.chassisThumps) chassis(out, rate, rng, cue.chassisThumps);
  let peak = 0.001;
  for (let i = 0; i < out.length; i++) {
    out[i] *= Math.min(1, i / (0.003 * rate), (out.length - 1 - i) / (0.018 * rate));
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const peakLimit = 0.61;
  const gain = (peakLimit / peak) * (impact ? 1 : 10 ** (voiceTrimDb(kind, family, action) / 20));
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}
