/** Determine whether touch controls should offer an interaction at the courier's current position. */
import type { SimWorld } from '../sim/root/SimWorld';

export function touchInteractionAvailable(world: SimWorld, touch: boolean): boolean {
  const mission = world.systems.missions,
    at = world.entities.get(1)?.transform;
  const missionInteract =
    !!mission &&
    !!at &&
    mission.def.steps.some(
      step =>
        step.type === 'interact' &&
        mission.state.steps[step.id].status === 'active' &&
        Math.hypot(at.x - mission.def.anchors[step.anchor].x, at.z - mission.def.anchors[step.anchor].z) <=
          mission.def.anchors[step.anchor].radius,
    );
  const gun = world.systems.mountedGun;
  const gunInteract = !!gun && (gun.mounted || gun.canMount());
  // Retained campaign weapons use Pickups' stand-to-interact hold rather than
  // an Interactable entity. Offer the same action on touch within its 1.5 m reach.
  let pickupInteract = false;
  if (at && touch)
    for (const e of world.entities.iterate()) {
      const pickup = e.pickup;
      if (
        pickup &&
        'actionId' in pickup &&
        pickup.armed &&
        pickup.interactTicks &&
        Math.hypot(at.x - e.transform.x, at.z - e.transform.z) <= 1.5
      ) {
        pickupInteract = true;
        break;
      }
    }
  return (
    world.systems.vehicles?.canInteract() === true ||
    world.level?.shell?.touchInteract?.(world) === true ||
    world.systems.interactables?.activeId != null ||
    missionInteract ||
    gunInteract ||
    pickupInteract
  );
}
