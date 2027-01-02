/**
 * The police line at the bridge, filmed. Why it exists: the panel slides shut behind her, and she is let go of for a moment.
 * Three pictures: the gate and she who still looks back at it, her face, and from above all who are safe behind the line.
 * She plays on a mark of her own with empty hands; the officers go on holding the line, as the game has them do.
 */
import { part } from '../../../render/acting';
import { FilmScene, type Take } from '../../../render/FilmScene';
import type { LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import type { EntitySnapshot } from '../../../sim/world/types';
import { l2 } from '../data';

type Point = { x: number; z: number };
const gateX = l2.checkpoint.gateX;
/** Where she stands behind the officers: between them, the sedan and the lamp. */
const her: Point = { x: gateX + 5.6, z: 32.2 };
/** Between the sedan and the railing whoever waits there stands at one of these places in the film, out of the way of the lens. */
const pocket = { from: gateX + 4.9, to: gateX + 9, z: 30.4 },
  aside: readonly Point[] = [
    [7.4, 31.2],
    [8.4, 31.4],
    [4.6, 34.2],
    [6.3, 30.9],
    [3.6, 34.3],
    [2.7, 34],
  ].map(([x, z]) => ({ x: gateX + x, z }));
const east = (p: Point): Point => ({ x: p.x + 1, z: p.z });

const gate: Shot = { size: 'wide', frame: [0, 1.2, 24, 7.3, 0.35, 36, -0.3, 0.6] };
const face: Shot = { size: 'close', frame: [0, 1.2, 12, 1.6, 0.05, 27, -0.12, 0.85] };
/** The lens rises over the people and the line, until the town lies behind them. */
const farewell: Shot = { size: 'wide', frame: [-0.8, 1.1, 30, 4.6, 2.1, 42, 0.7, 0.6] };
const gateS = 2.2,
  faceS = 2.4,
  /** Longer than the game runs out after the gate has shut (runOutRule): the card ends it. */
  farewellS = 7;

export class BridgeFilm {
  private readonly film: FilmScene;
  private readonly takes: readonly Take[];
  private scene?: number;
  private moved: number[] = [];
  private threatened = false;
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const line = (a: Point) => () => ({ a, b: east(a), floor: 0 });
    this.takes = [
      { seconds: gateS, shot: gate, line: line({ x: gateX + 1.6, z: 30.4 }) },
      { seconds: faceS, shot: face, line: line(her) },
      { seconds: farewellS, shot: farewell, line: line(her) },
    ];
  }
  update(): void {
    const { world } = this.host,
      mission = world.systems.missions,
      shut = mission?.state.l2?.gateClosedAt || undefined,
      start = mission?.state.phase === 'playing' ? shut : undefined;
    if (start !== undefined && start !== this.scene) this.cast();
    this.scene = start;
    const t = this.film.follow(start, this.takes, false);
    if (t !== undefined) this.play(t, start!);
  }
  /** Who of the people behind the line has to make room. */
  private cast(): void {
    const { world } = this.host;
    this.threatened = false;
    const inPocket = (e: EntitySnapshot) =>
      !!e.civilian &&
      !e.civilian.ally &&
      !e.hidden &&
      !e.infected &&
      e.health.current > 0 &&
      e.transform.x > pocket.from &&
      e.transform.x < pocket.to &&
      e.transform.z > pocket.z;
    this.moved = [...world.entities.iterate()].filter(inPocket).map(e => e.id);
    // The pavement can be covered in fallen infected. Keep the scenery checks,
    // but let the film veil clear standing bystanders instead of rejecting every angle.
    this.film.shots.clearPath = [{ ...her, y: 0.7, height: 1.5 }];
  }
  private play(t: number, zero: number): void {
    const { stage, shots } = this.film,
      turned = t >= gateS,
      own = t - gateS;
    // The side entrance can let pursuers inside. Once she sees one here, keep
    // her on guard for the rest of the shot, even if an officer knocks it down.
    this.threatened ||= this.host.world.systems.infected!.active.some(e =>
      !e.hidden && !e.infected?.hidden && e.health.current > 0 && e.transform.x > gateX &&
      Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < 5,
    );
    for (const [i, id] of this.moved.slice(0, aside.length).entries()) {
      const p = aside[i];
      stage.play(id, {
        at: [p.x, p.z, Math.atan2(p.z - her.z, her.x - p.x)],
        does: 'stand',
        take: 0,
        since: zero,
        watch: 1,
        mood: this.threatened ? { fear: 0.5 } : { relief: 0.4 },
      });
    }
    stage.play(1, {
      at: [her.x, her.z, turned ? 0 : Math.PI - 0.4],
      take: +turned,
      does: 'stand',
      since: zero,
      watch: turned ? undefined : [gateX, 1.1, 30.4],
      mood: turned && !this.threatened ? { relief: 0.5, fear: 0.1 } : { relief: 0, fear: 0.4 },
    });
    if (turned)
      shots.cast.set(
        1,
        part(own, this.threatened ? [
          [0, { browUp: 0.7, fear: 0.55, open: 0.25 }],
          [0.6, { turn: 0.23, glance: 0.45, fear: 0.65, open: 0.18 }],
          [1.4, { turn: -0.12, glance: -0.2, browDown: 0.35, press: 0.3 }],
          [2.1, { nod: -0.04, browDown: 0.4, press: 0.4, fear: 0.35 }],
        ] : [
          [0, { browUp: 0.7, fear: 0.35, open: 0.25 }],
          [0.7, { nod: 0.1, shut: 1, browUp: 0.6, open: 0.15 }],
          [1.4, { nod: 0.06, browUp: 0.55, press: 0.25 }],
          [2.1, { nod: -0.04, browUp: 0.4, smile: 0.35 }],
        ]),
      );
  }
  dispose(): void {
    this.film.stop();
  }
}
