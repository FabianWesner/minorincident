/**
 * Into the cellar, filmed. Why it exists: the door is barred, and now that nobody needs her to be strong her legs give way.
 * The shot for it is her on the floor against the wall, with the dog's head on her knee.
 */
import type { LevelViewHost, StagedHero } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { barHands, between } from '../../../render/district/cellarBar';
import { ahead, FilmScene, type Take } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';

const door: Shot = { size: 'detail', inside: true, frame: [0.12, 1.16, 52, 1.45, 0.34, 40, -0.12, 0.6] };
/** How long the bar is in the picture. */
const barS = 1.4;
/** She reaches the door and turns while we see the light come on. */
const lightS = 0.65;
/** How far it is out of its hooks: it falls into them. */
export const barOut = (t: number) => between(0.85, 0.35, t - lightS);
const bulb: Shot = { size: 'wide', inside: true, frame: [0, 1.85, -62, 1.35, -0.25, 44, -0.15, 0.4] };
// From above her shoulder line and across the dog's path, so we see both faces when they meet.
const slide: Shot = { size: 'two', inside: true, frame: [0.24, 0.77, -48, 2.25, 0.89, 46, -0.12, 0.55] };
const rest: Shot = { size: 'close', inside: true, frame: [0.32, 0.54, -52, 1.78, 0.51, 36, -0.09, 0.6] };

/** From the middle of the cellar: the wall beside the door, and the lamp. North is -z. */
const wall = { x: 0.96, z: 2.98 },
  lamp = { x: -1.666, z: 0.68 },
  north = Math.PI / 2;
const slideS = [lightS + barS, 4.3] as const,
  lands = 4.9,
  /** The dog comes past the foot of the stairs, this far off her own line. */
  slant = 0.12;

export class CellarFilm {
  private readonly film: FilmScene;
  private readonly heroes = new Map<number, StagedHero>();
  private staged = false;
  private shook = 0;
  private readonly takes: readonly Take[];
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const seat = () => ahead({ ...this.at(wall), y: 0, yaw: north }, 0);
    this.takes = [
      { seconds: lightS, shot: bulb, line: () => ({ a: this.at(lamp), b: this.at(wall), floor: 0 }) },
      { seconds: barS, shot: door, line: () => barHands(host, 'int.basement-cellar', 0)?.line ?? ahead({ ...host.world.entities.get(1)!.transform, yaw: -north }, 0) },
      { seconds: 4.8 - lightS - barS, shot: slide, line: seat },
      { seconds: Infinity, shot: rest, line: seat },
    ];
  }
  private at(p: { x: number; z: number }) {
    const [x, , z] = this.host.districts()?.world.districts[0].layout.anchors['cellar-interior']?.position ?? [0, 0, 0];
    return { x: x + p.x, z: z + p.z };
  }
  update(): void {
    const { host } = this,
      { world } = host,
      s = world.systems.missions?.state.l4,
      t = this.film.follow(s?.barredAt || undefined, this.takes);
    if (t === undefined) return this.clear();
    if (world.tick !== this.shook && (world.tick - s!.barredAt) % 75 === 0) {
      // Every hit above shakes some of the ceiling down.
      this.shook = world.tick;
      const p = this.at({ x: -0.6, z: 2.2 });
      host.vfx()?.effect('ash', p.x, p.z, 1);
    }
    this.staged = true;
    const survivor = world.entities.get(1)!.survivor!,
      [from, to] = slideS,
      u = Math.min(1, Math.max(0, (t - from) / (to - from))),
      down = u * u * (3 - 2 * u),
      p = this.at(wall);
    host.presentCourierStage({
      pose: { ...survivor, animation: 'idle', animationTick: s!.barredAt },
      stowed: true,
      ...(t < lightS + barS ? barHands(host, 'int.basement-cellar', barOut(t)) : { seat: { ...p, y: 0.62 - 0.46 * down, yaw: north } }),
    });
    this.film.shots.cast.set(
      1,
      part(t, [
        [0, { nod: 0.1, press: 0.7, browDown: 0.4 }],
        [1.4, { nod: 0.3, press: 0.3, shut: 0.4, browUp: 0.3 }],
        [2.8, { nod: -0.3, browUp: 0.7, fear: 0.4, open: 0.2 }],
        [4.2, { nod: 0.12, shut: 0.9, browUp: 0.6, frown: 0.5, press: 0.3 }],
        [5, { nod: 0.2, turn: -0.35, browUp: 0.6, frown: 0.35 }],
        [6, { nod: 0.16, turn: 0.34, tilt: -0.08, browUp: 0.55, smile: 0.28 }],
      ]),
    );
    this.dog(p, t);
  }
  /** It comes to her right side and lays its head on her knee. */
  private dog(p: { x: number; z: number }, t: number): void {
    const { host } = this,
      turn = between(lands, 5.8, t),
      away = Math.max(0, lands - t) * 0.8,
      stage: StagedHero = {
        x: p.x + 0.27 + away * Math.sin(slant),
        y: 0,
        z: p.z - 0.94 - away * Math.cos(slant),
        yaw: -north - slant - 0.21 * turn,
        speed: away ? 0.8 : 0,
        distance: Math.min(t, lands) * 0.8,
        ...(away ? {} : { headTarget: { x: p.x + 0.21 - 0.04 * turn, z: p.z - 0.62 + 0.09 * turn, pitch: -0.2 + 0.6 * turn } }),
      };
    this.heroes.clear();
    for (const e of host.world.entities.iterate()) if (e.companion) this.heroes.set(e.id, stage);
    host.presentHeroStages(this.heroes);
  }
  private clear(): void {
    if (!this.staged) return;
    this.staged = false;
    this.heroes.clear();
    this.host.presentHeroStages(this.heroes);
    this.host.presentCourierStage(undefined);
  }
  dispose(): void {
    this.film.stop();
    this.clear();
  }
}
