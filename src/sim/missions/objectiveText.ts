import type { Mission } from './Mission';
import { l3EvacuationText } from '../../levels/L3/LevelThreeCollapse';
import { cureFinaleText } from '../../levels/L10/LevelTenFinale';
import { LevelSixSubway } from '../../levels/L6/LevelSixSubway';
import { l4 } from '../../levels/L4/data';
import { survivorName } from './survivorName';

const clock = (ticks: number) => {
  const seconds = Math.max(0, Math.ceil(ticks / 60));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
/** L8 Beat 1: the courier has arrived at the plaza and the calm runs until the (hidden) tunnel breach; "0 m" told the player nothing. */
export function l8SanctuaryResting(mission: Mission): boolean {
  // r36-l8gates (QA P3 flicker): only once Nadia's tour has ended; her route crosses the plaza ring on the way to the lion.
  if (
    !mission.def.l8 ||
    mission.state.steps.sanctuary?.status !== 'active' ||
    mission.state.states.breached ||
    !mission.l8?.state.guideDone
  )
    return false;
  const plaza = mission.def.anchors['central-plaza'],
    p = mission.world.entities.get(1)?.transform;
  return !!plaza && !!p && Math.hypot(p.x - plaza.x, p.z - plaza.z) <= (plaza.radius ?? 6);
}
/** Both objective HUDs describe the same simulation conditions and deadlines. */
export function objectiveText(mission: Mission, fallback: string): string {
  const s = mission.state,
    w = mission.world;
  const override = l3EvacuationText(mission) ?? cureFinaleText(mission) ?? LevelSixSubway.text(mission);
  if (override) return override;
  const crash = mission.l9?.state;
  if (crash?.phase === 'driving') return mission.l9!.driving.text();
  if (crash && (crash.phase === 'approach' || crash.phase === 'fall')) return 'Stay in the armored vehicle';
  if (s.l4?.phase === 'war') {
    const third = s.l4.director.lines[2];
    const end = Math.min(
      s.l4.warAt + l4.lineBreak.defenseS * 60,
      (third.brokeAt || s.l4.turnAt + l4.director.lines[2].dueS * 60) + l4.lineBreak.fallBackS * 60,
    );
    // PO 10-23: the fight is at the wall. An Alpha battering a breach site, then the open breach, name the place.
    const b = s.l4.breaches ?? {},
      open = (['west', 'north', 'south'] as const).filter(k => b[k]?.openAt).sort((p, q) => b[q]!.openAt - b[p]!.openAt)[0];
    const coming = (['west', 'north', 'south'] as const).find(k => b[k]?.announcedAt && !b[k]?.openAt);
    const text = open ? `Hold the ${open} breach` : coming ? `Alpha at the ${coming} wall` : fallback;
    return `${text} · ${clock(end - w.tick)} remaining`;
  }
  if (s.l4?.barredAt && s.steps.wait?.status === 'active')
    return `${fallback} · ${clock(s.l4.barredAt + l4.cellar.battleAfterBarredS * 60 - w.tick)} remaining`;
  if (s.l6) {
    const l6 = s.l6;
    if (l6.phase === 'shelter') return `${fallback} · rest while you can`;
    if (l6.phase === 'first' || l6.phase === 'fails') return `${fallback} · Retreat in ${clock(l6.breach2At + 900 - w.tick)}`;
    if (l6.phase === 'retreat') {
      const p = w.entities.get(1)!.transform;
      const gate = l6.gates.find(
        g => !g.closedAt && Math.hypot(p.x - LevelSixSubway.gateWait(g.x).x, p.z - LevelSixSubway.gateWait(g.x).z) < 5,
      );
      if (gate) return `${fallback} · ${mission.l6!.gateStatus(gate.id)}`;
    }
    if (l6.phase === 'exit') {
      const total = l6.survivors.filter(r => r.status === 'out' || r.status === 'following').length;
      return `${fallback} · ${l6.survivors.filter(r => r.status === 'out').length}/${total} out`;
    }
  }
  const metro = mission.l5?.metroStatus();
  if (metro) return `${fallback} · ${metro}`;
  if (w.l7Encounters && s.steps.corridor?.status === 'active') {
    const group = w.l7Encounters.corridorGroup(),
      missing = group.missing[0];
    const name = missing && survivorName(w.entities.get(missing.id)!);
    const target = missing && w.entities.get(missing.id)!;
    const player = w.entities.get(1)!.transform;
    return `${fallback} · Group ${group.near}/${group.total} nearby${target ? ` · Waiting for ${name} (${Math.ceil(Math.hypot(target.transform.x - player.x, target.transform.z - player.z))} m away)` : ''}`;
  }
  if (mission.def.l8) {
    const zoo = mission.l8!,
      seated = w.vehicles!.active === zoo.state.carId;
    if (zoo.protecting()) {
      // One stable message for the whole hold (it used to flip with the nearest-infected distance every 5-7 s).
      return 'Protect the group!';
    }
    if (l8SanctuaryResting(mission)) return 'Rest at the plaza with the group';
    if (zoo.state.departureFrom) return 'Something is following you.';
    // Short verb line during arena fights (s60); the flamingo Phase 2 keeps its remaining-flock count (s68).
    const arena = zoo.bosses.statusText();
    if (arena) {
      const left = / (\d+ left)$/.exec(arena);
      return left ? `${fallback} · ${left[1]}` : fallback;
    }
    if (!seated && zoo.boarding() && !zoo.canBoardDriver()) {
      const ids = zoo.passengers(),
        car = w.vehicles!.cars.get(zoo.state.carId)!.entity.vehicle!;
      const aboard = ids.filter(id => car.passengers?.some(p => p.id === id && p.phase === 'seated')).length;
      return `Cover the survivors while they board · ${aboard}/${ids.length} aboard`;
    }
    if (s.steps.depart?.status === 'active') {
      const ids = zoo.passengers(),
        car = w.vehicles!.cars.get(zoo.state.carId)!.entity.vehicle!;
      const aboard = ids.filter(id => car.passengers?.some(p => p.id === id && p.phase === 'seated')).length;
      return `Cover the survivors while they board · ${aboard}/${ids.length} aboard`;
    }
  }
  return fallback;
}
