import { clearing } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { PausedFilm } from '../../../render/pausedFilm';
import { feetOffset } from '../../../render/View';
import { levelEightDialogue as dialogue } from '../dialogue';
import { l8Of } from '../access';
import { Farewell, farewellAt } from './farewell';
import { Keys } from './keys';

/** Plays Major Hale's farewell while the simulation holds its story shot. */
export class FarewellView implements LevelView {
  readonly object: Keys;
  private readonly film: PausedFilm;
  private play?: Farewell;
  constructor(private readonly host: LevelViewHost) {
    this.film = new PausedFilm(host, 'l8-hale');
    this.object = new Keys(host.materials!);
  }
  camera(): void {
    const { world, view } = this.host,
      zoo = l8Of(world.systems.missions)?.state,
      hale = world.entities.get(zoo?.haleId ?? 0),
      her = world.entities.get(1);
    const t = this.film.step(({ shots }) => {
      if (!zoo || !hale || !her) return undefined;
      shots.players = new Set([1, hale.id]);
      const at = clearing(world, hale.transform, 1.9, shots.players),
        elephant = world.entities.get(zoo.animals[2]);
      this.play = new Farewell(at, Math.max(0, hale.transform.y - feetOffset), elephant?.transform ?? her.transform);
      return this.play.cuts;
    });
    const { play, film } = this;
    this.object.visible = false;
    if (t === undefined || !play || !hale) return;
    film.scene.stage.play(hale.id, play.hale(t, film.began, 1));
    film.scene.stage.play(1, play.her(t, film.began, hale.id));
    if (t < farewellAt.push) view.shake(0.16);
    else if (Math.abs(t - farewellAt.down) < 0.02) view.shake(1);
    if (t > farewellAt.face + 0.3) view.filmLine.say({ text: dialogue['L8.hale-dying'], at: world.tick, until: world.tick + 1 }, world.tick);
    const keys = play.keys(t);
    if (!keys) return;
    this.object.visible = true;
    this.object.position.fromArray(keys.at);
    this.object.rotation.set(0, 0.6, keys.swing);
  }
  dispose(): void {
    this.film.stop();
    this.object.dispose();
  }
}
