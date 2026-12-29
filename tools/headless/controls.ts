/**
 * The player's control vocabulary for the headless game, mapped onto the same `InputFrame` the browser's InputSystem feeds
 * the simulation (WASD + mouse scheme: src/input/InputSystem.ts, src/data/bindings.ts). No gameplay here: this only
 * translates "what the player presses" into the frame fields the sim already reads.
 *
 * World axes: +x = east, +z = south. Compass words name world directions (N = -z, E = +x, S = +z, W = -x). The gameplay
 * camera looks from the south-east (src/render/View.ts azimuth π/4), so the keyboard keys point: W = NW, D = NE, S = SE,
 * A = SW. `keys` ('W', 'WD', ...) reproduces the keyboard exactly (screen-relative walking, vehicle-relative driving
 * and riding); `move` (compass words, vectors) and `moveTo` are the stick-like world-space form the QA bots use.
 */
import { emptyInput, type Button, type InputFrame } from '../../src/core/InputFrame';

export type Compass = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
export interface Point {
  x: number;
  z: number;
}
/** One step's controls. Continuous fields hold for every tick of the step; one-shot fields act on its first tick only. */
export interface Controls {
  /** Walk/run like a stick: a compass word, a world vector (length ≤ 1 = deflection) or 'stop'. */
  move?: Compass | Point | 'stop';
  /** The movement keys held, exactly as the keyboard ('W', 'WD', 'S', ''): screen-relative on foot, vehicle-relative when
   *  driving or riding. Takes precedence over `move`. */
  keys?: string;
  /** Head for a world point in a straight line (stick toward it; no pathfinding). On foot it stops within 0.5 m; in a car it
   *  steers toward the point like the mouse-drive scheme. */
  moveTo?: Point;
  /** Navigation assist: follow the street/route network to a world point (the QA bots' route planner, src/sim/bot/Walker.ts,
   *  over the game's player nav grid). The browser has no click-to-move; this stands in for the map a player can see.
   *  Resolved by the session into a `move` vector every tick. */
  routeTo?: Point;
  /** Hold-to-walk modifier (C / Alt). */
  walk?: boolean;
  /** Mouse cursor on the ground (world point). Used by `attack`; kept between steps. */
  aim?: Point;
  /** LMB held at the cursor: fires/swings the selected weapon toward `aim`. */
  attack?: boolean;
  /** Space: attack with aim assist (the game picks the target). */
  assist?: boolean;
  /** One-shot: number key 1–9, 10 = key 0 (fixed weapon shortcuts, see observation `weapons[].key`). */
  weapon?: number;
  /** One-shot: Q / RMB, flip to the last-used weapon. */
  swap?: boolean;
  /** One-shot: Shift+Q, cycle through all carried weapons. */
  cycle?: boolean;
  /** One-shot: E / F tap (interact, mount or dismount a vehicle or bike, pick up). */
  interact?: boolean;
  /** E held (repair cranks and other hold interactions; the first tick is also an E press). */
  holdInteract?: boolean;
  /** One-shot: G, the corgi lure. */
  lure?: boolean;
  /** Driving/riding keys: throttle +1 = W (gas), -1 = S (brake, then reverse); steer +1 = A (vehicle's left), -1 = D. */
  drive?: { throttle: number; steer: number };
  /** While driving: Space = handbrake. */
  handbrake?: boolean;
  /** While driving: LMB held = boost. */
  boost?: boolean;
}
/** What the mapper needs to know about the courier this tick (InputSystem.setDriving and the player position). */
export interface ControlContext {
  player: Point;
  /** In a car (vehicles.active with the courier hidden), as the browser's driving context. */
  driving: boolean;
  /** The driven car's yaw (sim convention), for `moveTo`/compass steering while driving. */
  vehicleYaw?: number;
}

const compass: Record<Compass, Point> = {
  N: { x: 0, z: -1 },
  NE: { x: Math.SQRT1_2, z: -Math.SQRT1_2 },
  E: { x: 1, z: 0 },
  SE: { x: Math.SQRT1_2, z: Math.SQRT1_2 },
  S: { x: 0, z: 1 },
  SW: { x: -Math.SQRT1_2, z: Math.SQRT1_2 },
  W: { x: -1, z: 0 },
  NW: { x: -Math.SQRT1_2, z: -Math.SQRT1_2 },
};
export const compassWords = Object.keys(compass) as Compass[];
/** Gameplay camera azimuth (src/render/View.ts `azimuth`); the keyboard's screen axes are fixed to it. */
const CAMERA_AZIMUTH = Math.PI / 4;
/** `keys: 'WD'`; W/S and A/D cancel each other like held keys do. */
const keyPattern = /^[WASD]{0,4}$/;

/** The compass word nearest a world direction (for observations); null for a zero vector. */
export function compassOf(dx: number, dz: number): Compass | null {
  if (Math.hypot(dx, dz) < 1e-9) return null;
  return compassWords[Math.round(bearingDegrees(dx, dz) / 45) % 8]!;
}
const bearingDegrees = (dx: number, dz: number) => ((((Math.atan2(dx, -dz) * 180) / Math.PI) % 360) + 360) % 360;
/** Bearing in whole degrees clockwise from north (-z), 0..359. */
export function bearingOf(dx: number, dz: number): number {
  return Math.round(bearingDegrees(dx, dz)) % 360;
}
/** Keyboard axes of a key string: x = D - A (screen right), y = S - W (screen down). */
export function keyAxes(keys: string): { x: number; y: number } {
  const has = (k: string) => (keys.includes(k) ? 1 : 0);
  return { x: has('D') - has('A'), y: has('S') - has('W') };
}
/** InputSystem.screenVector at the gameplay azimuth, normalized to ≤ 1 like the keyboard scheme. */
export function screenToWorld(x: number, y: number): Point {
  const fx = -Math.sin(CAMERA_AZIMUTH),
    fz = -Math.cos(CAMERA_AZIMUTH);
  const out = { x: -fz * x - fx * y, z: fx * x - fz * y },
    length = Math.hypot(out.x, out.z);
  return length > 1 ? { x: out.x / length, z: out.z / length } : out;
}

function clampVector(v: Point): Point {
  const length = Math.hypot(v.x, v.z);
  return length > 1 ? { x: v.x / length, z: v.z / length } : { x: v.x, z: v.z };
}
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const button = (down: boolean, held: boolean, up: boolean): Button => ({ down, held, up });

const controlKeys = new Set([
  'move',
  'keys',
  'moveTo',
  'routeTo',
  'walk',
  'aim',
  'attack',
  'assist',
  'weapon',
  'swap',
  'cycle',
  'interact',
  'holdInteract',
  'lure',
  'drive',
  'handbrake',
  'boost',
]);
/** Rejects unknown or malformed control fields so a typo never silently does nothing. */
export function validateControls(raw: unknown): Controls {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('controls must be an object');
  for (const key of Object.keys(raw)) if (!controlKeys.has(key)) throw new TypeError(`unknown control: ${key}`);
  const c = raw as Controls;
  const point = (p: unknown, name: string) => {
    if (!p || typeof p !== 'object' || !Number.isFinite((p as Point).x) || !Number.isFinite((p as Point).z))
      throw new TypeError(`${name} must be {x, z}`);
  };
  if (typeof c.move === 'string') {
    if (c.move !== 'stop' && !(c.move in compass)) throw new TypeError(`move must be a compass word, 'stop' or {x, z}`);
  } else if (c.move !== undefined) point(c.move, 'move');
  if (c.keys !== undefined && !(typeof c.keys === 'string' && keyPattern.test(c.keys))) throw new TypeError(`keys must be W/A/S/D letters`);
  if (c.moveTo !== undefined) point(c.moveTo, 'moveTo');
  if (c.routeTo !== undefined) point(c.routeTo, 'routeTo');
  if (c.aim !== undefined) point(c.aim, 'aim');
  if (c.weapon !== undefined && !(Number.isInteger(c.weapon) && c.weapon >= 1 && c.weapon <= 10))
    throw new TypeError('weapon must be 1..10');
  if (c.drive !== undefined && !(Number.isFinite(c.drive?.throttle) && Number.isFinite(c.drive?.steer)))
    throw new TypeError('drive must be {throttle, steer}');
  return c;
}

/** The sim's mouse-drive steering (Vehicles.ts): steer toward a world direction from the car's yaw. */
function steerToward(dx: number, dz: number, yaw: number): { throttle: number; steer: number } {
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-6) return { throttle: 0, steer: 0 };
  const delta = Math.atan2(Math.sin(Math.atan2(-dz, dx) - yaw), Math.cos(Math.atan2(-dz, dx) - yaw));
  return { throttle: Math.min(1, distance), steer: clamp1(delta * 2) };
}

/**
 * Turns per-step Controls into one InputFrame per tick, keeping the button edges (down/held/up) the browser's
 * `Buttons` latch produces. One instance per session; `release()` drops held buttons (the game does so on respawn).
 */
export class ControlMapper {
  private leftHeld = false;
  private rightHeld = false;
  private interactHeld = false;
  private aimPoint: Point | null = null;
  /** InputSystem keeps the cursor facing 0.45 s after the last mouse attack (strafe footwork). */
  private aimHoldTicks = 0;

  release(): void {
    this.leftHeld = this.rightHeld = this.interactHeld = false;
    this.aimHoldTicks = 0;
  }
  /** The cursor point the mapper keeps between steps (null before the first `aim`). */
  get cursor(): Point | null {
    return this.aimPoint && { ...this.aimPoint };
  }
  /** The frame for one tick. `first` marks the step's first tick (one-shot keys). */
  frame(c: Controls, ctx: ControlContext, first: boolean): InputFrame {
    const f = emptyInput(),
      { player, driving } = ctx;
    if (c.aim) this.aimPoint = { ...c.aim };
    this.movement(f, c, ctx);
    if (c.walk) f.walk = true;
    if (driving || c.drive) f.brake = false;
    // LEFT: LMB (attack / boost) or Space (assist attack); RIGHT: Space while driving (handbrake).
    const leftNow = driving ? !!c.boost : !!(c.attack || c.assist);
    const rightNow = driving && !!c.handbrake;
    f.left = button(leftNow && !this.leftHeld, leftNow, !leftNow && this.leftHeld);
    f.right = button(rightNow && !this.rightHeld, rightNow, !rightNow && this.rightHeld);
    if (leftNow && !this.leftHeld) f.cancelMove = true;
    this.leftHeld = leftNow;
    this.rightHeld = rightNow;
    if (!driving) this.aiming(f, c, player);
    if (first) {
      if (c.interact) f.interact = f.cancelMove = true;
      if (!driving) {
        if (c.weapon !== undefined) f.selectedWeaponKey = c.weapon;
        if (c.swap) f.swapLast = true;
        if (c.cycle) {
          f.selector = 1;
          f.selectorActive = true;
        }
      }
      if (c.lure) f.corgiLure = true;
    }
    // Pressing E is an interact edge; keeping it down adds interactHeld (InputSystem.takeQueuedActions).
    if (c.holdInteract && !this.interactHeld) f.interact = f.cancelMove = true;
    this.interactHeld = !!c.holdInteract;
    if (this.interactHeld) f.interactHeld = true;
    return f;
  }
  private movement(f: InputFrame, c: Controls, ctx: ControlContext): void {
    const { player, driving } = ctx;
    if (c.keys !== undefined) {
      // Keyboard scheme: screen-relative move plus vehicle-relative drive axes from the same keys (InputSystem.sampleDriving).
      const { x, y } = keyAxes(c.keys);
      f.move = screenToWorld(x, y);
      f.drive = c.drive ?? { throttle: y ? -y : 0, steer: x ? -x : 0 };
      return;
    }
    let world: Point = { x: 0, z: 0 };
    if (c.moveTo) {
      const dx = c.moveTo.x - player.x,
        dz = c.moveTo.z - player.z,
        d = Math.hypot(dx, dz);
      if (d > 0.5) world = driving ? { x: dx, z: dz } : { x: dx / d, z: dz / d };
    } else if (c.move && c.move !== 'stop') world = typeof c.move === 'string' ? compass[c.move] : clampVector(c.move);
    if (driving) {
      f.drive = c.drive ?? steerToward(world.x, world.z, ctx.vehicleYaw ?? 0);
      return;
    }
    f.move = { x: world.x, z: world.z };
    if (c.drive) f.drive = { throttle: clamp1(c.drive.throttle), steer: clamp1(c.drive.steer) };
  }
  private aiming(f: InputFrame, c: Controls, player: Point): void {
    if (c.assist && !c.attack) {
      f.activeAttack = true;
      f.aimSource = 'assist';
      return;
    }
    if (c.attack) {
      f.mouseAttack = true;
      this.aimHoldTicks = 27; // 0.45 s
    } else this.aimHoldTicks = Math.max(0, this.aimHoldTicks - 1);
    if (!this.aimPoint) return;
    // A valid cursor always reports its ground point; it owns the facing only while a click/hold attacks (+0.45 s).
    f.aimPoint = { ...this.aimPoint };
    f.aimSource = 'assist';
    const dx = this.aimPoint.x - player.x,
      dz = this.aimPoint.z - player.z,
      d = Math.hypot(dx, dz);
    if ((c.attack || this.aimHoldTicks > 0) && d > 1e-6) {
      f.strafe = true;
      f.aim = { x: dx / d, z: dz / d };
      f.aimSource = 'pointer';
    }
  }
}
