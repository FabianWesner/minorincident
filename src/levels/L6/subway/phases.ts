/**
 * L6 phase steps of one tick: the shelter phase, the retreat pause, entry arrivals, the retreat wave, gates and
 * checkpoints (steps of LevelSixSubway.update).
 */
import { l6, l6Doors, l6InjuryLines } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { L6State } from '../state';
import { dist, ticks } from '../../../core/maths';
import { LevelSixSubway, type L6Tick } from '../LevelSixSubway';
import { recycleFallenBehind, breach, abandon, firstWave, retreatAt, startWalking } from './waves';

/** Shelter and first-breach phases: reservations, bangs and breaches, arrivals, opening waves and the hatch entries. */
export function shelterPhase(controller: LevelSixSubway, k: L6Tick): void {
  const { s, w, t } = k;
  const equipped = controller.mission.state.items.includes('headlamp');
  if (equipped && w.inputFrame.toggleFlashlight) s.flashlightOff = !s.flashlightOff;
  s.flashlight = equipped && !s.flashlightOff;
  // Bites use this same reservation as the authored spawns. Turning a
  // bystander must not steal a slot promised to the next breach or hatch.
  const announced =
    (s.entries ?? []).reduce(
      (n, e) =>
        n +
        (e.warnedAt &&
        (!e.closedAt || e.brokenAt) &&
        ((s.phase !== 'retreat' && s.phase !== 'exit') || (l6Doors[e.door].x >= s.leaderX - 20 && l6Doors[e.door].x <= s.leaderX + 40))
          ? e.remaining
          : 0),
      0,
    ) + (s.arrivals?.remaining ?? (s.phase === 'shelter' || s.phase === 'first' ? l6.breach.secondCount : 0));
  w.systems.infected!.population.reserve('L6.arrivals', announced + (s.phase === 'retreat' || s.phase === 'exit' ? l6.pressure.group : 0));
  // A retry can restore a checkpoint captured on the transition tick. Keep the
  // phase and roster invariant aligned: once retreat has begun, no survivor is
  // allowed to remain in the shelter-only follower state.
  if (s.phase === 'retreat' || s.phase === 'exit') for (const r of s.survivors) if (r.status === 'shelter') startWalking(controller, r);
  if (s.phase === 'shelter' && t === s.startAt + 300) controller.say(s.survivors.find(r => r.injured)?.id ?? 0, l6InjuryLines.patient);
  for (const r of controller.living()) {
    const e = w.entities.get(r.id);
    if (!e || e.health.current <= 0 || e.civilian?.state === 'finished') {
      r.status = 'dead';
      if (e) controller.alarm(e, 'lost');
    } else if (e.infection || e.infected) {
      r.status = 'turned';
      controller.alarm(e, 'lost');
    }
  }
  // A death in the defence brings her back to the knocking at the doors, not to the long wait before it.
  if (s.phase === 'shelter' && t === s.breach1At - l6.breach.knockTicks) controller.mission.requestCheckpoint('defence');
  if (!s.firstBang && t >= s.breach1At - 120) {
    s.firstBang = true;
    controller.bang(false);
  }
  if (!s.secondBang && t >= s.breach2At - 120) {
    s.secondBang = true;
    controller.bang(true);
  }
  if (s.phase === 'shelter' && t >= s.breach1At) breach(controller, false);
  if (s.phase === 'first' && t >= s.breach2At) breach(controller, true);
  if (s.arrivals && t >= s.arrivals.nextAt) {
    const a = s.arrivals;
    if (controller.spawn(1, [a.door++ % 2], 2)) {
      a.remaining--;
      a.nextAt = t + ticks(l6.breach.secondGapS);
    } else a.nextAt = t + 15;
    if (!a.remaining) delete s.arrivals;
  }
  if (
    (s.phase === 'first' || s.phase === 'fails') &&
    !s.overrunAt &&
    s.survivors.filter(r => r.status === 'turned' || r.status === 'dead').length >= l6.breach.overrun
  ) {
    s.overrunAt = t;
    controller.say(s.survivors[0]?.id ?? 0, l6InjuryLines.overrun);
  }
  if (s.phase === 'fails' && t >= retreatAt(s)) abandon(controller);
  if (s.phase === 'first' || s.phase === 'fails') firstWave(controller);
  // A hatch closed before the retreat also shuts off fallback breach spawns.
  for (const entry of s.entries ?? []) {
    const door = l6Doors[entry.door],
      sw = entry.switchId === undefined ? undefined : w.entities.get(entry.switchId);
    if (sw?.interactable && !entry.closedAt && !entry.brokenAt && sw.interactable.completed) {
      entry.closedAt = t;
      entry.hits = l6.hatch.hits;
      entry.nextAt = t + ticks(l6.hatch.safeS);
      controller.setHatchBlocked(entry.door, true);
      w.events.emit({
        type: 'barricade.sound',
        tick: t,
        sourceId: sw.id,
        position: { x: door.x, y: 1.2, z: door.z },
        phase: 'brace',
        hp: l6.hatch.hits,
        maxHp: l6.hatch.hits,
      });
    }
    if (sw?.interactable) {
      sw.interactable.enabled = !entry.closedAt && !entry.brokenAt;
      sw.interactable.label = entry.brokenAt ? 'Hatch broken' : entry.closedAt ? 'Hatch closed' : 'Close the hatch';
    }
  }
}

/** The walking column's rear and the group pause (named reason, shown after it has held); returns the column bounds. */
export function retreatPause(controller: LevelSixSubway, k: L6Tick) {
  const { s, w, t, p } = k;
  // QA 10-21 #83: the rear is the walking column's (healthy walkers within columnM of the leader). One healthy survivor
  // fighting far back made the whole group wait and sent the courier 70-80 m back through the horde, over and over.
  const live = controller.living(),
    healthy = live.filter(r => !r.injured).map(r => w.entities.get(r.id)!),
    column = healthy.filter(e => e.transform.x >= s.leaderX - l6.follow.columnM);
  const tail = column.length
    ? Math.min(...column.map(e => e.transform.x))
    : healthy.length
      ? Math.min(...healthy.map(e => e.transform.x))
      : s.leaderX;
  const head = column.length ? Math.max(s.leaderX, ...column.map(e => e.transform.x)) : s.leaderX;
  const hot = w.systems.infected!.active.some(e => e.health.current > 0 && dist(e.transform, { x: tail, z: 15 }) < 20);
  const atGate = l6.gates.some(x => Math.abs(s.leaderX - x) < 2);
  const rear = hot && dist(p, { x: tail, z: 15 }) > 12,
    behind = live.find(r => r.straggler && !r.rejoined && w.entities.get(r.id)!.transform.x < tail - 4);
  const uncovered = hot && p.x < s.leaderX && dist(p, { x: s.leaderX, z: s.leaderZ }) > 12;
  s.paused = uncovered || (atGate && (rear || !!behind));
  // QA 10-21 #83: a paused group names its reason and the ring leads to it (an injured straggler to fetch, or the rear to cover).
  // QA 10-21 #88: the held-group reason flipped 3x in 3 s (rear cover as infected crossed the 20 m band). Like `strayed`
  // (#84) the shown reason changes only once the new one has held for strayDwellS. The first reason, and fetch -> bring
  // of the same survivor (the courier reached them), show at once.
  const want: L6State['waitFor'] = !s.paused
    ? undefined
    : behind
      ? { kind: behind.collected ? 'bring' : 'fetch', id: behind.id }
      : { kind: uncovered ? 'lead' : 'rear', id: 0 };
  const same = (a: L6State['waitFor'], b: L6State['waitFor']) => a?.kind === b?.kind && a?.id === b?.id;
  if (same(want, s.waitFor) || !s.waitFor || (want?.kind === 'bring' && s.waitFor.kind === 'fetch' && s.waitFor.id === want.id)) {
    s.waitFor = want;
    s.waitFlipAt = 0;
  } else if (!s.waitFlipAt) s.waitFlipAt = t;
  else if (t - s.waitFlipAt >= ticks(l6.follow.strayDwellS)) {
    s.waitFor = want;
    s.waitFlipAt = 0;
  }
  s.tailX = tail;
  recycleFallenBehind(controller, tail);
  if (!s.paused && w.entities.get(1)!.health.current > 0) {
    if (s.leaderZ < 15) s.leaderZ = Math.min(15, s.leaderZ + 2.2 / 60);
    else s.leaderX = Math.min(276, s.leaderX + 2.2 / 60);
  }
  return { live, healthy, tail, head, behind };
}

/** Telegraphed fixed entrances ahead of the courier: two arrivals together from one side, the opposite lane open. */
export function entryArrivals(controller: LevelSixSubway, k: L6Tick): void {
  const { s, w, t, p } = k;
  // Telegraph a fixed entrance before the courier reaches it. Two arrivals together,
  // from one side/ahead; the opposite escape lane stays open.
  for (const entry of s.entries ?? []) {
    const door = l6Doors[entry.door];
    if (!entry.warnedAt && p.x >= door.x - 28 && p.x < door.x + 8) {
      entry.warnedAt = t;
      entry.nextAt = t + 120;
      w.events.emit({ type: 'l6.bang', tick: t, breach: entry.door + 1, position: door });
    }
    const sw = entry.switchId === undefined ? undefined : w.entities.get(entry.switchId);
    if (entry.warnedAt && (entry.remaining || (entry.closedAt && !entry.brokenAt)) && t >= entry.nextAt) {
      // Arrivals behind a closed hatch bash it once per second (telegraphed rattle and impact) and break through at zero.
      if (entry.closedAt && !entry.brokenAt) {
        entry.hits = (entry.hits ?? l6.hatch.hits) - 1;
        entry.hitAt = t;
        entry.nextAt = t + ticks(l6.hatch.hitS);
        w.events.emit({
          type: 'barricade.sound',
          tick: t,
          sourceId: sw?.id ?? 0,
          position: { x: door.x, y: 1.2, z: door.z },
          phase: entry.hits > 0 ? 'hit' : 'break',
          hp: Math.max(0, entry.hits),
          maxHp: l6.hatch.hits,
        });
        if (entry.hits <= 0) {
          entry.brokenAt = t;
          controller.setHatchBlocked(entry.door, false);
          // The authored one-member hatch quota is not duplicated on break;
          // recurring two-member pressure can use the reopened door instead.
          entry.reopenRemaining = 0;
          entry.remaining = Math.max(entry.remaining, entry.reopenRemaining);
          entry.nextAt = t;
          w.events.emit({ type: 'l6.hatch-broken', tick: t, door: entry.door });
        }
      } else {
        const wave = entry.reopenRemaining ? 5 : 4,
          spawned = controller.spawn(entry.remaining, [entry.door], wave);
        if (spawned) {
          entry.remaining -= spawned;
          if (wave === 5) entry.reopenRemaining = Math.max(0, (entry.reopenRemaining ?? 0) - spawned);
          entry.nextAt = t + 360;
        } else entry.nextAt = t + 15;
      }
    }
  }
}

/** Retreat pressure waves from the next door ahead (doors behind count only near the tail). */
export function retreatWave(controller: LevelSixSubway, k: L6Tick, tail: number): void {
  const { s, t, p } = k;
  if (t >= s.nextWave) {
    s.nextWave = t + ticks(l6.pressure.intervalS);
    const closed = (s.entries ?? []).filter(e => e.closedAt && !e.brokenAt).map(e => e.door);
    const open = (s.entries ?? []).map(e => e.door).filter(door => !closed.includes(door));
    const serviceDoors = open.map(i => ({ d: l6Doors[i], i }));
    const ahead = serviceDoors.filter(({ d }) => d.x >= tail + l6.pressure.aheadM).sort((a, b) => a.d.x - b.d.x);
    // A door behind a closed service gate is sealed off from the column (gate-187 qa:threat: every
    // behind-spawn stranded, 0/5 reachable, 1 attack/min in the retreat). Use only reachable sources.
    // Pressure is directed at the courier, so a closed gate between the
    // source and the courier seals that mouth even when the survivor tail
    // has not crossed it yet.
    const sealed = (x: number) => s.gates.some(g => !!g.closedAt && !g.brokenAt && g.x > x && g.x < p.x);
    const behind = serviceDoors.filter(({ d }) => d.x <= tail - l6.pressure.behindM && !sealed(d.x)).sort((a, b) => b.d.x - a.d.x);
    // With every reachable door shut, the next closed hatch ahead takes the cohort: it bashes the hatch open (8 s).
    const shutAhead = closed
      .map(i => ({ d: l6Doors[i], i }))
      .filter(({ d }) => d.x >= tail + l6.pressure.aheadM)
      .sort((a, b) => a.d.x - b.d.x);
    // Design 11-26 (orchestrator): pressure meets the column head-on from the next door ahead; a door behind
    // counts only within 30 m of the tail (farther chasers walk at the column's pace and never arrive).
    // Every other cohort still takes a close door behind when one exists, so both directions stay live.
    const ordinal = controller.s.spawnLog.filter(row => row.wave === 3).length / l6.pressure.group;
    const near = behind.filter(({ d }) => d.x >= tail - 30);
    const ahead2 = [...ahead, ...shutAhead].sort((a, b) => a.d.x - b.d.x);
    const reachable = serviceDoors.filter(({ d }) => !sealed(d.x) && d.x >= tail - 30);
    // The healthy tail can be 25 m behind Marcus and the courier. Choosing
    // the first door relative to that tail put both halves of some cohorts
    // behind the player. Preserve the ahead/behind alternation around the
    // column, but choose the nearest eligible service mouth to the courier
    // within that half so each pair can actually join the retreat pressure.
    const byCourier = (rows: typeof reachable) => rows.slice().sort((a, b) => Math.abs(a.d.x - p.x) - Math.abs(b.d.x - p.x));
    const closest = byCourier(reachable)[0];
    // Keep the authored alternating direction when its door is nearby. When
    // the tail-relative band would select a much farther mouth, use the
    // closest reachable service door so the pair arrives on the live route.
    const source = ordinal % 2 === 1 ? (near[0] ?? ahead2[0]) : (ahead2[0] ?? near[0] ?? closest);
    const sources = source ? Array.from({ length: l6.pressure.group }, () => source.i) : [];
    if (sources.length) {
      const admitted = controller.spawn(sources.length, sources, 3);
      if (admitted < sources.length) s.nextWave = t + ticks(5);
    }
  }
}

/** The exit and the service gates the column passes. */
export function retreatGates(controller: LevelSixSubway, k: L6Tick): void {
  const { s, w, t, p } = k;
  if (s.phase === 'exit' && s.survivors.some(r => r.status === 'out')) {
    // Keep the escape leg legible while the column passes the open gate one by one.
    controller.mission.state.subtitle = { id: 'l6-survivors-safe', text: 'The survivors are safe.', until: t + 120 };
  }
  if (
    !s.pushHintShown &&
    w.systems.props?.items.some(q => q.assetId === 'prop.crates' && q.awake && dist(p, { x: q.pose.p[0], z: q.pose.p[2] }) < 2)
  ) {
    s.pushHintShown = true;
    controller.say(1, 'Push the glowing crates onto the line, then press E to brace the gate.');
  }
  const holdTicks = ticks(l6.gate.holdS);
  for (const gate of s.gates) {
    const e = w.entities.get(gate.id)!;
    e.interactable!.label = 'Brace service gate';
    e.interactable!.enabled = false;
    if (gate.closedAt) {
      if (gate.brokenAt) continue;
      if (!e.barricade!.intact) {
        // The horde is through: the breach is open for good and the pursuers follow the courier.
        gate.brokenAt = t;
        w.events.emit({ type: 'l6.gate-broken', tick: t, id: gate.id });
        controller.mission.state.subtitle = { id: 'l6-gate-broken', text: 'They broke through the gate. Keep moving!', until: t + 180 };
        continue;
      }
      // PO 12-16: shut solid for at least five seconds, whatever bashes it.
      if (t - gate.closedAt < holdTicks) e.health.current = e.health.max;
      else if (!gate.buckling && e.health.current < e.health.max * 0.6) {
        gate.buckling = true;
        controller.mission.state.subtitle = {
          id: 'l6-gate-buckling',
          text: 'The gate is buckling. They are coming through!',
          until: t + 180,
        };
      }
      if (w.inputFrame.interact && dist(p, LevelSixSubway.gateWait(gate.x)) < 1.7) w.systems.barricades!.braceGate(gate.id);
      continue;
    }
    // PO 12-16 "close automatically as soon as all survivors and the user have passed through": no prompt, no click.
    const past = p.x > gate.x + l6.gate.clearM && p.x < gate.x + l6.follow.columnM;
    const waiting = past && !controller.closable(gate);
    const line = controller.mission.state.subtitle;
    if (waiting && (!line || line.until <= t || line.id === 'l6-gate-wait'))
      controller.mission.state.subtitle = { id: 'l6-gate-wait', text: 'Waiting for the group…', until: t + 30 };
    const clear = past && !waiting && controller.doorwayClear(gate);
    if (past && !waiting && !clear && (!line || line.until <= t || line.id === 'l6-gate-blocked'))
      controller.mission.state.subtitle = { id: 'l6-gate-blocked', text: 'Clear the gateway so it can shut!', until: t + 30 };
    if (clear) {
      gate.hold++;
      // The companion check steps a dog standing in the doorway through (a side effect), so it runs only at the close.
      if (
        gate.hold >= ticks(l6.gate.closeS) &&
        w.systems.npcs!.companion.insideBeforeClosing({ x: gate.x, z: 15 }, { x: gate.x + 2, z: 15 })
      ) {
        gate.closedAt = t;
        w.systems.barricades!.closeGate(gate.id, Math.round(w.systems.barricades!.dps('infected.runner') * 5 * 10));
        w.events.emit({ type: 'l6.gate-closed', tick: t, id: gate.id });
      }
    } else gate.hold = 0;
  }
}

/** Retreat checkpoints: the mid-leg pressure point, each gate with most of the group through, the chokepoint, the platform and the exit. */
export function retreatCheckpoints(
  controller: LevelSixSubway,
  k: L6Tick,
  live: L6State['survivors'],
  healthy: EntitySnapshot[],
  tail: number,
  behind: L6State['survivors'][number] | undefined,
): void {
  const { s, w, t, p } = k;
  // QA 10-21 #87: once the walking column (its healthy tail, #83) is through a gate, a death restarts there with the
  // surviving group (as L7's corridor checkpoints do), not at the shelter with the whole retreat to replay. A healthy
  // survivor left outside the walking column is restored where they were without withholding the checkpoint.
  // `abandon` stays the retry point for the shelter-to-first-gate leg. The respawn anchor is the gate's wait spot.
  // An injured straggler before this gate withholds its snapshot. Once they are through, falling behind the later
  // column must not withhold the gate already passed (fists trace: everyone east of 94, leader at 148, retry at shelter).
  // Fists playtest 10-21 (after gate 150): with 2 left alive, one through and one 50 m back outside the column, the
  // checkpoint was taken; every respawn at 152 had the ring lead 40 m back to that survivor through the horde and the
  // courier died again (~30 s loop). More than half of the living group must be through as well.
  const through = (x: number) => live.filter(r => w.entities.get(r.id)!.transform.x > x + 2).length * 2 > live.length;
  // The first authored gate is 90 m into the retreat. A mortal unarmed
  // courier who reaches the middle of that leg should keep the gained ground
  // on a retry, even if the group is still catching up to the gate.
  if (s.phase === 'retreat' && !s.pressureCheckpoint && p.x >= 60) {
    s.pressureCheckpoint = true;
    controller.mission.requestCheckpoint('retreat-pressure', { x: 60, z: 17.3 });
  }
  for (const gate of s.gates) {
    const behindGate = live.some(r => r.straggler && !r.rejoined && w.entities.get(r.id)!.transform.x <= gate.x + 2);
    if (!gate.passed && s.leaderZ >= l6.tunnel.z && healthy.length && tail > gate.x + 2 && !behindGate && through(gate.x)) {
      gate.passed = true;
      controller.mission.requestCheckpoint(`gate-${gate.x}`, LevelSixSubway.gateWait(gate.x));
    }
  }
  // Fists playtest 10-21: the courier ran ahead to x 150 with the group 25+ m behind and an injured straggler out at
  // x 125; every death restored that snapshot (horde between courier and group) and respawned at 152, ~18 s apart.
  // The chokepoint checkpoint is taken once the courier is there with the walking column and nobody is out behind.
  if (!s.mid && p.x >= 150 && tail >= p.x - l6.follow.columnM && !behind && through(p.x - l6.follow.columnM)) {
    s.mid = true;
    controller.mission.requestCheckpoint('mid-tunnel');
  }
  const exitThrough = (x: number) =>
    live.length === 0 || live.filter(r => w.entities.get(r.id)!.transform.x > x + 2).length * 2 > live.length;
  const exitBehind = live.some(r => w.entities.get(r.id)!.transform.x <= 240 + 2);
  if (!s.platform && p.x >= 240 && !exitBehind && exitThrough(240)) {
    s.platform = true;
    controller.mission.requestCheckpoint('exit-platform');
    controller.mission.setState('platform', true);
    s.phase = 'exit';
    s.nextWave = t;
  }
  if (s.phase === 'exit' && p.x >= 263) {
    if (!s.exitAt) {
      s.exitAt = t;
      controller.mission.state.timeOfDay = 'city-night';
      w.events.emit({ type: 'l6.exit', tick: t });
    }
    const streetClear = s.survivors.filter(r => r.status === 'out').every(r => w.entities.get(r.id)!.transform.x >= 266);
    if (live.length === 0 && streetClear) {
      s.gateAt = t;
      const gate = w.systems.barricades!.spawn({
        id: 'l6-night-exit',
        groupId: 'l6-exit',
        a: { x: 258, z: l6.exit.centerZ - 2.15 },
        b: { x: 258, z: l6.exit.centerZ + 2.15 },
        height: 2.5,
        initialHp: 10000,
      });
      w.entities.get(gate)!.archetype = 'l6.service-gate';
      s.phase = 'done';
      controller.mission.setState('exited', true);
    }
  }
}
