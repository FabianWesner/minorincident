import { FilmScene, walled, type Take } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Sees, Shot } from '../../../render/shots';
import { megaShowing, megaShowingOf } from '../mega/showing';
import { l10PursuitOf } from '../services';

/** All of it from a little over the height of a child, above the plants of the field: it roars. */
const roars: Shot = { size: 'wide', frame: [0.2, 1.8, 24, 6.6, -0.2, 40, -1.1, 0.5] };
/** Past its shoulder at the one it is after, who is small beside it. */
const towers: Shot = { size: 'shoulder', frame: [0.9, 1.7, 158, 4.6, 0.35, 42, -0.3, 0.45] };
/** Clear the roadside utility box beside the first sighting. */
const field: Shot = { size: 'shoulder', frame: [0.65, 1.86, 163, 2.85, 0.68, 51, -0.15, 0.45] };
/** It has the console in its hands. */
const tears: Shot = { size: 'two', frame: [1.1, 1.5, 68, 7, 0.5, 40, -0.8, 0.5] };

/** Above the floor: the middle of somebody who walks. */
const walkingM = 0.9;
/** So near before the lens even something thin takes up much of the picture. */
const closeM = 6;

/** Shows the Mega whenever the story says that it is there. A key gives the camera back, and the game goes on. */
export class MegaView implements LevelView {
  private readonly scene: FilmScene;
  private name = '';
  private crowded = false;
  /** Where the two were when the picture began: she takes another step or two, and the lens must not swing behind a tree with her. */
  private began = { it: { x: 0, z: 0 }, her: { x: 0, z: 0 } };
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
      const { x, z } = world.entities.get(1)!.transform;
      this.began = { it: { x: mega.transform.x, z: mega.transform.z }, her: { x, z } };
    }
    const { began } = this,
      it = () => mega.transform,
      her = () => world.entities.get(1)!.transform,
      floor = () => mega.transform.y - 0.7,
      // No tree and no wall close by the lens on its way, and nothing before the head and the two sides of it.
      open = (x: number, y: number, z: number, m: number) => world.solids.clear({ x, y, z }, m, 1, false),
      // A mast or a trunk is solid only as high as somebody walks into it, and goes on above that. Close by the lens it fills the
      // picture, so there the ground below counts too; farther off a hedge or a crate may stand under the line of sight.
      below = (y: number) => Math.min(y, floor() + walkingM),
      roomy: Sees['free'] = p => open(p.x, p.y, p.z, 1.1) && open(p.x, below(p.y), p.z, 0.7),
      hidden: Sees['covered'] = (p, q) =>
        walled(world, p, q, { y: p.y, radius: 0.2, step: 0.3, near: 1, short: 0.8 }) ||
        walled(world, p, q, {
          y: below(p.y),
          radius: 0.2,
          step: 0.3,
          near: 0.6,
          short: Math.max(0.8, Math.hypot(q.x - p.x, q.z - p.z) - closeM),
        }),
      whole: Sees = {
        at: () => {
          const { x, z } = began.it,
            away = Math.atan2(began.her.z - z, began.her.x - x) + Math.PI / 2,
            dx = 0.75 * Math.cos(away),
            dz = 0.75 * Math.sin(away),
            y = floor();
          return [
            { x, y: y + 2.1, z },
            { x: x + dx, y: y + 1.2, z: z + dz },
            { x: x - dx, y: y + 1.2, z: z - dz },
          ];
        },
        free: roomy,
        covered: hidden,
      },
      both: Sees = {
        at: () => [
          { x: it().x, y: floor() + 2.1, z: it().z },
          { x: her().x, y: floor() + 1.3, z: her().z },
        ],
        free: roomy,
        covered: hidden,
      },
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
              {
                shot: roars,
                seconds: megaShowing.roars[showing.scene] / 60,
                line: () => ({ a: began.it, b: began.her, floor: floor() }),
                sees: whole,
              },
              {
                shot: showing.scene === 'reveal' ? field : towers,
                seconds: (megaShowing[showing.scene] - megaShowing.roars[showing.scene]) / 60,
                line: () => ({ a: it(), b: her(), floor: floor() }),
                sees: both,
              },
            ];
    // Nobody else before the lens; where the crowd is too thick for that, it is enough that the Mega is seen.
    this.scene.shots.players = this.crowded ? undefined : new Set([1, mega.id]);
    if (this.scene.play(name, showing.elapsed / 60, takes) === undefined) return;
    if (!view.filmShot && !this.crowded) {
      this.crowded = true;
      this.scene.shots.reset();
    }
    this.scene.says();
  }
  private stop(): void {
    this.scene.stop();
  }
  dispose(): void {
    this.scene.stop();
  }
}
