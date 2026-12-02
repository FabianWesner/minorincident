import { actionTraits } from '../../data/actions/catalog';
/** Per-frame light pools, carried lamps, vehicle beams and hero shadow selection for the game scene. */
import { Vector2, Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import { presentationOf, type LevelViewConfig } from '../../presentation/levelPresentation';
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
  config(): LevelViewConfig;
}
export class SceneLightFrame {
  private readonly torchLens = new Vector3();
  private readonly torchAim = new Vector2();
  /** E25 light field: layout pools plus per-frame vehicle lamps and the survivor aura, one pass before the scene. */
  update(frame: LightingFrame): void {
    const { world, lighting, actions, character, vehicles, districts, view, renderer, config } = frame;
    const headlamp = presentationOf(world).courier?.headlamp?.(world);
    const exitGateClosed = presentationOf(world).district?.exitGateClosed?.(world);
    // A level closes Northgate after the escort exits. A later level reuses the same authored
    // exit as its starting doorway, so its gate must remain swung clear.
    if (exitGateClosed !== undefined) districts?.northgate(exitGateClosed);
    else if (world.systems.districts?.composition.tier === 6) districts?.northgate(false);
    if (!lighting) return;
    lighting.lamps.state = world.systems.lightPower;
    lighting.lamps.update();
    if (world.systems.lightPower) lighting.field.syncPower(id => world.systems.lightPower!.isOn(id));
    let flashlight: ReturnType<typeof footprint> | null = null;
    const field = lighting.field,
      hero = character?.visible && world.entities.get(1) ? character.position : null;
    // Only the underground preset owns the emergency-darkness grade (the mission may continue on an exterior preset).
    lighting.subwayDarkness.value = timeOfDayPresets[lighting.preset].underground ? 1 : 0;
    const loadout = world.systems.combat?.runner.loadout;
    // The rifle carries a torch whose
    // beam leaves the drawn lens along the barrel, under the existing gate.
    const rifleTorch =
      !!presentationOf(world).courier?.weaponTorch?.(world) &&
      !world.systems.mountedGun?.mounted &&
      !!(loadout && actionTraits(loadout.current(loadout.state.selectedSide).id)?.view?.torch);
    actions?.showRifleTorch(rifleTorch);
    character?.showHeadlamp(!!headlamp, headlamp !== undefined);
    lighting.headlampOn.value = headlamp || rifleTorch ? 1 : 0;
    // The beam follows the drawn head (WASD + mouse aim turns the body to the cursor while it moves elsewhere).
    // The torch follows the drawn gun instead: its lens and barrel heading come from the held rifle's posed transform.
    const headlampYaw = (character?.visible ? character.headYaw() : null) ?? world.entities.get(1)?.transform.yaw ?? 0;
    const torch = rifleTorch ? (actions?.rifleTorchBeam(this.torchLens, this.torchAim) ?? false) : false;
    if (torch) lighting.headlampAim.value.copy(this.torchAim);
    else lighting.headlampAim.value.set(Math.cos(headlampYaw), -Math.sin(headlampYaw));
    if (hero) lighting.hero.value.copy(hero);
    else lighting.hero.value.set(0, -100, 0);
    lighting.setPlayerSmoke(!!hero && (world.systems.combat?.effects.inSmoke(hero) ?? false));
    if (field.active) {
      const aura = timeOfDayPresets[lighting.preset].aura ?? 0;
      if (hero && aura > 0) field.push(auraLight(hero.x, hero.z, aura));
      if (hero && (headlamp || torch)) {
        // Same colour/intensity/range/angle as the worn headlamp's beam; only the origin (the lens) and the
        // heading (the barrel) change. The -0.3 slope keeps the pool on the ground ahead in every gun pose.
        if (torch)
          flashlight = footprint({
            type: 'spot',
            color: 'light_led_white',
            intensity: 9,
            range: 18,
            angle: 48,
            flicker: 'none',
            shadow: 'hero',
            position: [this.torchLens.x, this.torchLens.y, this.torchLens.z],
            direction: [this.torchAim.x, -0.3, this.torchAim.y],
          });
        else
          flashlight = footprint({
            type: 'spot',
            color: 'light_led_white',
            intensity: 9,
            range: 18,
            angle: 48,
            flicker: 'none',
            shadow: 'hero',
            position: [hero.x, hero.y + 1, hero.z],
            direction: [Math.cos(headlampYaw), -0.3, -Math.sin(headlampYaw)],
          });
        flashlight.id = 'headlamp';
        field.push(flashlight);
      }
      for (const light of presentationOf(world).lighting?.lights?.(world, lighting.preset) ?? []) field.push(footprint(light));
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
    }
    const shadowFocus = hero ?? view.focus;
    lighting.setHeroLight(field.active ? (field.heroAt(shadowFocus.x, shadowFocus.z) ?? flashlight) : null, shadowFocus, world.tick / 60);
    districts?.accents?.update(world.tick / 60);
    // Northgate begins on a raised road: sea-level attenuation left the truck
    // body dark even beside its lantern. Other presets retain their baseline.
    field.groundHeight.value = config().lighting.groundFocus ? (world.systems.districts?.groundHeight(view.focus.x, view.focus.z) ?? 0) : 0;
    field.update(view.focus.x, view.focus.z, world.tick / 60);
    field.render(renderer);
  }
}
