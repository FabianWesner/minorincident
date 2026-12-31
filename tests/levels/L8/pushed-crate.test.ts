/** L8: people who follow her push a loose crate along, and those behind walked through it, up to 0.59 m deep and for 73 ticks. */
import { expect, test } from 'vitest';
import { propFootprint } from '../../../src/sim/interact/PropSystem';
import { actorRadius } from '../../../src/sim/world/SolidRegistry';
import { boxContact } from '../../../src/sim/world/SolidGeometry';
import { loadMission } from '../../../tools/sim-runner/load';

test('a crate somebody pushes along shoves people out of its way', async () => {
  const { world: w } = await loadMission('L8', 1);
  try {
    for (let i = 0; i < 5; i++) w.update();
    w.systems.combat!.damage.god = true;
    const props = w.systems.props!,
      contact = { depth: 0, nx: 0, nz: 0, inside: false };
    let deepest = 0,
      longest = 0,
      tried = 0;
    for (const crate of props.items.filter(p => p.assetId === 'prop.crates' && p.metadata.class !== 'heavy' && !p.fixed && !p.braced)) {
      const [x0, , z0] = crate.pose.p,
        free = [0, 1, 2, 3].map(q => ({ x: Math.round(Math.cos((q * Math.PI) / 2)), z: Math.round(Math.sin((q * Math.PI) / 2)) })).find(d => [1.4, 2, 2.6].every(r => w.systems.infected!.nav.clear(x0 + d.x * r, z0 + d.z * r, 0.4)));
      if (!free) continue;
      tried++;
      const id = w.systems.npcs!.civilians.spawn('cashier', { x: x0 + free.x * 1.6, z: z0 + free.z * 1.6 });
      let inside = 0;
      for (let t = 0; t < 60; t++) {
        props.shoveAside(crate.entityId, free.x, free.z);
        w.update();
        const e = w.entities.get(id)!,
          { depth } = boxContact({ ...propFootprint(crate), ...propFootprint(crate).navFootprint }, e.transform.x, e.transform.z, actorRadius(e), contact);
        inside = depth > 0.1 ? inside + 1 : 0;
        deepest = Math.max(deepest, depth);
        longest = Math.max(longest, inside);
      }
      w.entities.remove(id);
      if (tried === 6) break;
    }
    expect(tried).toBeGreaterThan(2);
    expect(deepest).toBeLessThan(0.15);
    expect(longest).toBeLessThan(5);
  } finally {
    w.dispose();
  }
}, 120_000);
