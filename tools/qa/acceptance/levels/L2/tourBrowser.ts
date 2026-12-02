/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
import type { Object3D } from 'three/webgpu';
import type { InstancedGroup } from '../../../../../src/render/InstancedGroup';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L2',
  async setup({ a, g, stop, walkTo }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.setup === 'l2-benches') {
      const start = g.world.systems.missions!.def.anchors['l2-start'];
      // Walk off the station apron: remaining inside its broad bounds reveals the accidentally culled benches.
      await walkTo({ x: start.x + 10, z: start.z }, 1.2);
      await a.step(300);
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l2: state.l2 ? { phase: state.l2.phase, benchIds: state.l2.benchIds } : null,
    };
  },
  mutate({ g, stopId, enabled, mutations }: Parameters<TourBrowserPolicy['mutate']>[0]) {
    if (enabled('bench') && stopId === 'l2-ride-start') {
      type Entry = {
        id: string;
        refs: Object3D[];
        origin: [number, number];
        hero: InstancedGroup;
        near: InstancedGroup;
        far: InstancedGroup;
      };
      const district = (g.view as unknown as { districts: { lodBatches: Entry[] } }).districts;
      const at = g.world.systems.missions!.def.anchors['l2-bench-2'];
      const benches = district.lodBatches
        .filter(e => e.id.includes('bench'))
        .flatMap(entry =>
          entry.refs.map(ref => ({
            entry,
            ref,
            d: Math.hypot(ref.position.x + entry.origin[0] - at.x, ref.position.z + entry.origin[1] - at.z),
          })),
        )
        .sort((a, b) => a.d - b.d);
      const selected = benches[0];
      if (!selected || selected.d > 4) throw new Error('Mutation found no bench at the authored ride-start stop');
      selected.ref.scale.setScalar(0);
      selected.ref.updateMatrix();
      selected.ref.updateMatrixWorld(true);
      for (const batch of [selected.entry.hero, selected.entry.near, selected.entry.far]) batch.update();
      mutations.push({ kind: 'bench', asset: selected.entry.id, at: selected.ref.position.toArray(), removed: true });
    }
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l2: ReturnType<typeof tourPolicy.proof>['l2'];
  }
}
