import { vehicleTraits } from '../../data/vehicles';
/** Vehicle durability, minigun heat and the current vehicle exit hint. */
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Mission } from '../../sim/missions/Mission';
import { text as domText, setHidden, style, attribute } from '../dom';
import { devicePrompt } from '../devicePrompt';
import { escapeVehicle, drivingHold } from './levelReads';
const text: typeof domText = (element, value) => domText(element, devicePrompt(value, document.body.classList.contains('touch-ui')));
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
type Bar = { root: HTMLElement; fill: HTMLElement; label: HTMLElement };
export class HudVehicleIndicators {
  constructor(
    private readonly game: Game,
    private readonly panels: { durability: Bar; durabilityPanel: HTMLElement; heat: Bar; heatPanel: HTMLElement; vehicleHint: HTMLElement },
  ) {}
  /** APC armour bar while the escape vehicle is in play. */
  updateApcDurability(world: SimWorld): void {
    const driven =
      world.systems.vehicles?.active != null ? world.systems.vehicles.cars.get(world.systems.vehicles.active)?.entity : undefined;
    const escapeApc = escapeVehicle(world);
    const apc = vehicleTraits(driven?.archetype)?.armoured
      ? driven
      : vehicleTraits(escapeApc?.archetype)?.armoured && escapeApc!.health.current > 0
        ? escapeApc
        : null;
    setHidden(this.panels.durabilityPanel, !apc);
    if (apc) {
      const fraction = clamp(apc.health.current / apc.health.max),
        floor = !!apc.vehicle?.floor && apc.health.current <= 0;
      style(this.panels.durability.fill, 'width', `${fraction * 100}%`);
      const warning = !floor && fraction <= 0.25 ? ' · CRITICAL' : '';
      text(
        this.panels.durability.label,
        floor ? 'APC barely functional' : `APC armor ${Math.ceil(apc.health.current)} / ${apc.health.max}${warning}`,
      );
      attribute(this.panels.durability.root, 'aria-valuenow', String(fraction * 100));
      attribute(
        this.panels.durability.root,
        'aria-valuetext',
        floor ? 'Barely functional' : `${Math.ceil(apc.health.current)} of ${apc.health.max}`,
      );
      attribute(this.panels.durabilityPanel, 'data-stage', String(apc.vehicle?.stage ?? 0));
      attribute(this.panels.durabilityPanel, 'data-floor', String(floor));
      attribute(this.panels.durabilityPanel, 'data-warning', String(!floor && fraction <= 0.25));
    }
  }
  /** Minigun heat bar and mount hint; returns the gun for the weapon panel. */
  updateMinigunHeat(world: SimWorld): SimWorld['systems']['mountedGun'] {
    const gun = world.systems.mountedGun,
      near = !!gun && !gun.mounted && gun.canMount();
    setHidden(this.panels.heatPanel, !gun || !(gun.mounted || near || gun.heat > 0.005));
    if (gun) {
      const percent = Math.round(gun.heat * 100),
        state = gun.locked ? 'locked' : gun.heat >= 0.75 ? 'hot' : gun.mounted ? 'ready' : 'idle';
      style(this.panels.heat.fill, 'width', `${percent}%`);
      const mountHint = this.game.input.scheme === 'touch' ? 'Tap ACTION to man the minigun' : 'Press E to man the minigun';
      text(this.panels.heat.label, near ? mountHint : gun.locked ? `OVERHEATED ${percent}%` : `Minigun heat ${percent}%`);
      attribute(this.panels.heat.root, 'aria-valuenow', String(percent));
      attribute(this.panels.heat.root, 'aria-valuetext', gun.locked ? `Overheated, ${percent} percent` : `${percent} percent`);
      attribute(this.panels.heatPanel, 'data-state', state);
      attribute(this.panels.heatPanel, 'data-mounted', String(gun.mounted));
    }
    return gun;
  }
  /** Key hint to leave the vehicle, bike or gun. */
  updateVehicleHint(world: SimWorld, mission: Mission | null | undefined, gun: SimWorld['systems']['mountedGun']): void {
    const v = world.systems.vehicles,
      carId = v?.active ?? null,
      car = carId !== null ? v!.cars.get(carId) : undefined;
    let action = '';
    // During a driving hold (rail stall, bridgehead hand-off) E climbs out of the open hatch; at other times E does nothing.
    if (car && drivingHold(world, carId)) action = car.entity.vehicle?.exitOpen ? 'Climb out and fight' : '';
    else if (car) action = car.entity.vehicle?.floor ? '' : 'Get out';
    else if (v?.bicycle?.riding) action = 'Get off';
    else if (gun?.mounted) action = 'Leave the gun';
    const key = this.game.input.scheme === 'touch' ? 'ACTION' : 'E';
    setHidden(this.panels.vehicleHint, !action);
    if (action) text(this.panels.vehicleHint, `${key} · ${action}`);
  }
}
