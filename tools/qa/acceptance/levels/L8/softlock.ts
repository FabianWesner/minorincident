/** Owns the level's read-only softlock invariants and browser evidence projection. */
import type { SoftlockFactory } from '../../../../playtest/softlock-policy';
export const createSoftlock: SoftlockFactory = () => {
  const l8Of = (m: Parameters<ReturnType<SoftlockFactory>['invariant']>[0]['m']) =>
    m.controller?.id === 'L8'
      ? (m.controller as unknown as { level: import('../../../../../src/levels/L8/LevelEightZoo').LevelEightZoo }).level
      : null;
  return {
    level: 'L8',
    invariant() {
      return false;
    },
    sample({ w, m }, row) {
      if (l8Of(m)) {
        const zoo = l8Of(m)!,
          car = w.systems.vehicles!.cars.get(zoo.state.carId)!,
          door = zoo.door();
        row.l8 = {
          breachedAt: zoo.state.breachedAt,
          active: w.systems.vehicles!.active,
          carId: zoo.state.carId,
          door,
          aboard: m.state.states.aboard,
          passengers: zoo.passengers().map(id => {
            const e = w.entities.get(id)!;
            return {
              id,
              companion: !!e.companion,
              hp: e.health.current,
              x: e.transform.x,
              z: e.transform.z,
              phase: car.entity.vehicle!.passengers?.find(p => p.id === id)?.phase ?? null,
            };
          }),
        };
      }
    },
  };
};
