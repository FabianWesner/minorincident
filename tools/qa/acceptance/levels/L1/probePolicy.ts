/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';
import { emptyInput } from '../../../../../src/core/InputFrame';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 360,
  passiveHoldSeconds: undefined,
  stationary(world) {
    const setInput = world.setInput.bind(world);
    world.setInput = patch =>
      setInput(
        world.systems.missions!.state.l1?.phase === 'spread'
          ? emptyInput()
          : {
              ...patch,
              mouseAttack: false,
              activeAttack: false,
              attackInPlace: false,
              attackTarget: undefined,
              left: { down: false, held: false, up: false },
              right: { down: false, held: false, up: false },
            },
      );
    stationaryInputs(world, () => world.systems.missions!.state.l1?.phase === 'spread');
  },
  prepare() {},
  observe() {
    return () => {};
  },
};
