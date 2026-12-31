/**
 * The gun over the counter, filmed. Why it exists: a grown man puts a machine gun into the hands of a girl, and neither of them
 * finds a word for it. The shot for it is the gun between their two pairs of hands, then her face as she feels the weight.
 */
import { Group, type Object3D } from 'three/webgpu';
import { part } from '../../../render/acting';
import { FilmScene, type Take } from '../../../render/FilmScene';
import type { LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { between } from '../../../render/district/cellarBar';
import { longGunHolds } from '../../../render/characters/GunAim';
import { l4 } from '../data';
import { issuing } from '../war/issue';

const both: Shot = { size: 'two', frame: [0, 1.12, 128, 3.5, 0.5, 33, -0.12, 0.6] };
const hands: Shot = { size: 'detail', frame: [0, 1.16, 138, 2.5, 0.42, 32, -0.05, 0.56] };
const face: Shot = { size: 'close', frame: [0.05, 1.14, 34, 1.55, 0.12, 33, -0.14, 0.66] };

/** The gun lies across the desk, its grip towards her right hand: middle of the desk, and the height it lies at. */
const desk = { x: -25.3, z: 0.3, y: 0.99 },
  scale = longGunHolds['wpn.machine-gun'].scale,
  across = -Math.PI / 2;
/** Where he stands behind the desk. */
const his = -25.9;
/** Metres towards her and up: held out over the desk, and then before her chest. */
const out = { x: 0.22, y: 0.17 },
  hers = { x: 0.5, y: 0.1 },
  /** She comes right up to the desk. */
  closer = 0.1;
/** Seconds: his hands are on it, it is held out, hers are on it too, he has let go, it is at her side. */
const at = { his: 0.75, out: 1.55, hers: 1.8, gone: 1.95, down: 2.65 };
/** Metres along the gun from its grip: his hands outside, hers between them. */
const grips = { stock: -0.16, front: 0.46, grip: 0.02, support: 0.27 };

export class IssueFilm {
  readonly object = new Group();
  private readonly film: FilmScene;
  private gun?: Object3D;
  private staged?: number;
  constructor(private readonly host: LevelViewHost) {
    this.film = new FilmScene(host);
    this.object.name = 'Fairhaven • issued gun';
  }
  private readonly takes: readonly Take[] = [
    { seconds: 1.15, shot: both, line: () => this.line() },
    { seconds: 1.05, shot: hands, line: () => this.line() },
    { seconds: Infinity, shot: face, line: () => ({ ...this.line(), a: this.at(1) }) },
  ];
  private at(id: number) {
    return this.host.world.entities.get(id)!.transform;
  }
  private line() {
    return { a: { x: -25.1, z: l4.calm.counter[1] }, b: { x: -26.1, z: l4.calm.counter[1] }, floor: 0 };
  }
  /** It waits on the desk until she has it. */
  private lies(shown: boolean): Object3D | undefined {
    if (shown && !this.gun) {
      const gun = this.host.actions()?.copyOf(l4.machineGun.id);
      if (gun) {
        this.gun = new Group().add(gun);
        this.gun.scale.setScalar(scale);
        this.object.add(this.gun);
      }
    }
    this.object.visible = shown;
    if (shown) this.gun?.position.set(desk.x, desk.y, desk.z);
    this.gun?.rotation.set(0, across, 0);
    return this.gun;
  }
  update(): void {
    const { host, film } = this,
      { world } = host,
      s = world.systems.missions?.state.l4;
    if (!s) return;
    const t = film.follow(issuing(s) ? s.issueAt : undefined, this.takes),
      gun = this.lies(!s.gunAt);
    if (t === undefined || !gun) return this.release();
    const she = this.at(1),
      up = between(at.his, at.out, t),
      takes = between(at.gone, at.down, t),
      p = gun.position;
    p.x += out.x * up + (hers.x - out.x) * takes;
    p.y += out.y * up + (hers.y - out.y) * takes;
    // Across the desk it runs towards +z.
    const on = (along: number, near = 0) => ({ x: p.x + near, y: p.y + 0.02, z: p.z + along }),
      reach = between(0.25, at.his, t) * (1 - between(at.gone - 0.1, at.gone + 0.2, t)),
      left = on(grips.stock),
      right = on(grips.front);
    film.shots.players = new Set([1, s.qmId]);
    film.stage.play(s.qmId, {
      at: [his + 0.08 * up, l4.calm.counter[1], 0],
      does: 'stand',
      since: s.issueAt,
      ...(reach > 0.05 ? { grips: [left.x - 0.09, left.y, left.z, right.x - 0.09, right.y, right.z] } : {}),
      watch: t < at.his + 0.2 ? [desk.x, desk.y, desk.z] : 1,
    });
    this.staged = s.qmId;
    const weight = between(at.out - 0.25, at.hers, t);
    host.presentCourierStage({
      pose: world.entities.get(1)!.survivor!,
      stowed: true,
      exchange: { step: { x: -closer * weight, z: 0, weight } },
      ...(Math.hypot(she.x - l4.calm.counter[0], she.z - l4.calm.counter[1]) < 0.3 ? { facingYaw: Math.PI } : {}),
      // She faces the desk: her left hand is at the front of the gun.
      ...(weight ? { hold: { left: on(grips.support, 0.05), right: on(grips.grip, 0.05), weight, lean: 0.6 * weight * (1 - takes) } } : {}),
    });
    film.shots.cast.set(s.qmId, part(t, [[0, { nod: 0.2 }], [1.2, { nod: 0, press: 0.4, browUp: 0.3 }], [2.4, { nod: 0.12, press: 0.5, browUp: 0.45, frown: 0.2 }]]));
    film.shots.cast.set(1, part(t, [[0, { nod: 0.05 }], [1, { nod: 0.1, browUp: 0.5 }], [2.1, { nod: 0.24, browUp: 0.75, open: 0.15 }], [2.8, { nod: -0.1, browDown: 0.35, press: 0.55 }]]));
  }
  private release(): void {
    if (this.staged === undefined) return;
    this.film.stage.play(this.staged, undefined);
    this.host.presentCourierStage(undefined);
    this.staged = undefined;
  }
  dispose(): void {
    this.film.stop();
    this.release();
  }
}
