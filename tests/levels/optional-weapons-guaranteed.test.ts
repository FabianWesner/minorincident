import { expect, test } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { loadMission } from '../../tools/sim-runner/load';

// PO 2026-12-17: "There must be a guarantee that I get everything". The optional L2 rack axe and L5 cellar shotgun stay optional
// objectives (the result card lists them only when she took them herself), but she never leaves without them.

const carried = (w: SimWorld) => {
  const p = w.entities.get(1)!;
  return [...(p.weapons?.LEFT.rack ?? []), ...(p.weapons?.RIGHT.rack ?? [])].map(s => s.id);
};
function stand(w: SimWorld, ticks: number, at?: { x: number; z: number }): void {
  for (let i = 0; i < ticks; i++) {
    const p = w.entities.get(1)!;
    if (at && p.survivor?.diedAt == null && !p.hidden) {
      Object.assign(p.transform, { x: at.x, z: at.z });
      w.physics.playerBody?.setTranslation(p.transform, true);
    }
    p.health.current = p.health.max;
    w.applyInput(emptyInput(), 'keyboard');
    w.update();
  }
}

test('L2: boarding without the rack axe hands it over; the optional objective stays not done', async () => {
  const { world: w, mission } = await loadMission('L2', 1);
  try {
    const lines: string[] = [];
    w.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line') lines.push(e.text);
    });
    mission.setState('alarm', true);
    stand(w, 5);
    expect(mission.state.steps.board.status).toBe('active');
    expect(carried(w)).not.toContain('weapon.fire-axe');
    const board = mission.def.anchors['l2-board'];
    for (let i = 0; i < 600 && mission.state.steps.board.status === 'active'; i++) stand(w, 1, board);
    expect(mission.state.steps.board.status).toBe('completed');
    expect(carried(w), 'the axe goes with her').toContain('weapon.fire-axe');
    expect(carried(w), 'one weapon per key: the axe replaces the bat').not.toContain('weapon.bat');
    expect(lines).toContain('Grabbed the fire axe from the rack.');
    expect(mission.state.steps.axe.status, 'optional objective not counted as done').toBe('cancelled');
  } finally {
    w.dispose();
  }
}, 120_000);

test('L5: leaving the cellar without the shotgun hands it over, and nothing stays on the shelf', async () => {
  const { world: w, mission } = await loadMission('L5', 1);
  try {
    const lines: string[] = [];
    w.events.on('dialogue.line', e => {
      if (e.type === 'dialogue.line') lines.push(e.text);
    });
    expect(carried(w)).not.toContain('weapon.shotgun');
    mission.setState('searching', true);
    stand(w, 5);
    expect(mission.state.steps.look.status).toBe('active');
    expect(carried(w), 'the shotgun goes with her').toContain('weapon.shotgun');
    expect(lines).toContain('Grabbed the shotgun from the cellar shelf.');
    expect(
      [...w.entities.iterate()].filter(
        e => e.pickup && 'actionId' in e.pickup && e.pickup.actionId === 'weapon.shotgun' && !e.pickup.survivorOnly,
      ),
    ).toHaveLength(0);
  } finally {
    w.dispose();
  }
}, 120_000);
