import { FilmScene, type Cut } from '../../../render/FilmScene';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { Shot } from '../../../render/shots';
import { epiloguePull } from '../LevelTenEpilogue';
import { l10Closing } from '../closing';

/** "It is delivered." She sits on the steps in the first sun, the dog's head on her knee, before the view goes up over the land. */
const both: Shot = { size: 'two', frame: [0.14, 0.76, 38, 2.05, 0.55, 31, -0.1, 0.55] };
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
      return this.stop();
    // From the dog's side, over its back at her face. Leave the bodies on the apron for the pullback.
    const pair = { x: seat.x, z: seat.z + 0.23 };
    const cut = (shot: Shot, seconds: number, at = pair): Cut => ({
      shot,
      seconds,
      a: at,
      b: { x: at.x + 1, z: at.z },
      floor: seat.y - l10Closing.seatY,
    });
    // Whoever gathers here and walks past the lens fades before the two.
    const dog = l10Closing.corgi(seat);
    this.scene.shots.clearPath = [
      { x: seat.x, y: seat.y + 0.6, z: seat.z, height: 1.5 },
      { x: dog.x, y: seat.y + 0.2, z: dog.z, height: 0.8 },
    ];
    this.scene.play('steps', ticks / 60 - beginsAt, [cut(both, 2.6), cut(face, 2.4, seat)]);
  }
  private stop(): void {
    this.scene.shots.clearPath = undefined;
    this.scene.stop();
  }
  dispose(): void {
    this.stop();
  }
}
