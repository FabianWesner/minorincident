/** The rail stall's HUD hint (a function of the LevelNineDriving controller). */
import { dist } from '../../../core/maths';
import type { LevelNineDriving } from '../LevelNineDriving';

/** Boarders climb for this long before they bite (L9-11: 3 s; ApcContacts.apcClimbers). */
const climbTicks = 180;

/**
 * g-l9-rails (PO 2026-12-14: rail stall "Far too hard"): the hint names the threat that matters now. A boarder still climbing is the
 * one to shoot; before anything boards, the rail crew walking in along the tracks or the emptying bus behind the APC is where they come from. On foot: get back in at the door.
 */
export function stallHint(controller: LevelNineDriving): string {
  const w = controller.w,
    car = controller.car,
    s = controller.state,
    vehicle = car.entity.vehicle!;
  if (w.systems.vehicles!.active !== car.entity.id) return 'fight around the APC · E next to it to get back in';
  const climbs = vehicle.attached.map(id => vehicle.apcBoarders?.[id]).filter(b => b !== undefined);
  if (climbs.some(b => w.tick < b.startedAt + climbTicks)) return 'one is climbing the hull — shoot it off before it reaches you';
  if (climbs.length) return 'biter on the hull — shoot it!';
  const crew = (s.setPieces?.crew ?? []).filter(m => {
    const e = w.entities.get(m.id);
    return !!e?.infected && !e.infected.scripted && e.health.current > 0 && e.attachedTo === undefined;
  });
  if (crew.length && s.stallAt !== null && crew.some(m => w.tick - s.stallAt! < m.releaseTicks + 360))
    return 'infected coming along the tracks — shoot them before they climb on';
  const bus = w.systems.vehicles!.cars.get(s.busId);
  if (bus && !bus.entity.hidden && s.busReleased < s.busPassengers.length && dist(bus.entity.transform, car.entity.transform) < 45)
    return 'the bus behind is emptying — shoot them before they climb on · E climb out';
  return 'shoot anything that climbs on · E climb out';
}
