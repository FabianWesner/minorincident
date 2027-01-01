import { opening } from './opening';
import { Group, Mesh } from 'three/webgpu';
import { doorSwingS } from '../../../data/buildingDoors';
import { palette } from '../../../data/palette';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { l5Survivors, wreckDoorway, type WreckDoor } from '../data';

const { uiDark, silver } = palette;
/** Blackened by the fire at its lower edge. */
const soot = '#3a352c',
  /** So far the leaf stands before the side of the wreck. */
  proudM = 0.045,
  swing = 1.85;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** One wing, from its hinge at x = 0 to `w` (either side), its outside towards +z. */
function wing(leaf: WreckDoor['leaf'], w: number): Sculpt {
  const s = new Sculpt(6),
    colour = palette[leaf.colour],
    mid = w / 2,
    wide = Math.abs(w) - 0.02,
    h = leaf.to - leaf.from,
    sill = leaf.from + h * 0.52,
    top = leaf.to - 0.13;
  s.box(colour, [mid, (leaf.from + sill) / 2, 0], [wide, sill - leaf.from, 0.05], 0.012);
  s.box(colour, [mid, leaf.to - 0.065, 0], [wide, 0.13, 0.05], 0.012);
  for (const x of [0.055, Math.abs(w) - 0.055]) s.box(colour, [Math.sign(w) * x, (sill + top) / 2, 0], [0.09, top - sill, 0.05]);
  s.box(uiDark, [mid, (sill + top) / 2, -0.005], [wide - 0.1, top - sill, 0.02]);
  s.box(soot, [mid, leaf.from + 0.09, 0.004], [wide - 0.04, 0.12, 0.05]);
  s.box(silver, [w - Math.sign(w) * 0.13, sill - 0.12, 0.045], [0.13, 0.035, 0.035], 0.01);
  return s;
}

/** The doors of the two wrecks somebody hides in: shut as long as he does, then they swing open before he climbs down. */
export function wreckDoors(host: LevelViewHost): LevelView {
  const object = new Group(),
    paint = host.materials!.fromVertexColors('wreck-doors'),
    doors = l5Survivors.flatMap(({ key, door }) => {
      if (!door) return [];
      const at = wreckDoorway(door),
        group = new Group(),
        { leaf, half } = door,
        add = (sculpt: Sculpt, x: number, z: number) => {
          const mesh = new Mesh(sculpt.geometry(), paint);
          mesh.castShadow = true;
          mesh.position.set(x, 0, z);
          group.add(mesh);
          return mesh;
        },
        frame = new Sculpt(6),
        high = leaf.to - leaf.from,
        depth = door.inside + 0.42;
      frame.box('#0c0b0e', [0, leaf.from + high / 2, -depth], [2 * half, high, 0.03]);
      for (const side of [-1, 1])
        frame.box(uiDark, [side * (half + 0.02), leaf.from + high / 2, -depth / 2], [0.05, high, depth]);
      // The cab floor is higher than the sill. Follow the same descent as the passenger.
      const [start, foot] = door.steps;
      frame.box(soot, [0, door.floor - 0.035, (start - depth) / 2], [2 * half, 0.07, depth + start]);
      const steps = Math.ceil((door.floor - leaf.from) / 0.2);
      for (let i = 0; i < steps; i++) {
        const run = (foot - start) / door.floor;
        const top = door.floor - (door.floor - leaf.from) * (i + 1) / steps;
        const length = (door.floor - leaf.from) / steps * run;
        frame.box(uiDark, [0, top - 0.105, start + length * (i + 0.5)], [2 * half, 0.21, length]);
      }
      for (const side of [-1, 1]) frame.box(uiDark, [side * (half + 0.02), leaf.from + high / 2, 0.02], [0.05, high + 0.08, 0.06]);
      frame.box(uiDark, [0, leaf.to + 0.02, 0.02], [2 * half + 0.09, 0.05, 0.06]);
      frame.box(uiDark, [0, leaf.from - 0.03, 0.05], [2 * half + 0.05, 0.05, 0.14]);
      add(frame, 0, 0);
      const wings = (leaf.wings === 2 ? [-1, 1] : [1]).map(side => ({
        side,
        mesh: add(wing(leaf, (-side * 2 * half) / leaf.wings), side * half, proudM),
      }));
      group.position.set(at.x, 0, at.z);
      group.rotation.y = door.wreck.yaw;
      object.add(group);
      const cut = opening(host, leaf.wings === 2 ? 'veh.school-bus' : 'veh.military-truck',
        { x: at.x - at.nx * depth / 2, z: at.z - at.nz * depth / 2 }, door.wreck.yaw,
        half * 2, leaf.from, leaf.to, depth + 0.14);
      return [{ key, wings, group, wreck: door.wreck, cut }];
    });
  return {
    object,
    scenery() {
      for (const { cut } of doors) cut.scenery!();
    },
    update() {
      const { world } = host;
      const gone = host.districts()?.occlusion.cutPlacements ?? [];
      for (const { key, wings, group, wreck } of doors) {
        // A wreck that makes way for the view takes its door along.
        group.visible = true;
        for (const { position, userData } of gone)
          if (userData.wholeFade > 0.5 && Math.hypot(position.x - wreck.x, position.z - wreck.z) < 1) group.visible = false;
        const row = world.systems.missions?.state.l5?.survivors.find(r => r.key === key),
          opened = row && world.doors.opened.get(`l5-${row.id}`)?.at,
          open = !row || row.status === 'hidden' ? 0 : opened === undefined ? 1 : smooth(Math.min(1, (world.tick - opened) / (doorSwingS * 60)));
        for (const { side, mesh } of wings) mesh.rotation.y = side * swing * open;
      }
    },
    dispose() {
      for (const { cut } of doors) cut.dispose();
      object.traverse(o => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
    },
  };
}
