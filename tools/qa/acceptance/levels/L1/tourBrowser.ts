/** Owns the level's A/B tour staging, proof fields and optional fault fixtures. */
import { ordinaryTourPolicy, type TourBrowserPolicy } from '../../../tour-browser-policy';
import type { BufferGeometry } from 'three/webgpu';
export const tourPolicy = {
  ...ordinaryTourPolicy,
  level: 'L1',
  async setup({ a, g, stop, seed, seek }: Parameters<TourBrowserPolicy['setup']>[0]) {
    const l1 = () => a.missions.state()!.l1!;
    if (stop.setup?.startsWith('depot') || stop.setup?.startsWith('lab')) {
      a.bot.start('complete');
      if (stop.setup === 'depot-contact') await seek(() => !!l1().carrying && l1().beat?.id === 'pickup');
      if (stop.setup === 'depot-return')
        await seek(() => {
          const s = l1();
          return !!s.carrying && a.getEntity(s.clerkId ?? 0)?.civilian?.story?.clip === 'npc-walk';
        });
      if (stop.setup === 'lab-sign') await seek(() => a.getEntity(l1().techId)?.civilian?.story?.clip === 'npc-sign');
      if (stop.setup === 'lab-return')
        await seek(() => l1().handoverAt > 0 && a.getEntity(l1().techId)?.civilian?.story?.clip === 'npc-carry');
      a.bot.stop();
      a.input.clear();
    }
    if (stop.setup === 'firestation') {
      await a.loadLevel('L1', { seed, checkpoint: 'bat' });
      a.pause();
      a.cheats.god(true);
      a.bot.start('complete');
      const door = g.world.systems.missions!.def.anchors['fire-bay-door'];
      await seek(() => {
        const p = a.getState().player!.transform;
        return Math.hypot(p.x - door.x, p.z - door.z) < 9;
      });
      a.bot.stop();
      a.input.clear();
    }
  },
  proof({ state }: Parameters<TourBrowserPolicy['proof']>[0]) {
    return {
      l1: state.l1
        ? {
            phase: state.l1.phase,
            carrying: state.l1.carrying,
            clerkId: state.l1.clerkId,
            techId: state.l1.techId,
            handoverAt: state.l1.handoverAt,
            beat: state.l1.beat?.id,
          }
        : null,
    };
  },
  mutate({ g, ticks, stopId, scriptedNpc, enabled, mutations }: Parameters<TourBrowserPolicy['mutate']>[0]) {
    if (enabled('hide-npc') && stopId === 'l1-depot-contact') {
      const id = scriptedNpc,
        e = g.world.entities.get(id!);
      if (!e?.civilian || (!ticks && !e.civilian.story)) throw new Error('Mutation requires the actual scripted depot clerk');
      e.hidden = true;
      mutations.push({ kind: 'hide-npc', id, clip: e.civilian.story?.clip });
    }
    if (enabled('hats') && stopId === 'l1-park') {
      g.view.scene.traverse(node => {
        if (!/^acc\.hat-.*:lod[01]$/.test(node.name)) return;
        const geometry = (node as unknown as { geometry: BufferGeometry }).geometry;
        if (!geometry.userData.qaAbDouble) {
          geometry.scale(2, 2, 2);
          geometry.userData.qaAbDouble = true;
          geometry.computeBoundingSphere();
        }
        mutations.push({ kind: 'hats', mesh: node.name, scale: 2 });
      });
      if (!mutations.length) throw new Error('Mutation found no loaded hat geometry');
    }
  },
  focus({ a, stop, cameraTarget, actorFocus }: Parameters<TourBrowserPolicy['focus']>[0]) {
    if (stop.setup === 'glasses') {
      // Glasses are authored into these civilian GLBs; hats/hair use separate shared accessory assets.
      const people = a.query({}).filter(e => e.civilian && !e.hidden);
      const wearer = people.find(e => ['npc.civilian-elderly', 'npc.civilian-woman-b'].includes(e.civilian!.model ?? ''));
      if (!wearer) throw new Error('No existing glasses wearer in the seeded L1 population');
      cameraTarget = [wearer.transform.x, Math.max(0, wearer.transform.y - 0.72), wearer.transform.z];
      actorFocus = { id: wearer.id, accessory: 'glasses', model: wearer.civilian!.model };
    }
    return { cameraTarget, actorFocus };
  },
};
declare module '../../../tour-browser-policy' {
  interface TourProofFields {
    l1: ReturnType<typeof tourPolicy.proof>['l1'];
  }
}
