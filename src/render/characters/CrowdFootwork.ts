import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';
import type { CourierGroundContacts } from './CourierGroundContacts';
import type { GroundContacts } from './GroundContacts';
import type { HeavyJoints } from './heavyJoints';
import type { PalmContacts } from './PalmContacts';
import type { PawContacts } from './PawContacts';

/** Contacts of one figure. `owner` is the locomotion (one per batch) whose skeleton they were solved on last. */
export interface Footwork {
  contacts: CourierGroundContacts;
  owner: object;
  time: number;
  weight: number;
  active: number;
  run: number;
  stance: number;
}
/** Per-figure footwork shared by every LOD batch of one crowd, with a per-frame budget of fully solved figures. */
export class CrowdFootwork {
  readonly states = new EntityCache<Footwork>(() => this.epochs());
  readonly animalContacts = new EntityCache<{ contacts: PawContacts; owner: object; time: number }>(() => this.epochs());
  readonly far = new EntityCache<{ contacts: GroundContacts; owner: object; time: number }>(() => this.epochs());
  readonly joints = new EntityCache<HeavyJoints>(() => this.epochs());
  readonly palms = new EntityCache<PalmContacts>(() => this.epochs());
  private frame = 0;
  private admitted = 0;
  get frameId(): number {
    return this.frame;
  }
  /** Figures solved this frame (tests and perf probes). */
  count = 0;
  constructor(
    public cap = 64,
    readonly epochs: EpochClock = fixedEpoch,
  ) {}
  begin(time: number): void {
    this.frame++;
    this.admitted = 0;
    this.count = 0;
    this.prune(time);
  }
  /** Figures already stepping keep their slot; newcomers enter while the budget allows. */
  admit(id: number): boolean {
    const state = this.states.get(id),
      held = !!state && state.active >= this.frame - 1 && state.weight > 0;
    if (this.admitted >= (held ? this.cap * 1.5 : this.cap)) return false;
    this.admitted++;
    return true;
  }
  /** Joint springs of a heavy body; they restart after a gap or a rewind. */
  heavy(id: number, time: number): HeavyJoints {
    let state = this.joints.get(id);
    if (!state || time < state.time || time - state.time > 0.3) this.joints.set(id, (state = { time, joints: new Map() }));
    return state;
  }
  mark(state: Footwork): void {
    state.active = this.frame;
    this.count++;
  }
  /** Drop figures that have not been drawn for a while (removed, culled, LOD-switched away). */
  private prune(time: number): void {
    if (this.frame % 120 !== 0) return;
    for (const [id, s] of this.states) if (time - s.time > 2 || time < s.time) this.states.delete(id);
    for (const [id, s] of this.joints) if (time - s.time > 2 || time < s.time) this.joints.delete(id);
    for (const [id, s] of this.palms) if (time - s.time > 2 || time < s.time) this.palms.delete(id);
    for (const [id, s] of this.far) if (time - s.time > 2 || time < s.time) this.far.delete(id);
    for (const [id, s] of this.animalContacts) if (time - s.time > 2 || time < s.time) this.animalContacts.delete(id);
  }
}
