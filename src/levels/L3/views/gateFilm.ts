/**
 * The army checkpoint, filmed. Why it exists: the arm comes down behind her, and for the first time today nobody is after her.
 * Four pictures: the gate, her face, those who made it with her, the buses. They play on marks of their own, out of each other's
 * way and with empty hands; the game goes on underneath as if nobody watched.
 */
import type { LevelViewHost } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { FilmScene, type Take } from '../../../render/FilmScene';
import { footprint } from '../../../render/LightField';
import type { Shot } from '../../../render/shots';
import { l3 } from '../data';

type Point = { x: number; z: number };
const gateX = l3.finale.barrierX;
const at = (x: number, z: number): Point => ({ x: gateX + x, z });
/** Where she stands, and the officers of her squad, whose number may be anything from none to four. */
export const marks = { her: at(8.4, 0), officers: [at(6.3, 1.9), at(5.7, 0.9), at(6.1, 2.95), at(4.9, 0.1)] } as const;
const east = (p: Point): Point => ({ x: p.x + 1, z: p.z });

// A fixed spot above the centre lane, between the watchtowers. At shoulder height the evacuees could veto every angle,
// leaving the gameplay camera on empty paving while the actors stood on their marks.
const gate: Shot = { size: 'wide', inside: true, frame: [0, 1.1, -7, 10.7, 3.9, 40, -0.5, 0.5] };
const face: Shot = { size: 'close', frame: [0, 1.2, -16, 1.6, 0.05, 26, -0.12, 0.85] };
const group: Shot = { size: 'two', frame: [0, 1.32, 7, 4.5, 0.08, 34, -0.3, 0.8] };
const buses: Shot = { size: 'wide', frame: [0, 1.35, -38, 7.6, 0.35, 42, -0.4, 0.5] };

/** How long each picture stands, seconds. */
const shutS = 2.3,
  faceS = 2.6,
  groupS = 2.6,
  busS = 2;
/** Where the avenue burns. */
const smoke = [
  [200, 6],
  [190, -7],
] as const;
const lamps = [marks.her, { x: marks.officers[0].x, z: 2.3 }].map(({ x, z }) =>
  footprint({ type: 'point', color: 'light_sun_golden', intensity: 2.6, range: 4.2, flicker: 'none', position: [x + 1, 3, z], direction: [0, -1, 0] }),
);

export class GateFilm {
  private readonly film: FilmScene;
  private smoked = 0;
  private scene?: number;
  /** Her and those of her squad who are left, in the order of the marks. */
  private officers: number[] = [];
  private filming = false;
  private readonly withThem: readonly Take[];
  private readonly alone: readonly Take[];
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const line = (a: Point) => () => ({ a, b: east(a), floor: 0 });
    const shut: Take = { seconds: shutS, shot: gate, line: line(at(3.6, 0.3)) },
      hers: Take = { seconds: faceS, shot: face, line: line(marks.her) },
      board: Take = { seconds: busS, shot: buses, line: line(at(12.6, 3.6)) };
    this.alone = [shut, hers, board];
    this.withThem = [shut, hers, { seconds: groupS, shot: group, line: () => this.middle() }, board];
  }
  private middle() {
    const all = marks.officers.slice(0, this.officers.length),
      mean = (axis: 'x' | 'z') => all.reduce((sum, p) => sum + p[axis], 0) / all.length,
      a = { x: mean('x'), z: mean('z') };
    return { a, b: east(a), floor: 0 };
  }
  update(): void {
    const { world } = this.host,
      s = world.systems.missions?.state.l3,
      start = (!s?.doneAt && s?.barrierClosedAt) || undefined;
    if (start !== undefined && start !== this.scene) this.cast();
    this.scene = start;
    const shut = start === undefined ? -1 : world.tick - start;
    if (shut >= 0 && shut < 180 && shut % 45 === 0 && world.tick !== this.smoked) {
      this.smoked = world.tick;
      for (const [x, z] of smoke) this.host.vfx()?.effect('smoke', x, z, 5);
    }
    const t = this.film.follow(start, this.officers.length ? this.withThem : this.alone, false);
    this.filming = t !== undefined;
    if (t !== undefined) this.play(t, start!);
  }
  /** Who is there when the arm comes down. */
  private cast(): void {
    const { world } = this.host,
      squad = world.systems.missions!.state.l3!.squad.map(m => m.id),
      living = squad.filter(id => {
        const e = world.entities.get(id);
        return e && !e.hidden && !e.infection && !e.infected && e.health.current > 0;
      });
    this.officers = living.slice(0, marks.officers.length);
    this.film.shots.players = new Set([1, ...this.officers]);
  }
  private play(t: number, zero: number): void {
    const { stage, shots } = this.film,
      { her, officers } = marks,
      turned = t >= shutS,
      theirs = t - shutS - faceS;
    // She looks back until the arm is down. Then she lets go of the breath she has held since the station.
    stage.play(1, {
      at: [her.x, her.z, turned ? 0 : Math.PI - 0.5],
      take: +turned,
      does: 'stand',
      since: zero,
      watch: turned ? (t > shutS + 1.7 && this.officers.length ? this.officers[0] : undefined) : [gateX, 1.1, 0],
      mood: { relief: turned ? 0.7 : 0.1, fear: turned ? 0 : 0.3 },
    });
    for (const [i, id] of this.officers.entries()) {
      const p = officers[i],
        next = this.officers[i ? 0 : 1] ?? 1,
        // In their own picture they stand half towards each other, and the sergeant ends on her.
        inward = (2 - p.z) * 0.3;
      stage.play(id, {
        at: [p.x, p.z, turned ? -inward : Math.PI],
        take: +turned,
        does: i === 1 ? 'listen' : 'stand',
        // The officer nearest the left edge settles both hands on the belt. The long
        // change from hands behind the back to arms folded swept through the next face.
        grips: turned && i === 2 ? [p.x + 0.28, 0.74, p.z - 0.23, p.x + 0.34, 0.76, p.z + 0.12] : undefined,
        since: zero,
        watch: turned ? (!i && theirs > 1.2 ? 1 : next) : [gateX, 1.1, 0],
        mood: { relief: turned ? 0.6 : 0.1 },
      });
      if (theirs > 0)
        shots.cast.set(
          id,
          i
            ? part(theirs - 0.15 * i, [[0, { browUp: 0.3 }], [0.7, { shut: 1, nod: 0.12, browUp: 0.4 }], [1.3, { nod: -0.03, browUp: 0.3, smile: 0.4 }]])
            : part(theirs, [[0, { browUp: 0.35, press: 0.3 }], [0.8, { browUp: 0.3, smile: 0.3 }], [1.6, { nod: 0.22, shut: 0.4, smile: 0.4 }], [2.1, { nod: -0.02, browUp: 0.3, smile: 0.5 }]]),
        );
    }
    const own = t - shutS;
    if (own > 0)
      shots.cast.set(
        1,
        part(own, [
          [0, { browUp: 0.7, fear: 0.25, open: 0.2 }],
          [0.6, { nod: 0.08, shut: 1, browUp: 0.6, open: 0.12 }],
          [1.3, { nod: 0.1, shut: 1, browUp: 0.5, smile: 0.2 }],
          [1.8, { nod: -0.04, browUp: 0.45, smile: 0.45 }],
          [2.4, { nod: -0.06, turn: 0.12, browUp: 0.4, smile: 0.7 }],
        ]),
      );
  }
  /** The compound lies in the shadow of its buses: a lamp of the assembly point falls on whoever is filmed. */
  fieldLights(): void {
    const field = this.host.lighting()?.field;
    if (!this.filming || !field?.active) return;
    for (const lamp of lamps) field.push(lamp);
  }
  dispose(): void {
    this.film.stop();
  }
}
