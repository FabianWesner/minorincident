import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';

/** What somebody plays in a film scene. The film figures play it with their own moves; the simulation never reads it. */
export interface FilmRole {
  /** Where on the ground, and which way in the game's heading: x, z, yaw. Without it: where the game has him. */
  at?: readonly [x: number, z: number, yaw: number];
  /** One of the resting moves of the film figure (`doings` in tools/filmmotion/core/repose.ts), and since which tick of the stage. */
  does: string;
  since?: number;
  /** Another number is a cut: the figure is there anew, doing this already, without a way there. While it stays the same the
   * figure walks to wherever `at` moves. */
  take?: number;
  /** Top of the seat, or of the ground he lies on, under the hips. */
  seat?: number[];
  /** How far above the ground his soles are: on the step or the floor of a vehicle he climbs into. */
  rise?: number;
  /** Places for the left and the right wrist; NaN leaves a hand free. */
  grips?: number[];
  /** How far the trunk is bent forward over what the hands do, radians; the hands then follow `grips` at once. */
  bow?: number;
  /** How far the eyes are kept shut, 0 to 1. */
  shut?: number;
  /** A place in the world to look at, or whose face. */
  watch?: number[] | number;
  mood?: Partial<Record<'fear' | 'resolve' | 'pain' | 'grief' | 'relief' | 'guard' | 'cower', number>>;
}

/** Farther than this in one step is a cut: the figure stands there anew instead of walking. */
const cutM = 0.5;

/**
 * The world as the film figures are told it. Outside a scene it is the simulation itself. A scene can give parts to people, and
 * let its own clock run while a story shot holds the simulation still. Nothing is ever written into the simulation.
 */
export class FilmStage {
  readonly world: SimWorld;
  /** Changes when the clock has gone back: whoever moved on it has to be set down anew. */
  takes = 0;
  readonly roles = new Map<number, FilmRole>();
  private readonly doubles = new Map<number, EntitySnapshot>();
  /** People who are in the film only, by numbers that nobody in the game has. */
  readonly extras = new Map<number, EntitySnapshot>();
  private held = 0;
  constructor(private readonly game: SimWorld) {
    const { doubles, extras } = this;
    const entities = {
      get: (id: number) => doubles.get(id) ?? extras.get(id) ?? game.entities.get(id),
      *iterate() {
        for (const e of game.entities.iterate()) yield doubles.get(e.id) ?? e;
        for (const e of extras.values()) yield doubles.get(e.id) ?? e;
      },
    };
    this.world = Object.create(game, { tick: { get: () => game.tick + this.held }, entities: { value: entities } }) as SimWorld;
  }
  /** The tick of the scene. */
  get tick(): number {
    return this.world.tick;
  }
  /** Ticks the scene has played while the simulation stood still. */
  hold(ticks: number): void {
    if (ticks < this.held) this.takes++;
    this.held = ticks;
  }
  play(id: number, role: FilmRole | undefined): void {
    const e = role && (this.extras.get(id) ?? this.game.entities.get(id));
    if (!e) {
      this.roles.delete(id);
      this.doubles.delete(id);
      return;
    }
    const last = this.roles.get(id);
    this.roles.set(id, role);
    const [x, z, yaw] = role.at ?? [e.transform.x, e.transform.z, e.transform.yaw];
    const was = this.doubles.get(id),
      goesOn = was && last?.take === role.take && (role.take !== undefined || Math.hypot(was.transform.x - x, was.transform.z - z) < cutM);
    if (goesOn) Object.assign(was.transform, { x, z, yaw });
    else this.doubles.set(id, double(e, x, z, yaw));
  }
  /** Somebody of this look, for this film; the same number again with another state is another body. */
  extra(id: number, model: string, [x, z, yaw]: readonly [number, number, number], ill = false): void {
    this.extras.set(id, {
      id,
      kind: ill ? 'infected' : 'civilian',
      archetype: ill ? 'infected.runner' : 'npc.resident',
      faction: ill ? 'infected' : 'civilian',
      transform: { x, y: 0.7, z, yaw },
      health: { current: 100, max: 100 },
      civilian: { state: 'calm', adult: !/kid/.test(model), pet: null, model, variant: model },
      infected: ill ? { state: 'idle', attackId: -1, until: 0 } : undefined,
    } as unknown as EntitySnapshot);
  }
  clear(): void {
    this.roles.clear();
    this.doubles.clear();
    this.extras.clear();
    if (this.held) this.hold(0);
  }
}

/** Somebody unhurt and unarmed at this place, whatever the game is doing with him. */
function double(e: EntitySnapshot, x: number, z: number, yaw: number): EntitySnapshot {
  return {
    ...e,
    transform: { ...e.transform, x, z, yaw },
    hidden: false,
    passengerOf: undefined,
    health: { ...e.health, current: e.health.max },
    motion: undefined,
    weapons: undefined,
    appearance: e.appearance && { ...e.appearance, handProp: undefined },
    feelings: undefined,
    mind: undefined,
    knockbackSlide: undefined,
    survivor: e.survivor && { ...e.survivor, attack: undefined, knockdown: undefined },
    civilian: e.civilian && { ...e.civilian, state: 'calm', knockedUntil: 0, ally: undefined, story: undefined, schedule: undefined },
  } as EntitySnapshot;
}

const stages = new WeakMap<SimWorld, FilmStage>();
export function filmStage(world: SimWorld): FilmStage {
  let stage = stages.get(world);
  if (!stage) stages.set(world, (stage = new FilmStage(world)));
  return stage;
}

/** Climbing bent over a low obstacle, with the feet above street level. A vehicle
 * step uses its own camera and has no forward bend. */
export function courierClimb(world: SimWorld): number {
  const role = stages.get(world)?.roles.get(1);
  return role?.bow ? role.rise ?? 0 : 0;
}
