import type { AlphaMoveBand, InfectedSpecialMove } from '../../../data/infected';
/** Pursuit-only extensions to the common Alpha move definitions, read only by L10 policy. */
interface PursuitMovePolicy {
  megaGrabM?: number;
  megaRage?: true;
  megaThrow?: true;
  megaExtended?: true;
  megaRubble?: true;
  megaRadius?: number;
  band?: AlphaMoveBand;
}
const policies: Partial<Record<InfectedSpecialMove, PursuitMovePolicy>> = {
  'alpha.charge': { megaExtended: true, band: { above: 2.5, max: 20 } },
  'alpha.grab-throw': { megaGrabM: 2.5, megaRage: true, megaThrow: true, megaRubble: true, band: { max: 2.5 } },
  'alpha.roar': { megaRadius: 30, megaRage: true },
  'alpha.living-missile': { megaRage: true, megaThrow: true },
  'alpha.barrage': { megaRage: true },
  'alpha.pounce': { megaExtended: true, band: { min: 12, max: 25 } },
};
const ordinary: PursuitMovePolicy = {};
export const pursuitMovePolicy = (move: InfectedSpecialMove): PursuitMovePolicy => policies[move] ?? ordinary;
export const pursuitThrowMoves = (Object.keys(policies) as InfectedSpecialMove[]).filter(move => policies[move]?.megaThrow);

/** L10's saved close-grab identity; shared attack code never reads this component member. */
declare module '../../../sim/ai/types' {
  interface InfectedSpecialAttack {
    megaCloseGrab?: true;
  }
}
