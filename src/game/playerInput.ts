import type { Game } from './Game';
import { InputSystem } from '../input/InputSystem';
import { perspectiveChoice } from './perspectives';

/** Bind the active display controls without feeding a display transform into a replay. */
export function playerInput(game: Game): InputSystem {
  const view = game.view.view;
  view.perspective = perspectiveChoice(game.params, browserStorage());
  const input = new InputSystem(
    game.view.renderer.domElement,
    game.view.camera,
    delta => {
      game.telemetry?.zoom(delta);
      view.zoom(delta);
    },
    () => view.look ? -Math.PI / 2 - view.look.heading : view.azimuth,
    () => {
      view.cycleCamera?.();
      // The key press is the gesture a browser wants before it hands over the mouse.
      if (view.perspective && view.perspective.mode !== 'game' && view.cycleCamera) input.pointer.lock();
    },
    () => view.pointerCamera,
  );
  input.cursor.setHeightField((x, z) => game.world.systems.districts?.pavingHeight(x, z) ?? 0);
  return input;
}

const radiansPerPixel = 0.0026;
const halfScreenTurn = Math.PI * 0.7;
const arrowTurnRadPerSecond = Math.PI;

function browserStorage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

/** Bind device deltas only while the eye-level display owns aim. */
export function updateAim(game: Game, dt: number): void {
  const { input } = game;
  const eye = game.view.view.look;
  // Mouse-look only while playing: briefing/retry/result cards and the pause menu need the cursor back.
  const phase = game.world.systems.missions?.state.phase;
  if (!eye || game.clock.paused || (phase !== undefined && phase !== 'playing')) {
    input.pointer.onDelta = input.touch.onDelta = undefined;
    input.centreAim = undefined;
    return;
  }
  if (!input.pointer.onDelta) {
    const active = () => !game.clock.paused && !game.driver && !game.inspect?.enabled;
    input.pointer.onDelta = (dx, dy) => {
      if (active()) game.view.view.look?.turn(dx * radiansPerPixel, dy * radiansPerPixel);
    };
    input.touch.onDelta = (dx, dy) => {
      const gain = halfScreenTurn / (innerWidth * 0.5);
      if (active()) game.view.view.look?.turn(dx * gain, dy * gain);
    };
  }
  input.centreAim = eye.aimPoint?.();
  const rate = arrowTurnRadPerSecond * dt;
  eye.turn(input.aimX * rate, input.aimY * rate);
}
