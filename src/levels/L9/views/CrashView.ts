import { Vector3 } from 'three/webgpu';
import { FilmScene, type Cut } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { l9Of } from '../access';

/**
 * "It followed her even here, and now it runs for the city." The leap onto the roof, the fall, the wet stone, and the thing that looks at her.
 * The mission keeps its own camera to decide when the Mega may go; once it is gone no shot looks that way.
 */
const wheel: Shot = { size: 'close', frame: [0, 0.02, 54, 1.15, 0.2, 34, -0.1, 0.75], inside: true };
const leap: Shot = { size: 'wide', frame: [-1, 2.1, 22, 11, -0.5, 44, 0.8, 0.4] };
// Look back along the deck from above the collapsing side truss.
const fall: Shot = { size: 'wide', frame: [1, 1.9, 36, 14, 8.6, 43, 2, 0.4] };
/** From above her shoulder, never from her feet: face and arm in the picture, the body across it. */
const stone: Shot = { size: 'close', frame: [0.45, 0.4, -66, 1.7, 1.1, 34, -0.2, 0.6] };
const behindHer: Shot = { size: 'shoulder', frame: [-0.6, 0.95, 24, 3.6, 0.7, 41, -0.4, 0.5] };
const beast: Shot = { size: 'close', frame: [0.35, 1.75, 14, 3.4, -0.1, 36, -0.7, 0.55] };
const still: Shot = { size: 'close', frame: [0, 1.28, 26, 1.3, 0, 30, -0.2, 0.66] };
const runs: Shot = { size: 'shoulder', frame: [1.2, 1.35, 166, 3.2, 0.25, 40, -0.2, 0.45] };
/** From the driver's hips to her face. */
const faceAt = new Vector3(0.12, 0.56, 0);
/** From the end of the approach: the fall, on the ground, it stands up behind her, its face, her face, it runs, her face.
 * It has got up 5.53 seconds after the fall and roars at 6: the cut to its face lies between the two, so it never shows its back there.
 * Nobody films her back while she bends down to get up. */
// Stay wide through the first part of the knockdown. The low target of the next shot fits her only once she is down.
const settle = 0.45;
const after = [1.5 + settle, 2 - settle, 2.15, 1.65, 1.2, 1.3, 1.2] as const;
/** How long before the fall it comes into the picture. */
const leapS = 1.7;

export class CrashView implements LevelView {
  private readonly scene: FilmScene;
  private began = -1;
  private readonly head = new Vector3();
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
  }
  camera(): void {
    const { world } = this.host,
      crash = l9Of(world.systems.missions),
      s = crash?.state,
      car = s && world.entities.get(s.carId),
      mega = crash && world.entities.get(crash.driving.state.megaId),
      her = world.entities.get(1);
    if (!s || !car || !mega || !her || s.phase === 'driving') return this.stop();
    // Her face stands until the result is there; the view from above would flash up in between.
    if (s.phase === 'done') {
      if (world.systems.missions!.state.phase === 'result') this.stop();
      return;
    }
    // It may begin again from the checkpoint while it runs.
    if (s.phase === 'approach') this.began = s.startedAt;
    // A save from the middle of it keeps the mission's own view.
    if (this.began < 0) return;
    const name = `crash:${this.began}`,
      approach = (s.approachTicks ?? 180) / 60,
      // A glimpse of her is no shot.
      seat = approach - leapS > 1.2 ? approach - leapS : 0;
    if (!this.scene.due(name)) return;
    const { x, z, yaw } = car.transform,
      ahead = { x: x + Math.cos(yaw), z: z - Math.sin(yaw) },
      driver = this.host.vehicles()?.model(car.id)?.getObjectByName('driverSeat');
    if (driver) driver.localToWorld(this.head.copy(faceAt));
    else this.head.set(x, car.transform.y + 1, z);
    const me = her.transform,
      it = mega.transform,
      floor = me.y - 0.7,
      apart = Math.hypot(me.x - it.x, me.z - it.z) || 1,
      away = { x: me.x + (me.x - it.x) / apart, z: me.z + (me.z - it.z) / apart },
      // She is thrown on her back.
      head = { x: me.x - Math.cos(me.yaw), z: me.z + Math.sin(me.yaw) },
      // Its feet stay on the road; the leap is not over before it is gone.
      face: Cut = { shot: still, seconds: after[6], a: me, b: mega.hidden ? { x: me.x + 1, z: me.z } : it, floor },
      watched: Cut = mega.hidden ? { ...face, seconds: after[5] } : { shot: runs, seconds: after[5], a: me, b: it, floor };
    this.scene.shots.players = new Set([1, mega.id]);
    this.scene.play(name, (world.tick - this.began) / 60, [
      { shot: wheel, seconds: seat, a: this.head, b: { x: this.head.x + ahead.x - x, z: this.head.z + ahead.z - z }, floor: this.head.y },
      { shot: leap, seconds: approach - seat, a: car.transform, b: ahead, floor: car.transform.y - 1 },
      { shot: fall, seconds: after[0], a: car.transform, b: ahead, floor: car.transform.y - 1 },
      { shot: stone, seconds: after[1], a: me, b: head, floor },
      { shot: behindHer, seconds: after[2], a: me, b: away, floor },
      { shot: beast, seconds: after[3], a: it, b: me, floor: it.y - 0.7 },
      { ...face, seconds: after[4] },
      watched,
      face,
    ]);
  }
  private stop(): void {
    this.scene.stop();
    this.began = -1;
  }
  dispose(): void {
    this.stop();
  }
}
