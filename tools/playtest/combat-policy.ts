import type { SessionCombatContext } from './fight';
/** Combat target decisions shared by level playtest policies; observation and physical input stay in the combat runner. */
import type { Body, Eyes } from './eyes';
import { rangedWeaponPattern, prioritizeAllyThreat } from './combat';
export interface CombatObservation {
  eyes: Eyes;
  lostTime: boolean;
  eligible(body: Body): boolean;
  ring?: { x: number; z: number } | null;
}
export interface CombatDecision {
  reach: number;
  target: Body | undefined;
  cover?: { goal: { x: number; z: number } | null; distance: number | undefined };
}
/** Mutable input state retained across generic combat phases. */
export interface CombatActionState {
  dodgePosition: { x: number; z: number; at: number };
  dodgeDetourUntil: number;
  dodgeDetourKeys: string[];
  dodgeAttempt: number;
  aimHeld: number | null;
  lastCrowdKick: number;
  navPos: { x: number; z: number; wall: number };
}
interface CombatActionServices
  extends Pick<
    SessionCombatContext,
    | 'page'
    | 'press'
    | 'keysDown'
    | 'wasdToward'
    | 'ring'
    | 'navUntil'
    | 'goalScreen'
    | 'escort'
    | 'log'
    | 'interactTarget'
    | 'travelEscapeKeys'
    | 'awayKeys'
  > {
  releaseAim(): Promise<void>;
  aimMounted(eyes: Eyes, target: Body, keys: string[]): Promise<void>;
  hold(ms: number): Promise<unknown>;
}
export type CombatAction =
  | ({ eyes: Eyes; services: CombatActionServices; state: CombatActionState } & (
      | { phase: 'prepare' }
      | { phase: 'cover'; now: number; keys: string[] }
      | { phase: 'travel' | 'ranged' | 'melee' | 'crowd'; threat: Body; now: number }
    ))
  | {
      phase: 'retreat';
      eyes: Eyes;
      state: { aimHeld: number | null };
      services: Pick<CombatActionServices, 'page' | 'releaseAim' | 'press' | 'hold'> & { nextPhase(): number };
    };
export interface CombatEquipment {
  weapons: readonly string[];
  emptyWeapons: readonly string[] | undefined;
  nearestEnemy: number;
  requested: string | undefined;
  crowd: string | undefined;
  closeThreat: boolean;
}
export function chooseCombatEquipment(
  state: CombatEquipment,
  select: (weapons: readonly string[], empty?: readonly string[], nearest?: number) => string | null | undefined,
  closeBackup = false,
) {
  if (closeBackup && process.env.PLAYTEST_CLOSE_ROCKET_BACKUP === '1' && state.weapons.includes('weapon.shotgun') && state.closeThreat)
    return 'weapon.shotgun';
  return state.crowd
    ? state.crowd
    : state.requested && state.weapons.includes(state.requested)
      ? state.requested
      : select(state.weapons, state.emptyWeapons, state.nearestEnemy);
}
export function ordinaryCombatStatus(eyes: Eyes) {
  return { admitted: !eyes.driving && !eyes.player?.riding, mandatory: false };
}
export interface CombatPolicy {
  fork(): CombatPolicy;
  observeEquipment(eyes: Eyes, now: number): string | undefined;
  decide(state: CombatObservation): CombatDecision;
  equipment(state: CombatEquipment): string | null | undefined;
  status(eyes: Eyes): { admitted: boolean; mandatory: boolean };
  act(event: CombatAction): Promise<boolean | undefined>;
}
export function defaultCombatReach({ eyes, lostTime }: CombatObservation): number {
  const unarmed = !eyes.player?.current || /fists|kick|unarmed/.test(eyes.player.current);
  return lostTime ? 3 : rangedWeaponPattern.test(eyes.player?.current ?? '') ? 14 : unarmed ? 1.6 : 4.5;
}
export function combatCandidates(state: CombatObservation, reach: number, allyReach: number, allies: Eyes['allies']) {
  const { eyes, eligible } = state;
  const visible = eyes.enemies.filter(body => eligible(body) && body.hp > 0 && body.drawn && body.d < reach);
  const allyThreat = eyes.enemies.find(
    body => body.d < allyReach && eligible(body) && allies.some(ally => Math.hypot(ally.x - body.x, ally.z - body.z) < 2.5),
  );
  return { visible, allyThreat };
}
export function ordinaryCombatDecision(state: CombatObservation, reach = defaultCombatReach(state)): CombatDecision {
  const unarmed = !state.eyes.player?.current || /fists|kick|unarmed/.test(state.eyes.player.current);
  const { visible, allyThreat } = combatCandidates(state, reach, 16, unarmed ? [] : state.eyes.allies);
  return { reach, target: prioritizeAllyThreat(unarmed, visible[0], allyThreat) };
}
export const ordinaryCombatPolicy: CombatPolicy = {
  fork() {
    return this;
  },
  observeEquipment() {
    return undefined;
  },
  decide: ordinaryCombatDecision,
  status: ordinaryCombatStatus,
  equipment: state => chooseCombatEquipment(state, () => undefined),
  async act() {
    return undefined;
  },
};
