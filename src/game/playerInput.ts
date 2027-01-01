import type { Game } from './Game';
import type { PerspectiveMode } from '../render/game/heroPose';
import { InputSystem } from '../input/InputSystem';
import { perspectiveChoice } from './perspectives';
import { interactionPromptPosition } from '../ui/promptPosition';
import { hudPanels, panelRects } from '../ui/hud/panelRects';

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
    () => (view.look ? -Math.PI / 2 - (view.behind?.course ?? view.look.heading) : view.azimuth),
    view.perspective &&
      (() => {
        if (!view.cycleCamera) viewHint('This scene has its own camera');
        view.cycleCamera?.();
        // The key press is the gesture a browser wants before it hands over the mouse.
        if (view.perspective!.mode === 'eyes' && view.cycleCamera && !view.rideEyes && !game.clock.paused && input.scheme !== 'touch') input.pointer.lock();
      }),
    () => view.pointerCamera,
  );
  input.paused = () => game.clock.paused;
  input.pointer.onLost = () => {
    if (!game.clock.paused) game.ui.pause();
  };
  input.cursor.setHeightField((x, z) => game.world.systems.districts?.pavingHeight(x, z) ?? 0);
  return input;
}

const radiansPerPixel = 0.0026;
const halfScreenTurn = Math.PI * 0.7;
const arrowTurnRadPerSecond = Math.PI;
/** Outer part of the picture that keeps turning the view while the browser has not handed over the mouse. */
const edge = 0.08;

/** -1 at the left edge, 1 at the right one, 0 in between: without a held mouse the pointer stops at the window. */
export function edgeTurn(x: number, width: number): number {
  const at = x / width;
  return at < edge ? Math.max(0, at) / edge - 1 : at > 1 - edge ? 1 - Math.max(0, 1 - at) / edge : 0;
}

function browserStorage(): Storage | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

const viewNames: Record<PerspectiveMode, string> = { game: 'View from above', behind: 'From behind', eyes: 'Through your eyes' };

/** The name of a view and how to turn and leave it. */
export function viewText(mode: PerspectiveMode, touch: boolean, key: string, driving = false): string {
  const parts = [viewNames[mode]];
  if (mode === 'eyes' && !driving) parts.push(...(touch ? ['drag to look around'] : ['mouse turns the view', 'Esc frees the pointer']));
  else if (mode === 'behind') parts.push(driving ? 'the camera follows the vehicle' : 'the camera follows her');
  if (!touch && key) parts.push(`${key} next view`);
  return parts.join(' · ');
}
const hintMs = 5000;
let hint: HTMLOutputElement | undefined;
let hintTimer = 0;
let hintedMode: PerspectiveMode = 'game';

/** Top of the picture, in the middle, or the nearest place where nothing else is written. It stays there until something comes that way. */
const panels = `${hudPanels},.story-bubble,.mission-subtitle`;
const hintTopPx = 14;
let hintAt: { x: number; y: number } | undefined;
function placeHint(hint: HTMLElement): void {
  const { width, height } = hint.getBoundingClientRect(),
    view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  hintAt = interactionPromptPosition(hintAt ?? { x: (innerWidth - width) / 2, y: hintTopPx }, { width, height }, view, panelRects(document.querySelectorAll<HTMLElement>(panels)));
  hint.style.transform = `translate(${Math.round(hintAt.x)}px,${Math.round(hintAt.y)}px)`;
}

/** Says which view this is and where the pointer went. */
function viewHint(text: string): void {
  if (!hint) {
    hint = document.createElement('output');
    hint.dataset.testid = 'view-hint';
    hint.style.cssText =
      'position:fixed;left:0;top:0;width:max-content;max-width:calc(100vw - 16px);box-sizing:border-box;text-align:center;color:white;background:#182333e6;padding:8px 14px;border-radius:10px;font:600 15px system-ui,sans-serif;pointer-events:none;z-index:5';
  }
  document.body.append(hint);
  hint.textContent = text;
  hint.hidden = false;
  hintAt = undefined;
  placeHint(hint);
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => (hint!.hidden = true), hintMs);
}

/** Through her eyes the mouse turns the view. Behind her the keys turn her, the lens follows and the cursor aims. */
export function updateAim(game: Game, dt: number): void {
  const { input } = game;
  // Nothing is written over a film scene.
  if (hint && game.view.view.filmShot) hint.hidden = true;
  if (hint && !hint.hidden) placeHint(hint);
  const eye = game.view.view.look;
  const { perspective, ownEyes } = game.view.view;
  const mode = ownEyes && perspective?.mode === 'game' ? 'eyes' : perspective?.mode;
  if (mode && mode !== hintedMode) {
    hintedMode = mode;
    viewHint(viewText(mode, input.scheme === 'touch', input.bindings.keyLabel('cycleCamera'), game.view.view.rideEyes));
  }
  // Mouse-look only while playing: briefing/retry/result cards and the pause menu need the cursor back.
  const phase = game.world.systems.missions?.state.phase;
  if (!eye || game.clock.paused || (phase !== undefined && phase !== 'playing')) {
    input.pointer.onDelta = input.touch.onDelta = undefined;
    input.centreAim = undefined;
    // A clock that stands still can go on by single ticks: back must not mean another way then.
    input.led = phase === undefined || phase === 'playing' ? game.view.view.behind : undefined;
    return;
  }
  const active = () => !game.clock.paused && !game.driver && !game.inspect?.enabled;
  const { behind } = game.view.view;
  input.led = behind;
  if (input.steersByCursor || behind) input.pointer.onDelta = undefined;
  else
    input.pointer.onDelta ??= (dx, dy) => {
      if (active()) game.view.view.look?.turn(dx * radiansPerPixel, dy * radiansPerPixel);
    };
  input.touch.onDelta ??= (dx, dy) => {
    const gain = halfScreenTurn / (innerWidth * 0.5);
    if (active()) game.view.view.look?.turn(dx * gain, dy * gain);
  };
  input.centreAim = behind ? undefined : eye.aimPoint?.();
  if (behind) return;
  const rate = arrowTurnRadPerSecond * dt;
  const { pointer } = input;
  const free = pointer.onDelta && pointer.valid && input.scheme.startsWith('mouse') && !document.pointerLockElement && document.hasFocus();
  eye.turn((input.aimX + (free ? edgeTurn(pointer.x, innerWidth) : 0)) * rate, input.aimY * rate);
}
