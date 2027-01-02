/**
 * At the station, filmed. Why it exists: the captain is the first one who is kind to her, and she looked past him.
 * The shot for it is his face over her shoulder, then hers. Only if she stands and listens: whoever walks goes on walking.
 */
import { part } from '../../../render/acting';
import { FilmScene, type Take } from '../../../render/FilmScene';
import type { LevelViewHost } from '../../../render/levelView';
import { speakingNpc } from '../../../render/npc/talkingNpc';
import type { Shot } from '../../../render/shots';

const his: Shot = { size: 'two', frame: [0.05, 1.14, 17, 1.9, 0.18, 33, -0.12, 0.7] };
// The reverse starts at the other end of the line. Reverse the bearing too, so they look towards one another.
const hers: Shot = { size: 'close', frame: [0, 1.19, -25, 1.55, 0.08, 30, -0.1, 0.85] };
/** How long the picture stays with him, seconds. */
const hisS = 2.9;
const listensTicks = 40,
  nearM = 7;

export class StationFilm {
  private readonly film: FilmScene;
  private readonly was = { x: NaN, z: NaN, tick: 0 };
  private scene?: { at: number; captain: number };
  private heard = false;
  private staged?: number;
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
  }
  private at(id: number) {
    return this.host.world.entities.get(id)!.transform;
  }
  private readonly takes: readonly Take[] = [
    { seconds: hisS, shot: his, line: () => ({ a: this.at(this.scene!.captain), b: this.at(1), floor: this.at(this.scene!.captain).y - 0.7 }) },
    { seconds: 2.2, shot: hers, line: () => ({ a: this.at(1), b: this.at(this.scene!.captain), floor: this.at(1).y - 0.7 }) },
  ];
  update(): void {
    const { world } = this.host,
      l2 = world.systems.missions?.state.l2,
      { x, z } = this.at(1),
      { was } = this;
    if (Math.hypot(x - was.x, z - was.z) > 0.02 || Number.isNaN(was.x)) Object.assign(was, { x, z, tick: world.tick });
    const captain = l2?.phase === 'calm' ? l2.crewIds.find(id => speakingNpc(world, id)) : undefined;
    // She has turned away from him: the picture is hers again.
    if (this.scene && was.tick > this.scene.at) this.scene = undefined;
    if (captain !== undefined && !this.heard) {
      const p = this.at(captain);
      if (world.tick - was.tick >= listensTicks && Math.hypot(p.x - x, p.z - z) < nearM) {
        this.scene = { at: world.tick, captain };
        this.film.shots.players = new Set([1, captain]);
      }
    }
    this.heard = captain !== undefined;
    const t = this.film.follow(this.scene?.at, this.takes, false);
    if (t === undefined) return this.release();
    const { cast } = this.film.shots,
      { at, captain: he } = this.scene!,
      him = this.at(he),
      yaw = Math.atan2(him.z - z, x - him.x);
    // Whoever tells somebody she is safe looks at her while he says it, and she at him.
    this.film.stage.play(he, { at: [him.x, him.z, yaw], does: 'talk', since: at, take: at, watch: 1 });
    this.staged = he;
    // Her double listens with empty hands: the bat she carries lay across her own close shot. It stands anew for that shot, so
    // that nothing of her is still swinging when the picture changes.
    this.film.stage.play(1, { at: [x, z, yaw + Math.PI], does: 'listen', since: at, take: at + Number(t >= hisS), watch: he });
    cast.set(he, part(t, [[0, { browUp: 0.35, smile: 0.2 }], [1.4, { nod: 0.1, browUp: 0.2, smile: 0.35 }], [2.4, { smile: 0.4 }]]));
    cast.set(1, part(t, [[0, { nod: -0.1 }], [2.9, { nod: -0.12, browUp: 0.45, press: 0.25 }], [3.9, { nod: 0.06, browUp: 0.3, smile: 0.3 }], [4.8, { nod: -0.06, smile: 0.35 }]]));
  }
  private release(): void {
    if (this.staged === undefined) return;
    this.film.stage.play(this.staged, undefined);
    this.film.stage.play(1, undefined);
    this.staged = undefined;
  }
  dispose(): void {
    this.release();
    this.film.stop();
  }
}
