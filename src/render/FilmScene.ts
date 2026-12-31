import type { LevelViewHost } from './levelView';
import type { SimWorld } from '../sim/root/SimWorld';
import { filmStage, type FilmStage } from './filmStage';
import { Shots, type Shot } from './shots';

type Point = { x: number; z: number };
/** One picture of a scene: how long it stands, and between whom. */
export interface Cut {
  shot: Shot;
  seconds: number;
  a: Point;
  b: Point;
  /** Height of the ground they stand on. */
  floor: number;
}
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

/** Plays a scene once, shot by shot. Any key or tap ends it. */
export class FilmScene {
  readonly shots = new Shots();
  readonly stage: FilmStage;
  skipped = false;
  private name = '';
  private done = '';
  private readonly skip = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skipped = true;
  };
  constructor(private readonly host: LevelViewHost) {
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
  play(name: string, seconds: number, cuts: readonly Cut[], glide = false): number | undefined {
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
      this.stop(glide && !this.skipped);
      return undefined;
    }
    const { shot, a, b, floor } = cuts[i];
    this.host.view.film(this.shots.frame(this.host, a, b, floor, shot, (seconds - from) / cuts[i].seconds));
    return i;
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
