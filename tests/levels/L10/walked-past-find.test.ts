import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { cure } from '../../../src/levels/L10/district';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

// PO 2026-12-17 (P1, build 0dacdd823, replay 163ddf0a): "I got the Molotov cocktail, but I did not get the gun". Her replay walks
// the road at z 5, 19.6 m south of the farmhouse rifle (698, 25; 1.5 m reach); once she is 15 m east of it the ring moves on to the
// shed. Now the rifle is handed to her there with a HUD line, and it survives a death retry.

const carried = (w: SimWorld) => {
  const p = w.entities.get(1)!;
  return [...(p.weapons?.LEFT.rack ?? []), ...(p.weapons?.RIGHT.rack ?? [])].map(s => s.id);
};
function walk(w: SimWorld, to: { x: number; z: number }, limit = 1800): void {
  for (let i = 0; i < limit; i++) {
    const frame = emptyInput(),
      p = w.entities.get(1)!;
    if (p.survivor!.diedAt === null) p.health.current = p.health.max;
    const dx = to.x - p.transform.x,
      dz = to.z - p.transform.z,
      d = Math.hypot(dx, dz);
    if (d < 0.5) return;
    frame.move = { x: dx / d, z: dz / d };
    w.applyInput(frame, 'keyboard');
    w.update();
  }
}
function teleport(w: SimWorld, x: number, z: number): void {
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x, y: (w.systems.districts?.groundHeight(x, z) ?? 0) + 0.7, z });
  w.physics.playerBody!.setTranslation(p.transform, true);
}

test('L10: walking past the farmhouse rifle hands it to her, and it stays after a death', async () => {
  const w = await loadLevel('L10', 1);
  try {
    const lines: string[] = [];
    w.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line') lines.push(e.text);
    });
    const [rx, rz] = cure.anchors['farmhouse-rifle'];
    // Her replay: along the road 20 m south of the farmhouse, never within reach of the rifle.
    teleport(w, rx - 30, rz - 20);
    walk(w, { x: rx + 10, z: rz - 20 });
    expect(carried(w), 'not yet past the find').not.toContain('weapon.hunting-rifle');
    const loadout = w.systems.combat!.runner.loadout.state,
      held = `${loadout.selectedSide}:${loadout[loadout.selectedSide].index}`;
    walk(w, { x: rx + 20, z: rz - 20 });
    expect(carried(w), 'handed over once she is 15 m past it').toContain('weapon.hunting-rifle');
    expect(lines).toContain('Grabbed the hunting rifle from the farmhouse.');
    const rifles = () => [...w.entities.iterate()].filter(e => e.pickup && e.archetype === 'weapon.hunting-rifle').length;
    expect(rifles(), 'no second copy at the farmhouse').toBe(0);
    expect(`${loadout.selectedSide}:${loadout[loadout.selectedSide].index}`, 'her weapon stays selected').toBe(held);

    // Die -> retry: the checkpoint keeps the handed-over rifle and the farmhouse stays empty.
    w.systems.player!.damage(1e6, w.tick, true);
    for (let i = 0; i < 900 && w.entities.get(1)!.survivor!.diedAt !== null; i++) {
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
    }
    expect(w.entities.get(1)!.survivor!.diedAt).toBeNull();
    expect(carried(w), 'kept after the retry').toContain('weapon.hunting-rifle');
    teleport(w, rx - 10, rz);
    for (let i = 0; i < 120; i++) {
      w.applyInput(emptyInput(), 'keyboard');
      w.update();
    }
    expect(rifles(), 'the farmhouse is not restocked').toBe(0);
  } finally {
    w.dispose();
  }
}, 240_000);
