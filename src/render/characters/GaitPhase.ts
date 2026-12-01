import { cadenceStride } from './clips';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';

/** Integrate distance increments. Dividing lifetime distance by a changing stride
 * makes the pose jump whenever collision response changes speed. */
export class GaitPhase {
  constructor(private readonly epochs: EpochClock = fixedEpoch) {}
  private readonly states = new EntityCache<{ distance: number; phase: number }>(() => this.epochs());
  sample(id: number, distance: number, clip: string, scale: number, speed: number, cycleRate?: number): number {
    let state = this.states.get(id);
    if (!state) {
      state = { distance, phase: (id * 0.137) % 1 };
      this.states.set(id, state);
    }
    const delta = Math.max(0, distance - state.distance);
    state.phase = (state.phase + Math.min(delta, 3) / Math.max(0.001, cadenceStride(clip, scale, speed, cycleRate))) % 1;
    state.distance = distance;
    return state.phase;
  }
}
