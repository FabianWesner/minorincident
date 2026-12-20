import { personal, sideOf } from '../../../core/agent';
import { dCos, dHypot, dSin } from '../../../core/deterministicMath';
import { ticksCeil } from '../../../core/maths';
import { humanInfected, infectedDef } from '../../../data/infected';
import { infectedStrikes, type InfectedStrike } from '../../../data/motionTimings';
import { armsLeft, crawling, isMissing } from '../../body/bodyState';
import { keyed } from '../../world/AgentKeys';
import type { EntitySnapshot } from '../../world/types';

const humanoids = new Set(humanInfected.map(def => def.id));
export function ordinaryZombie(e: EntitySnapshot): boolean {
  return humanoids.has(e.archetype) && !infectedDef(e.archetype).alpha;
}

/** Keep the signature ability (charge, shield, poison, combo...) independent of the body technique.
 * A private draw per attempt survives checkpoints and never advances the navigation RNG. */
export function chooseStrike(e: EntitySnapshot, target: EntitySnapshot, tick: number, seed: number, covered: boolean) {
  const b = e.infected!,
    agent = keyed(e),
    previous = b.strike;
  const count = (previous?.count ?? 0) + 1;
  const roll = personal(agent, seed ^ Math.imul(count, 1879));
  const dx = e.transform.x - target.transform.x,
    dz = e.transform.z - target.transform.z;
  const distance = dHypot(dx, dz),
    yaw = target.transform.yaw;
  const behind = dx * dCos(yaw) - dz * dSin(yaw) < -0.3 * distance;
  const velocity = target.survivor?.velocity ?? target.motion?.velocity;
  const moving = !!velocity && dHypot(velocity.x, velocity.z) >= 0.2;
  const counter = !!target.survivor?.attack && tick < target.survivor.attack.endsAt;
  const hands = armsLeft(e);
  const low = b.special === 'grab' || b.legLost || crawling(e);
  const fire = e.combat!.statuses.some(s => s.kind === 'burning' && tick < s.expires);
  const hurt = e.health.current < 0.5 * e.health.max || !!e.body?.missing.length;
  const pursuit = b.special === 'lunge' && (moving || distance > 1.65);
  const choices: [InfectedStrike, number][] = [];
  if (b.special === 'scream') {
    // Preserve the initial 0.8 s alarm and its hearing radius. Subsequent cries alternate.
    choices.push(['howl', 1]);
    if (previous) choices.push(['shriek', 1]);
  } else if (low) {
    choices.push(['snap', behind || hurt ? 5 : 2]);
    if (hands) choices.push(['ankle', moving ? 6 : 3]);
  } else if (!hands) choices.push(['bite', 1]);
  else {
    choices.push(['reach', moving || distance > 1.65 ? 7 : 2], ['rake', behind || hands === 1 ? 6 : 3]);
    if (fire) choices.push(['flail', 40]);
    if (!pursuit || hurt) choices.push(['stumble', hurt ? 8 : 1]);
    if (!pursuit) {
      choices.push(['cleave', covered || counter || b.special === 'combo-grab' ? 7 : 3]);
      if (hands === 2) choices.push(['shove', b.special === 'shield' || b.special === 'charge' || counter ? 8 : 3]);
      if (distance < 1.45 && !covered) choices.push(['bite', behind || b.grabUntil > tick ? 7 : 2]);
    }
  }
  const eligible = choices.length === 1 ? choices : choices.filter(([move]) => move !== previous?.move);
  let draw = roll * eligible.reduce((total, [, weight]) => total + weight, 0);
  const move = eligible.find(([, weight]) => (draw -= weight) < 0)![0];
  const timing = infectedStrikes[move];
  const floor = ticksCeil(infectedDef(e.archetype).windup);
  // A running approach has already budgeted the warning and burst against live closing speed.
  const windup = Math.max(floor, timing.windup) + (pursuit || b.special === 'scream' ? 0 : Math.floor(personal(agent, count + 911) * 4));
  const active =
    b.special === 'charge' ? 120 : b.special === 'lunge' ? Math.min(30, timing.active) : b.special === 'grab' ? timing.active : 1;
  const side = isMissing(e.body, 'handL') ? 1 : isMissing(e.body, 'handR') ? -1 : sideOf(agent) * (count % 2 ? 1 : -1);
  b.strike = { move, count, side, windup };
  return active;
}
