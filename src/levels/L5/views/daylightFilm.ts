/**
 * Out of the cellar, filmed. Why it exists: she comes back up into a city that has gone quiet, and is afraid to ask.
 * First the bar comes off the door, under her hands, for as long as the game has her at it.
 * The shot for it is her face, which knows before she says it.
 */
import type { LevelViewHost } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { barHands, between } from '../../../render/district/cellarBar';
import { ahead, FilmScene, type Take } from '../../../render/FilmScene';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l5 } from '../data';
import type { Shot } from '../../../render/shots';

const bar: Shot = { size: 'detail', inside: true, frame: [0.12, 1.2, 52, 1.45, 0.34, 40, -0.12, 0.6] };
const door: Shot = { size: 'two', frame: [0, 1.02, 20, 2.3, 0.04, 32, 0.12, 1.1] };
const city: Shot = { size: 'wide', frame: [0, 1.35, 166, 2, 0.35, 52, 0.7, 0.4] };
const face: Shot = { size: 'close', frame: [0, 1.16, -26, 1.3, 0.02, 27, -0.2, 0.75] };

const blindS = 2.9;

const cellar = 'int.basement-cellar';
/** Ticks she has been at the bar; nothing: she is not at it. */
function atBar(world: SimWorld): number {
  const { l5: state, steps } = world.systems.missions?.state ?? {};
  if (state?.phase !== 'cellar') return 0;
  return steps?.emerge.status === 'completed' ? l5.emerge.interactS * 60 : (steps?.emerge.interaction ?? 0);
}
/** How far the bar is off its hooks; undefined once she is out. */
export const barOut = (world: SimWorld) => (world.systems.missions?.state.l5?.phase === 'cellar' ? between(4, 0.62 * l5.emerge.interactS * 60, atBar(world)) : undefined);

export class DaylightFilm {
  private readonly film: FilmScene;
  private staged = false;
  private began?: number;
  private readonly takes: readonly Take[];
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const her = () => ahead(this.her.transform, this.her.transform.y - 0.7);
    this.takes = [
      { seconds: 2.6, shot: door, line: her },
      { seconds: 2.7, shot: city, line: her },
      { seconds: 3, shot: face, line: her },
    ];
  }
  private readonly lift: readonly Take[] = [{ seconds: Infinity, shot: bar, line: () => barHands(this.host, cellar, 0)?.line }];
  /** True while the picture is at the door of the cellar. */
  private lifts(): boolean {
    const { world } = this.host,
      ticks = atBar(world);
    this.began = ticks ? (this.began ?? world.tick - ticks) : undefined;
    if (!this.began || this.film.follow(this.began, this.lift) === undefined) return false;
    this.staged = true;
    this.host.presentCourierStage({ pose: { ...this.her.survivor!, animation: 'idle' }, stowed: true, ...barHands(this.host, cellar, barOut(world)!) });
    return true;
  }
  private get her() {
    return this.host.world.entities.get(1)!;
  }
  update(): void {
    if (this.lifts()) return;
    const s = this.host.world.systems.missions?.state.l5,
      t = this.film.follow((s?.phase === 'emerged' && s.emergedAt) || undefined, this.takes);
    // Out of the dark, the light is too much for her at first.
    const blind = t !== undefined && t < blindS;
    if (t !== undefined || this.staged) this.host.presentCourierStage(t !== undefined ? { pose: { ...this.her.survivor!, shieldPhase: blind ? t / blindS : undefined }, stowed: true } : undefined);
    this.staged = t !== undefined;
    if (t === undefined) return;
    this.film.shots.cast.set(
      1,
      part(t, [
        [0, { nod: 0.2, shut: 1, browDown: 0.7 }],
        [0.9, { nod: 0.12, shut: 0.7, browDown: 0.7 }],
        [2, { nod: 0, shut: 0.35, browDown: 0.4, open: 0.1 }],
        [2.6, { turn: 0.25, browUp: 0.5, open: 0.15 }],
        [4, { turn: -0.35, browUp: 0.5, open: 0.15 }],
        [5.2, { turn: 0.22, glance: 0.2, browUp: 0.7, open: 0.15 }],
        [6.2, { turn: -0.12, glance: -0.2, browUp: 0.8, fear: 0.3, open: 0.12 }],
        [6.9, { turn: -0.04, browUp: 0.9, fear: 0.45, frown: 0.3, press: 0.3 }],
        [7.4, { nod: 0.1, turn: -0.04, shut: 0.8, browUp: 0.8, frown: 0.5, press: 0.6 }],
        [8.1, { nod: -0.04, turn: -0.04, browUp: 0.95, fear: 0.4, frown: 0.45, open: 0.2 }],
      ]),
    );
  }
  dispose(): void {
    this.film.stop();
    if (this.staged) this.host.presentCourierStage(undefined);
  }
}
