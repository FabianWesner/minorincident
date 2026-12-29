import { presentationOf, ordinaryVehicleReadout } from '../../presentation/levelPresentation';
import { vehicleTraits } from '../../data/vehicles';
/** Vehicle durability, minigun heat and the current vehicle exit hint. */
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { text as domText, setHidden, style, attribute } from '../dom';
import { devicePrompt } from '../devicePrompt';
const text: typeof domText = (element, value) => domText(element, devicePrompt(value, document.body.classList.contains('touch-ui')));
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
type Bar = { root: HTMLElement; fill: HTMLElement; label: HTMLElement };
export class HudVehicleIndicators {
  constructor(
    private readonly game: Game,
    private readonly panels: { durability: Bar; durabilityPanel: HTMLElement; heat: Bar; heatPanel: HTMLElement; vehicleHint: HTMLElement },
  ) {}
  /** APC armour bar while the escape vehicle is in play. */
  updateApcDurability(world: SimWorld, escapeApc?: EntitySnapshot): void {
    const driven =
      world.systems.vehicles?.active != null ? world.systems.vehicles.cars.get(world.systems.vehicles.active)?.entity : undefined;
    const apc = vehicleTraits(driven?.archetype)?.armoured
      ? driven
      : vehicleTraits(escapeApc?.archetype)?.armoured && escapeApc!.health.current > 0
        ? escapeApc
        : null;
    setHidden(this.panels.durabilityPanel, !apc);
    if (apc) {
      const fraction = clamp(apc.health.current / apc.health.max);
      style(this.panels.durability.fill, 'width', `${fraction * 100}%`);
      const readout = presentationOf(world).vehicle?.durabilityReadout?.(apc) ?? ordinaryVehicleReadout(apc);
      text(this.panels.durability.label, readout.label);
      attribute(this.panels.durability.root, 'aria-valuenow', String(fraction * 100));
      attribute(this.panels.durability.root, 'aria-valuetext', readout.valueText);
      for (const [name, value] of Object.entries(readout.attributes)) attribute(this.panels.durabilityPanel, name, value);
    }
  }
  /** Minigun heat bar and mount hint; returns the gun for the weapon panel. */
  updateMinigunHeat(world: SimWorld): SimWorld['systems']['mountedGun'] {
    const gun = world.systems.mountedGun,
      near = !!gun && !gun.mounted && gun.canMount();
    const roof = world.systems.vehicleGun;
    if (!gun && roof) {
      // A vehicle's roof gun: shown while its driver is at the wheel.
      const manned = roof.manned(),
        percent = Math.round(roof.heat * 100);
      setHidden(this.panels.heatPanel, !manned);
      if (manned) {
        const fire = this.game.input.scheme === 'touch' ? 'LEFT' : 'LMB';
        style(this.panels.heat.fill, 'width', `${percent}%`);
        text(this.panels.heat.label, roof.locked ? `GATLING OVERHEATED ${percent}%` : `Gatling (${fire}) heat ${percent}%`);
        attribute(this.panels.heat.root, 'aria-valuenow', String(percent));
        attribute(this.panels.heat.root, 'aria-valuetext', roof.locked ? `Overheated, ${percent} percent` : `${percent} percent`);
        attribute(this.panels.heatPanel, 'data-state', roof.locked ? 'locked' : roof.heat >= 0.75 ? 'hot' : 'ready');
        attribute(this.panels.heatPanel, 'data-mounted', 'true');
      }
      return gun;
    }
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
  updateVehicleHint(world: SimWorld, gun: SimWorld['systems']['mountedGun']): void {
    const v = world.systems.vehicles,
      carId = v?.active ?? null,
      car = carId !== null ? v!.cars.get(carId) : undefined;
    let action = '';
    if (car) action = presentationOf(world).vehicle?.exitHint?.(car.entity) ?? 'Get out';
    else if (v?.bicycle?.riding) action = 'Get off';
    else if (gun?.mounted) action = 'Leave the gun';
    this.presentVehicleHint(action);
  }
  presentVehicleHint(action: string): void {
    const key = this.game.input.scheme === 'touch' ? 'ACTION' : 'E';
    setHidden(this.panels.vehicleHint, !action);
    if (action) text(this.panels.vehicleHint, `${key} · ${action}`);
  }
}
