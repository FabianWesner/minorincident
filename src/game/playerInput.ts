import type { Game } from './Game';
import type { PerspectiveMode } from '../render/game/heroPose';
import { InputSystem } from '../input/InputSystem';
import { perspectiveChoice } from './perspectives';

/** Bind the active display controls without feeding a display transform into a replay. */
export function playerInput(game: Game): InputSystem {
  const view = game.view.view;
  const params = new URLSearchParams(game.params);
  // The film figures are judged in every view, so their address brings the cameras along.
  if (__QA_HOOKS__ && params.has('film') && !params.has('cameras')) params.set('cameras', '1');
  view.perspective = perspectiveChoice(params, browserStorage());
  const input = new InputSystem(
    game.view.renderer.domElement,
    game.view.camera,
    delta => {
      game.telemetry?.zoom(delta);
      view.zoom(delta);
    },
    () => view.look ? -Math.PI / 2 - view.look.heading : view.azimuth,
    () => {
      if (view.perspective && !view.cycleCamera) viewHint('This scene has its own camera');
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

const viewNames: Record<PerspectiveMode, string> = {
  game: 'View from above · V next view',
  behind: 'From behind · mouse turns the view · Esc frees the pointer · V next view',
  eyes: 'Through your eyes · mouse turns the view · Esc frees the pointer · V next view',
};
const hintMs = 5000;
let hint: HTMLOutputElement | undefined;
let hintTimer = 0;
let hintedMode: PerspectiveMode = 'game';

/** Says which view this is and where the pointer went. */
function viewHint(text: string): void {
  if (!hint) {
    hint = document.createElement('output');
    hint.dataset.testid = 'view-hint';
    hint.style.cssText =
      'position:fixed;left:50%;top:64px;transform:translateX(-50%);color:white;background:#182333e6;padding:8px 14px;border-radius:10px;font:600 15px system-ui,sans-serif;pointer-events:none;z-index:5';
  }
  document.body.append(hint);
  hint.textContent = text;
  hint.hidden = false;
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => (hint!.hidden = true), hintMs);
}

/** Bind device deltas only while the eye-level display owns aim. */
export function updateAim(game: Game, dt: number): void {
  const { input } = game;
  const eye = game.view.view.look;
  const mode = game.view.view.perspective?.mode;
  if (mode && mode !== hintedMode) viewHint(viewNames[(hintedMode = mode)]);
  // Mouse-look only while playing: briefing/retry/result cards and the pause menu need the cursor back.
  const phase = game.world.systems.missions?.state.phase;
  if (!eye || game.clock.paused || (phase !== undefined && phase !== 'playing')) {
    input.pointer.onDelta = input.touch.onDelta = undefined;
    input.centreAim = undefined;
    return;
  }
  const active = () => !game.clock.paused && !game.driver && !game.inspect?.enabled;
  if (input.steersByCursor) input.pointer.onDelta = undefined;
  else
    input.pointer.onDelta ??= (dx, dy) => {
      if (active()) game.view.view.look?.turn(dx * radiansPerPixel, dy * radiansPerPixel);
    };
  input.touch.onDelta ??= (dx, dy) => {
    const gain = halfScreenTurn / (innerWidth * 0.5);
    if (active()) game.view.view.look?.turn(dx * gain, dy * gain);
  };
  input.centreAim = eye.aimPoint?.();
  const rate = arrowTurnRadPerSecond * dt;
  eye.turn(input.aimX * rate, input.aimY * rate);
}
