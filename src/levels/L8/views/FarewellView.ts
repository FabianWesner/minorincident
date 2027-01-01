import { Group } from 'three/webgpu';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { Stain } from './stain';
import { clearing } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { PausedFilm } from '../../../render/pausedFilm';
import { feetOffset } from '../../../render/View';
import { levelEightDialogue as dialogue } from '../dialogue';
import { l8Of } from '../access';
import { Farewell, farewellAt } from './farewell';
import { Keys } from './keys';

type Point = { x: number; z: number };
/** Whoever stands this near turns to him. */
const witnessM = 14;
/** Plays Major Hale's farewell while the simulation holds its story shot. */
export class FarewellView implements LevelView {
  readonly object = new Group();
  private readonly keys: Keys;
  private readonly stain: Stain;
  private readonly film: PausedFilm;
  private play?: Farewell;
  private witnesses: { id: number; x: number; z: number; yaw: number }[] = [];
  constructor(private readonly host: LevelViewHost) {
    this.film = new PausedFilm(host, 'l8-hale');
    this.keys = new Keys(host.materials!);
    this.stain = new Stain(host.materials!);
    this.object.add(this.keys, this.stain);
  }
  camera(): void {
    const { world, view } = this.host,
      zoo = l8Of(world.systems.missions)?.state,
      hale = world.entities.get(zoo?.haleId ?? 0),
      her = world.entities.get(1);
    const t = this.film.step(({ shots }) => {
      if (!zoo || !hale || !her) return undefined;
      // The paths run between railings: the lens stays on his side of them.
      shots.reset(1, (from, to) => this.railed(from, to));
      const both = (shots.players = new Set([1, hale.id])),
        at = clearing(world, hale.transform, 1.9, both),
        elephant = world.entities.get(zoo.animals[2]);
      this.play = new Farewell(at, Math.max(0, hale.transform.y - feetOffset), elephant?.transform ?? her.transform, (from, to) =>
        this.covered(from, to, both),
      );
      this.witnesses = [...world.entities.iterate()]
        .filter(e => isHealthySurvivor(e) && !!e.civilian && !e.companion && !e.hidden && !both.has(e.id) && e.passengerOf === undefined)
        .map(({ id, transform: { x, z, yaw } }) => ({ id, x, z, yaw, off: Math.hypot(x - at.x, z - at.z) }))
        .filter(e => e.off < witnessM)
        .sort((a, b) => a.off - b.off);
      return this.play.cuts;
    });
    const { play, film } = this;
    this.keys.visible = this.stain.visible = false;
    if (t === undefined || !play || !hale) return;
    film.scene.stage.play(hale.id, play.hale(t, film.began, 1));
    film.scene.stage.play(1, play.her(t, film.began, hale.id));
    for (const [n, who] of this.witnesses.entries()) film.scene.stage.play(who.id, play.witness(t, film.began, hale.id, who, n));
    if (t < farewellAt.push) view.shake(0.16);
    else if (Math.abs(t - farewellAt.down) < 0.02) view.shake(1);
    if (t > farewellAt.face + 0.3)
      view.filmLine.say({ text: dialogue['L8.hale-dying'], at: world.tick, until: world.tick + 1 }, world.tick);
    const wound = play.wound(t);
    if (wound) {
      this.stain.visible = true;
      this.stain.position.fromArray(wound.at);
      this.stain.rotation.y = wound.yaw;
    }
    const keys = play.keys(t);
    if (!keys) return;
    this.keys.visible = true;
    this.keys.position.fromArray(keys.at);
    this.keys.rotation.set(0, 0.6, keys.swing);
  }
  /** A fence, a wall or somebody who does not play stands between the lens and the two. */
  private covered(from: Point, to: Point, both: ReadonlySet<number>): boolean {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      square = dx * dx + dz * dz,
      aside = 0.5 / Math.sqrt(square);
    if ([0, aside, -aside].some(k => this.railed(from, { x: to.x - dz * k, z: to.z + dx * k }))) return true;
    return [...this.host.world.entities.iterate()].some(e => {
      if (both.has(e.id) || e.hidden || !(e.civilian || e.infected || e.companion)) return false;
      const x = e.transform.x - from.x,
        z = e.transform.z - from.z,
        k = Math.max(0, Math.min(0.85, (x * dx + z * dz) / square));
      return Math.hypot(x - k * dx, z - k * dz) < 0.6;
    });
  }
  /** A fence or a wall stands between the lens and him. */
  private railed(from: Point, to: Point): boolean {
    const { solids } = this.host.world,
      length = Math.hypot(to.x - from.x, to.z - from.z),
      steps = Math.ceil(length / 0.15);
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      if (!solids.clear({ x: from.x + (to.x - from.x) * k, y: 1, z: from.z + (to.z - from.z) * k }, 0.05, 1, false)) return true;
    }
    return false;
  }
  dispose(): void {
    this.film.stop();
    this.object.removeFromParent();
    this.keys.dispose();
    this.stain.dispose();
  }
}
