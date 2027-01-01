/**
 * Down into the station, filmed. Why it exists: the others are in, and she is the last one who looks at what they leave behind.
 * The shot for it is her face as the shutter takes the evening off it. Then its foot hits the ground, and it is dark.
 */
import type { LevelViewHost } from '../../../render/levelView';
import { part } from '../../../render/acting';
import { ahead, FilmScene, type Take } from '../../../render/FilmScene';
import type { Shot } from '../../../render/shots';
import { l5 } from '../data';

const down: Shot = { size: 'wide', inside: true, frame: [0, 0.95, 172, 2.5, 0.25, 50, -0.3, 0.7] };
const face: Shot = { size: 'close', inside: true, frame: [0, 1.27, 24, 1.35, 0.02, 30, -0.15, 0.85] };
const street: Shot = { size: 'wide', inside: true, frame: [0, 0.95, 14, 5.2, 0.55, 34, -0.5, 0.5] };

/** From the middle of the shutter; the stairs go down to -z. She stops below the top step, the others go on past her. */
const hers = { x: 0.42, z: -1.75 },
  south = -Math.PI / 2,
  north = Math.PI / 2,
  downS = 2.5,
  faceS = 1.9,
  walkMs = 0.3,
  /** Where the lens stands on the stairs, and where nobody is in its way any more. */
  lensZ = -3,
  below = -5.1;

export class ShutterFilm {
  private readonly film: FilmScene;
  private staged = false;
  private readonly takes: readonly Take[];
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    const her = () => {
      const x = this.door.x + hers.x,
        z = this.door.z + hers.z;
      return ahead({ x, y: 0, z, yaw: south }, host.world.systems.districts!.groundHeight(x, z));
    };
    this.takes = [
      { seconds: downS, shot: down, line: her },
      { seconds: faceS, shot: face, line: her },
      { seconds: Infinity, shot: street, line: () => ahead({ ...this.door, y: 0, yaw: south }, 1.26) },
    ];
  }
  private get door() {
    return this.host.world.systems.missions!.def.anchors['l5-metro-shutter'];
  }
  update(): void {
    const { world } = this.host,
      { state } = world.systems.missions!,
      s = state.l5,
      t = this.film.follow((s?.phase === 'shelter' && s.shutterAt) || undefined, this.takes);
    if (t !== undefined || this.staged) this.host.presentCourierStage(t !== undefined ? { pose: { ...world.entities.get(1)!.survivor!, animation: 'idle' }, stowed: true } : undefined);
    this.staged = t !== undefined;
    if (t === undefined) return;
    const { stage, shots } = this.film,
      { door } = this;
    const x = door.x + hers.x,
      z = door.z + hers.z,
      strap = world.systems.districts!.groundHeight(x, z) + 0.93;
    // Her hands hold on to the straps of her bag.
    stage.play(1, { at: [x, z, south], does: 'stand', take: 0, since: s!.shutterAt - 300, grips: [x + 0.15, strap, z + 0.2, x - 0.15, strap, z + 0.2] });
    for (const r of s!.survivors) {
      const e = r.status === 'sheltered' ? world.entities.get(r.id) : undefined;
      if (!e) continue;
      // They come to where the game has them, one behind the other; whoever is the farthest down is past the lens already.
      const z = e.transform.z < door.z + lensZ ? door.z + below : e.transform.z + Math.max(0, downS + faceS - t) * walkMs;
      stage.play(r.id, { at: [e.transform.x, z, north], does: 'stand', take: 0 });
    }
    shots.cast.set(
      1,
      part(t, [
        [0, { turn: 0.5, nod: 0.12 }],
        [1.2, { turn: 0.1, browUp: 0.4 }],
        [2.4, { nod: -0.04, browUp: 0.7, fear: 0.3, frown: 0.4, open: 0.1 }],
        [3.4, { nod: 0.04, browUp: 0.8, fear: 0.2, frown: 0.75 }],
        [4.3, { nod: 0.2, shut: 0.95, browUp: 0.8, frown: 0.85 }],
      ]),
    );
  }
  dispose(): void {
    this.film.stop();
    if (this.staged) this.host.presentCourierStage(undefined);
  }
}

/** How far the shutter is down, `t` seconds after it began to move: it runs, slows while she looks, and falls. */
export function shutterDown(t: number): number {
  const u = Math.min(1, Math.max(0, t / l5.metro.shutterS));
  return 0.62 * u + 0.38 * u * u * u * u;
}
