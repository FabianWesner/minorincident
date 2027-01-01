import { FilmScene, type Cut } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { epiloguePull } from '../LevelTenEpilogue';
import { l10Closing } from '../closing';

/** "It is delivered." She sits on the steps in the first sun, the dog's head on her knee, before the view goes up over the land. */
const both: Shot = { size: 'two', frame: [0.19, 0.76, 17, 2.08, 0.16, 30, -0.1, 0.55] };
const face: Shot = { size: 'close', frame: [0.08, 0.99, 34, 1.35, -0.02, 29, -0.1, 0.7] };
const beginsAt = 45;

export class ClosingView implements LevelView {
  private readonly scene: FilmScene;
  constructor(private readonly host: LevelViewHost) {
    this.scene = new FilmScene(host, false);
  }
  camera(): void {
    const { world } = this.host,
      state = world.systems.missions?.state,
      ticks = state?.counters['epilogue-ticks'] ?? 0,
      seat = l10Closing.seat(world);
    if (state?.epilogue?.phase !== 'playable' || ticks < beginsAt * 60 || epiloguePull(ticks) > 0 || !seat || !this.scene.due('steps'))
      return this.scene.stop();
    // Centre the pair between her knees and the dog. Leave the bodies on the apron for the pullback.
    const pair = { x: seat.x, z: seat.z + 0.23 };
    const cut = (shot: Shot, seconds: number, at = pair): Cut => ({
      shot,
      seconds,
      a: at,
      b: { x: at.x + 1, z: at.z },
      floor: seat.y - l10Closing.seatY,
    });
    this.scene.play('steps', ticks / 60 - beginsAt, [cut(both, 2.6), cut(face, 2.4, seat)]);
  }
  dispose(): void {
    this.scene.stop();
  }
}
