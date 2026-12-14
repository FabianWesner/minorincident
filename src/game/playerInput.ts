import type { Game } from './Game';
import { InputSystem } from '../input/InputSystem';

/** Bind the active display controls without feeding a display transform into a replay. */
export function playerInput(game: Game): InputSystem {
  const view = game.view.view;
  const input = new InputSystem(
    game.view.renderer.domElement,
    game.view.camera,
    delta => {
      game.telemetry?.zoom(delta);
      view.zoom(delta);
    },
    () => view.eye ? -Math.PI / 2 - view.eye.heading : view.azimuth,
    () => view.cycleCamera?.(),
    () => view.pointerCamera,
  );
  input.cursor.setHeightField((x, z) => game.world.systems.districts?.pavingHeight(x, z) ?? 0);
  return input;
}

const radiansPerPixel = 0.0026;
const halfScreenTurn = Math.PI * 0.7;
const arrowTurnRadPerSecond = Math.PI;

/** Bind device deltas only while the eye-level display owns aim. */
export function updateAim(game: Game, dt: number): void {
  const { input } = game;
  const eye = game.view.view.eye;
  if (!eye) {
    input.pointer.onDelta = input.touch.onDelta = undefined;
    return;
  }
  if (!input.pointer.onDelta) {
    const active = () => !game.clock.paused && !game.driver && !game.inspect?.enabled;
    input.pointer.onDelta = (dx, dy) => {
      if (active()) game.view.view.eye?.turn(dx * radiansPerPixel, dy * radiansPerPixel);
    };
    input.touch.onDelta = (dx, dy) => {
      const gain = halfScreenTurn / (innerWidth * 0.5);
      if (active()) game.view.view.eye?.turn(dx * gain, dy * gain);
    };
  }
  const rate = arrowTurnRadPerSecond * dt;
  eye.turn(input.aimX * rate, input.aimY * rate);
}
