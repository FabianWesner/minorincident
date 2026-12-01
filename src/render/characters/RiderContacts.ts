import { Quaternion, Vector3 } from 'three';

/** Reused world-space socket sample; never feeds the deterministic simulation. */
export class RiderContacts {
  readonly seat = new Vector3();
  readonly handL = new Vector3();
  readonly handR = new Vector3();
  readonly footL = new Vector3();
  readonly footR = new Vector3();
  readonly orientation = new Quaternion();
}
