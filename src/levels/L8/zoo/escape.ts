import { carrierTarget, clearCarrierTarget, setCarrierTarget } from '../actorState';
/**
 * L8 zoo escape: departure, the due breach, the objective and escape markers, tunnel pressure, picking up residents,
 * the escort guards, Reyes' fallback and the roster. Functions of the LevelEightZoo controller.
 */
import { dCos, dSin, dHypot } from '../../../core/deterministicMath';
import { l8EncounterGates, l8PlazaCell, l8Route, inRect } from '../data/bosses';
import { spawnCorpse } from '../../../sim/missions/kit/props';
import type { EntitySnapshot } from '../../../sim/world/types';
import { isHealthySurvivor, type Point } from '../../../sim/npc/types';
import { zooStaffLook } from '../data/zooStaff';
import { l8LegWaves } from '../data/legWaves';
import { readyCarriedAlly } from '../../../sim/outbreak/Allies';
import { dist as distance } from '../../../core/maths';
import { type LevelEightZoo, entranceGate, perimeterGates } from '../LevelEightZoo';
import { reachable, moveAnchor, boardingRing, comeRound, releaseGate } from './gates';
import { apcBoarding, standOff } from './boarding';

/** Seconds after the breach within which the first attackers reach her. */
const firstRunS = 20;
/** The rifles of the detail let these come: they shoot at them only at arm's length, until each has struck once. */
function holdFire(controller: LevelEightZoo, ids: readonly number[]): void {
  for (const id of ids) controller.w.entities.get(id)!.infected!.spearheadUntil = controller.w.tick + firstRunS * 60;
}
/** Departure: the group climbs in after 10 s in the driver's seat; the boarding service advances and watches stalls. */
export function departure(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state,
    t = w.tick;
  // PO 2026-11-21: "The level is not ending. I'm standing in the final yellow circle and nothing happens." A follower that
  // never reaches the door (guards on their own escort AI, a jammed queue) held the departure forever. Once the courier
  // has sat in the driver's seat for 10 s, every living group member still outside climbs in.
  if (w.systems.vehicles!.active === s.carId && s.arenas.every(arena => arena.phase === 3) && !s.departureAt) {
    s.driverAt ||= t;
    if (t - s.driverAt >= 600) apcBoarding(controller).admitAll(controller.passengers());
  } else if (!s.departureAt) s.driverAt = 0;
  if (s.departureAt || !controller.boardingService) return;
  controller.boardingService.advance();
  if (controller.boarding()) controller.boardingService.watch(controller.passengers());
}

/** The calm ends: the breach starts once the calm time has run out. */
export function breachWhenDue(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state,
    ai = w.systems.infected!,
    t = w.tick;
  if (!controller.breached && t - s.startedAt >= controller.calmTicks()) {
    s.breachedAt = t;
    s.nextWave = t + 600;
    s.perimeterGateBreaks = [t, t + 60, t + 120, t + 180];
    s.perimeterGateReleased = [false, false, false, false];
    s.perimeterGateSounded = [false, false, false, false];
    // The parked hull has settled by the alarm. Capture its boarding action
    // point once; minor physics impulses must not steer the objective ring.
    moveAnchor(controller, 'exit', boardingRing(controller));
    controller.mission.setState('breached', true);
    controller.flowFromM = 6;
    if (w.systems.npcs?.civilians.outbreak) controller.climbHeightM = 0;
    const door = controller.door();
    for (const [i, id] of [s.haleId, s.reyesId, ...s.guards].entries()) {
      const guard = w.entities.get(id);
      if (!guard?.civilian?.ally || guard.health.current <= 0) continue;
      const yaw = w.entities.get(s.carId)!.transform.yaw,
        dx = i === 0 ? -0.7 : -5 - i * 1.5,
        dz = i === 0 ? 1.2 : 5.5;
      const at = reachable(
        controller,
        guard,
        controller.point({ x: door.x + dCos(yaw) * dx + dSin(yaw) * dz, z: door.z - dSin(yaw) * dx + dCos(yaw) * dz }),
      );
      guard.civilian.ally.run = at;
      guard.civilian.ally.post = at;
      guard.civilian.ally.runSpeed = 6;
      guard.civilian.ally.hold = true;
    }
    reyesFallback(controller);
    // The keeper reached the lion rocks with feed before the breach. Use the
    // same finished-civilian representation as the authored L5 bodies so the
    // scene survives the breach checkpoint and later animal fights.
    const bodyAt = controller.point({ x: -68, z: -26 }, 0.35);
    s.lionStoryKeeperId = spawnCorpse(w, w.systems.npcs!.civilians.outbreak!, bodyAt, { ...zooStaffLook(0), waypoints: [bodyAt] }, true);
    controller.mission.checkpoint('breach', controller.mission.def.anchors['zoo-entrance']);
    controller.mission.radio('L8.hale-breach');
    // The animals are bitten within a few seconds.
    s.gateBreachLineAt = t + 300;
    // Admit each outside cohort as the four gates begin breaking. The first three cohorts
    // share the breach tick for the gate-pressure audit; the visible break remains staggered.
    for (let i = 0; i < perimeterGates.length; i++) {
      const arrivals = releaseGate(controller, i, 6);
      s.perimeterGateReleased[i] = arrivals.length > 0;
      if (i === entranceGate) holdFire(controller, arrivals);
      if (i === 0 && arrivals.length && s.animals[5]) {
        s.animalInterceptionId = arrivals[0];
        setCarrierTarget(w.entities.get(arrivals[0])!, s.animals[5]);
        ai.pursueTarget(arrivals[0], s.animals[5]);
      }
    }
  }
}

/** The route marker: the plaza ring during the opening shock, none while seated or holding the group's spot, else the escape route. */
export function updateMarker(controller: LevelEightZoo, seated: boolean): void {
  if (!controller.breached) {
    moveAnchor(controller, 'l8-route', controller.mission.def.anchors['zoo-gate']);
    controller.mission.setMarker('l8-route');
  } else if (seated) controller.mission.setMarker(null);
  // PO 2026-11-18: "Back to the plaza!" must show the plaza on the radar, whichever step is active.
  else if (controller.protecting()) {
    // No destination marker while she holds the group's spot (the arrival plaza where the breach catches them, not the
    // sealed central plaza cell); the ring returns only once she leaves it (PO 2026-11-18 'Back to the plaza!').
    const arrival = controller.mission.def.anchors.arrival,
      at = controller.w.entities.get(1)!.transform;
    moveAnchor(controller, 'l8-route', { x: arrival.x, z: arrival.z });
    controller.mission.setMarker(dHypot(at.x - arrival.x, at.z - arrival.z) <= 12 ? null : 'l8-route');
  } else if (controller.mission.state.steps.escape.status === 'active' || controller.mission.state.steps.depart.status === 'active') {
    escapeMarker(controller);
  }
}

/** The escape/depart marker: the next unfinished arena on the route, then the departure point. */
export function escapeMarker(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state;
  const next = s.arenas.find(a => a.phase !== 3);
  if (next) {
    const stage = l8Route.find(value => value.id === next.id)!,
      p = w.entities.get(1)!.transform;
    let text: string, at: Point;
    if (!s.sealedAt) {
      text = 'Return to the plaza';
      at = controller.mission.def.anchors['central-plaza'];
    } else if (next.phase > 0) {
      const alive = next.ids.filter(id => (w.entities.get(id)?.health.current ?? 0) > 0).length;
      const label =
        next.id === 'flamingo'
          ? 'flamingos'
          : next.id === 'monkey'
            ? 'monkeys'
            : next.id === 'zebra'
              ? 'zebras'
              : next.id === 'lion'
                ? 'lions'
                : next.id;
      text = `Kill ${label} ${next.ids.length - alive}/${next.ids.length}`;
      // The bounded-arena objective stays on safe ground rather than following airborne animals.
      at = { x: (stage.zone.x0 + stage.zone.x1) / 2, z: (stage.zone.z0 + stage.zone.z1) / 2 };
      // QA 12-18: 'Kill elephant 0/1 · 1 m' sat on the previous attempt's corpse at the yard centre. The bull is the one target,
      // so the marker follows the living animal (not the airborne ones: flamingos and the ledge gorilla keep the centre).
      if (next.id === 'elephant') {
        const bull = next.ids.map(id => w.entities.get(id)).find(e => e && e.health.current > 0);
        if (bull) at = { x: bull.transform.x, z: bull.transform.z };
      }
      // s78 QA: with the last one or two flamingos idling at the far rim, a centre marker
      // reads as "done here". Point at the nearest survivor, clamped 2 m inside the pen.
      if (next.id === 'flamingo' && alive > 0 && alive <= 2) {
        let best: Point | null = null,
          bestD = Infinity;
        for (const id of next.ids) {
          const e = w.entities.get(id);
          if (!e || e.health.current <= 0) continue;
          const d = distance(p, e.transform);
          if (d < bestD) {
            bestD = d;
            best = e.transform;
          }
        }
        if (best)
          at = {
            x: Math.min(stage.zone.x1 - 2, Math.max(stage.zone.x0 + 2, best.x)),
            z: Math.min(stage.zone.z1 - 2, Math.max(stage.zone.z0 + 2, best.z)),
          };
      }
    } else {
      const index = l8Route.indexOf(stage);
      if (inRect(p, stage.zone)) {
        at = { x: (stage.zone.x0 + stage.zone.x1) / 2, z: (stage.zone.z0 + stage.zone.z1) / 2 };
        text = stage.text;
      } else {
        if (s.routeStage !== index) {
          s.routeStage = index;
          s.routeNode = 0;
          for (let node = 1; node < stage.nodes.length; node++)
            if (distance(p, stage.nodes[node]) < distance(p, stage.nodes[s.routeNode])) s.routeNode = node;
        }
        // Keep the world ring on the next real destination (the pen entry).
        // Route-node progress is navigation state; it must not drag the checkpoint ahead of the courier.
        at = stage.nodes.at(-1)!;
        text = stage.text;
      }
    }
    moveAnchor(controller, 'l8-route', { x: at.x, z: at.z });
    s.escapeObjectiveText = text;
    controller.mission.setMarker('l8-route');
  } else {
    const ids = controller.passengers(),
      boarding = controller.boarding();
    // Before boarding starts nobody rides yet (the service is created on the settled hull).
    const { aboard: count, total } =
      controller.boardingService || boarding ? apcBoarding(controller).status(ids) : { aboard: 0, total: ids.length };
    const allAboard = count === total;
    // PO 2026-11-30: name the farthest member still away from the APC (like L3's 'Waiting for your squad').
    const door = w.systems.vehicles!.passengerDoor(s.carId);
    const away = boarding
      ? ids
          .map(id => w.entities.get(id))
          .filter((e): e is EntitySnapshot => !!e && e.passengerOf === undefined && distance(e.transform, door) > 12)
          .sort((a, b) => distance(b.transform, door) - distance(a.transform, door))
      : [];
    const lag = away.length ? ` · ${away.length} still coming, farthest ${Math.round(distance(away[0].transform, door))} m away` : '';
    s.escapeObjectiveText = allAboard
      ? `Board the armored vehicle · ${count}/${total} aboard`
      : boarding
        ? `Cover the survivors while they board · ${count}/${total} aboard${lag}`
        : 'Lead the group to the armored vehicle';
    controller.mission.setMarker('exit');
  }
}

/** Tunnel and plaza pressure: hatch bursts while protecting the group, a camping courier hunted, first-crossing cohorts and arrivals. */
export function tunnelPressure(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state,
    ai = w.systems.infected!,
    t = w.tick;
  // The first time the courier crosses a region with tunnels (after the seal), a small cohort walks in from its outlets.
  const here = s.sealedAt ? courierRegion(w.entities.get(1)!.transform) : 0;
  // "Protect the group!" is a sustained fight: every 6 s of the 30 s hold three more press through the gate beside them.
  // From the gates further off nobody reaches them while it lasts.
  if (controller.protecting() && s.plazaBursts < 4 && t >= s.breachedAt + (s.plazaBursts + 1) * 6 * 60) {
    s.plazaBursts++;
    holdFire(controller, releaseGate(controller, entranceGate, 3));
  }
  // A courier camping in the sealed plaza keeps being hunted from the two hatches in the cell (the flamingo fight has not started).
  if (here === 8 && s.arenas[0]?.phase === 0 && t >= (s.plazaWaveAt ||= t + 40 * 60)) {
    s.plazaWaveAt = t + 40 * 60;
    const inCell = [...w.entities.iterate()].filter(
      e => e.infected && e.health.current > 0 && !e.hidden && inRect(e.transform, l8PlazaCell),
    ).length;
    if (inCell < 6) {
      releaseGate(controller, 0);
      releaseGate(controller, 1);
    }
  }
  // A leg with an ambush releases its cohort ahead of her as soon as the arena before it is cleared.
  for (const leg of l8LegWaves) {
    // Once she stands on the leg itself the ordinary walk-in below takes over (no ambush point is out of view by then).
    if (!leg.ambush || s.legWaves & leg.bit || here === leg.bit || t < (s.legRetryAt ?? 0)) continue;
    if (s.arenas.find(a => a.id === leg.ambush!.afterArena)?.phase !== 3) continue;
    if (releaseGate(controller, leg.gate, leg.count, 1, 'infected.runner', leg.ambush.at).length) s.legWaves |= leg.bit;
    else s.legRetryAt = t + 30;
  }
  if (here && here !== 8 && !(s.legWaves & here) && t >= (s.legRetryAt ?? 0)) {
    const leg = l8LegWaves.find(row => row.bit === here);
    const gate = leg ? leg.gate : here === 1 ? 0 : here === 2 ? 1 : here === 4 ? 3 : 2;
    // At once, while she is still in this region; whoever finds no entry point out of view tries again every half second, at
    // the fence or round by the lanes, until the whole cohort is there.
    const size = leg?.count ?? 4,
      came = s.legCame?.bit === here ? s.legCame.count : 0;
    let come = came + releaseGate(controller, gate, size - came).length;
    if (leg) come += comeRound(controller, leg, size - come).length;
    s.legCame = { bit: here, count: come };
    if (come >= size || (come && !leg)) s.legWaves |= here;
    else s.legRetryAt = t + 30;
  }
  for (const arrival of s.arrivals) {
    const infected = w.entities.get(arrival.id)?.infected;
    if (!infected) continue;
    if (arrival.id === s.dogId) {
      if (infected.pressureTarget?.id !== s.pondKeeperId && infected.human?.focusId !== s.pondKeeperId)
        ai.pursueTarget(arrival.id, s.pondKeeperId);
    } else if (arrival.id === s.animalInterceptionId && s.animals[5]) {
      if (infected.pressureTarget?.id !== s.animals[5] && infected.human?.focusId !== s.animals[5])
        ai.pursueTarget(arrival.id, s.animals[5]);
    } else if (carrierTarget(w.entities.get(arrival.id))) {
      const target = w.entities.get(carrierTarget(w.entities.get(arrival.id))!);
      if (!target || target.health.current <= 0 || distance(w.entities.get(arrival.id)!.transform, w.entities.get(1)!.transform) <= 9) {
        clearCarrierTarget(w.entities.get(arrival.id)!);
        ai.pursueTarget(arrival.id, 1);
      }
    }
  }
}

/** Nearby civilians and guards join without a prompt; their existing ally component (and weapon) is retained. */
export function pickupNearbyResidents(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state,
    player = w.entities.get(1);
  if (!player || controller.departing() || controller.mission.state.phase !== 'playing') return;
  const roster = new Set(s.roster),
    nearby = w.spatial.query({ x: player.transform.x, z: player.transform.z, r: 8 }, [], false);
  for (const id of nearby) {
    const e = w.entities.get(id),
      c = e?.civilian;
    if (!e || !c || c.enclosureAnimal || c.survivor || e.health.current <= 0 || e.infected || e.infection || e.hidden || roster.has(id))
      continue;
    if (id === s.keeperId && s.guideDone !== 2) continue;
    // They keep their post until the gates break.
    if (!controller.breached && (id === s.haleId || id === s.reyesId)) continue;
    if (
      dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 8 ||
      !w.systems.infected!.nav.visible(player.transform, e.transform, 0.2) ||
      !w.systems.combat?.query.visible(player.transform, e.transform, id)
    )
      continue;
    c.survivor = {
      key: `zoo-resident-${id}`,
      slot: s.roster.length,
      leader: 1,
      mode: 'follow',
      cover: false,
      injured: false,
      waitAt: 0,
      foundAt: w.tick,
    };
    readyCarriedAlly(e, w.tick);
    s.roster.push(id);
    roster.add(id);
    controller.rosterCacheTick = -1;
    if (w.tick - (s.lastJoinCue ?? -10000) >= 180) {
      s.lastJoinCue = w.tick;
      controller.mission.radio('L8.survivor-joined');
    }
  }
}

/** The existing evacuation detail covers the living column, using its shared rifle rules. */
export function escortGuards(controller: LevelEightZoo): void {
  if (!controller.breached || controller.departing()) return;
  const group = controller.state.roster
    .map(id => controller.w.entities.get(id))
    .filter((e): e is EntitySnapshot => isHealthySurvivor(e) && e.passengerOf === undefined);
  const player = controller.w.entities.get(1)!;
  const x = group.length ? group.reduce((n, e) => n + e.transform.x, 0) / group.length : player.transform.x;
  const z = group.length ? group.reduce((n, e) => n + e.transform.z, 0) / group.length : player.transform.z;
  const next = controller.state.arenas.find(a => a.phase === 1 || a.phase === 2) ?? controller.state.arenas.find(a => a.phase !== 3);
  const index = next ? controller.state.arenas.indexOf(next) : -1;
  const routeOpen = index === 0 ? !!controller.state.sealedAt : index > 0 && controller.state.arenas[index - 1].phase === 3;
  const stage = next && l8Route.find(r => r.id === next.id);
  const gate = stage?.entry ?? (next?.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
  const wait =
    !!stage && !!gate && routeOpen && (next!.phase > 0 || inRect(player.transform, stage.zone) || distance(player.transform, gate) <= 12);
  const detail = [...controller.state.guards, controller.state.haleId, controller.state.reyesId].filter(
    (id, i, all) => id && all.indexOf(id) === i,
  );
  for (const [i, id] of detail.entries()) {
    const guard = controller.w.entities.get(id),
      ally = guard?.civilian?.ally;
    if (!guard || guard.health.current <= 0 || !ally) continue;
    if (guard.civilian?.survivor) continue;
    ally.engaged = true;
    // PO 2026-12-16 ("keep the door open and even the soldiers can join and help me fighting these four animals"): once the
    // fight runs and the courier is in the cage, the detail follows her in and shoots the animals (ordinary rifle rules). Hale
    // keeps his post at the yard entrance for his elephant beat; civilians keep waiting outside (`waitSlot`).
    const fightIn =
      wait &&
      !!stage &&
      (next!.phase === 1 || next!.phase === 2) &&
      inRect(player.transform, stage.zone) &&
      // The detail's rank and file stay with the waiting group (lane/l8-survivors, seed 1: with every rifle in the cage the
      // runners bit 19 of 28 survivors at the lion and elephant gates); Hale and Reyes go in with her.
      (id === controller.state.haleId || id === controller.state.reyesId) &&
      !(id === controller.state.haleId && next!.id === 'elephant');
    if (fightIn) {
      const angle = Math.PI / 2 + (i - (detail.length - 1) / 2) * 0.7,
        desired = { x: player.transform.x + dCos(angle) * 5, z: player.transform.z + dSin(angle) * 5 };
      if (!inRect(desired, stage.zone))
        Object.assign(desired, { x: (stage.zone.x0 + stage.zone.x1) / 2, z: (stage.zone.z0 + stage.zone.z1) / 2 });
      Object.assign(desired, standOff(controller, guard, next!.ids, desired, stage.zone));
      // A post that a tell or an animal now covers is left at once (standOff returns the same spot when it is safe).
      const postSafe = !!ally.post && standOff(controller, guard, next!.ids, ally.post, stage.zone) === ally.post;
      if (!ally.post || !postSafe || !inRect(ally.post, stage.zone) || distance(ally.post, desired) >= 3) {
        const at = reachable(controller, guard, desired);
        ally.post = at;
        ally.run = at;
      }
      ally.arenaWait = true;
      ally.hold = true;
      if (ally.run && distance(guard.transform, ally.run) > 1) controller.w.followers.move(guard, ally.run, 6, guard.civilian!, 0.3, 2400);
      continue;
    }
    if (wait && stage && gate) {
      const dx = gate.x - (stage.zone.x0 + stage.zone.x1) / 2,
        dz = gate.z - (stage.zone.z0 + stage.zone.z1) / 2,
        length = dHypot(dx, dz) || 1;
      const nx = dx / length,
        nz = dz / length,
        side = id === controller.state.haleId && next?.id === 'elephant' ? 0 : (i - (detail.length - 1) / 2) * 1.3;
      const at = reachable(controller, guard, { x: gate.x + nx * 4 - nz * side, z: gate.z + nz * 4 + nx * side });
      ally.arenaWait = true;
      ally.post = at;
      ally.run = at;
      ally.hold = true;
      if (distance(guard.transform, at) > 0.5) controller.w.followers.move(guard, at, 6, guard.civilian!, 0.3, 2400);
      continue;
    }
    if (ally.arenaWait) {
      delete ally.arenaWait;
      ally.post = null;
      ally.run = null;
      ally.hold = false;
    }
    const angle = (i * Math.PI) / 3;
    const radius = controller.boarding() ? 6 : 4;
    const desired = { x: x + dCos(angle) * radius, z: z + dSin(angle) * radius };
    if (!ally.post || distance(ally.post, desired) >= 2) {
      const at = reachable(controller, guard, controller.point(desired));
      ally.post = at;
      ally.run = at;
      ally.runSpeed = 6;
      ally.hold = true;
    }
    if (ally.run && distance(guard.transform, ally.run) > 2 && distance(guard.transform, ally.run) < 20)
      controller.w.followers.move(guard, ally.run, 6, guard.civilian!, 0.3, 2400);
  }
}

export function reyesFallback(controller: LevelEightZoo): void {
  const s = controller.state,
    w = controller.w,
    reyes = w.entities.get(s.reyesId);
  if (
    !reyes?.civilian ||
    reyes.health.current <= 0 ||
    reyes.infection ||
    reyes.infected ||
    reyes.civilian.state === 'finished' ||
    reyes.civilian.survivor?.key === 'reyes'
  )
    return;
  if (
    s.roster.some(id => {
      const e = w.entities.get(id);
      return e?.civilian?.survivor?.key === 'sam' && isHealthySurvivor(e);
    })
  )
    return;
  if (reyes.civilian.survivor) reyes.civilian.survivor.key = 'reyes';
  else
    reyes.civilian.survivor = {
      key: 'reyes',
      slot: s.roster.length,
      leader: 1,
      mode: 'follow',
      cover: false,
      injured: false,
      waitAt: 0,
      foundAt: w.tick,
    };
  readyCarriedAlly(reyes, w.tick);
  if (!s.roster.includes(reyes.id)) s.roster.push(reyes.id);
  controller.rosterCacheTick = -1;
  controller.mission.setState('reyes-fallback', true);
}

/** Complete living boarding group, including companions shown in the HUD. */
export function refreshRoster(controller: LevelEightZoo): void {
  if (controller.rosterCacheTick === controller.w.tick && controller.rosterCacheRevision === controller.w.entities.revision) return;
  controller.rosterCache = [
    ...new Set([
      ...controller.state.roster,
      ...[...controller.w.entities.iterate()]
        .filter(e => e.civilian?.survivor?.mode === 'follow' && !e.civilian.enclosureAnimal)
        .map(e => e.id),
    ]),
  ].filter(id => {
    const e = controller.w.entities.get(id);
    return e && e.health.current > 0 && !e.infected && e.civilian?.state !== 'finished';
  });
  controller.passengersCache = [
    ...[...controller.w.entities.iterate()].filter(e => e.companion && e.health.current > 0).map(e => e.id),
    ...controller.rosterCache,
  ];
  controller.rosterCacheTick = controller.w.tick;
  controller.rosterCacheRevision = controller.w.entities.revision;
}

/** Tunnel runners that walk in from the region the courier is crossing (north path, south field, east lane); the plaza, the
 * lion and the primate leg have none. */
function courierRegion(p: Point): number {
  if (inRect(p, l8PlazaCell)) return 8;
  if (p.x >= 82) return p.z > -64 ? 4 : 0;
  if (p.z < -52 && p.x < 14) return 1;
  if (p.z > 12 && !inRect(p, l8Route[2].zone) && !inRect(p, l8Route[3].zone)) return 2;
  return l8LegWaves.find(leg => inRect(p, leg.rect))?.bit ?? 0;
}
