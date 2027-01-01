// From rest the shot leaves a tenth of a second after the trigger. Her gun is up long before, outside as before her own eyes.
import { expect, test } from 'vitest';
import rig from '../../fixtures/heroine-rig.json' with { type: 'json' };
import { catalog } from '../../../src/data/actions/catalog';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { character } from '../../../tools/filmmotion/core/characters';
import { Figure } from '../../../tools/filmmotion/core/figure';
import { buildSkeleton } from '../../../tools/filmmotion/core/skeleton';
import { weapons, type Arms, type WeaponName } from '../../../tools/filmmotion/core/weapons';
import { World } from '../../../tools/filmmotion/core/world';
import { Hands } from '../../../tools/filmmotion/crowd/street/guns';
import { her } from '../../../tools/filmpack/her';

type Row = [string, number, number, number, number];
const rows = rig as Row[];
const skeleton = buildSkeleton(rows.map(r => r[0]), rows.map(r => r[1]), rows.map(r => r.slice(2) as number[]), { position: [], index: [], weight: [] }, 42);
const guns = Object.values(catalog).filter(a => a.category === 'ranged' && Object.values(weapons).some(w => w.model === a.viewAssetId && ['long', 'pistol'].includes(w.kind)));

/** How far the barrel looks past where she aims, in degrees, for each tick from the trigger on. */
function pull(id: string, ahead = 0) {
  const held = Object.values(weapons).find(w => w.model === catalog[id].viewAssetId)!;
  const f = new Figure(skeleton, character({ persona: 'warm', weapons: her?.weapons as Arms }), new World());
  const aim = { x: Math.sin(0.5), z: Math.cos(0.5) }, side = 'RIGHT' as const, slot = { id, reloadUntil: 0 };
  const runner = { loadout: { state: { selectedSide: side, RIGHT: { aim } }, current: () => slot }, gunReady: { id, side, ticks: 0, until: -1 }, running: {} as Record<string, unknown> };
  const world = { tick: 0, systems: { combat: { runner } } } as unknown as SimWorld, she = { id: 1, weapons: {}, transform: { x: 0, y: 0, z: 0, yaw: 0 } } as unknown as EntitySnapshot;
  const hands = new Hands({ figure: f, hold: (name: WeaponName | 'none') => f.wield(name === 'none' ? undefined : name) } as never, world);
  f.intent.yaw = 0.5; f.intent.vx = ahead * aim.x; f.intent.vz = ahead * aim.z;
  const off: number[] = [], from = 90;
  for (let tick = 1; tick <= from + 6; tick++) {
    (world as { tick: number }).tick = tick;
    if (tick === from) runner.running[side] = { def: catalog[id], resolved: false, activeAt: from + 6, aim };
    hands.step(she, tick);
    f.intent.x += f.intent.vx / 60; f.intent.z += f.intent.vz / 60;
    f.tick(1 / 60);
    if (tick < from - 1) continue;
    const a = f.onWeapon([0, held.hit[1], 0]), b = f.muzzle;
    const d = a.map((v, k) => b[k] - v), l = Math.hypot(...d);
    off.push((Math.acos(Math.min(1, (d[0] * aim.x + d[2] * aim.z) / l)) * 180) / Math.PI);
  }
  return off;
}
for (const { id } of guns) for (const pace of [0, 4]) test(`${id} ${pace ? 'on the run' : 'from a stand'} is up in the picture after the trigger`, () => {
  const off = pull(id, pace);
  // From the first picture it looks there, from the third it stays, and so it is when the shot leaves.
  for (const n of [1, 2]) expect(off[n], `tick ${n}`).toBeLessThan(30);
  for (const n of [3, 4, 5, 6, 7]) expect(off[n], `tick ${n}`).toBeLessThan(13);
});
