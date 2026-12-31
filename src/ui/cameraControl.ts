import type { Game } from '../game/Game';
import type { PerspectiveMode } from '../render/game/heroPose';
import { attribute, button, node, setHidden, text } from './dom';

const names: Record<PerspectiveMode, string> = { game: 'from above', behind: 'from behind', eyes: 'her eyes' };

/** The key that changes the view, or nothing while this game has only one view (or the player took the key away). */
export function viewKey(game: Game): string {
  return game.view.view.perspective ? game.input.bindings.keyLabel('cycleCamera') : '';
}

/** The view key as one more entry of a printed key list. */
export function viewKeyEntry(game: Game, separator: string, what: string): string {
  const key = viewKey(game);
  return key ? `${separator}${key} ${what}` : '';
}

/** The view switch for mouse and touch: a small button beside Pause and a named one in the pause menu. Both do what the key does. */
export class CameraControl {
  readonly play: HTMLButtonElement;
  readonly menu: HTMLButtonElement;
  private readonly key = node('span', 'camera-key');
  private readonly name = node('span', 'camera-name');

  constructor(private readonly game: Game) {
    this.play = button('camera-button', '', this.next);
    this.play.append(cameraIcon(), this.key);
    this.menu = button('pause-camera', '', this.next);
    this.menu.append(cameraIcon(), this.name);
    this.play.hidden = this.menu.hidden = true;
  }

  private readonly next = (): void => {
    this.game.input.nextView();
    // Space fires; it must not press the button again.
    if (!this.game.clock.paused) this.play.blur();
    this.sync(!this.play.hidden);
  };

  /** `playing`: the Pause button shows as well. */
  sync(playing: boolean): void {
    const { perspective, cycleCamera } = this.game.view.view;
    setHidden(this.play, !playing || !cycleCamera);
    setHidden(this.menu, !perspective || !cycleCamera);
    if (!perspective) return;
    const key = this.game.input.scheme === 'touch' ? '' : viewKey(this.game);
    const label = key ? `Change view (${key})` : 'Change view';
    text(this.key, key);
    text(this.name, `View: ${names[perspective.mode]}${key ? ` (${key})` : ''}`);
    attribute(this.play, 'aria-label', label);
    attribute(this.play, 'title', label);
  }

  dispose(): void {
    this.play.remove();
    this.menu.remove();
  }
}

function cameraIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('class', 'camera-icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M3 7.5h4l1.6-2.5h6.8L17 7.5h4v11.5H3zM12 9.5a3.6 3.6 0 1 0 .01 0');
  icon.append(path);
  return icon;
}
