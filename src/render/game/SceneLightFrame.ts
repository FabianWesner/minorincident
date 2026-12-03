/** Per-frame light pools, carried lamps, vehicle beams and hero shadow selection for the game scene. */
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
  warmWornLamp(character: CharacterView | null): () => void {
    character?.showHeadlamp(true);
    return () => character?.showHeadlamp(!!this.wornLamp, this.wornLamp !== undefined);
  }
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
      hero = character?.visible && world.entities.get(1) ? character.position : null;
    // Only the underground preset owns the emergency-darkness grade (the mission may continue on an exterior preset).
    lighting.subwayDarkness.value = timeOfDayPresets[lighting.preset].underground ? 1 : 0;
    character?.showHeadlamp(!!headlamp, headlamp !== undefined);
    lighting.headlampOn.value = headlamp ? 1 : 0;
    const headlampYaw = (character?.visible ? character.headYaw() : null) ?? world.entities.get(1)?.transform.yaw ?? 0;
    lighting.headlampAim.value.set(Math.cos(headlampYaw), -Math.sin(headlampYaw));
    if (hero) lighting.hero.value.copy(hero);
    else lighting.hero.value.set(0, -100, 0);
    lighting.setPlayerSmoke(!!hero && (world.systems.combat?.effects.inSmoke(hero) ?? false));
    field.groundHeight.value = 0;
    if (field.active) {
      const aura = timeOfDayPresets[lighting.preset].aura ?? 0;
      if (hero && aura > 0) field.push(auraLight(hero.x, hero.z, aura));
      flashlight = frame.fieldLights() ?? null;
      if (hero && headlamp) {
        flashlight = footprint({ type: 'spot', color: 'light_led_white', intensity: 9, range: 18, angle: 48,
          flicker: 'none', shadow: 'hero', position: [hero.x, hero.y + 1, hero.z],
          direction: [Math.cos(headlampYaw), -0.3, -Math.sin(headlampYaw)] });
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
