import { dropPath } from '../steering/route';
/**
 * Composition wiring for the actor systems of a district world: installs the infected system, combat and the NPC
 * systems (civilians, companion, traffic) together and rebuilds their navigation from the loaded colliders.
 */
import { SimPhase } from '../../core/EventBus';
import { InfectedSystem } from '../ai/infected/InfectedSystem';
import { Combat } from '../combat/Combat';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from './SimWorld';
import type { ScenarioDefinition } from '../district/loader';
import { Npcs } from '../npc/Npcs';
import type { DistrictWorld } from '../world/DistrictWorld';
import { inside } from '../../content/districts/validate';
import { isOutbreakDistrict } from '../../content/districts/types';
import { rulesOf } from '../level/levelRules';
/** Minimal campaign integration: assemble navigation from the loaded, decayed district colliders. */
export function installCampaignNpcs(world: SimWorld, carriedCompanion?: EntitySnapshot): void {
  const districts = world.systems.districts!;
  // Outbreak districts: systems + corgi only; the level's controller adds the people (its table row still sets the turn chain).
  const rules = rulesOf(districts.level).world;
  if (districts.districts.some(d => isOutbreakDistrict(d.id))) {
    installNpcSystems(world);
    if (rules.npcTable !== null) world.systems.npcs!.civilians.table = rules.npcTable;
    world.systems.npcs!.companion.spawn();
    return;
  }
  if (rules.safeCompanionCast === 'unarmed') {
    installNpcSystems(world);
    world.systems.combat!.setLoadout(['weapon.fists'], ['weapon.fists']);
    world.systems.npcs!.companion.forceSafe = true;
    world.systems.npcs!.companion.spawn();
    return;
  }
  if (rules.safeCompanionCast) {
    installNpcSystems(world);
    world.systems.npcs!.companion.forceSafe = true;
    // 'restored': the level restores its vehicle occupants first, then supplies a corgi for standalone starts.
    if (rules.safeCompanionCast === 'carried') {
      if (carriedCompanion?.companion) {
        const corgi = structuredClone(carriedCompanion);
        delete corgi.passengerOf;
        corgi.hidden = false;
        corgi.health.current = corgi.health.max;
        Object.assign(corgi.companion!, { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0 });
        world.entities.replace(corgi);
        world.systems.npcs!.companion.respawnNear();
      } else world.systems.npcs!.companion.spawn();
    }
    return;
  }
  if (rules.npcTable === null) return;
  installNpcSystems(world);
  const { min, max } = districts.nav;
  world.systems.npcs!.configure(rules.npcTable);
  world.systems.npcs!.companion.spawn();
  // W0/W1 ambient traffic is authored only on collision-safe street lanes.
  if (districts.composition.tier <= 1) {
    for (let z = min[1] + 5; z < max[1] - 5; z += 10) {
      const a = { x: min[0] + 5, z },
        b = { x: min[0] + 25, z };
      if (world.systems.infected!.nav.visible(a, b, 2) && !world.systems.npcs!.traffic.overlaps(a)) {
        world.systems.npcs!.traffic.spawn([a, b], districts.composition.tier === 1);
        break;
      }
    }
  }
}
/** Combat, infected brains and NPC systems on the loaded district colliders, without any population. */
export function installNpcSystems(world: SimWorld): void {
  const districts = world.systems.districts!;
  const { min, max } = districts.nav,
    walls = world.systems.chunks?.walls ?? campaignWalls(world);
  // Grid cells need room for the survivor's .45 m corner-steering clearance.
  const definition: ScenarioDefinition = {
    name: districts.composition.id,
    survivor: true,
    combat: true,
    infected: true,
    navigationClearance: 0.5,
    ground: { width: max[0] - min[0], depth: max[1] - min[1], center: { x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 } },
    player: { ...world.entities.get(1)!.transform },
    walls,
  };
  if (world.systems.chunks) definition.ground = world.systems.chunks.bounds();
  // Steering samples this boundary every 20 cm. Authored rectangular districts
  // need only range checks, preserving inside()'s inclusive minimum/exclusive maximum.
  const areas = rulesOf(districts.level).world.walkableAreas;
  const masks = districts.districts.map(d => {
    const p = d.layout.bounds;
    if (areas.length)
      return (x: number, z: number) =>
        areas.some(
          area =>
            x - d.origin[0] >= area.min[0] &&
            x - d.origin[0] < area.max[0] &&
            z - d.origin[1] >= area.min[1] &&
            z - d.origin[1] < area.max[1],
        );
    const rectangle =
      p.length === 5 &&
      p[0][0] === p[4][0] &&
      p[0][1] === p[4][1] &&
      ((p[0][0] === p[1][0] && p[1][1] === p[2][1] && p[2][0] === p[3][0] && p[3][1] === p[0][1]) ||
        (p[0][1] === p[1][1] && p[1][0] === p[2][0] && p[2][1] === p[3][1] && p[3][0] === p[0][0]));
    if (!rectangle) return (x: number, z: number) => inside([x - d.origin[0], z - d.origin[1]], p);
    const minX = Math.min(...p.map(v => v[0])),
      maxX = Math.max(...p.map(v => v[0]));
    const minZ = Math.min(...p.map(v => v[1])),
      maxZ = Math.max(...p.map(v => v[1]));
    return (x: number, z: number) => {
      x -= d.origin[0];
      z -= d.origin[1];
      return x >= minX && x < maxX && z >= minZ && z < maxZ;
    };
  });
  const mask = (x: number, z: number) => {
    for (const contains of masks) if (contains(x, z)) return true;
    return false;
  };
  // Bake the final footprint once. No navigation queries run in these constructors.
  world.systems.combat = new Combat(world, definition);
  world.systems.infected = new InfectedSystem(
    world,
    definition,
    world.systems.chunks ? null : areas.length && masks.length === 1 ? masks[0] : mask,
  );
  world.systems.npcs = new Npcs(world);
  if (world.systems.chunks) world.systems.infected.population.strict = true;
  world.events.on('sim.tick', () => world.systems.infected?.update(), SimPhase.ai);
  world.events.on('sim.tick', () => world.systems.npcs?.update(), SimPhase.ai);
}

function campaignWalls(world: SimWorld, districts: DistrictWorld = world.systems.districts!): NonNullable<ScenarioDefinition['walls']> {
  const walls: NonNullable<ScenarioDefinition['walls']> = [];
  for (const d of districts.districts)
    for (const c of d.decay.colliders
      .filter(c => !c.walkable)
      .map(c => c.aabb)
      .concat(d.blockers)) {
      const x = (c.min[0] + c.max[0]) / 2 + d.origin[0],
        z = (c.min[2] + c.max[2]) / 2 + d.origin[1];
      // Raised roads retain their wrecks as route obstacles. The ordinary ground
      // height cutoff would otherwise steer followers straight into those hulls.
      const floor = c.min[1] >= 1.8 ? districts.groundHeight(x, z) : 0;
      const raised = floor > 1.8 && c.min[1] < floor + 1.8 && c.max[1] > floor + 0.05;
      walls.push({
        ...(c.navBlocker || raised ? { navBlocker: true } : {}),
        ...(c.navOnly ? { navOnly: true } : {}),
        ...(c.navFootprint
          ? { navFootprint: { ...c.navFootprint, x: c.navFootprint.x + d.origin[0], z: c.navFootprint.z + d.origin[1] } }
          : {}),
        x,
        z,
        y: (c.min[1] + c.max[1]) / 2,
        halfX: (c.max[0] - c.min[0]) / 2,
        halfZ: (c.max[2] - c.min[2]) / 2,
        halfY: (c.max[1] - c.min[1]) / 2,
      });
    }
  for (const c of districts.boundaries)
    walls.push({
      ...(c.navBlocker ? { navBlocker: true } : {}),
      x: (c.min[0] + c.max[0]) / 2,
      z: (c.min[2] + c.max[2]) / 2,
      y: (c.min[1] + c.max[1]) / 2,
      halfX: (c.max[0] - c.min[0]) / 2,
      halfZ: (c.max[2] - c.min[2]) / 2,
      halfY: (c.max[1] - c.min[1]) / 2,
    });
  return walls;
}
/** Refresh collision and paths after E10 swaps decay; W2+ parks ambient traffic. */
export function rebuildNpcNavigation(world: SimWorld): void {
  if (!world.systems.npcs || !world.systems.infected || !world.systems.districts) return;
  const walls = world.systems.combat!.definition.walls!;
  walls.splice(0, walls.length, ...campaignWalls(world));
  world.systems.combat!.query.invalidate();
  world.systems.infected.nav.rebake();
  if (world.systems.infected.infectedNav !== world.systems.infected.nav) world.systems.infected.infectedNav.rebake();
  for (const e of world.entities.iterate()) {
    const brain = e.civilian ?? e.escort ?? e.companion ?? e.infected;
    if (brain) {
      dropPath(brain, 'path');
      brain.goal = -1;
    }
    if (e.traffic) {
      if (world.systems.districts.composition.tier > 1) {
        e.traffic.speed = e.traffic.desired = 0;
        e.traffic.stopped = true;
        e.traffic.panic = false;
      } else {
        e.traffic.panic = world.systems.districts.composition.tier === 1;
        e.traffic.desired = e.traffic.panic ? 9 : 6;
      }
    }
  }
}
