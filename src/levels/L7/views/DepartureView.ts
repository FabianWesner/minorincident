import { FilmScene, type Cut } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { l7Departure } from '../data';
import { l7DepartureOf } from '../services';

/**
 * "They are safe, and the city behind them is not." The bus drives away: the faces of those aboard before its rear window,
 * then one bus on one road. Everything moves with the bus; the line of action points back at the city.
 */
const aboard: Shot = { size: 'wide', frame: [1.3, 2.1, 180, 3.9, 0.3, 52, -0.2, 0.5], inside: true };
const together: Shot = { size: 'close', frame: [0.12, 2.1, 125, 1.12, 0.12, 46, -0.1, 0.6], inside: true };
const road: Shot = { size: 'wide', frame: [5, 1.9, 152, 21, 3.1, 40, 9, 0.35] };
const insideS = 3.4,
  facesS = 2.2;
/** The seats that are filled first (EntityAssets.placeSeat): the two on the right, in the middle of the coach. */
const firstSeats = { x: -1.18, z: 0.64 };

export class DepartureView implements LevelView {
  private readonly scene: FilmScene;
  private seated = false;
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
  }
  camera(): void {
    const { world } = this.host,
      departure = l7DepartureOf(world),
      bus = departure?.cinematic && world.entities.get(departure.state.busId);
    if (!departure || !bus || !this.scene.due('departure')) return this.stop();
    const { x, y, z } = bus.transform,
      floor = Math.max(0, y - 0.7),
      seats = { x: x + firstSeats.x, z: z + firstSeats.z },
      cut = (shot: Shot, seconds: number, a: { x: number; z: number }): Cut => ({ shot, seconds, a, b: { x: a.x - 1, z: a.z }, floor });
    const faces = departure.boarded.length > 0;
    const cuts = [
      ...(faces ? [cut(aboard, insideS, { x, z }), cut(together, facesS, seats)] : []),
      cut(road, l7Departure.seconds - (faces ? insideS + facesS : 0), { x, z }),
    ];
    // The last picture stands until the level is over.
    this.scene.play('departure', Math.min(l7Departure.seconds - 0.01, (world.tick - departure.state.startedAt) / 60), cuts);
    // She sits with them.
    this.seated = this.scene.running;
    this.host.presentCourierOccupantVehicle(this.seated ? bus.id : undefined);
  }
  private stop(): void {
    this.scene.stop();
    if (this.seated) this.host.presentCourierOccupantVehicle(undefined);
    this.seated = false;
  }
  dispose(): void {
    this.stop();
  }
}
