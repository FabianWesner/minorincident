import { clearing, FilmScene } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { feetOffset } from '../../../render/View';
import { levelTenDialogue as dialogue } from '../dialogue';
import { consoleProp } from '../closing';
import { l10PursuitOf } from '../services';
import { ReleaseScene } from './releaseScene';

/** Films the release of the cure while it goes on in the game. A key gives the camera back. */
export class ReleaseView implements LevelView {
  private readonly scene: FilmScene;
  private play?: ReleaseScene;
  private name = '';
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
  }
  camera(): void {
    const { world, view } = this.host,
      state = world.systems.missions?.state,
      front = state?.cureFront,
      console = consoleProp(world),
      her = world.entities.get(1);
    // Restored later than this it has been seen.
    if (!state?.epilogue || !front || !console || !her || (!this.scene.running && front.elapsed > 30)) return this.stop();
    const name = `release:${front.releasedAt}`,
      // The same body before and after he is cured.
      mega = world.entities.get(l10PursuitOf(world)?.state.id ?? 0),
      floor = Math.max(0, her.transform.y - feetOffset),
      t = front.elapsed / 60;
    if (!this.scene.due(name)) return;
    if (this.name !== name) {
      this.name = name;
      const m = mega && mega.health.current <= 0 ? mega.transform : undefined,
        near = m && Math.hypot(m.x - console.x, m.z - console.z) < 16 ? { x: m.x, z: m.z } : undefined;
      this.play = new ReleaseScene(console, floor, her.transform.z < console.z ? -1 : 1, near);
    }
    const { play } = this;
    if (!play) return;
    this.scene.shots.cast = new Set(mega ? [1, mega.id] : [1]);
    if (mega && state.states['twist-bravo'] && !mega.infected)
      play.wake({ seconds: t - state.counters['twist-stage'] / 60, at: clearing(world, mega.transform, 1.3, this.scene.shots.cast) });
    if (this.scene.play(name, t, play.cuts) === undefined) return this.stop();
    const zero = front.releasedAt;
    this.scene.stage.play(1, play.her(t, zero, mega?.id ?? 0));
    if (mega) this.scene.stage.play(mega.id, play.him(t, zero, 1));
    const line = t >= play.speaks && t < play.spoken ? dialogue['L10.twist-bravo'] : t >= play.spoken ? state.subtitle?.text : undefined;
    if (line) view.filmLine.say({ text: line, at: world.tick, until: world.tick + 1 }, world.tick);
  }
  private stop(): void {
    if (this.scene.running) this.scene.stop();
    if (this.play) this.host.view.filmLine.clear();
    this.play = undefined;
  }
  dispose(): void {
    this.stop();
  }
}
