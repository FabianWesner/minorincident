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

/** Over her shoulder and from above: the gun lies across the picture, and his face is free over it. */
const both: Shot = { size: 'two', frame: [0.1, 1.28, 138, 3, 0.62, 33, -0.12, 0.6] };
const hands: Shot = { size: 'detail', frame: [0.1, 1.24, 126, 2.1, 0.85, 32, -0.08, 0.56] };
const face: Shot = { size: 'close', frame: [0.08, 1.14, 16, 1.75, 0.16, 33, -0.1, 0.64] };

/** The gun lies across the desk before him, its grip towards her right hand: the grip, and the height it lies at. */
const desk = { x: -25.42, z: 0.24, y: 0.99 },
  /** Held out over the desk. */
  out = { x: -25.11, y: 1.13 },
  /** Before her chest: ahead of her, and its height. */
  hers = { ahead: 0.27, y: 1.03 },
  scale = longGunHolds['wpn.machine-gun'].scale;
/** Where he stands behind the desk, on his step, and how far he bends over it. */
const his = { x: -25.81, z: 0.39 },
  bend = 0.42;
/** She comes right up to the desk, metres; with the gun she turns away from it, radians. */
const closer = 0.2,
  away = 1.1;
/** Seconds: his hands are on it, it is held out, hers are on it too, he lets go, she has it before her chest. */
const at = { his: 0.55, out: 1.1, hers: 1.45, gone: 1.95, down: 2.6 };
/** Metres along the gun from its grip: his hands outside, hers between them. */
const grips = { stock: -0.13, front: 0.42, grip: 0.02, support: 0.27, middle: 0.145 };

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
    { seconds: 1.25, shot: both, line: () => this.line() },
    { seconds: 0.95, shot: hands, line: () => this.line() },
    {
      seconds: Infinity,
      shot: face,
      line: () => {
        const { x, z } = this.at(1),
          yaw = Math.PI - away;
        return { a: { x, z }, b: { x: x + Math.cos(yaw), z: z - Math.sin(yaw) }, floor: 0 };
      },
    },
  ];
  private at(id: number) {
    return this.host.world.entities.get(id)!.transform;
  }
  private line() {
    return { a: { x: -25.2, z: his.z }, b: { x: -26.2, z: his.z }, floor: 0 };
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
    this.gun?.rotation.set(0, -Math.PI / 2, 0);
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
      weight = between(at.out - 0.1, at.hers, t),
      dip = 0.21 * between(at.gone, 2.26, t) - 0.14 * between(2.26, 2.72, t),
      step = closer * weight * (1 - takes),
      facing = Math.PI - away * takes,
      ahead = { x: Math.cos(facing), z: -Math.sin(facing) },
      // Its muzzle is at her left all the time.
      along = { x: ahead.z, z: -ahead.x },
      p = gun.position,
      to = (from: number, over: number, end: number) => from + (over - from) * up + (end - over) * takes;
    gun.rotation.set(0, facing + Math.PI / 2, -dip);
    p.set(
      to(desk.x, out.x, she.x - step + ahead.x * hers.ahead - along.x * grips.middle),
      to(desk.y, out.y, hers.y),
      to(desk.z, desk.z, she.z + ahead.z * hers.ahead - along.z * grips.middle),
    );
    // `near`: the wrist is this far on her side of it.
    const on = (far: number, near: number) => ({
        x: p.x + along.x * far * Math.cos(dip) - ahead.x * near,
        y: p.y + 0.02 - far * Math.sin(dip),
        z: p.z + along.z * far * Math.cos(dip) - ahead.z * near,
      }),
      left = on(grips.stock, -0.03),
      right = on(grips.front, -0.04);
    film.shots.players = new Set([1, s.qmId]);
    film.stage.play(s.qmId, {
      at: [his.x, his.z, 0],
      does: 'stand',
      since: s.issueAt,
      bow: bend * between(0, at.his, t) * (1 - between(at.gone, at.gone + 0.4, t)),
      ...(t > 0.12 && t < at.gone ? { grips: [left.x, left.y, left.z, right.x, right.y, right.z] } : {}),
      watch: t < at.his ? [desk.x, desk.y, desk.z] : 1,
    });
    this.staged = s.qmId;
    host.presentCourierStage({
      pose: world.entities.get(1)!.survivor!,
      stowed: true,
      exchange: { step: { x: -step, z: 0, weight } },
      ...(Math.hypot(she.x - l4.calm.counter[0], she.z - l4.calm.counter[1]) < 0.3 ? { facingYaw: facing } : {}),
      // Her left hand is at the front of the gun.
      ...(weight ? { hold: { left: on(grips.support, 0.01), right: on(grips.grip, 0.01), weight, lean: 0.7 * weight * (1 - takes) } } : {}),
    });
    film.shots.cast.set(s.qmId, part(t, [[0, { nod: 0.2 }], [1.2, { nod: 0, press: 0.4, browUp: 0.3 }], [2.4, { nod: 0.12, press: 0.5, browUp: 0.45, frown: 0.2 }]]));
    film.shots.cast.set(1, part(t, [
      [0, { nod: 0.05 }],
      [1, { nod: 0.1, browUp: 0.5 }],
      [2.24, { nod: 0.28, browUp: 0.75, frown: 0.55, open: 0.12 }],
      [2.78, { nod: -0.16, turn: 0.56, glance: 0.45, browUp: 0.55, press: 0.6, frown: 0.75 }],
      [3.18, { nod: -0.12, turn: 0.47, glance: 0.4, browDown: 0.3, press: 0.7, frown: 0.65 }],
    ]));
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
