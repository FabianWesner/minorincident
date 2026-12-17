import { weatherLabels } from '../../data/weather';
import type { SimWorld } from '../../sim/root/SimWorld';
import { concealedAt } from '../../sim/targeting/concealment';
import { attribute, node, setHidden, text } from '../dom';

/** The small status pills under the minimap: the weather, and "Hidden in the corn" while concealing cover hides the
 * courier from the infected (PO 2026-12-17, L10 corn). */
export class HudStatusBadges {
  readonly weather = node('output', 'weather-icon');
  readonly concealed = node('output', 'concealed-hint', 'Hidden in the corn');
  constructor() {
    this.weather.className = 'hud-weather';
    this.concealed.className = 'hud-weather hud-concealed';
    this.concealed.hidden = true;
  }
  update(world: SimWorld): void {
    const weather = world.systems.weather,
      player = world.entities.get(1);
    setHidden(this.weather, !weather);
    if (weather) {
      text(this.weather, weatherLabels[weather.kind]);
      attribute(this.weather, 'data-weather', weather.kind);
    }
    setHidden(
      this.concealed,
      !player ||
        player.hidden ||
        player.health.current <= 0 ||
        (world.systems.vehicles?.active ?? null) !== null ||
        !concealedAt(world, player.transform.x, player.transform.z),
    );
  }
}
