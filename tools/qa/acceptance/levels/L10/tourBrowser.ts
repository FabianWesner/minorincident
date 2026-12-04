/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
import type { Object3D } from 'three/webgpu';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L10',
  async setup({ a, g, stop, walkTo, walkRoute }: Parameters<TourBrowserPolicy['setup']>[0]) {
    if (stop.level === 'L10' && stop.checkpoint) {
      // Graph-prefix loading reconstructs inventory/objectives, but does not move the courier to a later region.
      // Walk the authored road instead of relabelling a crash-area frame as a military/research/finale frame.
      if (!walkRoute?.length) throw new Error('L10 requires its authored campaign walk route');
      for (const [x, z] of walkRoute) {
        console.log(`[qa-ab] ${stop.id}: walking to ${x},${z} at tick ${a.tick()}`);
        await walkTo({ x, z }, 3);
      }
      const anchors = g.world.systems.missions!.def.anchors;
      if (stop.setup === 'l10-research') {
        for (const [x, z] of [
          [2527, -5],
          [2527, 45],
          [2707, 45],
        ])
          await walkTo({ x, z }, 2);
        await walkTo(anchors['cure-terminal'], 0.8);
        a.input.set({ interact: true });
        await a.step(45);
        a.input.clear();
        if (!a.missions.state()!.states['terminal-read']) throw new Error('Research recording was not reached');
        await walkTo(anchors['cure-canister'], 0.8);
        a.input.set({ interact: true });
        await a.step(45);
        a.input.clear();
        if (!a.missions.state()!.states['cure-carried']) throw new Error('Cure canister was not collected');
      }
      if (stop.setup === 'l10-defense') {
        await walkTo(anchors['cure-console'], 0.8);
        a.input.set({ interact: true });
        await a.step(1);
        a.input.clear();
        if (!a.missions.state()!.states['charge-active']) throw new Error('Dispersal defense was not activated');
        await a.step(120);
      }
    }
  },
  proof({ stop, state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l10:
        stop.level === 'L10'
          ? {
              carried: state.states['cure-carried'],
              installed: state.states['cure-installed'],
              active: state.states['charge-active'],
              chargeTicks: state.counters['charge-ticks'],
            }
          : null,
    };
  },
  present({ g, ticks, stopId, presentationReset }: Parameters<TourBrowserPolicy['present']>[0]) {
    if (stopId.startsWith('l10-') && !ticks) {
      if (new URL(location.href).searchParams.get('test') !== '1') throw new Error('Presentation normalization requires test mode');
      // A long batched walk samples the corgi animator at render cadence. Recreate only its view from the
      // unchanged simulation actor so cross-fades and gait history do not depend on load/RAF timing.
      const npcs = g.view.labControls().staging.npcs as unknown as {
        heroes: Map<number, { root: Object3D }>;
        motion: { delete(id: number): void };
        presentation: { states: Map<number, unknown> };
      } | null;
      if (npcs)
        for (const e of g.world.entities.iterate())
          if (e.companion) {
            npcs.heroes.get(e.id)?.root.removeFromParent();
            npcs.heroes.delete(e.id);
            npcs.motion.delete(e.id);
            npcs.presentation.states.delete(e.id);
            presentationReset.push(e.id);
          }
    }
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l10: ReturnType<typeof tourPolicy.proof>['l10'];
  }
}
