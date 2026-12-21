import { appearanceSample } from '../../../data/crowdAppearance';

/** What happens to one figure and around it this frame. Presentation reads
 * these from the snapshot; nothing here ever feeds back into the sim. */
export interface EmotionCues {
  /** Presentation seconds (tick / 60). Equal times hold the face still. */
  time: number;
  /** Health fraction 0..1. A drop between frames is a hit. */
  health: number;
  dead?: boolean;
  /** Knocked down, downed or crawling. */
  down?: boolean;
  /** Metres to the nearest living threat (Infinity: none). */
  threat?: number;
  /** Living threats within 4 m. */
  threats?: number;
  /** Held, grabbed or bitten. */
  grabbed?: boolean;
  /** The sim's own panic flag (fleeing, cowering, taking cover). */
  frightened?: boolean;
  attacking?: boolean;
  aiming?: boolean;
  running?: boolean;
  /** Carrying a load, escorting or being escorted. */
  carrying?: boolean;
  talking?: boolean;
  /** A rescue, delivery or completed objective. */
  relief?: boolean;
  /** Seconds since an ally died within sight (Infinity: none). */
  loss?: number;
  /** Seconds since a blast or fire flare within reach (Infinity: none). */
  blast?: number;
  /** -1..1 horizontal direction of the figure's attention target. */
  glance?: number;
  /** Presented heading (radians); a quick head turn carries a blink. */
  yaw?: number;
}

/** The blended face, independent of how a figure draws it. */
export interface Face {
  /** Lid opening: 0 closed, ~0.92 relaxed, up to 1.25 wide. Blinks excluded. */
  lids: number;
  /** One-sided squint, -1..1. */
  asym: number;
  /** Inner brow raise (fear, grief, pain), 0..1. */
  worry: number;
  /** Lowered, drawn-in brows (effort, anger, focus), 0..1. */
  knit: number;
  /** Whole-brow lift, -1..1. */
  lift: number;
  /** Jaw opening, 0..1. */
  open: number;
  /** Mouth stretch (grimace, wince), 0..1. */
  width: number;
  /** Mouth corners: -1 frown .. 1 smile. Never above 0 in danger or death. */
  corner: number;
  /** Bared teeth, 0..1. */
  teeth: number;
  /** Eye direction, -1..1. */
  gazeX: number;
  gazeY: number;
  /** Blink closure on top of the lids, 0..1. */
  blink: number;
  /** True while a smile would be wrong: danger, pain, grief, death. */
  guarded: boolean;
}

export type Mood = 'fear' | 'pain' | 'effort' | 'alert' | 'relief' | 'grief' | 'fatigue';

function clamp(x: number, a = 0, b = 1) {
  return x < a ? a : x > b ? b : x;
}
function unit(id: number, channel: number) {
  return (appearanceSample(id, channel) % 10007) / 10006;
}
/** 1 at the event, a fast rise, an exponential tail of `tail` seconds. */
function impulse(age: number, tail: number) {
  if (!(age >= 0) || age > tail * 5) return 0;
  return Math.min(1, age / 0.05) * Math.exp(-age / tail);
}

/** Stable per-figure temperament: two figures in the same moment react
 * differently, and the same figure reacts the same way every run. */
export function temperament(id: number) {
  return {
    nervous: 0.7 + 0.6 * unit(id, 40),
    stoic: 0.6 + 0.4 * unit(id, 41),
    temper: 0.75 + 0.5 * unit(id, 42),
    cheer: unit(id, 43),
    /** Mean seconds between blinks. */
    blinkGap: 2.4 + 3.2 * unit(id, 44),
    /** Resting lid opening and brow height. */
    lids: 0.86 + 0.12 * unit(id, 45),
    brow: (unit(id, 46) - 0.5) * 0.3,
    asym: (unit(id, 47) - 0.5) * 0.5,
  };
}

// Rise and fall rates per second. Fear and grief linger, pain stings and
// fades, effort follows the action closely.
const rates: Record<Mood, [rise: number, fall: number]> = {
  fear: [7, 0.8],
  pain: [18, 1.1],
  effort: [12, 3.2],
  alert: [9, 0.55],
  relief: [3, 0.3],
  grief: [2.5, 0.09],
  fatigue: [0.35, 0.18],
};
const moods = Object.keys(rates) as Mood[];
const alarmRange = 25;
const alarmHold = 20;

/** One figure's continuous emotional state with short reactive layers.
 * Deterministic given the figure id and its cue sequence. */
export class Emotion {
  readonly traits;
  readonly state: Record<Mood, number> = { fear: 0, pain: 0, effort: 0, alert: 0, relief: 0, grief: 0, fatigue: 0 };
  private last = NaN;
  private health = 1;
  private sting = 0;
  private exertion = 0;
  private hitAt = -Infinity;
  private gaspAt = -Infinity;
  private gruntAt = -Infinity;
  private diedAt = Infinity;
  private attacking = false;
  private near = false;
  /** Peak fear of the current scare; relief follows when it passes. */
  private scare = 0;
  private easedAt = -Infinity;
  /** Last time anything alarming was around (threat within sight range, panic, blast, death). */
  private alarmAt = -Infinity;
  private blinkAt: number;
  private blinks = 0;
  private blinkDepth = 1;
  private lastYaw = NaN;
  private lookAt = 0;
  private looks = 0;
  private lookX = 0;
  private lookY = 0;
  private readonly face: Face = {
    lids: 1,
    asym: 0,
    worry: 0,
    knit: 0,
    lift: 0,
    open: 0,
    width: 0,
    corner: 0,
    teeth: 0,
    gazeX: 0,
    gazeY: 0,
    blink: 0,
    guarded: false,
  };
  constructor(readonly id: number) {
    this.traits = temperament(id);
    this.blinkAt = this.traits.blinkGap * unit(id, 48);
  }

  /** The strongest current mood, for reports and debugging. */
  dominant(): Mood | 'calm' | 'dead' {
    if (this.diedAt < Infinity) return 'dead';
    let best: Mood | 'calm' = 'calm',
      value = 0.2;
    // Alertness is arousal under the other moods: it names the face only alone.
    for (const m of moods) {
      const v = this.state[m] * (m === 'alert' ? 0.8 : 1);
      if (v > value) {
        value = v;
        best = m;
      }
    }
    return best;
  }

  update(c: EmotionCues): Face {
    const t = c.time;
    const dt = t - this.last;
    const first = !(dt >= 0) || dt > 1.5;
    this.last = t;
    if (dt === 0) return this.face;
    const step = first ? 0 : dt;
    const tr = this.traits;
    // Death is absorbing until the figure is alive again (checkpoint retry).
    // Re-equipping can lower max HP before current HP. Fractional powers need a non-negative deficit.
    const health = clamp(c.health);
    if (c.dead || health <= 0) {
      if (this.diedAt === Infinity) this.diedAt = first ? t - 10 : t;
    } else if (this.diedAt < Infinity) this.reset(t);
    // A health drop is a hit: a sting of pain and a flinch.
    if (!first && health < this.health - 0.004) {
      const lost = this.health - health;
      this.sting = Math.max(this.sting, clamp(0.55 + lost * 5));
      this.hitAt = t;
    }
    this.health = health;
    this.sting *= Math.exp(-step / 0.9);
    const threat = c.threat ?? Infinity;
    const proximity = clamp((9 - threat) / 7.5);
    const crowd = clamp(((c.threats ?? 0) - 1) / 4);
    const shock = impulse(c.blast ?? Infinity, 1.2);
    const loss = impulse(c.loss ?? Infinity, 6);
    const danger = Math.max(proximity, crowd * 0.85, c.grabbed ? 1 : 0, c.frightened ? 0.7 : 0, shock * 0.9);
    // Smiles stay away while a threat is within sight range (25 m), the figure
    // panics or is grabbed, and for 20 s after a blast or a death nearby.
    if (threat < alarmRange || c.frightened || c.grabbed) this.alarmAt = t;
    this.alarmAt = Math.max(this.alarmAt, t - (c.blast ?? Infinity), t - (c.loss ?? Infinity));
    // Onsets: a threat closing in, a blast, an ally falling.
    const near = proximity > 0.55 || !!c.grabbed;
    if (!first && ((near && !this.near) || (c.blast ?? Infinity) < 0.05 || (c.loss ?? Infinity) < 0.05)) this.gaspAt = t;
    this.near = near;
    // A scare that passes leaves a breath of relief: no script needed.
    this.scare = Math.max(this.scare, this.state.fear);
    if (!first && this.scare > 0.5 && danger < 0.05 && this.state.fear < 0.35) {
      this.easedAt = t;
      this.scare = 0;
    }
    const attacking = !!c.attacking;
    if (attacking && !this.attacking) this.gruntAt = t;
    this.attacking = attacking;
    const busy = attacking || !!c.running || !!c.carrying;
    this.exertion = clamp(this.exertion + step * (busy ? 0.05 : -0.035));

    const effort = attacking ? tr.temper : (c.carrying ? 0.4 : 0) + (c.running ? 0.25 : 0);
    const targets: Record<Mood, number> = {
      fear: clamp(danger * tr.nervous * (1 - 0.5 * clamp(effort)) + (c.grabbed ? 0.35 : 0)),
      pain: clamp(Math.max(this.sting, (1 - health) ** 1.5 * (1.6 - tr.stoic)) + (c.down ? 0.35 : 0)),
      effort: clamp(effort),
      alert: clamp(Math.max(danger, c.aiming ? 0.65 : 0, attacking ? 0.7 : 0, shock)),
      relief: danger < 0.3 ? Math.max(c.relief ? 1 : 0, 0.8 * impulse(t - this.easedAt, 2.5)) : 0,
      grief: loss,
      fatigue: clamp(Math.max(this.exertion, (1 - health) * 0.6)),
    };
    if (this.diedAt < Infinity) for (const m of moods) targets[m] = 0;
    for (const m of moods) {
      const x = this.state[m],
        goal = targets[m];
      const [rise, fall] = rates[m];
      this.state[m] = first ? goal : x + (goal - x) * (1 - Math.exp(-step * (goal > x ? rise : fall)));
    }
    return this.compose(c, t, proximity, step);
  }

  private reset(t: number) {
    this.diedAt = Infinity;
    for (const m of moods) this.state[m] = 0;
    this.sting = 0;
    this.hitAt = this.gaspAt = this.gruntAt = this.easedAt = -Infinity;
    this.scare = 0;
    this.alarmAt = -Infinity;
    this.blinkAt = t + 0.5;
  }

  private compose(c: EmotionCues, t: number, proximity: number, step: number): Face {
    const f = this.face,
      s = this.state,
      tr = this.traits;
    const flinch = impulse(t - this.hitAt, 0.22);
    const gasp = impulse(t - this.gaspAt, 0.35);
    const grunt = impulse(t - this.gruntAt, 0.18);
    if (this.diedAt < Infinity) {
      // Eyes close within a quarter second and stay closed. No smile.
      const k = clamp((t - this.diedAt) / 0.25);
      f.lids = (1 - k) * 0.6;
      f.blink = k;
      f.asym = 0;
      f.worry = 0.25 * (1 - k) + 0.15;
      f.knit = 0;
      f.lift = -0.2;
      f.open = 0.12 + 0.4 * (1 - k);
      f.width = 0.2;
      f.corner = -0.35;
      f.teeth = 0;
      f.gazeX = f.gazeY = 0;
      f.guarded = true;
      return f;
    }
    // Slow personal drift so a calm face is never frozen.
    const drift = Math.sin(t * (0.45 + tr.cheer * 0.3) + this.id) * 0.5 + Math.sin(t * 1.31 + this.id * 0.7) * 0.25;
    const breath = Math.sin(t * (c.running ? 9.5 : 3.6) + this.id) * 0.5 + 0.5;
    const calm = 1 - Math.max(s.fear, s.pain, s.effort, s.alert * 0.7, s.grief);
    f.guarded = t - this.alarmAt < alarmHold || s.fear > 0.15 || s.pain > 0.15 || s.grief > 0.2 || proximity > 0.2 || !!c.down;
    f.lids = clamp(
      tr.lids +
        0.025 * Math.sin(t * 0.9 + this.id * 1.3) +
        0.3 * s.fear +
        0.25 * gasp +
        0.06 * s.alert -
        0.12 * s.pain -
        0.35 * s.effort -
        0.15 * s.fatigue -
        0.85 * flinch -
        0.2 * s.grief,
      0,
      1.25,
    );
    // Pain squints one eye more than the other; which one is personal.
    const side = Math.sign(tr.asym || 1);
    f.asym = clamp(tr.asym * (0.25 + 0.75 * Math.max(s.effort, c.aiming ? 1 : 0)) + (0.6 * s.pain + 0.4 * flinch) * side, -1, 1);
    f.worry = clamp(0.95 * s.fear + 0.85 * s.grief + 0.6 * s.pain + 0.3 * gasp - 0.6 * s.effort);
    f.knit = clamp(0.95 * s.effort + (c.aiming ? 0.55 : 0) + 0.25 * s.pain - 0.4 * s.fear);
    f.lift = clamp(tr.brow * calm + 0.7 * gasp + 0.35 * s.fear - 0.55 * f.knit + 0.08 * drift * calm, -1, 1);
    const talk = c.talking ? 0.15 : 0;
    f.open = clamp(
      Math.max(
        0.85 * gasp,
        0.45 * s.pain + 0.55 * flinch,
        0.08 * s.effort + 0.45 * grunt,
        s.fear * (0.2 + 0.25 * breath),
        (c.running || s.fatigue > 0.4 ? 0.14 + 0.18 * breath : 0) * (0.5 + s.fatigue),
        talk,
        0.05 + 0.04 * breath,
      ),
    );
    f.width = clamp(0.8 * s.pain + 0.55 * s.effort + 0.6 * flinch - 0.35 * s.fear);
    const smile = clamp((0.15 + 0.55 * tr.cheer) * calm * (1 - s.alert) + 0.95 * s.relief);
    f.corner = clamp(smile - 0.9 * s.pain - 0.7 * s.grief - 0.45 * s.fear - 0.35 * s.fatigue - 0.25 * s.effort, -1, 1);
    if (f.guarded) f.corner = Math.min(f.corner, -0.15);
    f.teeth = clamp(Math.max(0.65 * s.effort + 0.45 * grunt, 0.55 * s.pain, 0.7 * flinch) - 0.2);
    // Saccades: small jumps at personal intervals, pulled to the target
    // when alert. Faster and wider under fear.
    if (t >= this.lookAt || t < this.lookAt - 3) {
      this.looks++;
      const gap = (0.45 + 1.1 * unit(this.id, 200 + (this.looks % 97))) * (1 - 0.5 * s.alert);
      this.lookAt = t + gap;
      const spread = 0.3 + 0.3 * s.fear;
      this.lookX = (unit(this.id, 300 + (this.looks % 89)) - 0.5) * 2 * spread;
      this.lookY = (unit(this.id, 400 + (this.looks % 83)) - 0.5) * spread;
    }
    const pull = 0.35 + 0.6 * Math.max(s.alert, s.fear);
    f.gazeX = clamp((c.glance ?? 0) * pull + this.lookX * (1 - 0.5 * pull), -1, 1);
    f.gazeY = clamp(this.lookY * (1 - 0.5 * pull) - 0.25 * s.grief - 0.2 * s.fatigue, -1, 1);
    // Blinks at personal intervals: faster when alarmed or tired, slower and
    // longer when tired, sometimes doubled, sometimes only half closed, and
    // carried by a quick head turn.
    const length = 0.15 + 0.1 * s.fatigue;
    if (c.yaw !== undefined && step > 0 && this.lastYaw === this.lastYaw) {
      const turn = Math.abs(Math.atan2(Math.sin(c.yaw - this.lastYaw), Math.cos(c.yaw - this.lastYaw))) / step;
      if (turn > 2.4 && (t < this.blinkAt - 0.3 || t > this.blinkAt + length + 0.35)) {
        this.blinkAt = t;
        this.blinkDepth = 1;
      }
    }
    this.lastYaw = c.yaw ?? NaN;
    if (t >= this.blinkAt + length + 0.02 || t < this.blinkAt - 8) {
      this.blinks++;
      const roll = unit(this.id, 500 + (this.blinks % 101));
      const double = roll < 0.13;
      this.blinkDepth = roll > 0.86 ? 0.55 : 1;
      const gap = double
        ? 0.3
        : tr.blinkGap * (0.55 + 0.9 * unit(this.id, 600 + (this.blinks % 103))) * (1 - 0.4 * s.alert) * (1 - 0.3 * s.fatigue);
      this.blinkAt = t + gap;
    }
    const age = t - this.blinkAt;
    // Fast close, slower open.
    f.blink =
      age >= 0 && age < length ? this.blinkDepth * (age < length * 0.4 ? age / (length * 0.4) : (length - age) / (length * 0.6)) : 0;
    f.blink = clamp(Math.max(f.blink, flinch * 0.8));
    return f;
  }
}
