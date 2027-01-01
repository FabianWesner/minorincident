import { Vector3 } from 'three/webgpu';
import { FilmScene, type Cut } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { l8Of } from '../access';
import { Keys } from './keys';

/**
 * "He got them out." They drive away while the lamps of the zoo go out behind them, and Hale's keys swing in the lock.
 * Everything moves with the vehicle. The line of action points back at the zoo.
 */
const leaves: Shot = { size: 'wide', frame: [3.4, 1.7, 162, 10.5, -0.2, 42, 1.5, 0.4] };
// From the passenger side include the wheel and her hands around Hale's keys.
const lock: Shot = { size: 'detail', frame: [0.1, 0.27, 82, 0.92, 0.12, 46, -0.06, 0.6], inside: true };
const face: Shot = { size: 'close', frame: [0, 0.02, 126, 1.15, 0.2, 34, -0.2, 0.75], inside: true };
const seconds = [2.6, 2, 3.4] as const;
/** From the driver's hips: the lock beside the steering column, and her face. */
const lockAt = new Vector3(0.42, 0.16, 0.02),
  faceAt = new Vector3(0.12, 0.56, 0);
/** Where the hips are if the vehicle is not drawn: ahead, up, to its right. */
const hips = new Vector3(0.9, 1.5, -0.55);

export class DriveOffView implements LevelView {
  private readonly scene: FilmScene;
  private readonly keys: Keys;
  private readonly seat = new Vector3();
  private readonly origin = new Vector3();
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
    this.keys = new Keys(host.materials!);
  }
  camera(): void {
    const { world } = this.host,
      zoo = l8Of(world.systems.missions)?.state,
      car = zoo?.departureFrom ? world.entities.get(zoo.carId) : undefined;
    if (!zoo || !car || !this.scene.due('drive-off')) return this.stop();
    const { x, y, z, yaw } = car.transform,
      cos = Math.cos(yaw),
      sin = Math.sin(yaw),
      model = this.host.vehicles()?.model(car.id),
      seat = model?.getObjectByName('driverSeat');
    if (!this.scene.running) {
      this.seat.copy(hips);
      if (model && seat) model.worldToLocal(seat.getWorldPosition(this.seat));
      if (seat) {
        this.keys.position.copy(lockAt);
        seat.add(this.keys);
      }
    }
    const ground = model ? model.getWorldPosition(this.origin).y : y,
      spot = (at: Vector3) => {
        const ahead = this.seat.x + at.x,
          right = this.seat.z + at.z;
        return { at: { x: x + ahead * cos + right * sin, z: z - ahead * sin + right * cos }, y: ground + this.seat.y + at.y };
      };
    const cut = (shot: Shot, n: number, a: { x: number; z: number }, floor: number): Cut => ({
      shot,
      seconds: seconds[n],
      a,
      b: { x: a.x - cos, z: a.z + sin },
      floor,
    });
    const key = spot(lockAt),
      head = spot(faceAt),
      t = (world.tick - zoo.chaseAt) / 60;
    this.scene.shots.players = new Set([1]);
    this.scene.play('drive-off', t, [cut(leaves, 0, { x, z }, ground), cut(lock, 1, key.at, key.y - 0.05), cut(face, 2, head.at, head.y)]);
    this.keys.visible = this.scene.running;
    // The road shakes them, less and less.
    this.keys.rotation.set(0.22 * Math.sin(t * 7.3), 0, 0.3 * Math.sin(t * 5.1) + 0.06 * Math.sin(t * 17));
  }
  private stop(): void {
    this.scene.stop();
    this.keys.visible = false;
  }
  dispose(): void {
    this.stop();
    this.keys.dispose();
  }
}
