import { paceCinematic } from '../sim/missions/cinematicPace';
import { type Cut, FilmScene, lengthOf } from './FilmScene';
import type { LevelViewHost } from './levelView';

/**
 * A film in place of a mission's story shot. The simulation stands still for as long as the film is; a key or tap ends both.
 * The film's own clock runs on meanwhile, so the figures play.
 */
export class PausedFilm {
  readonly scene: FilmScene;
  private cuts?: readonly Cut[];
  /** How far it has come. */
  private seconds = 0;
  /** The tick of the simulation at which it began. */
  began = 0;
  constructor(
    private readonly host: LevelViewHost,
    private readonly id: string,
  ) {
    this.scene = new FilmScene(host, false);
  }
  /**
   * Seconds into the film, or nothing while it does not play. `start` sets the scene before its first picture; without cuts the
   * mission's own shot stays.
   */
  step(start: (scene: FilmScene) => readonly Cut[] | undefined): number | undefined {
    const { world, view } = this.host,
      { scene } = this,
      mission = world.systems.missions,
      shot = mission?.state.cinematic,
      name = `${this.id}:${world.tick}`;
    if (!mission || shot?.id !== this.id) {
      this.stop();
      return undefined;
    }
    if (!scene.due(name)) return undefined;
    if (!scene.running) {
      this.cuts = start(scene);
      this.began = world.tick;
    }
    if (!this.cuts) return undefined;
    const seconds = (this.seconds = shot.elapsed / 60);
    if (scene.play(name, seconds, this.cuts) === undefined) {
      paceCinematic(mission, 0);
      if (scene.skipped) view.filmLine.skip();
      view.filmLine.clear();
      return undefined;
    }
    paceCinematic(mission, lengthOf(this.cuts));
    scene.stage.hold(shot.elapsed);
    return seconds;
  }
  stop(): void {
    if (!this.scene.running) return;
    if (this.seconds < lengthOf(this.cuts ?? []) - 0.1) this.host.view.filmLine.skip();
    this.scene.stop();
    // The mission says the same line from here on.
    this.host.view.filmLine.clear();
  }
}
