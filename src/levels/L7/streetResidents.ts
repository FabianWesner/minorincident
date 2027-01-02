/**
 * The packs of the first streets stand about there from the first tick, before any picture: what is there from the start does
 * not come into being before her eyes. They are busy with themselves, past the noise of the rifles, until it is their turn
 * (the small group of a street that used to arrive at that moment), or until one of them is hit or she comes close.
 */
import { phaseOf } from '../../core/agent';
import { clearOnNav, findClear } from '../../core/findClear';
import { dCos, dSin } from '../../core/deterministicMath';
import type { Point } from '../../sim/npc/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { keyed } from '../../sim/world/AgentKeys';

/** Those of one street who have not had their turn, in the order of it; each keeps to his place. */
export interface StreetResidents {
  group: number;
  /** So many of the pack's small turns are for them, whoever of them still lives. */
  turns: number;
  idle: { id: number; x: number; z: number; alpha: boolean }[];
}
/** PO 2026-12-16: "they're coming in bulks, which is very easy to kill them with a rocket launcher. I think you should
 * let them come from all directions and with low density." A street pack arrives as small groups (2-4) round its
 * junction: group `cluster` on a golden-angle bearing (every direction in turn), 20-34 m out, members 3 m apart across
 * the bearing. Pure function of its inputs (deterministic, tier-free). */
export function l7ScatterPoint(centre: Point, group: number, cluster: number, member: number, size: number): Point {
  const across = member - (size - 1) / 2;
  const bearing = cluster * 2.399963 + (group % 7) * 0.9,
    ring = 20 + (cluster % 4) * 4.5 + Math.abs(across) * 1.2;
  const cx = dCos(bearing),
    cz = dSin(bearing);
  return { x: centre.x + cx * ring - cz * across * 3, z: centre.z + cz * ring + cx * across * 3 };
}
/** Members per small group: 2, 3, 4, 2, ... */
export const l7TrickleSize = (cluster: number) => 2 + (cluster % 3);
/** Ticks between two small groups of one street pack. */
export const l7TrickleGapTicks = 20;
/** A small group's slot inside a block moves toward each fallback in turn (the anchor, then the courier) until a
 * clear cell is within 4 m. The courier always stands on the nav, so every authored member is admitted. */
export function scatterOnNav(world: SimWorld, at: Point, ...fallbacks: Point[]): Point {
  const clear = clearOnNav(world.systems.infected!.nav, 0.35);
  for (const to of fallbacks)
    for (let k = 0; k < 6; k++) {
      const p = { x: at.x + ((to.x - at.x) * k) / 6, z: at.z + ((to.z - at.z) * k) / 6 };
      if (findClear(p, { from: 0, to: 4, step: 0.5 }, clear)) return p;
    }
  return fallbacks.at(-1)!;
}
/** They shuffle about: so far from their place (m), a new spot every so many ticks, at this pace. */
const roam = { reachM: 1.6, everyTicks: 420, paceMs: 0.7 };

const unaware = (world: SimWorld, id: number): boolean => !!world.entities.get(id)?.infected?.scripted;

/** Gunfire does not draw those who stand about; a hit, and her coming close, do. */
export function installStreetResidents(world: SimWorld, all: () => readonly StreetResidents[] | undefined): void {
  const ai = world.systems.infected!;
  ai.events.on('order.interruption.considering', event => {
    if (event.type !== 'order.interruption.considering' || event.reason !== 'noise') return;
    if (all()?.some(street => street.idle.some(one => one.id === event.actorId))) ai.setOrderInterruptionHeld(event.actorId);
  });
}

/** The first `count` places of a pack's small groups, in the order of their turns. */
function packPlaces<P extends Point>(count: number, places: (cluster: number, size: number) => P[]): P[] {
  const all: P[] = [];
  for (let cluster = 0; all.length < count; cluster++) all.push(...places(cluster, l7TrickleSize(cluster)));
  return all.slice(0, count);
}
/** He keeps to the place he is in. */
function standAbout(street: StreetResidents, e: EntitySnapshot, alpha: boolean): void {
  const { x, z } = e.transform;
  street.idle.push({ id: e.id, x, z, alpha });
  e.infected!.scripted = { x, z };
}
/** The Alphas of a pack that are there already, and `count` of its small groups, stand about; `places`: where those come in. */
export function peopleStreet(
  world: SimWorld,
  group: number,
  count: number,
  places: (cluster: number, size: number) => Point[],
): StreetResidents {
  const ai = world.systems.infected!,
    street: StreetResidents = { group, turns: count, idle: [] };
  for (const e of ai.active) if (e.infected!.pack === group) standAbout(street, e, true);
  for (const at of packPlaces(count, places)) {
    const id = ai.spawn('infected.runner', at, { pack: group, state: 'idle', yaw: Math.PI });
    standAbout(street, world.entities.get(id)!, false);
  }
  return street;
}

/** One tick: who was hit or met her has his turn now, the others shuffle about. */
export function shuffleAbout(world: SimWorld, streets: readonly StreetResidents[] | undefined, press: (id: number) => void): void {
  const ai = world.systems.infected!;
  for (const street of streets ?? [])
    street.idle = street.idle.filter(one => {
      const e = world.entities.get(one.id);
      if (!e?.infected || e.health.current <= 0) return false;
      if (!unaware(world, one.id)) {
        press(one.id);
        return false;
      }
      const turn = Math.floor((world.tick + phaseOf(keyed(e), roam.everyTicks)) / roam.everyTicks),
        bearing = turn * 2.399963 + one.id,
        reach = roam.reachM * (0.4 + 0.2 * (turn % 4));
      const to = { x: one.x + dCos(bearing) * reach, z: one.z + dSin(bearing) * reach };
      if (ai.infectedNav.clear(to.x, to.z, e.combat!.radius)) e.infected.scripted = to;
      ai.setAuthoredOrder(one.id, { point: to, paceMs: roam.paceMs, hitPolicy: 'interrupt' });
      return true;
    });
}

/** The next of a street, at most `count`, have their turn; returns how many turns that took, the fallen counted in. */
export function takeTurns(world: SimWorld, street: StreetResidents, count: number, alpha: boolean, press: (id: number) => void): number {
  const turns = alpha ? count : Math.min(count, street.turns);
  if (!alpha) street.turns -= turns;
  for (const one of street.idle.filter(r => r.alpha === alpha).slice(0, turns)) {
    street.idle.splice(street.idle.indexOf(one), 1);
    const e = world.entities.get(one.id);
    world.systems.infected!.setAuthoredOrder(one.id, null);
    if (e?.infected) delete e.infected.scripted;
    press(one.id);
  }
  return turns;
}
