import type { EntityStore } from '../sim/world/EntityStore';
import { attribute, node, setHidden, style } from './dom';
import { viewProbes } from '../presentation/ViewQa';
import { radarPlacement } from './radarScale';

/** Persistent pins read live components in every level, including shelters and allied squads. */
export class SurvivorRadar {
  private readonly pins: HTMLSpanElement[] = [];
  private count = 0;
  constructor(map: HTMLElement) {
    // More than the complete campaign group; never grow DOM or build entity/pin lists during update.
    for (let i = 0; i < 256; i++) {
      const pin = node('span', `minimap-follower-${i}`);
      pin.className = 'hud-pin hud-pin-follower';
      pin.hidden = true;
      pin.setAttribute('aria-label', 'Survivor');
      this.pins.push(pin);
      map.append(pin);
    }
  }
  update(entities: EntityStore, px: number, pz: number, cameraFactor = 1, yaw = 0): void {
    let count = 0;
    for (const entity of entities.iterate()) {
      if (
        entity.id === 1 ||
        entity.hidden ||
        entity.health.current <= 0 ||
        entity.infection ||
        entity.infected ||
        entity.faction === 'infected'
      )
        continue;
      const civilian = entity.civilian;
      if (
        !(
          civilian?.survivor?.mode === 'follow' ||
          civilian?.ally?.follow?.targetId === 1 ||
          civilian?.ally?.radar === true ||
          (entity.escort && entity.escort.state !== 'dead')
        )
      )
        continue;
      const pin = this.pins[count];
      if (!pin) break;
      count++;
      const { left, top, clamped } = radarPlacement(entity.transform.x - px, entity.transform.z - pz, true, cameraFactor, yaw);
      setHidden(pin, false);
      attribute(pin, 'data-entity-id', String(entity.id));
      attribute(pin, 'aria-label', civilian?.survivor?.key ?? (civilian?.ally ? 'Ally' : 'Survivor'));
      attribute(pin, 'data-clamped', String(clamped));
      viewProbes.mapPin?.(pin, entity.transform.x, entity.transform.z);
      style(pin, 'left', `${left}%`);
      style(pin, 'top', `${top}%`);
    }
    for (let i = count; i < this.count; i++) setHidden(this.pins[i], true);
    this.count = count;
  }
}
