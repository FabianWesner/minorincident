/** Per-frame light pools, carried lamps, vehicle beams and hero shadow selection for the game scene. */
import { presentationOf } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import { timeOfDay as timeOfDayPresets } from '../../data/timeOfDay';
import { footprint, auraLight, pickupLight } from '../LightField';
import type { Lighting } from '../Lighting';
import type { ActionView } from '../ActionView';
import type { CharacterView } from '../characters/CharacterView';
import type { VehicleView } from '../VehicleView';
import type { DistrictView } from '../DistrictView';
import type { View } from '../View';
import type { Renderer } from '../Renderer';
interface LightingFrame {
  world: SimWorld;
  lighting: Lighting | null;
  actions: ActionView | null;
  character: CharacterView | null;
  vehicles: VehicleView | null;
  districts: DistrictView | null;
  view: View;
  renderer: Renderer;
  fieldLights(): ReturnType<typeof footprint> | undefined;
}
export class SceneLightFrame {
  wornLamp: boolean | undefined;
  /** E25 light field: layout pools plus per-frame vehicle lamps and the survivor aura, one pass before the scene. */
  update(frame: LightingFrame): void {
    const { world, lighting, character, vehicles, districts, view, renderer } = frame;
    const headlamp = this.wornLamp;
    if (!lighting) return;
    lighting.lamps.state = world.systems.lightPower;
    lighting.lamps.update();
    if (world.systems.lightPower) lighting.field.syncPower(id => world.systems.lightPower!.isOn(id));
    let flashlight: ReturnType<typeof footprint> | null = null;
    const field = lighting.field,
      hero = character && (character.visible || view.eye || (view.streetLevel && view.hideBody)) && world.entities.get(1) ? character.position : null;
    // Only the underground preset owns the emergency-darkness grade (the mission may continue on an exterior preset).
    lighting.undergroundDarkness.value = timeOfDayPresets[lighting.preset].underground ? 1 : 0;
    lighting.headlampOn.value = headlamp ? 1 : 0;
    const headlampYaw = view.eye
      ? -view.eye.heading
      : (character?.visible ? character.headYaw() : null) ?? world.entities.get(1)?.transform.yaw ?? 0;
    lighting.headlampAim.value.set(Math.cos(headlampYaw), -Math.sin(headlampYaw));
    if (hero) lighting.hero.value.copy(hero);
    else lighting.hero.value.set(0, -100, 0);
    lighting.setPlayerSmoke(!!hero && (world.systems.combat?.effects.inSmoke(hero) ?? false));
    field.groundHeight.value = 0;
    if (field.active) {
      const aura = timeOfDayPresets[lighting.preset].aura ?? 0;
      if (hero && aura > 0 && !presentationOf(world).lighting?.indoor?.(world)) field.push(auraLight(hero.x, hero.z, aura));
      flashlight = frame.fieldLights() ?? null;
      if (hero && headlamp) {
        const tilt = view.eye?.pitch;
        const down = tilt === undefined ? 0.3 : Math.max(0.12, Math.tan(tilt));
        const spill = tilt === undefined ? 9 : 1.4 * Math.max(0, Math.min(1, 1 + tilt * 3));
        flashlight = footprint({ type: 'spot', color: 'light_led_white', intensity: spill, range: 18, angle: view.eye ? 28 : 48,
          flicker: 'none', shadow: 'hero', position: [hero.x, hero.y + 1, hero.z],
          direction: [Math.cos(headlampYaw), -down, -Math.sin(headlampYaw)] });
        flashlight.id = 'headlamp';
        field.push(flashlight);
      }
      vehicles?.pushLights(
        field,
        aura,
        timeOfDayPresets[lighting.preset].headlightBeams
          ? (position, direction, length, angle, colour) => lighting.practicalEffects.pushBeam(position, direction, length, angle, colour)
          : undefined,
      );
      // Pickups keep a small cool glint pool so loot stays findable in the dark.
      for (const entity of world.entities.iterate())
        if (entity.pickup && !entity.hidden && !('collected' in entity.pickup && entity.pickup.collected))
          field.push(pickupLight(entity.transform.x, entity.transform.z));
    } else frame.fieldLights();
    const shadowFocus = hero ?? view.focus;
    lighting.setHeroLight(field.active ? (field.heroAt(shadowFocus.x, shadowFocus.z) ?? flashlight) : null, shadowFocus, world.tick / 60);
    districts?.accents?.update(world.tick / 60);
    field.update(view.focus.x, view.focus.z, world.tick / 60);
    field.render(renderer);
  }
}
