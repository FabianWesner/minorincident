import { expect, test } from 'vitest';
import { emptyInput } from '../../src/core/InputFrame';
import { l6 } from '../../src/levels/L6/data';
import { loadLevel as loadMissionLevel } from '../qa/invariants/world';

test('shelter starts on batteries and the proximity flashlight keeps its switch state', async () => {
  const w = await loadMissionLevel('L6', 1);
  try {
    const metro = w.systems.missions!.state.l6!;
    expect(metro).toMatchObject({ mainPower: false, emergency: true, flashlight: false });
    const player = w.entities.get(1)!;
    Object.assign(player.transform, l6.flashlight);
    w.physics.playerBody!.setTranslation(player.transform, true);
    w.update();
    w.update();
    expect(metro.flashlight).toBe(true);
    for (const on of [false, true]) {
      w.applyInput({ ...emptyInput(), toggleFlashlight: true }, 'keyboard');
      w.update();
      w.clearInput();
      w.update();
      expect(metro.flashlight).toBe(on);
    }
  } finally {
    w.dispose();
  }
});
