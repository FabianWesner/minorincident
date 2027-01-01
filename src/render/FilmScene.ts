import { viewProbes } from '../presentation/ViewQa';
import { storyShot } from '../sim/missions/story';
import type { LevelViewHost } from './levelView';
import type { SimWorld } from '../sim/root/SimWorld';
import { filmStage, type FilmStage } from './filmStage';
import { Shots, type Sees, type Shot } from './shots';

type Point = { x: number; z: number };
/** The line of action of a shot, from the one it is about towards the other one, or the way they look or drive. */
export interface Line {
  a: Point;
  b: Point;
  /** Height of the ground they stand on. */
  floor: number;
}
/** One picture of a scene: how long it stands, and between whom. */
export interface Cut extends Line {
  shot: Shot;
  seconds: number;
}
/** The same, with people who move: where they are now (undefined: nobody left to film). */
export interface Take {
  readonly shot: Shot;
  readonly seconds: number;
  readonly line: () => Line | undefined;
  /** Whom the lens has to show from where it stands, if its own place does not. */
  readonly sees?: Sees;
}

/** The line of someone or something along its own heading. */
export const ahead = (t: Point & { y: number; yaw: number }, floor: number, forward = 0, right = 0): Line => {
  const c = Math.cos(t.yaw),
    s = Math.sin(t.yaw),
    a = { x: t.x + forward * c + right * s, z: t.z - forward * s + right * c };
  return { a, b: { x: a.x + c, z: a.z - s }, floor };
};
export const lengthOf = (cuts: readonly Cut[]) => cuts.reduce((sum, cut) => sum + cut.seconds, 0);

/**
 * The nearest free ground for a scene of this radius round where it would play, or that place itself if there is none:
 * no wall, and nobody who does not play in it.
 */
export function clearing(world: SimWorld, at: Point, radius: number, cast: ReadonlySet<number>, farM = 6): Point {
  let best: Point = at,
    most = -1;
  for (let ring = 0; ring <= farM; ring += 0.75)
    for (let i = 0, n = ring ? 12 : 1; i < n; i++) {
      const angle = (i / n) * 2 * Math.PI,
        p = { x: at.x + ring * Math.cos(angle), y: 0.7, z: at.z + ring * Math.sin(angle) };
      if (!world.solids.clear(p, radius, 1, false)) continue;
      let room = Infinity;
      for (const e of world.entities.iterate())
        if (!cast.has(e.id) && !e.hidden && (e.civilian || e.infected || e.companion || e.vehicle))
          room = Math.min(room, Math.hypot(e.transform.x - p.x, e.transform.z - p.z));
      if (room > radius) return p;
      if (room > most) [most, best] = [room, p];
    }
  return best;
}

/**
 * Whether a fence or a wall stands between two places: a ball of this radius, `y` metres up, is moved from `near` metres after
 * the one to `short` metres before the other.
 */
export function walled(
  { solids }: Pick<SimWorld, 'solids'>,
  from: Point,
  to: Point,
  { y = 1, radius = 0.05, step = 0.15, near = step, short = 0 }: { y?: number; radius?: number; step?: number; near?: number; short?: number } = {},
): boolean {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  for (let m = near; m < length - short; m += step)
    if (!solids.clear({ x: from.x + ((to.x - from.x) * m) / length, y, z: from.z + ((to.z - from.z) * m) / length }, radius, 1, false)) return true;
  return false;
}

/**
 * Plays a scene once, shot by shot. It only draws. Any key or tap ends it: if the story still holds the courier, the rest of
 * it runs unseen and as fast as it can (`View.hurry`), so the game is the same as if it was watched.
 */
export class FilmScene {
  readonly shots = new Shots();
  readonly stage: FilmStage;
  skipped = false;
  private name = '';
  private done = '';
  private readonly skip = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skipped = true;
  };
  /** `hurries`: a skipped scene takes the story that holds the courier with it. Not where that story is longer than the scene. */
  constructor(
    private readonly host: LevelViewHost,
    private readonly hurries = true,
  ) {
    this.stage = filmStage(host.world);
  }
  get running(): boolean {
    return !!this.name;
  }
  /** Whether this one may play: it has not been seen or skipped yet. */
  due(name: string): boolean {
    return this.done !== name && !this.host.view.spot && !this.host.view.inspectionPose;
  }
  /** `seconds` into the scene. Gives the number of its shot, or nothing when it is over. */
  play(name: string, seconds: number, cuts: readonly (Cut | Take)[], glide = false): number | undefined {
    if (!this.due(name)) return undefined;
    if (this.name !== name) {
      this.stop();
      this.name = name;
      this.skipped = false;
      window.addEventListener('keydown', this.skip);
      window.addEventListener('pointerdown', this.skip);
      this.host.postEffect(effect => effect.setDof(false));
    }
    let from = 0,
      i = 0;
    while (i < cuts.length && seconds >= from + cuts[i].seconds) from += cuts[i++].seconds;
    if (this.skipped || seconds < 0 || i === cuts.length) {
      if (this.skipped && this.hurries) this.hurry();
      this.stop(glide && !this.skipped);
      return undefined;
    }
    const cut = cuts[i],
      line = 'line' in cut ? cut.line() : cut;
    this.host.view.film(
      line &&
        this.shots.frame(
          this.host,
          line.a,
          line.b,
          line.floor,
          cut.shot,
          Number.isFinite(cut.seconds) ? (seconds - from) / cut.seconds : 0,
          'sees' in cut ? cut.sees : undefined,
        ),
    );
    return i;
  }
  /** The same over the running game, with the tick at which the scene began (undefined: there is none) and what is said meanwhile. The seconds into it.
   * `glide`: the picture goes back to the game's in one move. Not where the people stand on marks of the scene. */
  follow(start: number | undefined, takes: readonly Take[], glide = true): number | undefined {
    const { world, view } = this.host;
    if (!__QA_HOOKS__ || !viewProbes.figures) return undefined; // Only the film figures can act.
    const seconds = (world.tick - (start ?? 0)) / 60;
    if (start === undefined || view.spot || view.inspectionPose) this.stop(glide);
    else if (this.play(String(start), seconds, takes, glide) !== undefined) {
      this.says();
      return seconds;
    }
    return undefined;
  }
  /** What the mission says meanwhile is read under the picture. */
  says(): void {
    const { world, view } = this.host,
      said = world.systems.missions?.state.subtitle;
    if (said) view.filmLine.say({ lineId: said.id, text: said.text, at: world.tick, until: said.until }, world.tick);
  }
  private hurry(): void {
    const { world, view } = this.host,
      held = storyShot(world)?.id;
    // Over the running game nothing is skipped but the picture: whoever speaks is heard to the end.
    if (held === undefined) return;
    view.filmLine.skip();
    view.hurry = () => storyShot(world)?.id === held;
  }
  stop(glide = false): void {
    if (!this.name) return;
    window.removeEventListener('keydown', this.skip);
    window.removeEventListener('pointerdown', this.skip);
    this.stage.clear();
    this.host.view.endShot(glide);
    this.host.postEffect(effect => effect.setDof(true));
    this.shots.reset();
    this.shots.players = this.shots.reaction = undefined;
    this.done = this.name;
    this.name = '';
  }
}
