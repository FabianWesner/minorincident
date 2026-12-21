import { readFileSync, readdirSync } from 'node:fs';
import { compositions } from '../../../src/content/compositions';
import { renderedGround } from '../../helpers/groundGap';
import { describe, expect, test, vi } from 'vitest';
import { levelIds, levelsAfter } from '../../../src/sim/level/level';
import { preset } from '../../../src/sim/progression/Campaign';
import physicsAssets from '../../../src/data/physicsAssets';
import { l4, l4Route, l4ConvoyStations, l4ConvoyPose } from '../../../src/levels/L4/data';
import { l7Departure } from '../../../src/levels/L7/data';
import { emptyInput } from '../../../src/core/InputFrame';
import { bicycleGeometry } from '../../../src/data/bicycleGeometry';
import { l4PerimeterWalls } from '../../../src/levels/L4/perimeter';
import { oracle, obbHitsAabb } from './oracles';
import { markerAnchor } from '../../../src/presentation/markerAnchor';
import { loadLevel } from './world';
import { morningSweep } from './morning';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { highwayPoint } from '../../../src/content/districts/highwayRamp';
import { inside } from '../../../src/content/districts/validate';
import { ObjectiveMarker } from '../../../src/render/ObjectiveMarker';
import { objectiveText } from '../../../src/presentation/objectiveText';
import { l2TruckPath } from '../../../src/levels/L2/data';
import { vehicleDef } from '../../../src/data/vehicles';
import { findDoorway } from '../../../src/levels/L1/doorRoute';
import { l1Of } from '../../../src/levels/L1/access';
import { testInternals as missionInternals } from '../../../src/sim/missions/Mission';
import { testInternals as markerInternals } from '../../../src/render/ObjectiveMarker';
import { testInternals as bicycleInternals } from '../../../src/sim/vehicles/Bicycle';

const layouts = new Map(
  readdirSync('public/assets/layouts')
    .filter(x => x.endsWith('.layout.json'))
    .map(x => [x.slice(0, -12), JSON.parse(readFileSync(`public/assets/layouts/${x}`, 'utf8')) as DistrictLayout]),
);

function l7BusStaticHits(world: Awaited<ReturnType<typeof loadLevel>>): string[] {
  const bus = physicsAssets['veh.evac-bus'].boxes[0]!,
    hits = new Set<string>();
  for (const district of world.systems.districts!.districts)
    for (const p of district.decay.placements) {
      if (p.decor) continue;
      const boxes = physicsAssets[(p.collisionId ?? p.assetId) as keyof typeof physicsAssets]?.boxes;
      const aabbs = boxes?.length
        ? boxes.map(box => {
            const corners = [
              [box.min[0], box.min[2]],
              [box.min[0], box.max[2]],
              [box.max[0], box.min[2]],
              [box.max[0], box.max[2]],
            ].map(([x, z]) => [
              p.position[0] + (Math.cos(p.yaw) * x + Math.sin(p.yaw) * z) * p.scale[0] + district.origin[0],
              p.position[2] + (-Math.sin(p.yaw) * x + Math.cos(p.yaw) * z) * p.scale[2] + district.origin[1],
            ]);
            const xs = corners.map(point => point[0]),
              zs = corners.map(point => point[1]);
            return {
              min: [Math.min(...xs), p.position[1] + box.min[1] * p.scale[1], Math.min(...zs)],
              max: [Math.max(...xs), p.position[1] + box.max[1] * p.scale[1], Math.max(...zs)],
            };
          })
        : [
            {
              min: [p.visualAabb.min[0] + district.origin[0], p.visualAabb.min[1], p.visualAabb.min[2] + district.origin[1]],
              max: [p.visualAabb.max[0] + district.origin[0], p.visualAabb.max[1], p.visualAabb.max[2] + district.origin[1]],
            },
          ];
      for (const box of aabbs)
        for (let x = l7Departure.lane.fromX; x <= l7Departure.lane.toX; x += 0.1) {
          if (
            obbHitsAabb(
              x,
              l7Departure.lane.z,
              0,
              (bus.max[0] - bus.min[0]) / 2,
              (bus.max[2] - bus.min[2]) / 2,
              bus.min[1] + 0.7,
              bus.max[1] + 0.7,
              box,
            )
          ) {
            hits.add(`${p.id} (${p.assetId})`);
            break;
          }
        }
    }
  return [...hits];
}

describe('automatic regression invariants', () => {
  test('3 @nightly scripted actors: all initial cast, depot clerk and lab technician persist until their scripted exits', async () => {
    // Keep the low-tier sweep in this existing actor fixture; the high tier runs in its own worker file.
    for (const level of levelIds) {
      const result = await morningSweep(level, 'low');
      expect(result.seats, `${level}/low: every seated pose has authored support`).toEqual([]);
      expect(result.actors, `${level}/low: scripted cast persists: ${JSON.stringify(result.cast)}`).toEqual([]);
      console.log(`[qa:invariants] morning ${level}/low: 5400 frames, seats and actors PASS`);
    }
    const world = await loadLevel('L1', 1),
      mission = world.systems.missions!;
    // Run the same L1 story controller used by the depot trigger.
    l1Of(mission)!.story.pickup();
    const clerkId = mission.state.l1!.clerkId!,
      clerkHome = { ...mission.state.l1!.clerkRoute![0] };
    const missing = new Set<string>();
    let seen = false;
    for (let i = 0; i < 180 * 60; i++) {
      world.update();
      const state = world.systems.missions?.state.l1,
        id = state?.clerkId;
      if (state?.beat?.id === 'pickup') {
        const actor = world.entities.get(id ?? 0);
        if (actor && seen && process.env.QA_INVARIANTS_BREAK === 'actors') actor.hidden = true;
        if (actor && !actor.pendingAdmission && !actor.hidden) seen = true;
        const home = state.clerkRoute?.[0],
          atScriptedExit =
            actor?.civilian?.story?.clip === 'npc-walk' &&
            !!home &&
            Math.hypot(actor.transform.x - home.x, actor.transform.z - home.z) < 0.5;
        if (seen && oracle.actor({ inScriptedScene: !atScriptedExit, exists: !!actor, hidden: !!actor?.hidden }))
          missing.add(
            `tick ${world.tick}: clerk ${id ?? 'missing'} ${actor ? `hidden=${actor.hidden}, pending=${!!actor.pendingAdmission}, pos=${actor.transform.x.toFixed(2)},${actor.transform.z.toFixed(2)}` : 'entity missing'}`,
          );
      }
      if (state?.beatsDone?.includes('pickup') && !state.beat) break;
    }
    const clerkEnd = world.entities.get(clerkId),
      pickupDone = mission.state.l1!.beatsDone?.includes('pickup');
    const returnedM = clerkEnd ? Math.hypot(clerkEnd.transform.x - clerkHome.x, clerkEnd.transform.z - clerkHome.z) : Infinity;
    world.dispose();
    expect(seen, 'P1-109: clerk becomes visible during the scripted exchange').toBe(true);
    expect(pickupDone, 'clerk scene reaches its authored exit').toBe(true);
    expect(returnedM, 'clerk physically returns to the depot before the scene ends').toBeLessThanOrEqual(0.5);
    expect([...missing], 'P1-109: actor must remain until the scripted exit').toEqual([]);
    expect(mission.def.steps.length).toBeGreaterThan(0);
    const lab = await loadLevel('L1', 1);
    try {
      const m = lab.systems.missions!,
        state = m.state.l1!,
        player = lab.entities.get(1)!;
      for (const [id, step] of Object.entries(m.state.steps))
        step.status = id === 'deliver' ? 'active' : id === 'pickup' ? 'completed' : 'pending';
      state.carrying = true;
      Object.assign(player.transform, m.def.anchors['lab-door']);
      lab.physics.playerBody!.setTranslation(player.transform, true);
      lab.physics.playerBody!.setNextKinematicTranslation(player.transform);
      const id = state.techId,
        doorway = findDoorway(lab, 'bld.clinic-annex', m.def.anchors['lab-exit-front']);
      let shown = false;
      for (let i = 0; i < 120 * 60 && !state.delivered; i++) {
        lab.applyInput({ ...emptyInput(), interact: i === 0 }, 'keyboard');
        lab.update();
        const actor = lab.entities.get(id);
        if (state.handoverAt && actor && !actor.pendingAdmission && !actor.hidden) shown = true;
        const outside =
          !doorway ||
          (!!actor && (actor.transform.x - doorway.door.x) * doorway.out.x + (actor.transform.z - doorway.door.z) * doorway.out.z > 0.05);
        // Interior occlusion before emergence / after crossing back through the door is a scripted entrance/exit.
        // A missing entity, or a hidden exterior actor during either walking leg or the handover, is a regression.
        if (state.handoverAt && !state.delivered && (!actor || (outside && actor.hidden)))
          missing.add(`technician ${id} disappeared at tick ${lab.tick}`);
      }
      expect(shown, 'technician visible during handover').toBe(true);
      expect(state.delivered, 'technician reaches scripted return/door exit').toBe(true);
      const returned = lab.entities.get(id),
        home = m.def.anchors['lab-tech-spawn'];
      expect(
        returned && Math.hypot(returned.transform.x - home.x, returned.transform.z - home.z),
        'technician physically returns inside before handover ends',
      ).toBeLessThanOrEqual(0.5);
      expect([...missing].slice(0, 20), `actors invariant: ${missing.size} missing frames`).toEqual([]);
    } finally {
      lab.dispose();
    }
  }, 480_000);

  test('L4 vehicles: scripted route and stop poses have no overlap with active registered solids', async () => {
    const layout = layouts.get('D-FAIR')!,
      solids = layout.colliders
        .filter(c => !c.walkable && /^(bld\.|prop\.(?:.*fence|.*barrier)|l4-)/.test(c.id) && !c.id.includes('hedge'))
        .map(c => ({ id: c.id, aabb: c.aabb }));
    for (const wall of l4PerimeterWalls)
      solids.push({
        id: wall.id,
        aabb: {
          min: [wall.x - wall.halfX, wall.y - wall.halfY, wall.z - wall.halfZ],
          max: [wall.x + wall.halfX, wall.y + wall.halfY, wall.z + wall.halfZ],
        },
      });
    const tank = physicsAssets['veh.tank'];
    const samples: {
      id: string;
      x: number;
      z: number;
      yaw: number;
      box?: { min: number[]; max: number[] };
      baseY?: number;
      vehicleId?: string;
    }[] = [];
    for (let i = 1; i < l4.tank.path.length; i++) {
      const [x0, z0] = l4.tank.path[i - 1],
        [x1, z1] = l4.tank.path[i],
        length = Math.hypot(x1 - x0, z1 - z0),
        yaw = -Math.atan2(z1 - z0, x1 - x0);
      for (let d = 0; d <= length; d += 0.25)
        samples.push({ id: `tank-route-${i}-${d.toFixed(2)}`, x: x0 + ((x1 - x0) * d) / length, z: z0 + ((z1 - z0) * d) / length, yaw });
    }
    const stop = l4.tank.path.at(-1)!;
    // The hull turns while firing at the hold pose: check its full swept rotation as well as the approach tangent.
    for (let a = 0; a < 24; a++) samples.push({ id: `tank-stop-${a}`, x: stop[0], z: stop[1], yaw: (a * Math.PI) / 12 });
    const route = l4Route(),
      stations = l4ConvoyStations(route.length);
    for (const [i, vehicle] of l4.convoy.vehicles.entries()) {
      for (const box of physicsAssets[vehicle.asset as keyof typeof physicsAssets].boxes) {
        for (let s = stations.start[i]; s <= stations.end[i]; s += 0.25)
          samples.push({ id: `convoy-${vehicle.id}-${s.toFixed(2)}`, ...l4ConvoyPose(route, s, i, stations.end[i]), box, baseY: 0.7 });
        const parked = l4ConvoyPose(route, stations.end[i], i, stations.end[i]);
        samples.push({ id: `convoy-${vehicle.id}-stop`, ...parked, box, baseY: 0.7 });
      }
    }
    for (const v of layout.placements.filter(p => p.assetId.startsWith('veh.'))) {
      const physical = physicsAssets[v.assetId as keyof typeof physicsAssets];
      for (const [i, b] of physical?.boxes.entries() ?? []) {
        const lx = (b.min[0] + b.max[0]) / 2,
          lz = (b.min[2] + b.max[2]) / 2;
        samples.push({
          id: `${v.id}-box-${i}`,
          x: v.position[0] + Math.cos(v.yaw) * lx + Math.sin(v.yaw) * lz,
          z: v.position[2] - Math.sin(v.yaw) * lx + Math.cos(v.yaw) * lz,
          yaw: v.yaw,
          box: b,
          baseY: v.position[1],
          vehicleId: v.id,
        });
      }
    }
    const conflicts = new Set<string>();
    for (const pose of samples)
      for (const solid of solids)
        for (const box of pose.box ? [pose.box] : tank.boxes) {
          // The perimeter and its physics wall are created after the convoy parks; the route intentionally crosses the east gate before then.
          if (pose.id.startsWith('convoy-') && !pose.id.endsWith('-stop') && solid.id.startsWith('l4-perimeter-')) continue;
          if (pose.vehicleId === solid.id) continue;
          // Layout collision boxes are in district-local coordinates; tank route coordinates share D-FAIR origin.
          const isTank = pose.id.startsWith('tank-');
          const halfX = (box.max[0] - box.min[0]) / 2,
            halfZ = (box.max[2] - box.min[2]) / 2;
          const baseY = pose.baseY ?? (isTank ? 0.7 : 0),
            vertical = [box.min[1] + baseY, box.max[1] + baseY];
          const lx = pose.vehicleId ? 0 : (box.min[0] + box.max[0]) / 2,
            lz = pose.vehicleId ? 0 : (box.min[2] + box.max[2]) / 2;
          const x = pose.x + Math.cos(pose.yaw) * lx + Math.sin(pose.yaw) * lz,
            z = pose.z - Math.sin(pose.yaw) * lx + Math.cos(pose.yaw) * lz;
          if (oracle.vehicle(obbHitsAabb(x, z, pose.yaw, halfX, halfZ, vertical[0], vertical[1], solid.aabb)))
            conflicts.add(
              `${pose.id.startsWith('convoy-truck-2-stop') ? pose.id : pose.id.split('-').slice(0, 3).join('-')} overlaps ${solid.id}`,
            );
        }
    expect(
      [...conflicts].filter(c => c.startsWith('convoy-truck-2-stop') && c.includes('l4-perimeter')),
      'PO 2026-11-08: the parked cargo truck hull and physics collider clear the wall/sign',
    ).toEqual([]);
    expect(
      [...conflicts].filter(c => /^(?:convoy|tank)-/.test(c)),
      'L4 scripted truck and tank paths clear their active registered solids',
    ).toEqual([]);
    const world = await loadLevel('L1', 1);
    try {
      const bike = world.systems.vehicles!.bicycle.entity!,
        player = world.entities.get(1)!;
      const obstacles = world.systems.districts!.districts.flatMap(d =>
        d.decay.colliders
          .filter(c => !c.walkable && /bld\.|fence|barrier/.test(c.id) && !/hedge/.test(c.id))
          .map(c => ({
            id: c.id,
            aabb: {
              min: [c.aabb.min[0] + d.origin[0], c.aabb.min[1], c.aabb.min[2] + d.origin[1]],
              max: [c.aabb.max[0] + d.origin[0], c.aabb.max[1], c.aabb.max[2] + d.origin[1]],
            },
          })),
      );
      const points = [
        [-70.5, 46.99],
        ...world.systems.vehicles!.bicycle.parkPoints.map(p => [p.x, p.z]),
        ...world.systems.vehicles!.bicycle.noBikeZones.flatMap(zone => zone.polygon.map(p => [p.x, p.z])),
      ];
      for (const [x, z] of points)
        for (let a = 0; a < 8; a++) {
          const heading = (a * Math.PI) / 4;
          if (!world.systems.infected!.nav.clear(x, z, 0.35, false, bike.id) || world.systems.vehicles!.bicycle.inNoBikeZone({ x, z }))
            continue;
          Object.assign(player.transform, { x, z });
          Object.assign(bike.bicycle!, { heading, mounted: true, lockUntil: 0 });
          Object.assign(bike.transform, { x, z, y: world.systems.districts!.pavingHeight(x, z), yaw: -heading });
          Object.assign(bicycleInternals(world.systems.vehicles!.bicycle!), {
            lastOutside: { x, z },
            mountedInPark: false,
          });
          world.systems.vehicles!.bicycle.filter({ ...emptyInput(), interact: true });
          if (bike.bicycle!.mounted) {
            conflicts.add(`bike at ${x},${z}: dismount failed`);
            continue;
          }
          const p = bike.transform,
            centre = (bicycleGeometry.minX + bicycleGeometry.maxX) / 2;
          for (const solid of obstacles) {
            if (
              obbHitsAabb(
                p.x + Math.cos(p.yaw) * centre,
                p.z - Math.sin(p.yaw) * centre,
                p.yaw,
                (bicycleGeometry.maxX - bicycleGeometry.minX) / 2,
                bicycleGeometry.halfWidth,
                p.y,
                p.y + bicycleGeometry.height,
                solid.aabb,
              )
            )
              conflicts.add(`bike park at ${x},${z}/${a} intersects ${solid.id}`);
            if (/fence|barrier/.test(solid.id)) {
              const dx = p.x - x,
                dz = p.z - z,
                length = Math.hypot(dx, dz);
              if (length > 0.1 && obbHitsAabb((x + p.x) / 2, (z + p.z) / 2, -Math.atan2(dz, dx), length / 2, 0.001, 0.1, 1, solid.aabb))
                conflicts.add(`bike park at ${x},${z}/${a} crossed ${solid.id}`);
            }
          }
        }
    } finally {
      world.dispose();
    }
    const l7world = await loadLevel('L7', 1);
    try {
      const box = physicsAssets['veh.evac-bus'].boxes[0];
      for (const district of l7world.systems.districts!.districts)
        for (const solid of district.decay.colliders.filter(c => !c.walkable && /bld\.|fence|barrier/.test(c.id) && !/hedge/.test(c.id))) {
          const aabb = {
            min: [solid.aabb.min[0] + district.origin[0], solid.aabb.min[1], solid.aabb.min[2] + district.origin[1]],
            max: [solid.aabb.max[0] + district.origin[0], solid.aabb.max[1], solid.aabb.max[2] + district.origin[1]],
          };
          for (let x = l7Departure.lane.fromX; x <= l7Departure.lane.toX; x += 0.25)
            if (
              obbHitsAabb(
                x,
                l7Departure.lane.z,
                0,
                (box.max[0] - box.min[0]) / 2,
                (box.max[2] - box.min[2]) / 2,
                box.min[1] + 0.7,
                box.max[1] + 0.7,
                aabb,
              )
            ) {
              conflicts.add(`L7 bus route overlaps ${solid.id}`);
              break;
            }
        }
      expect(l7BusStaticHits(l7world), 'L7 HIGH: the complete bus sweep clears every resolved static placement').toEqual([]);
      const l7low = await loadLevel('L7', 1, 'low');
      try {
        expect(l7BusStaticHits(l7low), 'L7 LOW: the complete bus sweep clears every resolved static placement').toEqual([]);
      } finally {
        l7low.dispose();
      }
    } finally {
      l7world.dispose();
    }
    const l2world = await loadLevel('L2', 1);
    try {
      const truck = vehicleDef('vehicle.fire-engine'),
        shape = { min: [-truck.length / 2, -0.3, -truck.width / 2], max: [truck.length / 2, 0.3, truck.width / 2] };
      // Every static solid, street furniture included (l2-fire-engine 12-16: a bench, lamp or bin on the route holds the truck).
      for (const district of l2world.systems.districts!.districts)
        for (const solid of district.decay.colliders.filter(c => !c.walkable)) {
          const aabb = {
            min: [solid.aabb.min[0] + district.origin[0], solid.aabb.min[1], solid.aabb.min[2] + district.origin[1]],
            max: [solid.aabb.max[0] + district.origin[0], solid.aabb.max[1], solid.aabb.max[2] + district.origin[1]],
          };
          for (const p of l2TruckPath)
            if (
              obbHitsAabb(
                p.x,
                p.z,
                p.yaw,
                (shape.max[0] - shape.min[0]) / 2,
                (shape.max[2] - shape.min[2]) / 2,
                shape.min[1] + 0.7,
                shape.max[1] + 0.7,
                aabb,
              )
            ) {
              conflicts.add(`L2 truck route overlaps ${solid.id}`);
              break;
            }
        }
    } finally {
      l2world.dispose();
    }
    expect([...conflicts].slice(0, 30), `vehicles invariant: route, stop and dismount intersections (${conflicts.size})`).toEqual([]);
  });

  test('6 objectives: every mission step has a visible destination marker or explicit HUD-only rule', async () => {
    const violations: string[] = [];
    for (const id of levelIds) {
      const world = await loadLevel(id, 1),
        mission = world.systems.missions!;
      const marker = new ObjectiveMarker(world);
      for (const step of mission.def.steps) {
        // Select this step independently; a convoy's initial lock is not the quartermaster/bar step's state.
        // The same holds for its opening beat, which hides the HUD and the marker on purpose.
        world.storyLock = null;
        if (mission.controller?.story) vi.spyOn(mission.controller, 'story').mockReturnValue(null);
        const state = mission.state.steps;
        for (const def of mission.def.steps) state[def.id].status = def.id === step.id ? 'pending' : 'completed';
        const internals = missionInternals(mission);
        internals.markerObjective = null;
        internals.pendingMarker = null;
        const start = vi.spyOn(internals, 'satisfied').mockReturnValue(true);
        internals.activate();
        start.mockRestore();
        const hasMarkerAnchor = !!mission.def.anchors[step.anchor];
        if (!hasMarkerAnchor) violations.push(`${id}/${step.id}: missing anchor`);
        if (!objectiveText(mission, step.text).trim()) violations.push(`${id}/${step.id}: missing objective text`);
        const override = step.onStart?.find(a => a.kind === 'marker');
        const expectedMarker = override?.kind === 'marker' ? override.anchor : step.waypoint === false ? null : step.anchor;
        if (mission.state.marker !== expectedMarker)
          violations.push(`${id}/${step.id}: marker ${mission.state.marker} should be ${expectedMarker}`);
        const markerResolves = step.waypoint === false || !!markerAnchor(mission);
        if (
          oracle.objective({
            markerVisible: markerResolves,
            visibleAtMs: 0,
            hudVisible: mission.state.steps[step.id].status === 'active',
            text: objectiveText(mission, step.text),
          })
        )
          violations.push(`${id}/${step.id}: no readable objective or state-visible waypoint in the start tick`);
        if (step.waypoint !== false) {
          const ring = markerInternals(marker).ring;
          const anchorRadius = markerAnchor(mission)?.radius;
          for (const zoom of [1, 1.5]) {
            marker.update(false, zoom);
            if (!marker.visible) violations.push(`${id}/${step.id}: actual ObjectiveMarker suppressed at activation`);
            const worldRadius = ring.scale.x * marker.scale.x * (ring.geometry.parameters.radius + ring.geometry.parameters.tube);
            if (anchorRadius !== undefined && Math.abs(worldRadius - anchorRadius) > 1e-6) {
              violations.push(
                `${id}/${step.id}: rendered ring radius ${worldRadius} at zoom ${zoom} should match trigger radius ${anchorRadius}`,
              );
            }
          }
          // A pull-back is presentation state, so it must not remove guidance while any waypoint objective is active.
          // Apply the same 120-tick overlay to every step, including the known P1-114 checkpoint.
          for (let tick = 0; tick <= 120; tick++) {
            marker.update(true);
            world.tick++;
          }
          if (!marker.visible || process.env.QA_INVARIANTS_BREAK === 'objectives')
            violations.push(`${id}/${step.id}: objective marker hidden beyond 2 s during camera pull-back`);
        }
      }
      marker.dispose();
      world.dispose();
    }
    const l5world = await loadLevel('L5', 1),
      l5mission = l5world.systems.missions!;
    try {
      l5mission.completeObjective('emerge');
      for (let tick = 0; tick < 11 * 60; tick++) l5world.update();
      const search = l5mission.def.steps.find(step => l5mission.state.steps[step.id].status === 'active');
      // Q-302 (PO 10-31): transient sound captions guide the search; no persistent waypoint marks a hiding place.
      if (search?.waypoint !== false || l5mission.state.marker != null)
        violations.push('L5/look: hiding places must have no search waypoint');
      if (
        oracle.objective({
          markerVisible: true,
          visibleAtMs: 0,
          hudVisible: search?.id === 'look',
          text: search ? objectiveText(l5mission, search.text) : '',
        })
      )
        violations.push('L5/look: search requires readable objective text');
      for (const key of ['rosa', 'sam'] as const) {
        const anchor = l5mission.def.anchors[`l5-ring-${key}`];
        if (!anchor) {
          violations.push(`L5/${key}: missing search trigger anchor`);
          continue;
        }
        if (!l5world.trapRescue?.reachable(anchor.x, anchor.z)) violations.push(`L5/${key}: search spot is not reachable`);
      }
    } finally {
      l5world.dispose();
    }
    expect(violations, 'P1-114: objective routes and marker anchors must exist').toEqual([]);
    for (const level of levelsAfter('L1')) {
      const save = preset(`${level}-default`);
      expect(save.unlockedLevel, `cold-load preset ${level}`).toBe(level);
    }
  }, 300_000);

  test('7 walkable ground: every authored and rendered walkable surface edge follows sim ground within 3 cm', async () => {
    const errors: string[] = [];
    for (const level of levelIds) {
      const world = await loadLevel(level, 1);
      for (const district of world.systems.districts!.districts)
        for (const col of district.decay.colliders) {
          if (!col.walkable || col.aabb.max[1] < 0.05 || col.id.includes('/highway-')) continue;
          const x = (col.aabb.min[0] + col.aabb.max[0]) / 2 + district.origin[0],
            z = (col.aabb.min[2] + col.aabb.max[2]) / 2 + district.origin[1];
          // Stacked paving/supports have one exposed top: the lower slab isn't the drawn walking surface.
          const local = [x - district.origin[0], z - district.origin[1]] as [number, number];
          // DistrictWorld expands walkable supports by 3 cm to close tiled slab seams; use the same support envelope.
          const seam = 0.03,
            drawnY = Math.max(
              col.aabb.max[1],
              ...district.decay.colliders
                .filter(
                  c =>
                    c.walkable &&
                    !c.rampSurface &&
                    local[0] >= c.aabb.min[0] - seam &&
                    local[0] <= c.aabb.max[0] + seam &&
                    local[1] >= c.aabb.min[2] - seam &&
                    local[1] <= c.aabb.max[2] + seam,
                )
                .map(c => c.aabb.max[1]),
              ...district.layout.surfaces.filter(s => inside(local, s.polygon)).map(s => s.height ?? 0),
            );
          const simY = world.systems.districts!.pavingHeight(x, z);
          if (oracle.ground({ drawnY, simY })) errors.push(`${level}/${district.id}/${col.id}: ${simY.toFixed(2)} vs ${drawnY.toFixed(2)}`);
        }
      for (const district of world.systems.districts!.districts) {
        // Sample every drawn surface route: 0.5 m around its boundary and through its centroid.
        for (const surface of district.layout.surfaces)
          for (let i = 0; i < surface.polygon.length; i++) {
            const a = surface.polygon[i],
              b = surface.polygon[(i + 1) % surface.polygon.length],
              n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.5));
            const cx = surface.polygon.reduce((sum, p) => sum + p[0], 0) / surface.polygon.length,
              cz = surface.polygon.reduce((sum, p) => sum + p[1], 0) / surface.polygon.length;
            for (let j = 0; j <= n; j++) {
              const edgeX = a[0] + ((b[0] - a[0]) * j) / n,
                edgeZ = a[1] + ((b[1] - a[1]) * j) / n;
              const x = edgeX + (cx - edgeX) * 0.01,
                z = edgeZ + (cz - edgeZ) * 0.01;
              // A material surface on a bench/roof is not an authored walkable route.
              if (!world.systems.infected!.nav.clear(x + district.origin[0], z + district.origin[1], 0.2)) continue;
              const expected = surface.height ?? 0,
                got = world.systems.districts!.pavingHeight(x + district.origin[0], z + district.origin[1]);
              if (got < expected - 0.03) errors.push(`${level}/${district.id}/${surface.surface}: unsupported drawn paving at ${x},${z}`);
            }
          }
        // Nonplanar route geometry must use the authored deck equation, never its axis-aligned collider top.
        for (const p of district.layout.placements.filter(p => p.assetId === 'kit.highway-onramp'))
          for (let i = 0; i <= 96; i++) {
            const t = i / 96;
            for (const offset of [-2.2, -1.1, 0, 1.1, 2.2]) {
              const [x, drawnY, z] = highwayPoint(p, t, offset),
                simY = world.systems.districts!.groundHeight(x + district.origin[0], z + district.origin[1]);
              if (oracle.ground({ drawnY, simY }))
                errors.push(`${level}/${p.id}: deck t=${t.toFixed(2)} offset=${offset} walk=${simY.toFixed(2)} drawn=${drawnY.toFixed(2)}`);
            }
            for (const offset of [-4.5, -3.3, 3.3, 4.5]) {
              const [x, y, z] = highwayPoint(p, t, offset),
                h = world.systems.districts!.groundHeight(x + district.origin[0], z + district.origin[1]);
              if (t > 0.06 && y > 1 && h > 1 && h > y - 1)
                errors.push(`${level}/${p.id}: phantom support outside rail t=${t.toFixed(2)} offset=${offset}`);
            }
          }
        if (level === 'L3') {
          // Authored tilted-rail/span joints from the L3 support regression: both sides of both joins.
          for (const [x, z] of [
            [180.25, -0.95],
            [166.75, 0.95],
            [180.9, -0.5],
            [166.1, 0.5],
          ]) {
            const drawnY = 5.7,
              simY = world.systems.districts!.groundHeight(x + district.origin[0], z + district.origin[1]);
            if (oracle.ground({ drawnY, simY }))
              errors.push(`${level}: deck joint wedge (${x}, ${z}) walk=${simY.toFixed(2)} drawn=${drawnY}`);
          }
        }
      }
      // Rendered ground: the baked layout tiers (with district-art ground replacements), district-art/view floor
      // overlays and drawn paving along every reachable walkable cell must equal the sim ground an actor stands on
      // within ±3 cm. The local sim is the highest authored surface or walkable support the actor can step onto from
      // that drawn layer (so an overhead deck does not lift the street under it). Negative mismatches covered by a
      // raised walkable prop/building collider are checked by the collider sweep above instead.
      const renderedErrors: string[] = [];
      const nav = world.systems.districts!.nav,
        reached = nav.flood(world.systems.districts!.playerStart);
      for (const district of world.systems.districts!.districts) {
        const ground = await renderedGround(district.layout, compositions[level].tier, district.origin, level),
          [ox, oz] = district.origin,
          xs = district.layout.bounds.map(p => p[0]),
          zs = district.layout.bounds.map(p => p[1]),
          minX = Math.min(...xs),
          maxX = Math.max(...xs),
          minZ = Math.min(...zs),
          maxZ = Math.max(...zs),
          walkables = district.decay.colliders.filter(c => c.walkable);
        for (const [index, open] of reached.entries()) {
          if (!open) continue;
          // A small deterministic offset keeps samples off exact polygon/grid boundaries while staying in the cell.
          const wx = nav.min[0] + ((index % nav.width) + 0.5) * nav.cellSize + 0.013,
            wz = nav.min[1] + (Math.floor(index / nav.width) + 0.5) * nav.cellSize + 0.011,
            [lx, lz] = [wx - ox, wz - oz];
          if (lx < minX || lx > maxX || lz < minZ || lz > maxZ) continue;
          const drawn = ground.height(wx, wz, 9);
          if (drawn === null) continue;
          const limit = drawn + 0.6;
          let sim = 0;
          for (const s of district.layout.surfaces) {
            const h = s.height;
            if (h !== undefined && h > sim && h <= limit && inside([lx, lz], s.polygon)) sim = h;
          }
          for (const c of walkables) {
            const a = c.aabb,
              y = a.max[1];
            if (y > sim && y <= limit && wx >= a.min[0] + ox && wx <= a.max[0] + ox && wz >= a.min[2] + oz && wz <= a.max[2] + oz)
              sim = y;
          }
          if (drawn > sim + 0.03)
            renderedErrors.push(
              `${level}/${district.id} at (${wx.toFixed(2)},${wz.toFixed(2)}): rendered top ${drawn.toFixed(3)} vs sim ${sim.toFixed(3)} (+${(drawn - sim).toFixed(3)})`,
            );
          else if (sim > drawn + 0.03) {
            const covered = walkables.some(c => {
              const a = c.aabb;
              return a.max[1] >= drawn + 0.03 && wx >= a.min[0] + ox && wx <= a.max[0] + ox && wz >= a.min[2] + oz && wz <= a.max[2] + oz;
            });
            if (!covered)
              renderedErrors.push(
                `${level}/${district.id} at (${wx.toFixed(2)},${wz.toFixed(2)}): rendered top ${drawn.toFixed(3)} vs sim ${sim.toFixed(3)} (-${(sim - drawn).toFixed(3)})`,
              );
          }
        }
      }
      world.dispose();
      for (const error of renderedErrors) errors.push(error);
    }
    expect(errors.slice(0, 20), `${errors.length} walkable height errors`).toEqual([]);
  }, 300_000);
});
