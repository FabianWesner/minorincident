/** Owns the level's vehicle preparation, contact classifications, recovery evidence and coverage rules. */
import type { VehicleCaptureFactory } from '../vehicleCapture';
import type { LevelNineCrash } from '../../../../../src/levels/L9/LevelNineCrash';
export const create: VehicleCaptureFactory = ordinary => {
  const l9Of = (mission: unknown) => {
    const c = (mission as { controller?: { id?: string; level?: LevelNineCrash } } | null | undefined)?.controller;
    return c?.id === 'L9' ? (c.level ?? null) : null;
  };
  return {
    ...ordinary,
    level: 'L9',
    progress(w) {
      return {
        l9Phase: l9Of(w.systems.missions)?.state.phase,
        stallAt: l9Of(w.systems.missions)?.driving.state.stallAt,
        restarted: l9Of(w.systems.missions)?.driving.state.restarted,
        hatch: l9Of(w.systems.missions)?.driving.hatch,
      };
    },
    contexts(w, level) {
      const driving = l9Of(w.systems.missions)?.driving;
      const context = driving
        ? driving.hatch
          ? 'hatch'
          : driving.state.stallAt !== null && !driving.state.restarted
            ? 'rail-stall'
            : driving.state.repairActive
              ? 'repair'
              : 'driving'
        : level;
      const contexts = driving
        ? [
            'driving',
            'detour',
            ...(driving.hatch ? ['hatch'] : []),
            ...(driving.state.stallAt !== null && !driving.state.restarted ? ['rail-stall'] : []),
            ...(driving.state.repairActive ? ['repair'] : []),
          ]
        : [level];

      return { context, contexts };
    },
    collide({ w, api, frameCount, startTick, collisionFixture }) {
      if (frameCount < 9000) return;
      if (w.tick === startTick + 8970) {
        const car = w.systems.vehicles!.cars.get(w.systems.vehicles!.active!)!,
          p = car.entity.transform;
        for (const turn of [0, Math.PI]) {
          const angle = p.yaw + turn,
            dx = Math.cos(angle),
            dz = -Math.sin(angle);
          const point = (distance: number) => ({ x: p.x + dx * distance, y: 0.7, z: p.z + dz * distance });
          if (!w.solids.clear(point(7), 0.35)) continue;
          let lo = 0,
            hi = 7;
          for (let j = 0; j < 24; j++) {
            const mid = (lo + hi) / 2;
            if (w.solids.clear(point(mid), 0.35, undefined, false)) hi = mid;
            else lo = mid;
          }
          const at = point(hi + 0.05);
          if (!w.solids.clear(at, 0.35)) continue;
          const id = api.spawn('infected.sprinter', at, { state: 'chase' });
          const e = w.entities.get(id)!;
          if (e.combat!.radius !== 0.35) throw new Error('Collision fixture radius differs from the prepared boundary');
          collisionFixture.push({ id, at, dx, dz, tick: w.tick + 1 });
          break;
        }
      }
      for (const fixture of collisionFixture)
        if (w.tick === fixture.tick) {
          const e = w.entities.get(fixture.id)!;
          Object.assign(e.transform, { ...fixture.at, x: fixture.at.x - fixture.dx * 0.08, z: fixture.at.z - fixture.dz * 0.08 });
          w.spatial.set(e.id, e.transform.x, e.transform.z);
          w.solids.wrote(e, 'qa.collision-recovery-proposal');
        }
    },
  };
};
export const vehicleCapture = {
  create,
  requiredContexts: ['driving', 'detour', 'rail-stall', 'hatch'],
  requiredCorrections: ['separationM/', 'collisionM/'],
};
