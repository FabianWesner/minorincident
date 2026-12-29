// What can come off, and the body that goes with it.
import { B } from './skeleton';
export const limbs = { head: B.head, armL: B.arm[0], armR: B.arm[1], foreArmL: B.fore[0], foreArmR: B.fore[1], legL: B.leg[0], legR: B.leg[1], shinL: B.shin[0], shinR: B.shin[1] };
export type Limb = keyof typeof limbs;
