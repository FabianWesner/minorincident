/**
 * The bus out of Fairhaven, filmed. Why it exists: everybody else is in, she is the last one on the street. The dog hops up
 * the steps, she after it, and the door folds shut. Then her face behind the window: she looks at the city they leave, and
 * lets go. At the end one bus on one road. The simulation runs on underneath; it only draws.
 */
import { part } from '../../../render/acting';
import { ahead, FilmScene, type Line, type Take } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost, StagedHero } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { runOutRule } from '../../../sim/missions/Respawn';
import { along, lengthOf, type Tread } from '../../../sim/vehicles/climbIn';
import { vehicleDoors } from '../../../data/vehicleDoors';
import { coachSeat } from '../../../data/vehicles';
import type { EntitySnapshot } from '../../../sim/world/types';
import { l7Departure } from '../data';
import { l7Bus } from '../corridor';
import { l7DepartureOf } from '../services';

/** From beside the door, a little to its rear: its open leaf stands at the front edge and would hide the steps. */
const steps: Shot = { size: 'wide', frame: [1.35, 1, -132, 4.9, 1.35, 50, -0.25, 0.5], inside: true };
const glass: Shot = { size: 'close', frame: [0.12, 2.16, 90, 2.1, 0, 25, -0.12, 0.66], inside: true };
const road: Shot = { size: 'wide', frame: [3, 1.9, 158, 15, 3.4, 40, 9, 0.35] };
/** While the mission still runs on: the burning city behind them, over the heads of those who ran after the bus. */
const behind: Shot = { size: 'wide', frame: [0, 9, 0, 12, 0, 34, 1.2, 0.4] };
const glassS = 3.4;

/** Her seat in the coach's own frame (EntityAssets.courierSeat): the window behind the door; the dog has the one beside her. */
const seat = { forward: coachSeat.courierForward, right: coachSeat.window };
/** She sets off so far before the foot of the steps, and is in after so long; the dog is ahead of her. */
const run = { leadM: 2.6, inS: 2.5, dogM: 1.1 };

export class DepartureView implements LevelView {
  private readonly scene: FilmScene;
  private seated = false;
  private staged = false;
  private readonly heroes = new Map<number, StagedHero>();
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
  }
  private get bus(): EntitySnapshot | undefined {
    const departure = l7DepartureOf(this.host.world);
    return departure?.cinematic ? this.host.world.entities.get(departure.state.busId) : undefined;
  }
  private along(forward: number, right: number): Line | undefined {
    const { bus } = this;
    return bus && ahead(bus.transform, Math.max(0, bus.transform.y - 0.7), forward, right);
  }
  private readonly takes: readonly Take[] = [
    { shot: steps, seconds: l7Departure.boardS, line: () => this.along(3.61, -1.65) },
    { shot: glass, seconds: glassS, line: () => this.along(seat.forward, seat.right) },
    { shot: road, seconds: l7Departure.seconds - glassS, line: () => this.along(0, 0) },
    { shot: behind, seconds: runOutRule.seconds, line: () => this.along(-20, 0) },
  ];
  camera(): void {
    const { world } = this.host,
      departure = l7DepartureOf(world),
      { bus } = this;
    if (!departure || !bus || !this.scene.due('departure')) return this.stop();
    const whole = l7Departure.boardS + l7Departure.seconds,
      { runOutTicks } = departure,
      t = runOutTicks ? whole + runOutRule.seconds - runOutTicks / 60 : Math.min(whole - 0.01, (world.tick - departure.state.startedAt) / 60);
    // The last picture stands until the level is over.
    const shot = this.scene.play('departure', t, this.takes);
    if (shot === undefined) return this.stop();
    if (shot === 0) this.climb(bus, t, departure.state.startedAt);
    else this.sit(bus, t - l7Departure.boardS);
  }
  /** The dog first, she after it: along the way through the door that everybody took. */
  private climb(bus: EntitySnapshot, t: number, since: number): void {
    const { way } = vehicleDoors[l7Bus.asset],
      [x, , z] = way[0],
      path = [[x + run.leadM * 0.8, 0, z - run.leadM * 0.6] as const, ...way].map(p => along(bus.transform, p)),
      long = lengthOf(path),
      gone = (t / run.inS) * long,
      her = on(path, gone),
      dog = on(path, gone + run.dogM),
      floor = bus.transform.y - 0.7;
    // The camera looks across the fight. Protect the entire run at the cut, including the low strip where the dog runs.
    // Leave room for an outstretched arm and the time it takes somebody approaching from the side to fade.
    const shots = this.scene.shots;
    if (!shots.clearPath) {
      const spacing = 0.6, spans = Math.ceil(long / spacing);
      // Sightlines just beyond the path, padded at both ends. Test the dog separately:
      // a foreground head can hide him without covering enough of a standing person.
      const strip = [];
      for (let i = -2; i <= spans + 2; i++) {
        const p = on(path, i * spacing);
        const x = p.x + (Math.max(0, -i) - Math.max(0, i - spans)) * spacing;
        for (const up of [0, 0.95]) {
          const y = floor + p.up + up;
          strip.push({
            x: x + (x - shots.position.x) * 0.4,
            y: y + (y - shots.position.y) * 0.4,
            z: p.z + (p.z - shots.position.z) * 0.4,
            height: 2.1,
          });
        }
      }
      shots.clearPath = strip;
    }
    this.scene.stage.play(1, { at: [her.x, her.z, her.yaw], rise: her.up, does: 'stand', take: 0, since, mood: { fear: 0.2, resolve: 0.4 } });
    this.host.presentCourierStage({ pose: { ...this.host.world.entities.get(1)!.survivor!, animation: 'idle' }, stowed: true });
    this.staged = true;
    const moves = gone + run.dogM < long;
    this.dog({ ...dog, y: floor + dog.up, speed: moves ? long / run.inS : 0, distance: gone });
  }
  /** At the window, the dog beside her. */
  private sit(bus: EntitySnapshot, t: number): void {
    this.scene.shots.clearPath = undefined;
    if (this.staged) {
      this.scene.stage.play(1, undefined);
      this.host.presentCourierStage(undefined);
      this.staged = false;
    }
    this.seated = true;
    this.host.presentCourierOccupantVehicle(bus.id);
    const at = along(bus.transform, [seat.forward + 0.16, 0, coachSeat.aisle - 0.1]);
    this.dog({ x: at.x, z: at.z, y: bus.transform.y - 0.7 + coachSeat.height - 0.06, yaw: bus.transform.yaw - 0.9, speed: 0, distance: 0 });
    this.scene.shots.cast.set(
      1,
      part(t, [
        [0, { nod: 0.16, browUp: 0.35, frown: 0.3, shut: 0.25 }],
        [0.9, { nod: -0.06, turn: -0.62, glance: -0.12, browUp: 0.6, frown: 0.35 }],
        [1.8, { nod: -0.04, turn: -0.66, glance: -0.1, browUp: 0.75, frown: 0.45, open: 0.1 }],
        [2.5, { nod: 0.08, turn: -0.5, browUp: 0.6, shut: 1, frown: 0.2 }],
        [3.2, { nod: 0.04, turn: -0.4, browUp: 0.5, smile: 0.35, shut: 0.1 }],
      ]),
    );
  }
  private dog({ x, z, y, yaw, speed, distance }: Omit<StagedHero, 'headTarget'>): void {
    this.heroes.clear();
    // The head goes ahead of the paws: that pins the whole animal to its place.
    const headTarget = { x: x + 0.3 * Math.cos(yaw), z: z - 0.3 * Math.sin(yaw), pitch: 0 };
    for (const e of this.host.world.entities.iterate()) if (e.companion) this.heroes.set(e.id, { x, y, z, yaw, speed, distance, headTarget });
    this.host.presentHeroStages(this.heroes);
  }
  private stop(): void {
    this.scene.shots.clearPath = undefined;
    this.scene.stop();
    if (this.heroes.size) {
      this.heroes.clear();
      this.host.presentHeroStages(this.heroes);
    }
    if (this.staged) this.host.presentCourierStage(undefined);
    if (this.seated) this.host.presentCourierOccupantVehicle(undefined);
    this.staged = this.seated = false;
  }
  dispose(): void {
    this.stop();
  }
}
/** Where somebody is who has come so far, and where he looks. */
function on(path: readonly Tread[], metres: number): Tread & { yaw: number } {
  let i = 1,
    rest = Math.max(0, metres);
  const span = (k: number) => lengthOf(path.slice(k - 1, k + 1));
  for (; i < path.length - 1 && rest > span(i); i++) rest -= span(i);
  const a = path[i - 1],
    b = path[i],
    k = Math.min(1, rest / (span(i) || 1));
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, up: a.up + (b.up - a.up) * k, yaw: -Math.atan2(b.z - a.z, b.x - a.x) };
}
