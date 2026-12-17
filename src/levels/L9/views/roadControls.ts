import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { driver, type RoadLens } from './driver';
import { Cab } from './cab';
import './driver.css';

// The HUD pauses during the bridge shot. The instrument layer must still
// follow the camera, including in compact replays and on checkpoint loads.
/** Only bodies throw blood on the glass; prop rams, kerbs and landings shake the cab without a splat. */
const bodyHit = <K extends { source: string }>(kick: K | undefined): K | undefined => (kick?.source === 'infected' ? kick : undefined);

export function roadControls(host: LevelViewHost, lens: RoadLens): LevelView {
  const root = document.createElement('div');
  root.className = 'apc-controls';
  const cab = new Cab(root);
  return {
    update() {
      const current = lens.available ? driver(host.world) : undefined;
      if (!root.isConnected && current) (document.querySelector('#game .hud') ?? document.querySelector('#game'))?.append(root);
      root.classList.toggle('driving', !!current);
      if (current?.entity.vehicle)
        cab.update(
          current.entity.vehicle,
          current.entity.transform.yaw,
          host.world.tick,
          current.entity.health.current,
          current.entity.health.max,
          host.flashReduction(),
          bodyHit(host.vehicles()?.bumps.kick(current.entity.id)),
          host.quality() === 'low',
        );
      else cab.hide();
    },
    dispose() {
      root.remove();
    },
  };
}
