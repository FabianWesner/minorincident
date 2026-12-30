import { vulnerable } from '../targeting/vulnerable';
import { activeCivilianStates } from '../../core/civilianStates';
/** Bite reactions and same-entity infection, transformation, admission and death lifecycle. */
import type { Outbreak } from './Outbreak';
import type { EntitySnapshot } from '../world/types';
import type { CivilianState } from '../npc/types';
import type { BiteEvent, InfectionPhase, SpeedTier } from './types';
import { isCorgi, storyProtected } from '../targeting/storyProtection';
import { combatHeightReachable } from '../targeting/height';
import { campaignTuning } from '../../data/campaignTuning';
import { ticks } from '../../core/maths';
import { draw } from '../../core/Rng';
import { agentOf, keyed } from '../world/AgentKeys';
import { onBeat } from '../../core/agent';
import { dHypot } from '../../core/deterministicMath';
import { npcStep } from '../locomotion/walk';
const civ = campaignTuning.civilians;
/** Seconds of each transformation phase except collapse, which takes the rest of the 3.0 +/- 0.5 s (section 5.7). */
const phaseS = { stagger: 0.5, eyes: 0.7, rise: 0.6 } as const;
/** PO 11-29: longest wait (s) of a turned body for a free infected slot before it stays dead. */
export const holdS = 30;
/** Skin blend toward ash-green at the end of the collapse (section 5.7: 0 to 40 %). */
const skinBlend = 0.4;
/** HP multiplier of the infected archetype a turned armed ally becomes, by ally role.
 * PO 2026-10-13: "When a solidier becomes a Zombie, then this Zombie has 50% more health";
 * "When a police officer becomes a Zombie, then this Zombie has 25% more health". Other roles are unchanged. */
const TURNED_ALLY_HP: Readonly<Record<string, number>> = { soldier: 1.5, officer: 1.25 };

export class InfectionLifecycle {
  emitting = false;
  constructor(
    private readonly outbreak: Outbreak,
    private readonly effects: {
      state(e: EntitySnapshot, state: CivilianState, duration?: number): void;
      dropProp(e: EntitySnapshot): void;
      rescued(e: EntitySnapshot): void;
    },
  ) {}
  bite(e: EntitySnapshot, attacker: EntitySnapshot): void {
    if (!combatHeightReachable(attacker, e)) {
      this.effects.rescued(e);
      return;
    }
    this.effects.state(e, 'bitten');
    this.outbreak.world.systems.npcs!.civilians.release(attacker.id);
    // Every bite turns; at the cap the body waits for a slot (transform), it is no longer killed on the spot.
    const event: BiteEvent = {
      tick: this.outbreak.world.tick,
      type: 'outbreak.bite',
      sourceId: attacker.id,
      targetId: e.id,
      position: { x: e.transform.x, z: e.transform.z },
      turns: true,
    };
    this.outbreak.stats.bites++;
    this.emitting = true;
    this.outbreak.world.events.emit(event);
    this.emitting = false;
    this.infect(e, attacker.id);
  }
  /** Lane C may report a completed bite itself; the victim is handled exactly once. */
  externalBite(event: BiteEvent): void {
    const e = this.outbreak.world.entities.get(event.targetId),
      c = e?.civilian;
    if (
      !e ||
      vulnerable(e) ||
      isCorgi(e) ||
      storyProtected(this.outbreak.world, e) ||
      !c?.panic ||
      e.infection ||
      !(activeCivilianStates.has(c.state) || c.state === 'grabbed')
    )
      return;
    this.outbreak.stats.bites++;
    if (c.state === 'grabbed') this.outbreak.world.systems.npcs!.civilians.release(c.attacker);
    if (event.turns) this.infect(e, event.sourceId);
    else this.kill(e);
  }
  /**
   * PO 2026-11-29: a fatal hit by an infected (Alpha melee, special knockdowns, the officer's last hit) turns the
   * human like a bite instead of leaving a dead body. Returns true when the victim is (now) turning; the caller then
   * must not finish it. Health stays at 1 during the 3 s so damage and rescue code do not treat it as dead.
   */
  fatalByInfected(e: EntitySnapshot, sourceId: number): boolean {
    const c = e.civilian;
    if (
      !c?.panic ||
      (c.pet && !c.enclosureAnimal) ||
      e.infected ||
      vulnerable(e) ||
      isCorgi(e) ||
      storyProtected(this.outbreak.world, e) ||
      c.state === 'finished' ||
      c.state === 'infected'
    )
      return false;
    if (!e.infection) {
      if (c.state === 'grabbed') this.outbreak.world.systems.npcs!.civilians.release(c.attacker);
      e.health.current = Math.max(1, e.health.current);
      this.infect(e, sourceId);
      if (e.infection) this.outbreak.stats.bites++;
    }
    if (!e.infection) return false;
    e.health.current = Math.max(1, e.health.current);
    return true;
  }
  private kill(e: EntitySnapshot): void {
    this.outbreak.stats.killed++;
    this.effects.dropProp(e);
    e.civilian!.eyesGlow = false;
    // Allied fighters use health for rescue membership and friendly-fire clearance. A fatal bite at the director cap
    // must leave a dead fighter, not a 100-HP "finished" body that still blocks the line and counts as a survivor.
    e.health.current = 0;
    this.effects.state(e, 'finished');
    this.outbreak.world.events.emit({ type: 'civilian.finished', tick: this.outbreak.world.tick, id: e.id });
  }

  /** Start the 3.0 +/- 0.5 s transformation of the same entity (stagger, collapse, eyes, rise). */
  infect(e: EntitySnapshot, sourceId: number): void {
    if (
      vulnerable(e) ||
      isCorgi(e) ||
      storyProtected(this.outbreak.world, e) ||
      e.infection ||
      e.infected ||
      e.civilian?.state === 'finished'
    )
      return;
    delete e.mind;
    this.outbreak.humans.invalidate();
    const tick = this.outbreak.world.tick,
      total = ticks(civ.transformS + (draw(agentOf(e)) * 2 - 1) * civ.transformJitterS);
    this.effects.dropProp(e);
    e.infection = {
      entityId: e.id,
      progress: 0,
      phase: 'stagger',
      tier: e.appearance?.tier ?? 'average',
      startedTick: tick,
      endsTick: tick + total,
      biteSourceId: sourceId,
    };
    const c = e.civilian!;
    c.veins = 0;
    c.eyesGlow = false;
    c.attacker = sourceId;
    if (c.state !== 'bitten') this.effects.state(e, 'bitten', ticks(phaseS.stagger));
    else c.until = tick + ticks(phaseS.stagger);
    // No room at the bite: the body turns but waits for a slot without owning one (authored arrivals stay ahead).
    if (!this.outbreak.world.systems.infected!.population.riseRoom(e, true)) e.infection.holdUntil = e.infection.endsTick + ticks(holdS);
    this.outbreak.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase: 'stagger', progress: 0 });
    this.outbreak.events.emit({ type: 'infection.started', tick, entityId: e.id });
  }
  transform(e: EntitySnapshot): void {
    const inf = e.infection!,
      c = e.civilian!,
      tick = this.outbreak.world.tick;
    if (c.state === 'finished') {
      delete e.infection;
      this.outbreak.stats.killed++;
      return;
    }
    // PO 11-29: ready to rise at a full infected cap -> stay down with open eyes and retry once a second for a free
    // director slot; only after holdS without one does the body stay dead (corpses persist).
    let held = false;
    if (tick >= inf.endsTick - ticks(phaseS.rise) && inf.phase !== 'rise' && inf.phase !== 'infected') {
      const waiting = inf.holdUntil !== undefined;
      if (waiting && !onBeat(keyed(e), tick, 60)) held = true;
      else if (!this.outbreak.world.systems.infected!.population.riseRoom(e)) {
        held = true;
        inf.holdUntil ??= tick + ticks(holdS);
      } else if (waiting) inf.endsTick = tick + ticks(phaseS.rise);
      if (held && tick >= inf.holdUntil!) {
        delete e.infection;
        this.kill(e);
        return;
      }
    }
    const total = inf.endsTick - inf.startedTick,
      elapsed = tick - inf.startedTick;
    inf.progress = Math.min(1, elapsed / total);
    const phase: InfectionPhase = held
      ? 'eyes'
      : elapsed < ticks(phaseS.stagger)
        ? 'stagger'
        : tick < inf.endsTick - ticks(phaseS.rise + phaseS.eyes)
          ? 'collapse'
          : tick < inf.endsTick - ticks(phaseS.rise)
            ? 'eyes'
            : tick < inf.endsTick
              ? 'rise'
              : 'infected';
    const ground = total - ticks(phaseS.stagger) - ticks(phaseS.rise);
    c.veins = skinBlend * Math.max(0, Math.min(1, (elapsed - ticks(phaseS.stagger)) / ground));
    c.eyesGlow = phase === 'eyes' || phase === 'rise';
    if (phase !== inf.phase) {
      inf.phase = phase;
      if (phase === 'collapse') this.effects.state(e, 'down', inf.endsTick - ticks(phaseS.rise) - tick);
      else if (phase === 'eyes') this.outbreak.world.events.emit({ type: 'civilian.eyes', tick, id: e.id });
      else if (phase === 'rise') this.effects.state(e, 'rising', ticks(phaseS.rise));
      if (phase !== 'infected')
        this.outbreak.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase, progress: inf.progress });
    }
    if (phase === 'stagger' && !c.enclosureAnimal) {
      // Bite reaction: a short stumble away from the biter, clutching the wound.
      const source = this.outbreak.world.entities.get(inf.biteSourceId)?.transform ?? c.threat;
      const dx = e.transform.x - source.x,
        dz = e.transform.z - source.z,
        d = dHypot(dx, dz) || 1;
      npcStep(this.outbreak.world, e, ((dx / d) * 0.6) / 60, ((dz / d) * 0.6) / 60);
      this.outbreak.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
    if (phase === 'infected') this.rise(e);
  }
  /** The same entity becomes an infected: same id, asset, tint, accessories; speed from its tier (section 5.4). */
  rise(e: EntitySnapshot, bitten = true, admit = true): void {
    const ai = this.outbreak.world.systems.infected!,
      tick = this.outbreak.world.tick,
      c = e.civilian!,
      inf = e.infection!;
    // A conversion keeps the admitted actor's pose. The coarse route margin is
    // not another spawn owner; the shared admission query checks the new body below.
    const at = { x: e.transform.x, z: e.transform.z };
    let id: number;
    // This pooled record supplies the brain/combat data only. Admit the real
    // actor below, after its original ID and pose have been retained.
    try {
      id = ai.spawn(
        c.enclosureAnimal ? `infected.${c.enclosureAnimal}` : 'infected.runner',
        at,
        { variant: c.variant, yaw: e.transform.yaw, state: 'idle', perched: false, tier: inf.tier },
        true,
      );
    } catch {
      // A real conversion that cannot be admitted right now waits for a slot like a held body (transform).
      const until = inf.holdUntil ?? tick + ticks(holdS);
      if (bitten && tick < until) {
        inf.holdUntil = until;
        inf.phase = 'eyes';
        inf.endsTick = tick + ticks(phaseS.rise);
        this.effects.state(e, 'down');
        return;
      }
      delete e.infection;
      this.kill(e);
      return;
    }
    const pooled = this.outbreak.world.entities.get(id)!;
    // The person re-keys as an infected (the pooled record's fresh identity) and keeps the look it had alive.
    e.agent = { ...pooled.agent!, look: e.agent?.look ?? pooled.agent!.look };
    this.outbreak.world.entities.delete(id);
    this.outbreak.world.spatial.delete(id);
    ai.active[ai.active.indexOf(pooled)] = e;
    e.kind = 'infected';
    e.faction = 'infected';
    e.archetype = pooled.archetype;
    e.infected = pooled.infected;
    e.combat = pooled.combat;
    e.health = pooled.health;
    const hp = TURNED_ALLY_HP[c.ally?.role ?? ''];
    if (hp) {
      e.health.max *= hp;
      e.health.current = e.health.max;
    }
    Object.assign(e.transform, at);
    // Lane C's brain already gave it the tier run speed; without it (tests, old levels) use the tier base +/- jitter.
    if (!c.enclosureAnimal && !e.infected!.human)
      e.infected!.speed = campaignTuning.speedTiers[inf.tier].baseMs * (1 + (draw(e.agent) * 2 - 1) * campaignTuning.speedTiers.jitter);
    delete e.civilian;
    delete e.infection;
    delete e.motion;
    if (c.enclosureAnimal) delete e.locomotion;
    if (admit) this.outbreak.world.solids.admit(e, 'outbreak.rise');
    this.outbreak.humans.invalidate();
    for (const pet of this.outbreak.world.entities.iterate()) if (pet.civilian?.owner === e.id) pet.civilian.owner = null;
    this.outbreak.world.spatial.set(e.id, e.transform.x, e.transform.z);
    if (!bitten) return;
    this.outbreak.stats.turned++;
    this.outbreak.world.events.emit({ type: 'outbreak.infection', tick, entityId: e.id, phase: 'infected', progress: 1 });
    this.outbreak.world.events.emit({
      type: 'civilian.turned',
      tick,
      id: e.id,
      infectedId: e.id,
      variant: c.variant,
      position: { x: e.transform.x, z: e.transform.z },
    });
  }

  /**
   * Turn a pedestrian immediately (no on-screen transformation), keeping id and look. For scripted beats that happen out
   * of sight, e.g. the lab technician inside the facility or the off-screen horde. Not counted as a bite.
   * The alarm caller can own final placement by passing `admit = false`; ordinary conversions admit here.
   */
  turnNow(e: EntitySnapshot, tier?: SpeedTier, admit = true): void {
    if (vulnerable(e) || isCorgi(e) || storyProtected(this.outbreak.world, e)) return;
    if (tier && e.appearance) e.appearance.tier = tier;
    e.infection = {
      entityId: e.id,
      progress: 1,
      phase: 'infected',
      tier: e.appearance?.tier ?? 'average',
      startedTick: this.outbreak.world.tick,
      endsTick: this.outbreak.world.tick,
      biteSourceId: 0,
    };
    e.hidden = false;
    this.rise(e, false, admit);
  }
}
