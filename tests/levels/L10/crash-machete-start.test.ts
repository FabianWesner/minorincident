import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { cure } from '../../../src/levels/L10/district';
import { loadLevel } from '../../../tools/sim-runner/load';

// PO 2026-12-18 QA (L10 start x~528): the machete lay 24 m away (the acceptance rows say within ~6 m) and a hand-over left the fists selected.

test('L10: the crash-site machete lies within 6 m of the start', async () => {
  const w = await loadLevel('L10', 1);
  try {
    const p = w.entities.get(1)!,
      [mx, mz] = cure.anchors['crash-machete'];
    expect(Math.hypot(mx - p.transform.x, mz - p.transform.z)).toBeLessThanOrEqual(6);
  } finally {
    w.dispose();
  }
}, 120_000);

test('L10: a guaranteed hand-over puts the machete in her hand when she is unarmed', async () => {
  const w = await loadLevel('L10', 1);
  try {
    const p = w.entities.get(1)!;
    const [mx] = cure.anchors['crash-machete'];
    // Walk east past the find without touching it (15 m past), as the PO QA bot did.
    Object.assign(p.transform, { x: mx + 4, z: -9 });
    w.physics.playerBody!.setTranslation(p.transform, true);
    for (let i = 0; i < 200 && p.transform.x < mx + 16; i++) {
      p.health.current = p.health.max;
      const f = emptyInput();
      f.move = { x: 1, z: 0 };
      w.applyInput(f, 'keyboard');
      w.update();
    }
    const l = w.systems.combat!.runner.loadout;
    expect(l.state[l.state.selectedSide].rack.some(s => s.id === 'weapon.machete')).toBe(true);
    expect(l.current(l.state.selectedSide).id).toBe('weapon.machete');
  } finally {
    w.dispose();
  }
}, 120_000);
