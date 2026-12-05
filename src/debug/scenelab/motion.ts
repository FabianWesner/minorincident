/** Scene Lab motion metrics, the same model-free contact rule as tools/qa/acceptance/levels/L1/playeranim/metrics.ts and tools/crowdfoot:
 * a foot is planted while its lowest sole point is within 1.2 cm of that actor's floor; while planted the grounded
 * point must not translate (slide) and the foot must not yaw (drift). Floor = the known ground height per frame, else the
 * lowest sole point of the window. `sinkMaxCm`: deepest sole point below the floor (feet through the ground).
 * `jitterRunMax`: longest run of consecutive frames in which a sole zig-zags vertically by >= 0.8 cm (a one-frame bob). */
export interface FootSample {
  heel: number[];
  toe: number[];
  yaw: number;
}
/** `floor`: ground height under the actor when known (Scene Lab); otherwise the lowest sole point of the track is used. */
export interface MotionFrame {
  frame: number;
  appearance?: import('../../render/characters/CrowdAppearance').CrowdLook;
  corpse?: boolean;
  clip?: string;
  /** Informational animation label (not used by the foot rules), e.g. the corgi clip. */ label?: string;
  /** Sim position [x, z] (trace only). */ at?: number[];
  feet: FootSample[];
  /** Independent drawn-mesh depth, without changing contact classification. */ soleLowestY?: number;
  torsoPitchDeg?: number;
  speed?: number;
  floor?: number;
}
export interface MotionSummary {
  frames: number;
  contacts: number;
  slideMaxCm: number;
  slideP95Cm: number | null;
  yawDriftMaxDeg: number;
  liftMaxCm: number;
  sinkMaxCm: number;
  jitterRunMax: number;
  torsoPitchMinDeg: number | null;
  torsoPitchMaxDeg: number | null;
  worstSlideFrame: number | null;
}
const percentile = (a: number[], p: number) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];
/** Clips whose feet legitimately leave the floor plane or are not standing (seated, knocked down, rising). */
// The Alpha pounce leaves the floor and the charge rush outruns its in-place cycle (9 m/s).
export const unplantedClips = /death|knockdown|flung|get-up|collapse|rise|sit|stand-up|grabbed|bitten|down|alpha-pounce|alpha-charge/;

export function summarizeMotion(frames: MotionFrame[], grounded = 0.012): MotionSummary {
  const used = frames.filter(f => f.feet.length && !(f.clip && unplantedClips.test(f.clip)));
  const pitches = frames.map(f => f.torsoPitchDeg).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const base = {
    frames: frames.length,
    torsoPitchMinDeg: pitches.length ? Math.round(Math.min(...pitches) * 10) / 10 : null,
    torsoPitchMaxDeg: pitches.length ? Math.round(Math.max(...pitches) * 10) / 10 : null,
  };
  if (!used.length)
    return {
      ...base,
      contacts: 0,
      slideMaxCm: 0,
      slideP95Cm: null,
      yawDriftMaxDeg: 0,
      liftMaxCm: 0,
      sinkMaxCm: 0,
      jitterRunMax: 0,
      worstSlideFrame: null,
    };
  const trackFloor = Math.min(...used.flatMap(f => f.feet.flatMap(c => [c.heel[1], c.toe[1]])));
  const floorOf = (f: MotionFrame) => f.floor ?? trackFloor;
  const slides: number[] = [],
    drifts: number[] = [];
  let lift = 0,
    sink = 0,
    jitterRun = 0,
    worst = 0,
    worstFrame: number | null = null;
  const feet = Math.max(...used.map(f => f.feet.length));
  for (let i = 0; i < feet; i++) {
    let slide = 0,
      drift = 0,
      startYaw: number | undefined,
      previous: MotionFrame | undefined,
      started = 0;
    const close = () => {
      slides.push(slide);
      drifts.push(drift);
      if (slide > worst) {
        worst = slide;
        worstFrame = started;
      }
      slide = 0;
      drift = 0;
      startYaw = undefined;
      previous = undefined;
    };
    let h1: number | undefined,
      h2: number | undefined,
      f1 = -9,
      f2 = -9,
      run = 0; // lowest sole height (above the floor) of the last two consecutive frames
    for (const f of used) {
      const c = f.feet[i];
      if (!c) continue;
      // An excluded airborne/knockdown interval ends contact; never measure a jump across unobserved frames as slide.
      if (previous && f.frame !== previous.frame + 1) close();
      const floor = floorOf(f),
        lowest = Math.min(c.heel[1], c.toe[1]);
      // Vertical zig-zag: the sole reverses by >= 0.8 cm on every consecutive frame. A gait touchdown reverses once or twice;
      // a bobbing body or a foot solver in a limit cycle keeps going (the run length counts the frames).
      const h = lowest - floor,
        consecutive = h1 !== undefined && h2 !== undefined && f1 === f.frame - 2 && f2 === f.frame - 1;
      if (consecutive && (h2! - h1!) * (h - h2!) < 0 && Math.min(Math.abs(h2! - h1!), Math.abs(h - h2!)) >= 0.008)
        jitterRun = Math.max(jitterRun, ++run);
      else if (consecutive) run = 0;
      h1 = h2;
      f1 = f2;
      h2 = h;
      f2 = f.frame;
      // Mesh depth is authoritative for sink when available. A contact anchor
      // can lie outside the rotated mesh; its own height still owns slide/lift.
      lift = Math.max(lift, lowest - floor);
      if (f.frame >= 3) sink = Math.max(sink, floor - (f.soleLowestY ?? lowest)); // frames 0-2 are the spawn settle
      if (lowest < floor + grounded) {
        if (startYaw === undefined) {
          startYaw = c.yaw;
          started = f.frame;
        } else if (previous) {
          const pc = previous.feet[i],
            toe = c.toe[1] < floor + grounded && pc.toe[1] < floorOf(previous) + grounded;
          const a = toe ? c.toe : c.heel,
            b = toe ? pc.toe : pc.heel;
          slide += Math.hypot(a[0] - b[0], a[2] - b[2]);
          drift = Math.max(drift, (Math.abs(Math.atan2(Math.sin(c.yaw - startYaw), Math.cos(c.yaw - startYaw))) * 180) / Math.PI);
        }
        previous = f;
      } else if (startYaw !== undefined) close();
    }
    if (startYaw !== undefined) close();
  }
  return {
    ...base,
    contacts: slides.length,
    slideMaxCm: Math.round(Math.max(0, ...slides) * 1000) / 10,
    slideP95Cm: slides.length ? Math.round(percentile(slides, 0.95) * 1000) / 10 : null,
    yawDriftMaxDeg: Math.round(Math.max(0, ...drifts) * 10) / 10,
    liftMaxCm: Math.round(lift * 1000) / 10,
    sinkMaxCm: Math.round(sink * 1000) / 10,
    jitterRunMax: jitterRun,
    worstSlideFrame: worstFrame,
  };
}
/** Signed torso pitch in degrees: hip→chest against vertical, positive leaning toward `forward` (x, z). */
export function torsoPitch(hip: number[], chest: number[], forward: number[]): number {
  const dx = chest[0] - hip[0],
    dy = chest[1] - hip[1],
    dz = chest[2] - hip[2],
    f = Math.hypot(forward[0], forward[2]) || 1;
  return (Math.atan2((dx * forward[0] + dz * forward[2]) / f, dy) * 180) / Math.PI;
}
/** Foot yaw from its heel→toe vector, in the game's yaw convention (forward = (cos yaw, -sin yaw)). */
export const footYaw = (heel: number[], toe: number[]) => Math.atan2(-(toe[2] - heel[2]), toe[0] - heel[0]);

/** Proof for actors that never contact the floor: every declared foot on every frame must be measured. */
export function airborneFootTrack(
  frames: (Pick<MotionFrame, 'frame' | 'floor'> & { feet: Pick<FootSample, 'heel' | 'toe'>[] })[],
  expectedFrames: number,
  footCount: number,
): { complete: boolean; clearanceMinCm: number; travelMinM: number } {
  const travel = Array.from({ length: footCount }, () => 0);
  let clearance = Infinity;
  if (expectedFrames < 2 || frames.length !== expectedFrames || footCount < 1) return { complete: false, clearanceMinCm: 0, travelMinM: 0 };
  for (const [index, frame] of frames.entries()) {
    if (!Number.isFinite(frame.floor) || frame.feet.length !== footCount || (index > 0 && frame.frame !== frames[index - 1].frame + 1))
      return { complete: false, clearanceMinCm: 0, travelMinM: 0 };
    for (const [i, foot] of frame.feet.entries()) {
      if (![...foot.heel, ...foot.toe].every(Number.isFinite)) return { complete: false, clearanceMinCm: 0, travelMinM: 0 };
      clearance = Math.min(clearance, Math.min(foot.heel[1], foot.toe[1]) - frame.floor!);
      if (index) {
        const previous = frames[index - 1].feet[i];
        travel[i] += Math.hypot(foot.heel[0] - previous.heel[0], foot.heel[2] - previous.heel[2]);
      }
    }
  }
  return { complete: true, clearanceMinCm: clearance * 100, travelMinM: Math.min(...travel) };
}

/** Largest consecutive sole-height change; incomplete/nonfinite tracks fail closed. */
export function footVerticalStepMaxCm(frames: MotionFrame[], expectedFrames: number, feet: number): number {
  if (frames.length !== expectedFrames || expectedFrames < 2) return Infinity;
  let max = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.frame !== i + 1 || f.feet.length !== feet) return Infinity;
    for (let foot = 0; foot < feet; foot++)
      for (const point of ['heel', 'toe'] as const) {
        const y = f.feet[foot][point][1];
        if (!Number.isFinite(y)) return Infinity;
        if (i) max = Math.max(max, Math.abs(y - frames[i - 1].feet[foot][point][1]) * 100);
      }
  }
  return max;
}
