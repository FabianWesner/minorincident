import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';
import { seatAnchor, seatSpecs, sitHipHeight } from '../../src/sim/district/seats';
import { worldAssets } from '../../src/content/assets/worldDefinitions';
import { ShelterMark } from '../../src/levels/L6/views/shelter';
import { sitRowLifts } from '../../src/render/characters/motion/civilianPoses';
import type { Placement } from '../../src/content/districts/types';

// Re-review 12-17 (P2): after the canonical bench (0.7) an L6 staged sitter sat in mid-air and another on the bench's very end; the
// L2 apron sitters sat 0.5 m from a 1.33 m bench's centre. Every scheduled sitter in every level sits on the seat anchor of the seat
// placement it uses (at its canonical size): hip over the seat line, inside the seat's length, at the anchor's lift; and the L6
// shelter's drawn (staged) pose is that anchor.
const levels = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;

test('every sitter sits on its seat anchor, staged poses included', async () => {
  const errors: string[] = [];
  const counts: Record<string, number> = {};
  for (const level of levels) {
    const { world } = await loadMission(level as never, 1);
    const districts = world.systems.districts!.districts;
    const seats = districts.flatMap(d =>
      d.layout.placements.filter(p => p.assetId in seatSpecs).map(p => ({ p, origin: { x: d.origin[0], z: d.origin[1] }, district: d.id })),
    );
    for (const e of world.entities.values()) {
      const a = e.civilian?.schedule?.find(s => s.seat);
      if (!a?.seat) continue;
      const near = seats
        .map(s => ({ ...s, d: Math.hypot(s.p.position[0] + s.origin.x - a.seat!.x, s.p.position[2] + s.origin.z - a.seat!.z) }))
        .sort((x, y) => x.d - y.d)[0];
      if (!near || near.d > 1.5) continue; // a seat without a seat prop (kerb, crate) is not a seat placement
      counts[level] = (counts[level] ?? 0) + 1;
      const p: Placement = near.p,
        anchor = seatAnchor(p.assetId, p.position, p.yaw, p.scale, near.origin)!;
      const dx = a.seat.x - (p.position[0] + near.origin.x),
        dz = a.seat.z - (p.position[2] + near.origin.z);
      const forward = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw),
        along = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      const half = (worldAssets[p.assetId].dimensions.z * p.scale[2]) / 2;
      const label = `${level} civilian ${e.id} on ${p.id}`;
      if (Math.abs(forward - seatSpecs[p.assetId].hipX * p.scale[0]) > 0.03)
        errors.push(`${label}: hip ${forward.toFixed(2)} m forward of the seat line`);
      // Seat-slot overlap: the hip lies on the seat's own footprint (depth and length), not just near its anchor.
      const depth = (worldAssets[p.assetId].dimensions.x * p.scale[0]) / 2;
      if (Math.abs(forward) > depth) errors.push(`${label}: hip ${forward.toFixed(2)} m off a ${(2 * depth).toFixed(2)} m deep seat`);
      // The feet reach the floor in front of the seat (rug, tile or kerb): the seated rows cover hip lifts of -0.12..+0.12 m.
      const fx = Math.cos(p.yaw),
        fz = -Math.sin(p.yaw);
      const feetFloor = world.systems.districts!.groundHeight(a.seat.x + fx * 0.45, a.seat.z + fz * 0.45);
      const rowLift = p.position[1] + anchor.lift - feetFloor;
      if (Math.min(...sitRowLifts) - 0.02 > rowLift || rowLift > Math.max(...sitRowLifts) + 0.02)
        errors.push(`${label}: feet floor ${feetFloor.toFixed(2)} m needs a ${rowLift.toFixed(2)} m seated row`);
      if (Math.abs(along) > half - 0.2)
        errors.push(`${label}: ${along.toFixed(2)} m along a ${(2 * half).toFixed(2)} m seat (off its end)`);
      if (a.seatLift !== undefined && Math.abs(a.seatLift - anchor.lift) > 0.01)
        errors.push(`${label}: lift ${a.seatLift.toFixed(3)} vs seat ${anchor.lift.toFixed(3)}`);
      if (level === 'L6' && e.civilian?.story?.clip === 'npc-sit') {
        const staged = new ShelterMark().resolve(e, world as never);
        if (!staged) errors.push(`${label}: no staged pose`);
        else if (
          Math.hypot(staged.x - anchor.x, staged.z - anchor.z) > 0.01 ||
          Math.abs(staged.y - (p.position[1] + anchor.lift + sitHipHeight)) > 0.01
        )
          errors.push(
            `${label}: staged hip (${staged.x.toFixed(2)}, ${staged.y.toFixed(2)}, ${staged.z.toFixed(2)}) is not the seat anchor (${anchor.x.toFixed(2)}, ${anchor.y.toFixed(2)}, ${anchor.z.toFixed(2)})`,
          );
      }
    }
  }
  expect(counts.L2, 'L2 apron sitters checked').toBeGreaterThan(0);
  expect(counts.L6, 'L6 shelter sitters checked').toBeGreaterThan(0);
  expect(errors).toEqual([]);
}, 240_000);
