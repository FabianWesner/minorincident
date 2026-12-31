import { clearing } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { PausedFilm } from '../../../render/pausedFilm';
import { feetOffset } from '../../../render/View';
import { l6 } from '../data';
import { nightCast, NightScene } from './nightScene';

/** Films how the group comes out of Northgate, in place of the one high shot. */
export class NightView implements LevelView {
  private readonly film: PausedFilm;
  private play?: NightScene;
  constructor(private readonly host: LevelViewHost) {
    this.film = new PausedFilm(host, 'night');
  }
  camera(): void {
    const { world, view } = this.host,
      her = world.entities.get(1);
    const t = this.film.step(({ shots }) => {
      if (!her) return undefined;
      const saved = (world.systems.missions?.state.l6?.survivors ?? [])
        .filter(row => row.status === 'out')
        .map(row => world.entities.get(row.id))
        .filter(e => !!e?.civilian && e.health.current > 0 && !e.infected && !e.civilian.pet);
      const counts = saved.find(e => e!.civilian!.model?.startsWith('npc.marcus'))?.id,
        // A child is smaller than the close shot expects.
        others = saved
          .filter(e => e!.id !== counts)
          .sort((a, b) => Number(a!.civilian!.adult === false) - Number(b!.civilian!.adult === false))
          .slice(0, nightCast)
          .map(e => e!.id);
      shots.players = new Set([1, ...others, ...(counts === undefined ? [] : [counts])]);
      const at = clearing(world, her.transform, 2.4, shots.players);
      this.play = new NightScene({ her: 1, counts, others }, at, world.systems.districts?.groundHeight(at.x, at.z) ?? her.transform.y - feetOffset);
      return this.play.cuts;
    });
    if (t === undefined || !this.play) return;
    for (const [id, role] of this.play.roles(t, this.film.began)) this.film.scene.stage.play(id, role);
    if (t > 5.2) view.filmLine.say({ text: l6.caption, at: world.tick, until: world.tick + 1 }, world.tick);
  }
  dispose(): void {
    this.film.stop();
  }
}
