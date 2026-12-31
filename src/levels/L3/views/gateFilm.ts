/**
 * The army checkpoint, filmed. Why it exists: they are in, and only now does the sergeant see who is not.
 * The shot for it is his face as he counts his people and stops too early.
 */
import type { LevelViewHost } from '../../../render/levelView';
import type { StagedPose } from '../../../render/npc/RoutineProps';
import { part } from '../../../render/acting';
import { ahead, FilmScene, type Line, type Take } from '../../../render/FilmScene';
import type { Acting, Shot } from '../../../render/shots';
import { livingSquadSpeaker } from '../collapse/squad';
import { l3 } from '../data';

const gate: Shot = { size: 'wide', frame: [0, 1.3, 14, 4.6, 0.1, 50, -0.4, 0.5] };
const counting = (angle: number): Shot => ({ size: 'close', frame: [0, 1.3, angle, 1.55, 0.02, 27, -0.2, 0.85] }),
  angles = [20, -20, 42, -42];
const waiting: Shot = { size: 'wide', frame: [0, 1.15, 40, 4.4, 0.2, 44, -0.3, 0.45] };
const nod: Shot = { size: 'two', frame: [0, 1.22, -20, 2.1, 0.04, 29, -0.25, 0.75] };

/** The arm is down so long after the order, ticks; how long the pictures take, seconds. */
const shutTicks = 45,
  wideS = 2.3,
  countS = 3.7,
  nodS = 2.6,
  /** Without him: the gate shorter, then those who are called to the buses. */
  aloneS = 1.4,
  waitingS = 1.9,
  /** He turns to her before the picture does. */
  turnS = 0.5;
/** Where the avenue burns. */
const smoke = [
  [200, 6],
  [190, -7],
] as const;
/** One look per head: when, and how far to the side. */
const heads = [
  [2.7, 0.42],
  [3.3, 0.2],
  [3.9, -0.02],
  [4.5, -0.3],
] as const;

export class GateFilm {
  private readonly film: FilmScene;
  private readonly poses = new Map<number, StagedPose>();
  private sergeant?: number;
  private smoked = 0;
  private yaw = 0;
  /** His close shot, chosen when it begins. */
  private close?: Shot;
  private scene?: number;
  /** Where they stood when the picture came to them: they walk out of it to the bus. */
  private called?: Line;
  private readonly takes: readonly Take[];
  private readonly alone: readonly Take[];
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const x = l3.finale.barrierX,
      side = () => (this.close ??= counting(this.freeAngle()));
    const shut = () => ({ a: { x, z: 0 }, b: { x: x + 1, z: 0 }, floor: 0 });
    this.alone = [
      { seconds: aloneS, shot: gate, line: shut },
      { seconds: waitingS, shot: waiting, line: () => (this.called ??= this.group() ?? shut()) },
    ];
    this.takes = [
      { seconds: wideS, shot: gate, line: shut },
      {
        seconds: countS,
        get shot() {
          return side();
        },
        line: () => (this.his ? ahead({ ...this.his, yaw: this.yaw }, this.floor) : undefined),
      },
      // As she sees him.
      { seconds: nodS, shot: nod, line: () => (this.his ? { a: this.his, b: this.hers, floor: this.floor } : undefined) },
    ];
  }
  /** Those who wait at the buses, seen from her side. */
  private group() {
    const { world } = this.host,
      at = (world.systems.missions?.state.l3?.waitingIds ?? []).flatMap(id => {
        const e = world.entities.get(id);
        return e && !e.hidden && e.passengerOf === undefined ? [e.transform] : [];
      });
    if (!at.length) return undefined;
    const middle = (axis: 'x' | 'z') => at.reduce((sum, p) => sum + p[axis], 0) / at.length;
    return { a: { x: middle('x'), z: middle('z') }, b: this.hers, floor: at[0].y - 0.7 };
  }
  private get his() {
    return this.sergeant === undefined ? undefined : this.host.world.entities.get(this.sergeant)?.transform;
  }
  private get hers() {
    return this.host.world.entities.get(1)!.transform;
  }
  private get floor() {
    return this.his!.y - 0.7;
  }
  private towards(p: { x: number; z: number }): number {
    return -Math.atan2(p.z - this.his!.z, p.x - this.his!.x);
  }
  /** From where nobody stands before his face. */
  private freeAngle(): number {
    const his = this.his!,
      people = [...this.host.world.entities.iterate()].filter(e => e.id !== this.sergeant && !e.hidden && !e.corpse);
    return (
      angles.find(angle => {
        const yaw = this.yaw - (angle * Math.PI) / 180,
          c = Math.cos(yaw),
          s = -Math.sin(yaw);
        return people.every(({ transform: p }) => {
          const along = (p.x - his.x) * c + (p.z - his.z) * s,
            aside = Math.abs((p.z - his.z) * c - (p.x - his.x) * s);
          return along < 0 || along > 2 || aside > 0.75;
        });
      }) ?? angles[0]
    );
  }
  update(): void {
    const { world } = this.host,
      s = world.systems.missions?.state.l3,
      start = s?.barrierClosedAt && !s.doneAt && world.tick >= s.barrierClosedAt + shutTicks ? s.barrierClosedAt + shutTicks : undefined;
    if (start !== undefined && start !== this.scene) this.cast();
    this.scene = start;
    const shut = s?.barrierClosedAt ? world.tick - s.barrierClosedAt : -1;
    if (shut >= 0 && shut < 180 && shut % 45 === 0 && world.tick !== this.smoked) {
      this.smoked = world.tick;
      for (const [x, z] of smoke) this.host.vfx()?.effect('smoke', x, z, 5);
    }
    const t = this.film.follow(start, this.his ? this.takes : this.alone);
    this.film.shots.cast.clear();
    if (t === undefined || this.sergeant === undefined || !this.his) {
      if (this.poses.size) {
        this.poses.clear();
        this.host.npcs()?.setStagedPoses(this.poses);
      }
      return;
    }
    const nods = t > wideS + countS,
      turned = t > wideS + countS - turnS;
    this.poses.set(this.sergeant, { ...this.his, yaw: turned ? this.towards(this.hers) : this.yaw });
    this.host.npcs()?.setStagedPoses(this.poses);
    // He is with his people, not with the voice on the loudspeaker.
    this.film.shots.cast.set(this.sergeant, { ...(nods ? this.nod(t - wideS - countS) : this.count(t)), steady: 0.9 });
  }
  /** Who he is, and which way he stands: towards those he has brought. */
  private cast(): void {
    const { world } = this.host;
    this.sergeant = livingSquadSpeaker(world);
    this.close = this.called = undefined;
    if (!this.his) return;
    const others = world.systems.missions!.state.l3!.squad.flatMap(m => (m.id === this.sergeant ? [] : (world.entities.get(m.id)?.transform ?? []))),
      n = others.length;
    this.yaw = this.towards(n ? { x: others.reduce((a, p) => a + p.x, 0) / n, z: others.reduce((a, p) => a + p.z, 0) / n } : { x: l3.finale.barrierX, z: 0 });
  }
  private count(t: number): Acting {
    const squad = this.host.world.systems.missions!.state.l3!.squad.length - 1,
      all = squad >= heads.length - 1,
      seen = heads.slice(0, Math.max(1, squad)),
      last = seen.at(-1)![0] + 0.45,
      keys: [number, Acting][] = seen.flatMap(([at, turn]): [number, Acting][] => [
        [at, { turn, browUp: 0.35, press: 0.2 }],
        [at + 0.22, { turn, nod: 0.13, browUp: 0.2, open: 0.3 }],
        [at + 0.4, { turn, browUp: 0.35, press: 0.1 }],
      ]);
    // All there: he breathes out. Somebody missing: his eyes go on to the next head, find none, and drop.
    if (all) keys.push([last + 0.5, { nod: 0.05, shut: 1, browUp: 0.4, smile: 0.25 }], [last + 1, { nod: -0.05, browUp: 0.4, smile: 0.35 }]);
    else {
      const next = seen.at(-1)![1] - 0.28;
      keys.push([last + 0.1, { turn: next, glance: -0.15, browUp: 0.7 }], [last + 0.8, { turn: next, glance: -0.15, browUp: 0.9, fear: 0.3, open: 0.12 }]);
      keys.push([last + 1.5, { turn: next / 2, nod: 0.3, shut: 0.45, frown: 0.5, press: 0.5 }]);
    }
    return part(t, keys);
  }
  private nod(t: number): Acting {
    return part(t, [
      [0, { nod: 0.1, press: 0.4, browUp: 0.3 }],
      [0.6, { nod: -0.06, press: 0.4, browUp: 0.4 }],
      [1.05, { nod: 0.3, press: 0.5, shut: 0.5 }],
      [1.6, { nod: 0, press: 0.35, browUp: 0.35, smile: 0.12 }],
    ]);
  }
  dispose(): void {
    this.film.stop();
  }
}
