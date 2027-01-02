/**
 * The ride with Engine 3, filmed. Why it exists: they drive to where everybody else runs away from, and all in the cab see it.
 * The shot for it is three faces behind the windscreen, and nobody speaks.
 */
import type { LevelViewHost } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { ahead, FilmScene, type Take } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';

const wheel: Shot = { size: 'wide', inside: true, frame: [0, 1.25, -42, 4.4, -0.7, 46, 0, 0.45] };
const street: Shot = { size: 'wide', frame: [0, 1.2, -6, 7.5, 0.1, 40, 0.4, 0.5] };
const faces: Shot = { size: 'two', inside: true, frame: [0, 2.12, -15, 2.05, 0.06, 43, -0.15, 0.95] };
/** From within the cab: the pillar of the windscreen stood between their faces. */
const hers: Shot = { size: 'close', inside: true, frame: [0, 2.08, -4, 0.55, 0.03, 53, -0.04, 1] };

export class EngineFilm {
  private readonly film: FilmScene;
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
  }
  private get state() {
    return this.host.world.systems.missions?.state.l2;
  }
  private along(forward: number, right: number) {
    const truck = this.host.world.entities.get(this.state!.truckId);
    return truck && ahead(truck.transform, 0, forward, right);
  }
  private readonly takes: readonly Take[] = [
    // Cut to the pavement before the first runner crosses the wheel camera.
    { seconds: 1.95, shot: wheel, line: () => this.along(1.8, -0.8) },
    // Between them on the pavement of Juniper, while the engine goes where they come from.
    { seconds: 2.45, shot: street, line: () => ({ a: { x: -32.4, z: -9 }, b: { x: -32.4, z: -8 }, floor: 0 }) },
    { seconds: 3, shot: faces, line: () => this.along(2.6, 0.02) },
    { seconds: Infinity, shot: hers, line: () => this.along(2.53, 0.13) },
  ];
  update(): void {
    const s = this.state,
      t = this.film.follow(s?.phase === 'ride' ? s.departAt : undefined, this.takes);
    if (t === undefined) return;
    const { cast } = this.film.shots,
      [driver, mate] = s!.crewIds;
    // Her eyes follow the last of them past the window, then she looks where they came from.
    cast.set(
      1,
      part(t, [
        [4.6, { nod: -0.16, turn: 0.5, glance: 0.25, browUp: 0.8, fear: 0.3, open: 0.12 }],
        [5.4, { nod: -0.16, turn: 0.5, glance: 0.25, browUp: 0.8, fear: 0.35, open: 0.12 }],
        [6.4, { nod: -0.2, browUp: 0.6, fear: 0.35, press: 0.3 }],
        [7.4, { nod: -0.16, turn: 0.12, glance: 0.2, browUp: 0.5, fear: 0.6, frown: 0.55, press: 0.35, smile: 0 }],
        [8.6, { nod: -0.12, turn: 0.31, glance: 0.24, browUp: 0.35, fear: 0.7, frown: 0.85, press: 0.45, smile: 0 }],
        [9.6, { nod: -0.1, turn: 0.23, glance: 0.14, browDown: 0.42, fear: 0.55, frown: 0.9, press: 0.65, smile: 0 }],
      ]),
    );
    cast.set(driver, part(t, [[4.4, { browDown: 0.4, press: 0.4 }], [5.4, { turn: -0.12, glance: -0.2, browDown: 0.3, press: 0.6 }], [6.3, { browDown: 0.6, press: 0.8 }]]));
    if (mate !== undefined) cast.set(mate, part(t, [[4.6, { turn: 0.5, glance: 0.2, browUp: 0.6, smile: 0, open: 0 }], [6, { nod: 0.25, shut: 0.35, frown: 0.3 }], [7.2, { nod: 0.08, browUp: 0.3, frown: 0.35 }]]));
  }
  dispose(): void {
    this.film.stop();
  }
}
