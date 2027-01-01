import { FilmScene, type Take } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { megaShowing, megaShowingOf } from '../mega/showing';
import { l10PursuitOf } from '../services';

/** All of it from the height of a knee: it roars. */
const roars: Shot = { size: 'wide', frame: [0.2, 1.5, 24, 6.6, -0.85, 40, -1.1, 0.5] };
/** Past its shoulder at the one it is after, who is small beside it. */
const towers: Shot = { size: 'shoulder', frame: [0.9, 1.7, 158, 4.6, 0.35, 42, -0.3, 0.45] };
/** It has the console in its hands. */
const tears: Shot = { size: 'two', frame: [1.1, 1.5, 68, 7, 0.5, 40, -0.8, 0.5] };

/** Shows the Mega whenever the story says that it is there. A key gives the camera back, and the game goes on. */
export class MegaView implements LevelView {
  private readonly scene: FilmScene;
  private name = '';
  private crowded = false;
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host);
  }
  camera(): void {
    const { world, view } = this.host,
      mission = world.systems.missions,
      showing = mission && megaShowingOf(mission.state),
      mega = l10PursuitOf(world)?.entity();
    if (!mission || !showing || !mega) return this.stop();
    const name = `mega:${showing.scene}:${world.tick - showing.elapsed}`;
    if (this.name !== name) {
      this.name = name;
      this.crowded = false;
    }
    const it = () => mega.transform,
      her = () => world.entities.get(1)!.transform,
      floor = () => mega.transform.y - 0.7,
      takes: Take[] =
        showing.scene === 'cable'
          ? [
              {
                shot: tears,
                seconds: megaShowing.cable / 60,
                line: () => ({ a: it(), b: mission.def.anchors['cure-console'], floor: floor() }),
              },
            ]
          : [
              { shot: roars, seconds: megaShowing.roars[showing.scene] / 60, line: () => ({ a: it(), b: her(), floor: floor() }) },
              {
                shot: towers,
                seconds: (megaShowing[showing.scene] - megaShowing.roars[showing.scene]) / 60,
                line: () => ({ a: it(), b: her(), floor: floor() }),
              },
            ];
    // Nobody else before the lens; where the crowd is too thick for that, it is enough that the Mega is seen.
    this.scene.shots.players = this.crowded ? undefined : new Set([1, mega.id]);
    if (this.scene.play(name, showing.elapsed / 60, takes) === undefined) return;
    if (!view.filmShot && !this.crowded) {
      this.crowded = true;
      this.scene.shots.reset();
    }
    const said = mission.state.subtitle;
    if (said) view.filmLine.say({ lineId: said.id, text: said.text, at: world.tick, until: said.until }, world.tick);
  }
  private stop(): void {
    this.scene.stop();
  }
  dispose(): void {
    this.scene.stop();
  }
}
