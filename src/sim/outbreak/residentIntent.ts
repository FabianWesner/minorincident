import { beginSwing } from './swing';
import { onBeat } from '../../core/agent';
import { dAtan2, dHypot } from '../../core/deterministicMath';
import { isLiveInfected } from '../../core/liveInfected';
import { dist } from '../../core/maths';
import { action } from '../../data/actions/catalog';
import { campaignTuning } from '../../data/campaignTuning';
import { ordinaryZombie } from '../../data/infected';
import { characterOf } from '../character/character';
import { choose, feel, responseScores } from '../character/decisions';
import type { CivilianProp } from '../npc/types';
import type { SimWorld } from '../root/SimWorld';
import { storyProtected } from '../targeting/storyProtection';
import { keyed } from '../world/AgentKeys';
import type { EntitySnapshot } from '../world/types';
import { vulnerable } from '../targeting/vulnerable';

const ids: number[] = [];

/** Civilian props with matching melee actions in the catalogue. */
const meleeWeapons: ReadonlySet<string> = new Set<CivilianProp>(['bat', 'crowbar']);

export function meleeProp(prop: string | null | undefined): prop is CivilianProp {
  return prop != null && meleeWeapons.has(prop);
}

function available(w: SimWorld, e: EntitySnapshot) {
  const c = e.civilian;
  return (
    !!c?.panic &&
    c.panic.noticed >= 0 &&
    !vulnerable(e) &&
    !c.pet &&
    !c.enclosureAnimal &&
    !c.survivor &&
    !c.ally &&
    !c.panic.haven &&
    !c.walkOut &&
    !c.ordered &&
    e.contactExempt === undefined &&
    !e.escort &&
    !e.hidden &&
    !e.infection &&
    e.passengerOf === undefined &&
    !c.vehicleYield &&
    !c.startled &&
    !c.schedule?.[c.scheduleStep ?? 0]?.seat &&
    (!c.story || (c.story.clip === 'swing' && c.story.start === e.mind?.swingAt)) &&
    e.health.current > 0 &&
    w.tick >= c.knockedUntil &&
    (c.state === 'alarmed' || c.state === 'flee') &&
    !storyProtected(w, e)
  );
}

function willing(e: EntitySnapshot) {
  const c = characterOf(e);
  return e.health.current > 0.55 * e.health.max && c.courage >= 0.48 && c.courage + c.company * 0.55 + c.temper * 0.2 > 0.97;
}

/** Both neighbours must independently choose each other and the same foe before either moves in. */
function decide(w: SimWorld, e: EntitySnapshot) {
  const tick = w.tick,
    old = e.mind,
    p = e.transform,
    c = e.civilian!;
  let target: EntitySnapshot | undefined, partner: EntitySnapshot | undefined, runner: EntitySnapshot | undefined;
  let foes = 0,
    friends = 0,
    nearest = 8,
    rescue = false;
  w.spatial.query({ ...p, r: 8 }, ids, false);
  for (const id of ids) {
    const o = w.entities.get(id);
    if (!o || o === e || Math.abs(o.transform.y - p.y) > 1.4) continue;
    const d = dist(o.transform, p);
    if (o.infected && d < 8 && isLiveInfected(o) && w.systems.combat!.query.visible(p, o.transform, id)) {
      foes++;
      const held = w.entities.get(o.infected.human?.biteTargetId ?? 0);
      const helping = !!held?.civilian && held.civilian.state === 'grabbed' && held.civilian.attacker === id && !vulnerable(held);
      if (
        ((helping && !rescue) || (helping === rescue && (d < nearest || (d === nearest && id < target!.id)))) &&
        ordinaryZombie(o) &&
        tick >= (o.infected.spearheadUntil ?? 0)
      ) {
        nearest = d;
        target = o;
        rescue = helping;
      }
    } else if (o.civilian && d < 5 && available(w, o) && w.systems.combat!.query.visible(p, o.transform, id)) {
      if (characterOf(o).company > 0.5 && (!runner || id < runner.id)) runner = o;
      if (!willing(o)) continue;
      friends++;
      if (!partner || id < partner.id) partner = o;
    }
  }
  const player = w.entities.get(1)!;
  const beside =
    !!target && !!player.survivor?.attack && tick < player.survivor.attack.endsAt && dist(player.transform, target.transform) < 4;
  const { c: traits, f } = feel(
    e,
    tick,
    Math.min(2, friends + Number(beside)),
    Math.min(1.6, 0.5 + foes * 0.22 + Number(nearest < 4) * 0.45),
    false,
  );
  const pair =
    !!partner &&
    !!target &&
    nearest < 5.5 &&
    dist(partner.transform, target.transform) < 5.5 &&
    willing(e) &&
    friends + 1 + Number(beside) > foes * 1.6 &&
    foes <= 2;
  const help = rescue && traits.courage > 0.62 && nearest < 4 && e.health.current > e.health.max * 0.4 && foes <= 2;
  const opening = tick - c.panic!.noticed < 24 && c.state === 'alarmed';
  // Answer a direct invitation on the next personal beat. Otherwise keep a plan for two beats.
  const invited = pair && partner?.mind?.intent === 'attack together' && partner.mind.partner === e.id && partner.mind.target === target?.id;
  const hold = invited && old?.intent === 'flee' ? 12 : 24;
  if (old && tick - old.since < hold && !help && (old.intent !== 'attack together' || pair) && old.intent !== 'help') return;
  const scores = responseScores(traits, f, opening, help, pair);
  if (nearest < 4 || !opening) scores.hide = -1;
  const intent = choose(keyed(e), scores);
  const buddy = intent === 'attack together' ? partner : intent === 'flee' && traits.company > 0.5 ? runner : undefined;
  const m = (e.mind = { ...old, intent, since: old?.intent === intent ? old.since : tick, target: target?.id ?? 0, partner: buddy?.id });
  if (opening && intent === 'flee' && traits.courage < 0.45) c.until = Math.min(c.until, tick + 3);
  if (intent === 'freeze') c.until = Math.max(c.until, m.since + 24);
}

export function residentStep(w: SimWorld, e: EntitySnapshot): boolean {
  const c = e.civilian!,
    tick = w.tick;
  if (!available(w, e)) return false;
  if (onBeat(keyed(e), tick, 12)) decide(w, e);
  const m = e.mind;
  if (!m || tick - (e.feelings?.at ?? -24) > 12) return false;
  if (c.story?.clip === 'swing' && tick - c.story.start >= 12) c.story = null;
  if (m.intent !== 'help' && m.intent !== 'attack together') return false;
  const target = w.entities.get(m.target);
  if (
    !target?.infected ||
    !isLiveInfected(target) ||
    !ordinaryZombie(target) ||
    !w.systems.combat!.query.visible(e.transform, target.transform, target.id)
  )
    return false;
  const other = w.entities.get(m.partner ?? 0);
  if (m.intent === 'attack together') {
    if (
      !other ||
      !available(w, other) ||
      !willing(other) ||
      !willing(e) ||
      dist(other.transform, e.transform) > 6 ||
      other.mind?.intent !== m.intent ||
      other.mind.partner !== e.id ||
      other.mind.target !== target.id ||
      tick - (other.feelings?.at ?? -30) > 12
    )
      return false;
  } else if (m.intent !== 'help' || target.infected.state !== 'bite') return false;
  const p = e.transform,
    q = target.transform,
    d = dist(p, q) || 0.001;
  const prop = e.appearance?.handProp;
  const weapon = meleeProp(prop) ? prop : undefined;
  const hit = action(weapon ? 'weapon.' + weapon : 'weapon.fists');
  const dx = (q.x - p.x) / d,
    dz = (q.z - p.z) / d;
  p.yaw = -dAtan2(dz, dx);
  if (m.strikeAt && tick >= m.strikeAt) {
    if (tick === m.strikeAt && m.strikeTarget === target.id && d <= hit.range)
      w.systems.combat!.damage.apply({
        attackId: 0,
        actionId: hit.id,
        sourceId: e.id,
        targetId: target.id,
        origin: p,
        direction: { x: dx, z: dz },
        base: hit.damage,
        multiplier: 1,
        type: 'melee',
        knockback: hit.knockback,
        stagger: hit.stagger,
      });
    delete m.strikeAt;
    return true;
  }
  if (m.strikeAt) return true;
  if (d > hit.range * 0.92) {
    const side = other && d > hit.range + 0.25 ? (e.id < other.id ? 1 : -1) * 1.1 : 0;
    w.followers.move(e, { x: q.x - dz * side, z: q.z + dx * side }, c.panic!.fleeSpeed, c, 0.2);
    w.spatial.set(e.id, p.x, p.z);
  } else if (tick >= (m.nextAttack ?? 0)) {
    m.swingAt = tick;
    beginSwing(w, e, target, m, hit.windup, hit.cooldown, weapon);
  }
  return true;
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
