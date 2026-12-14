import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { driver, type RoadLens } from './driver';
import { Cab } from './cab';
import './driver.css';

// The HUD pauses during the bridge shot. The instrument layer must still
// follow the camera, including in compact replays and on checkpoint loads.
export function roadControls(host: LevelViewHost, lens: RoadLens): LevelView {
  const root = document.createElement('div');
  root.className = 'apc-controls';
  const cab = new Cab(root);
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.testid = 'road-view';
  button.className = 'apc-view';
  button.title = 'Change driving camera';
  root.append(button);
  button.onclick = () => {
    if (!button.hidden && !root.hidden) host.view.cycleCamera?.();
    button.blur();
  };
  return {
    update() {
      const current = lens.available ? driver(host.world) : undefined,
        mode = lens.mode;
      if (!root.isConnected && current) (document.querySelector('#game .hud') ?? document.querySelector('#game'))?.append(root);
      button.hidden = !current;
      const label = mode === 'map' ? 'Overhead' : mode === 'chase' ? 'Chase' : 'Cab';
      if (button.textContent !== label) {
        button.textContent = label;
        button.setAttribute('aria-label', label + ' view. Switch to ' + (mode === 'map' ? 'chase' : mode === 'chase' ? 'cab' : 'overhead'));
      }
      if (current?.entity.vehicle && mode === 'cab')
        cab.update(
          current.entity.vehicle,
          current.entity.transform.yaw,
          host.world.tick,
          current.entity.health.current,
          current.entity.health.max,
          host.flashReduction(),
        );
      else cab.hide();
    },
    dispose() {
      root.remove();
    },
  };
}
