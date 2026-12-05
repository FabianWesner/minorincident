/**
 * L8 zoo preparation: the survivor group, the visitors and the animals placed at level start. Functions of the
 * LevelEightZoo controller (src/levels/L8/LevelEightZoo.ts).
 */
import { dCos, dSin } from '../../../core/deterministicMath';
import { policeAllies } from '../../../data/allyRoster';
import type { Point, EnclosureSpecies } from '../../../sim/npc/types';
import { Outbreak } from '../../../sim/outbreak/Outbreak';
import { zooStaffLook } from '../data/zooStaff';
import { readyCarriedAlly } from '../../../sim/outbreak/Allies';
import { allyState } from '../../../sim/npc/types';
import type { LevelEightZoo } from '../LevelEightZoo';
import { campaignHandedOverSurvivors } from '../../../sim/progression/Campaign';

/** The carried L7 group (or twelve standalone survivors) unloads at the arrival plaza. */
export function prepareGroup(controller: LevelEightZoo, outbreak: Outbreak): void {
  const w = controller.w,
    s = controller.state;
  const carried = w.carriedSurvivors ?? campaignHandedOverSurvivors(w.systems.progression?.campaign);
  const start = controller.mission.def.anchors.arrival;
  for (let i = 0; i < (carried?.length ?? 12); i++) {
    const source = carried?.[i];
    if (source && (source.health.current <= 0 || source.infected || source.infection)) continue;
    const at = controller.point({ x: start.x + ((i % 3) - 1) * 1.2, z: start.z - 3 - Math.floor(i / 3) * 1.2 });
    const e = source ? structuredClone(source) : w.entities.get(outbreak.spawnPedestrian(at, { role: 'cashier' }))!;
    if (source) {
      if (w.entities.get(e.id)) throw new Error(`L8 incoming survivor collision: ${e.id}`);
      w.entities.replace(e);
    }
    Object.assign(e.transform, { ...at, y: 0.7 });
    e.hidden = false;
    delete e.passengerOf;
    const c = e.civilian!;
    c.path = [];
    c.goal = -1;
    c.pauseUntil = 0;
    c.story = null;
    delete c.floorY;
    // Hours pass between levels: recover health and unload into the new level's clock.
    e.health.current = e.health.max;
    c.state = 'calm';
    c.entered = w.tick;
    c.until = 0;
    c.knockedUntil = 0;
    if (c.panic) c.panic.target = null;
    // Recovery also expires effects whose timestamps belong to L7's clock.
    if (e.combat) {
      e.combat.staggerUntil = 0;
      e.combat.attacking = false;
      e.combat.statuses.length = 0;
      delete e.combat.reaction;
    }
    readyCarriedAlly(e, w.tick);
    c.survivor = {
      key: c.survivor?.key ?? `zoo-carried-${i}`,
      slot: i,
      leader: 1,
      mode: 'follow',
      cover: false,
      injured: c.survivor?.injured ?? c.panic?.walkSpeed === 1.4,
      waitAt: 0,
      foundAt: w.tick,
    };
    s.roster.push(e.id);
    w.solids.admit(e, 'l8.roster.arrival');
  }
}

/** Zoo visitors around the plaza centres. */
export function prepareVisitors(controller: LevelEightZoo, outbreak: Outbreak): void {
  const w = controller.w,
    s = controller.state;
  const centres: Point[] = [
    { x: -60, z: 0 },
    { x: 60, z: 0 },
    { x: -30, z: -64 },
    { x: -45, z: 64 },
    { x: 24, z: 64 },
  ];
  for (let i = 0; i < 30; i++) {
    const at = controller.point({ x: centres[i % 5].x + (Math.floor(i / 5) - 2) * 1.3, z: centres[i % 5].z });
    const target = controller.point({ x: at.x + 2, z: at.z + 2 });
    const soldier = i >= 20 && i < 26,
      staff = i >= 26;
    const id = outbreak.spawnPedestrian(at, {
      ...(staff ? zooStaffLook(i - 26) : {}),
      role: soldier ? 'soldier' : staff ? zooStaffLook(i - 26).role : 'cashier',
      model: soldier ? 'npc.national-guard' : staff ? zooStaffLook(i - 26).model : undefined,
      child: i === 18 || i === 19,
      handProp: soldier ? 'rifle' : staff ? zooStaffLook(i - 26).handProp : null,
      waypoints: [at, target],
      faces: [target, at],
    });
    if (soldier) {
      w.entities.get(id)!.civilian!.ally = { ...allyState('soldier', at), gun: { ...policeAllies.gun }, weapon: 'rifle' };
      s.guards.push(id);
    }
  }
}

/** The arena animals and the flamingo flock in their enclosures. */
export function prepareAnimals(controller: LevelEightZoo): void {
  const w = controller.w,
    s = controller.state,
    civilians = w.systems.npcs!.civilians;
  const species: EnclosureSpecies[] = ['lion', 'gorilla', 'elephant', 'zebra', 'zebra', 'flamingo', 'flamingo', 'flamingo'];
  const offsets = new Map<EnclosureSpecies, number>();
  for (const speciesId of species) {
    const anchor = controller.mission.def.anchors[`animal-${speciesId}`],
      offset = offsets.get(speciesId) ?? 0;
    offsets.set(speciesId, offset + 1);
    const radius = speciesId === 'elephant' ? 1.3 : 0.9;
    // Keep the calm animals at their public-facing enclosure fences so the keeper's boulevard route passes them.
    const compact = speciesId === 'lion' || speciesId === 'gorilla' || speciesId === 'zebra';
    const gateSideZ = speciesId === 'flamingo' ? 12.5 : compact ? (anchor.z < 0 ? 8 : -8) : anchor.z < 0 ? 18 : -18;
    const gateX = speciesId === 'flamingo' ? 0 : Math.sign(anchor.x) * (compact ? 60 : 45);
    const at = controller.point({ x: gateX + offset * 2, z: anchor.z + gateSideZ }, radius);
    const phase = offset + species.indexOf(speciesId);
    const routineRadius = speciesId === 'flamingo' ? 0.4 : 1.4;
    const waypoints = Array.from({ length: 4 }, (_, n) => ({
      x: at.x + dCos(((phase + n) * Math.PI) / 2) * routineRadius,
      z: at.z + dSin(((phase + n) * Math.PI) / 2) * routineRadius,
    }));
    s.animals.push(civilians.spawn('cashier', at, { enclosureAnimal: speciesId, waypoints }));
  }
}
