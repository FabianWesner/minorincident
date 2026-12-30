import { onBeat } from '../../core/agent';
import { dHypot } from '../../core/deterministicMath';
import { isLiveInfected } from '../../core/liveInfected';
import { dist } from '../../core/maths';
import { campaignTuning } from '../../data/campaignTuning';
import { ordinaryZombie } from '../../data/infected';
import { characterOf } from '../character/character';
import { choose, feel, responseScores } from '../character/decisions';
import type { SimWorld } from '../root/SimWorld';
import { keyed } from '../world/AgentKeys';
import type { EntitySnapshot } from '../world/types';
import { available, comeOut, deed, follows, neighbourly, neighbourStep, willing } from './neighbours';

const ids: number[] = [],
  foes: EntitySnapshot[] = [],
  friends: EntitySnapshot[] = [];

/** Whom `e` would take on: somebody at a neighbour's throat first, then who is busy with the courier or anybody else, then the nearest. */
function pickTarget(w: SimWorld, e: EntitySnapshot) {
  const her = w.entities.get(1)!;
  let target: EntitySnapshot | undefined,
    best = Infinity,
    rescue = false;
  for (const o of foes) {
    if (!ordinaryZombie(o) || w.tick < (o.infected!.spearheadUntil ?? 0)) continue;
    const prey = o.infected!.human?.targetId ?? 0,
      held = w.entities.get(o.infected!.human?.biteTargetId ?? 0);
    const saves = !!held?.civilian && held !== e && held.civilian.state === 'grabbed' && held.civilian.attacker === o.id;
    const cost = dist(o.transform, e.transform) - (saves ? 20 : 0) - (prey && prey !== e.id ? 3 : 0) - (dist(o.transform, her.transform) < 6 ? 2 : 0);
    if (cost < best) {
      best = cost;
      target = o;
      rescue = saves;
    }
  }
  return { target, rescue };
}

/** Who has just been through it with `e`: they run together, whatever their character. */
function mate(w: SimWorld, e: EntitySnapshot) {
  const m = e.mind,
    o = w.entities.get(m?.partner ?? 0);
  if (!o || w.tick - (m!.doneAt ?? -neighbourly.restTicks) >= neighbourly.restTicks) return;
  return available(w, o) && dist(o.transform, e.transform) < neighbourly.partnerM ? o : undefined;
}

/** Both neighbours must independently choose each other and the same foe before either moves in. */
function decide(w: SimWorld, e: EntitySnapshot) {
  const tick = w.tick,
    old = e.mind,
    p = e.transform,
    c = e.civilian!,
    her = w.entities.get(1)!;
  let runner: EntitySnapshot | undefined, frozen: EntitySnapshot | undefined;
  let crowd = 0,
    armed = 0,
    nearest = 8;
  foes.length = friends.length = 0;
  w.spatial.query({ ...p, r: neighbourly.seeM }, ids, false);
  ids.sort((a, b) => a - b);
  for (const id of ids) {
    const o = w.entities.get(id);
    if (!o || o === e || Math.abs(o.transform.y - p.y) > 1.4) continue;
    const d = dist(o.transform, p);
    if (o.infected && d < neighbourly.seeM && isLiveInfected(o) && w.systems.combat!.query.visible(p, o.transform, id)) {
      foes.push(o);
      if (d < 8) crowd++;
      nearest = Math.min(nearest, d);
    } else if (o.civilian?.ally && o.health.current > 0 && d < neighbourly.sideM) armed++;
    else if (o.civilian && d < neighbourly.partnerM && available(w, o) && w.systems.combat!.query.visible(p, o.transform, id)) {
      if (d < 5 && characterOf(o).company > 0.5) runner ??= o;
      if (d < neighbourly.fetchM && o.mind?.intent === 'freeze' && (!o.mind.partner || o.mind.partner === e.id)) frozen ??= o;
      if (follows(w, o)) friends.push(o);
    }
  }
  const { target: chosen, rescue } = pickTarget(w, e);
  // Whoever calls has already chosen. Anybody near may answer.
  const calls = (o: EntitySnapshot) => o.mind?.intent === 'attack together' && !o.mind.stage;
  const caller = friends.find(o => calls(o) && o.mind!.partner === e.id) ?? friends.find(calls);
  const called = caller && foes.find(o => o.id === caller.mind!.target);
  const target = called && !rescue ? called : chosen;
  // The bold first.
  const near = (o: EntitySnapshot) => !!target && dist(o.transform, target.transform) < neighbourly.seeM;
  const partner = caller ?? friends.find(o => near(o) && willing(w, o)) ?? friends.find(near);
  const beside = armed + Number(!!target && her.health.current > 0 && dist(her.transform, target.transform) < neighbourly.sideM);
  const { c: traits, f } = feel(
    e,
    tick,
    Math.min(2, friends.length + beside),
    Math.min(1.6, 0.5 + crowd * 0.22 + Number(nearest < 4) * 0.45),
    false,
  );
  // A deed that has begun runs its course (neighbours.ts).
  if (old && deed(old.intent) && (old.stage || old.intent === 'cheer')) return;
  const rested = tick - (old?.doneAt ?? -neighbourly.restTicks) >= neighbourly.restTicks;
  let odds = 0;
  for (const o of foes) if (target && (dist(o.transform, target.transform) < neighbourly.crowdM || dist(o.transform, p) < neighbourly.crowdM)) odds++;
  const pair = rested && !!partner && !!target && (called ? follows(w, e) : willing(w, e)) && friends.length + 1 + beside > odds * 1.6 && odds <= 3;
  const backed = dist(her.transform, p) < neighbourly.backedM && her.health.current > 0;
  const reach = target ? dist(target.transform, p) : Infinity;
  // Alone: for a neighbour who is held, or, the boldest only, at the back of one who is after the courier.
  const help =
    rested &&
    e.health.current > e.health.max * 0.4 &&
    odds <= 2 + Number(beside > 0) &&
    (rescue
      ? traits.courage > (backed ? 0.42 : 0.55) && reach < neighbourly.helpM
      : !pair && traits.courage > 0.52 && odds === 1 && backed && reach < neighbourly.helpM && target?.infected!.human?.targetId === 1);
  const fetch = rested && !!frozen && nearest > 4 && traits.company > 0.5 && traits.courage > 0.38;
  const opening = tick - c.panic!.noticed < 24 && c.state === 'alarmed';
  // Answer a direct invitation on the next personal beat. Otherwise keep a plan for two beats; fright lasts longer, until somebody comes or the danger is close.
  const invited = pair && !!called;
  const hold = invited && old?.intent !== 'attack together' ? 12 : old?.intent === 'freeze' && nearest > 1.5 ? (old.partner ? neighbourly.fetchTicks : neighbourly.frozenTicks) : 24;
  if (old && tick - old.since < hold && !(help && rescue) && !fetch && (old.intent !== 'attack together' || pair)) {
    if (old.intent === 'freeze') c.until = Math.max(c.until, tick + 14);
    return;
  }
  const scores = responseScores(traits, f, opening, help, pair, fetch);
  // Who has found cover stays there, unless for a deed.
  const hidden = !!c.panic!.haven;
  if (hidden && !help && !pair && !fetch) return;
  if (hidden && !rescue && !invited && nearest > neighbourly.foundM && dist(her.transform, p) > neighbourly.comeOutM) return;
  if (nearest < 4 || !opening) scores.hide = -1;
  if (tick - (old?.frozeAt ?? -neighbourly.restTicks) < neighbourly.restTicks) scores.freeze = -1;
  // It is easier to go along than to begin.
  if (invited) scores['attack together'] += neighbourly.calledOn;
  const intent = choose(keyed(e), scores);
  if (hidden && !deed(intent)) return;
  if (hidden) comeOut(w, e);
  const buddy =
    intent === 'attack together'
      ? partner
      : intent === 'fetch'
        ? frozen
        : intent === 'help' && rescue
          ? w.entities.get(target!.infected!.human!.biteTargetId)
          : intent === 'flee'
            ? (mate(w, e) ?? (traits.company > 0.5 ? runner : undefined))
            : undefined;
  const m = (e.mind = { ...old, intent, since: old?.intent === intent ? old.since : tick, target: target?.id ?? 0, partner: buddy?.id });
  if (intent === 'fetch') frozen!.mind!.partner = e.id;
  if (intent === 'attack together' && called) caller!.mind!.partner = e.id;
  if (opening && intent === 'flee' && traits.courage < 0.45) c.until = Math.min(c.until, tick + 3);
  // The bold look round for company before they run.
  else if (intent === 'flee' && rested && c.state === 'alarmed' && nearest > 5 && willing(w, e) && tick - c.panic!.noticed < neighbourly.lingerTicks)
    c.until = Math.max(c.until, tick + 14);
  if (intent === 'freeze') {
    m.frozeAt = tick;
    c.until = Math.max(c.until, m.since + 24);
  }
}

export function residentStep(w: SimWorld, e: EntitySnapshot): boolean {
  if (!available(w, e)) return false;
  if (onBeat(keyed(e), w.tick, 12)) decide(w, e);
  const m = e.mind,
    c = e.civilian!;
  if (!m || w.tick - (e.feelings?.at ?? -24) > 12) return false;
  if (c.story?.clip === 'swing' && w.tick - c.story.start >= 12) c.story = null;
  return deed(m.intent) && neighbourStep(w, e, m);
}

/** A few metres away from the threat, then crouch there facing it. Without a clear spot the plan stays as it was. */
export function hideAway(world: SimWorld, e: EntitySnapshot): void {
  const c = e.civilian!,
    { hideM } = campaignTuning.civilians;
  const dx = e.transform.x - c.threat.x,
    dz = e.transform.z - c.threat.z,
    d = dHypot(dx, dz) || 1,
    nav = world.systems.infected!.nav;
  for (const r of [hideM, hideM * 0.6, hideM * 0.3]) {
    const x = e.transform.x + (dx / d) * r,
      z = e.transform.z + (dz / d) * r;
    if (nav.clear(x, z, 0.35) && nav.visible(e.transform, { x, z }, 0.3)) {
      c.panic!.haven = { route: [], leg: 0, x, z, cower: { x: c.threat.x, z: c.threat.z } };
      break;
    }
  }
}
