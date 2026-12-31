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
const lock: Shot = { size: 'detail', frame: [0, 0, 28, 0.72, 0.1, 27, -0.06, 0.6] };
const face: Shot = { size: 'close', frame: [0, 0, 152, 1.15, 0.02, 34, -0.1, 0.66] };
const gone: Shot = { size: 'wide', frame: [-3, 1.5, 24, 9.5, 1.3, 44, 2.5, 0.4] };
const seconds = [2.8, 1.7, 1.5, 2] as const;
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
    this.scene.shots.cast = new Set([1]);
    this.scene.play('drive-off', t, [
      cut(leaves, 0, { x, z }, ground),
      cut(lock, 1, key.at, key.y - 0.05),
      cut(face, 2, head.at, head.y),
      cut(gone, 3, { x, z }, ground),
    ]);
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
