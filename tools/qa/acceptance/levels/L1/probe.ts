/** L1 sim-observer probe: the quiet morning, the story phase and the annex/house walks infected still own. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import type { LevelProbe, Point } from '../probe';

export class L1Probe implements LevelProbe {
  calm(world: SimWorld): boolean {
    return world.systems.missions?.state.l1?.phase === 'morning';
  }
  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l1?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l1?.phase;
  }
  /** Annex/house actors own a real indoor/porch walk before ordinary nav takes over; the census includes that whole remaining leg. */
  authoredRoute(world: SimWorld, e: EntitySnapshot): { authored: Point[] } {
    const l1 = world.systems.missions!.state.l1,
      authored: Point[] = [];
    const house = [l1?.labExit, l1?.house].find(h => h?.walking?.some(q => q.id === e.id));
    const walk = house?.walking?.find(q => q.id === e.id);
    if (house && walk) {
      if (walk.leg < 0) {
        const inside = (e.transform.x - house.x) * house.nx + (e.transform.z - house.z) * house.nz;
        if (inside < 0) authored.push({ x: e.transform.x - house.nx * inside, z: e.transform.z - house.nz * inside });
        authored.push(
          walk.branchAt === undefined
            ? { x: house.sx, z: house.sz }
            : { x: house.x + house.nx * walk.branchAt, z: house.z + house.nz * walk.branchAt },
        );
      }
      authored.push(...(walk.route ?? house.route).slice(Math.max(0, walk.leg)).map(([x, z]) => ({ x, z })));
    } else {
      const via = l1?.runs.find(q => q.id === e.id)?.via;
      if (via) authored.push(via);
    }
    return { authored };
  }
}
