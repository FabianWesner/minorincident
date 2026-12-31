import { viewProbes } from '../presentation/ViewQa';
import { storyShot } from '../sim/missions/story';
import type { LevelViewHost } from './levelView';
import { Shots, type Acting, type Shot } from './shots';

type Point = { x: number; z: number };
/** The line of action of a shot, from the one it is about towards the other one, or the way they look or drive. */
export interface Line {
  a: Point;
  b: Point;
  floor: number;
}
/** One shot of a scene, how long it stands, and where its people are now (undefined: nobody left to film). */
export interface Take {
  readonly s: number;
  readonly shot: Shot;
  readonly line: () => Line | undefined;
}

/** The line of someone or something along its own heading. */
export const ahead = (t: Point & { y: number; yaw: number }, floor: number, forward = 0, right = 0): Line => {
  const c = Math.cos(t.yaw),
    s = Math.sin(t.yaw),
    a = { x: t.x + forward * c + right * s, z: t.z - forward * s + right * c };
  return { a, b: { x: a.x + c, z: a.z - s }, floor };
};

/** A part over time: from key to key as softly as people move. A name missing in one key is 0 there. */
export function part(t: number, keys: readonly (readonly [number, Acting])[]): Acting {
  const next = keys.findIndex(([at]) => at > t),
    [from, a] = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)],
    [to, b] = keys[next < 0 ? keys.length - 1 : next],
    u = to > from ? Math.max(0, (t - from) / (to - from)) : 1,
    k = u * u * (3 - 2 * u),
    out: Acting = {};
  for (const [, key] of keys) for (const name in key) {
    const n = name as keyof Acting;
    out[n] = (a[n] ?? 0) * (1 - k) + (b[n] ?? 0) * k;
  }
  return out;
}

/**
 * Plays a table of shots over the running game. It only draws. Any key or tap ends it: if the story still holds the
 * courier, the rest of it runs unseen and as fast as it can (`View.hurry`), so the game is the same as if it was watched.
 */
export class FilmScene {
  readonly shots = new Shots();
  private scene?: number;
  private running = false;
  private skipped = false;
  private readonly skip = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skipped = true;
  };
  constructor(private readonly host: LevelViewHost) {}

  /** Every camera step, with the tick at which the scene began (undefined: there is none). The seconds into it while it is filmed. */
  play(start: number | undefined, takes: readonly Take[]): number | undefined {
    const { world, view } = this.host;
    if (!__QA_HOOKS__ || !viewProbes.figures) return undefined; // Only the film figures can act.
    if (start === undefined || view.spot || view.inspectionPose) return this.stop(true);
    if (start !== this.scene) this.begin(start);
    if (!this.running) return undefined;
    if (this.skipped) {
      const held = storyShot(world)?.id;
      if (held !== undefined) view.hurry = () => storyShot(world)?.id === held;
      return this.stop(false);
    }
    const t = (world.tick - start) / 60;
    let from = 0;
    const take = takes.find(({ s }) => t < from + s || ((from += s), false));
    if (!take) return this.stop(true);
    const line = take.line(),
      said = world.systems.missions?.state.subtitle;
    if (said) view.filmLine.say({ text: said.text, at: world.tick, until: said.until }, world.tick);
    view.film(line && this.shots.frame(this.host, line.a, line.b, line.floor, take.shot, Number.isFinite(take.s) ? (t - from) / take.s : 0));
    return t;
  }
  private begin(start: number): void {
    this.stop(false);
    this.scene = start;
    this.running = true;
    this.skipped = false;
    this.shots.reset();
    this.host.postEffect(effect => effect.setDof(false));
    window.addEventListener('keydown', this.skip);
    window.addEventListener('pointerdown', this.skip);
  }
  stop(glide: boolean): undefined {
    if (!this.running) return;
    this.running = false;
    window.removeEventListener('keydown', this.skip);
    window.removeEventListener('pointerdown', this.skip);
    this.host.view.endShot(glide);
    this.host.postEffect(effect => effect.setDof(true));
  }
}
