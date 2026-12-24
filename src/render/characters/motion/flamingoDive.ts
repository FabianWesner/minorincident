import type { AnimalPose, MoveInput } from '../AnimalMoves';
import { ease, tau } from './pose';

/** Flamingo cruise height over the ground while the flock is engaged (m). */
export const flamingoCruise = 2.4;
/** Take-off inside the telegraph (ticks): gather over bent legs, then push. The legs straighten at launch speed. */
const gather = 7,
  push = 5,
  depth = 0.2,
  launch = (2 * depth * 60) / push;
/** Beat of the climbing wings (Hz). The first downstroke is the push. */
const climbBeat = 4.6;
const pulls = { own: 14, wing: 14, hind: 8, pitch: 8, head: 9, furl: 26 };
type Channel = keyof typeof pulls;
type Stage = 'ground' | 'gather' | 'climb' | 'dive' | 'pull' | 'peck' | 'home' | 'land' | 'fall';

/** Render state of one bird. Height and pose keep their speed across every stage change. */
export interface FlightState {
  tick: number;
  y: number;
  speed: number;
  stage: Stage;
  flap: number;
  /** What the last stage change would have made the wings jump by; fades out. */
  flapGap: number;
  /** Tick and sink rate of the last touchdown. */
  touch: number;
  sink: number;
  /** Value and speed of each sprung channel. */
  springs: Record<Channel, [number, number]>;
}
export const flightState = (tick: number): FlightState => ({
  tick,
  y: 0,
  speed: 0,
  stage: 'ground',
  flap: 0,
  flapGap: 0,
  touch: -Infinity,
  sink: 0,
  springs: { own: [0, 0], wing: [0, 0], hind: [0, 0], pitch: [0, 0], head: [0, 0], furl: [0, 0] },
});

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Exact step of a critically damped spring. It comes to rest on its target instead of creeping towards it. */
function spring(from: [number, number], target: number, pull: number, dt: number): [number, number] {
  const gap = from[0] - target,
    kept = from[1] + pull * gap,
    fade = Math.exp(-pull * dt);
  if (Math.abs(gap) < 1e-3 && Math.abs(from[1]) < 0.02) return [target, 0];
  return [target + (gap + kept * dt) * fade, (from[1] - pull * kept * dt) * fade];
}

function stageOf({ a, dead, renderTick, travel }: MoveInput, h: FlightState): Stage {
  if (dead) return h.y > 0 ? 'fall' : 'ground';
  if (a?.move !== 'flamingo.dive') return h.y > 0 ? 'land' : 'ground';
  if (a.stage === 'telegraph') return h.y > 0 || renderTick - a.startTick >= gather + push ? 'climb' : 'gather';
  if (a.stage === 'recovery') return h.y > 0 ? 'land' : 'ground';
  if (a.impactTick !== undefined) return renderTick - a.impactTick < 24 ? 'peck' : 'home';
  return travel < 0.55 ? 'dive' : 'pull';
}

/** Height the stage steers for, and how firmly. A landing aims below the ground, so the bird arrives with speed left. */
function course(stage: Stage, { e, a, travel, renderTick, landingIndex }: MoveInput, pads: readonly { x: number; z: number }[]) {
  const swoop = flamingoCruise + 0.9 - (flamingoCruise + 0.5) * Math.sin(Math.PI * Math.min(1, (travel + 0.05) * 1.05));
  switch (stage) {
    case 'climb':
      return { target: flamingoCruise + 0.9, pull: 5 };
    case 'dive':
    case 'pull':
      return { target: swoop, pull: 9 };
    case 'peck':
    case 'home': {
      const pad = landingIndex === undefined ? undefined : pads[landingIndex];
      if (!pad) return { target: swoop, pull: 9 };
      // The lane impact comes before the return to the landing pad: stay low for that beat, then climb for the flight home.
      const near = Math.min(1, Math.hypot(e.transform.x - pad.x, e.transform.z - pad.z) / 3);
      return { target: flamingoCruise * near * ease(8, 24, renderTick - a!.impactTick!), pull: stage === 'peck' ? 8 : 5 };
    }
    case 'land':
      return { target: -0.7, pull: 4.5 };
    default:
      return { target: -0.4, pull: 7 };
  }
}

function fly(stage: Stage, h: FlightState, { a, travel, renderTick, t }: MoveInput, p: AnimalPose): void {
  const since = a ? renderTick - a.startTick : 0;
  p.own = p.wing = stage === 'ground' || stage === 'fall' ? 0 : 1;
  switch (stage) {
    case 'gather': {
      // Sink onto the legs with the wings up, then drive them down as the legs push.
      const pushed = clamp01((since - gather) / push);
      p.crouch = depth * (since < gather ? ease(0, gather, since) : 1 - pushed * pushed);
      p.pitch = since < gather ? -0.16 : 0.2;
      p.head = since < gather ? 0.2 : -0.1;
      p.flap = 0.95 * (since < gather ? ease(0, gather, since) : Math.cos(((since - gather) / 60) * climbBeat * tau));
      return;
    }
    case 'climb':
      p.pitch = 0.3;
      p.head = -0.2;
      p.hind = -1.1 * clamp01(h.y / 0.9);
      p.flap = 0.85 * Math.cos(((since - gather) / 60) * climbBeat * tau);
      return;
    case 'dive':
      p.pitch = -0.5;
      p.wing = 0.7;
      p.head = -0.7;
      p.hind = -1.15;
      // The wings go up before the pull-out, ready for its first stroke.
      p.flap = 0.18 + 0.77 * ease(0.38, 0.55, travel);
      return;
    case 'pull':
      // Deep, quick downstrokes haul the bird out of the lane and carry it up, faster than its climb from the ground; the nose rises with the climb and
      // comes level again at its top, the head stays on the horizon.
      p.pitch = 0.1 + 0.075 * Math.max(0, Math.min(6, h.speed));
      p.head = 0.05 - p.pitch;
      p.hind = -1.05;
      p.flap = 0.12 + 1.05 * Math.cos(((travel - 0.55) / 0.45) * 2.75 * tau);
      return;
    case 'peck':
      p.pitch = -0.4;
      p.wing = 0.8;
      p.head = -1;
      p.hind = -0.95;
      p.flap = 0.18;
      return;
    case 'home':
      p.pitch = 0.06;
      p.head = -0.08;
      p.hind = -1.1 * clamp01(h.y / 0.8);
      p.flap = 0.75 * Math.sin(t * 3 * tau);
      return;
    case 'land':
      // Brake with the body reared and the feet reaching ahead, level with the ground.
      p.pitch = 0.26 * clamp01(h.y / 0.7);
      p.head = -0.3 * clamp01(h.y / 0.7);
      p.hind = h.y > 1.7 ? -0.7 : 0.1 + 0.3 * clamp01(h.y / 0.8);
      p.flap = 0.1 - 0.7 * Math.sin((renderTick / 60) * 3.6 * tau) * clamp01(0.4 + h.y / 1.5);
      return;
    case 'ground': {
      const landed = (renderTick - h.touch) / 60;
      if (landed > 1.3) return;
      // The legs take over the sink rate and spend it, then the wings fold and the clip gets its body back.
      p.crouch = h.sink * landed * Math.exp(-6 * landed);
      p.own = landed < 0.6 ? 1 : 0;
      p.wing = landed < 0.16 ? 1 : 0;
      p.flap = 0.3 * Math.exp(-6 * landed);
    }
  }
}

/** Pose and height of a flamingo's dive: crouch, climb, swoop, pull-out, flight home and landing. False when it only
 * stands or walks. Ordinary pursuit stays a grounded walk. */
export function flamingoDive(h: FlightState, m: MoveInput, p: AnimalPose, pads: readonly { x: number; z: number }[]): boolean {
  const dt = Math.max(0, Math.min(0.1, (m.renderTick - h.tick) / 60));
  h.tick = m.renderTick;
  const stage = stageOf(m, h);
  let air = dt;
  if (stage === 'climb' && h.y === 0) {
    // The soles leave the ground at the exact end of the push, with the speed the legs have built up.
    h.speed = Math.max(h.speed, launch);
    air = Math.min(dt, Math.max(0, m.renderTick - m.a!.startTick - gather - push) / 60);
  }
  if (stage !== 'gather' && stage !== 'ground') {
    const { target, pull } = course(stage, m, pads);
    [h.y, h.speed] = spring([h.y, h.speed], target, pull, air);
    if (h.y <= 0 && h.speed <= 0) {
      h.touch = m.renderTick;
      h.sink = Math.max(0, -h.speed);
      h.y = h.speed = 0;
    }
  }
  fly(stage, h, m, p);
  if (stage !== h.stage) h.flapGap = h.flap - p.flap;
  h.stage = stage;
  h.flapGap *= Math.exp(-14 * dt);
  p.flap += h.flapGap;
  if (dt && stage !== 'ground') p.furl = clamp01((p.flap - h.flap) / dt / 14);
  h.flap = p.flap;
  for (const key of Object.keys(pulls) as Channel[]) [p[key]] = h.springs[key] = spring(h.springs[key], p[key] ?? 0, pulls[key], dt);
  p.airborne = h.y > 0;
  return p.airborne || p.wing > 0.01 || p.own! > 0.01 || p.crouch > 0.001;
}
