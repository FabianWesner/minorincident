/**
 * The D-GROVE morning town (L1's opening, and the town L4 repopulates): pedestrian groups, walkers, gardeners and seated
 * civilians placed on the district's named anchors (`cafe-patio`, `lab-door`, `parcel-counter`, ...), plus the refuge
 * doors they flee to. District gameplay shared by the L1 and L4 packages; it imports no level package.
 */
import { routineAssets } from '../../content/assets/worldDefinitions';
import type { Vec2 } from '../../core/maths';
import { Rng } from '../../core/Rng';
import { pedestrianLooks, frailLook } from '../../data/npcs';
import { soilDecorations } from '../../content/districts/decorationSurface';
import { flowerClusterBoxes, standNear } from './gardening';
import { seatAnchor } from './seats';
import { districtRoutineLabels } from './populationRoutines';
import type { CivilianActivity, CivilianProp, Point } from '../npc/types';
import type { Outbreak, PedestrianOptions } from '../outbreak/Outbreak';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';

type Plan = PedestrianOptions & { at: Point; jog?: boolean; dog?: boolean };

/**
 * A living town morning (specs/epic-19 section 5.1; the district with `morningTown`): groups of 1-3 at the cafe patio, bus stop, depot counter,
 * doorsteps and gardens, plus walkers, joggers and elderly strollers on every sidewalk. Works on any layout that has
 * roads and the section 3 anchors; points are snapped to clear navigation. Model+tint pairs are unique within 20 m.
 */
export function populateGrove(outbreak: Outbreak, count = 60): number[] {
  const g = groveContext(outbreak);
  const { patio, garage } = groveHubs(g, count);
  groveWalkers(g, count, patio, garage);
  return groveSpawn(g, outbreak, count);
}

type GroveSeat = { seat: Point; seatLift: number | undefined; target: Point; facing: Point; used: boolean };
type GroveLayout = NonNullable<Outbreak['world']['systems']['districts']>['districts'][number]['layout'];
type BedBox = { x0: number; z0: number; x1: number; z1: number };
/** The morning-town plan under construction: layout helpers, sidewalk runs, beds, doors, seats and the authoring stream. */
interface GroveContext {
  world: Outbreak['world'];
  rng: Rng;
  anchor: (name: string) => Point | null;
  landmarks: { garage: Point | null; lab: Point | null; fireStation: Point | null };
  routines: { walk: string; look: string; chat: string; seat: string; flowers: string; haven: string };
  clear: (p: Point, radius?: number) => boolean;
  snap: (p: Point, reach?: number) => Point | null;
  runs: Point[][];
  bedBoxes: BedBox[];
  usedBeds: Set<BedBox>;
  doors: Point[];
  nearestDoor: (p: Point) => Point | null;
  plans: Plan[];
  pick: <T>(items: readonly T[]) => T;
  t: (min: number, max: number) => number;
  prop: (p: string | null | undefined) => CivilianProp | undefined;
  look: (target: Point, facing: Point, p?: string | null, s?: [number, number]) => CivilianActivity;
  walk: (target: Point, p?: string | null) => CivilianActivity;
  free: (p: Point | null) => Point | null;
  seatNear: (p: Point | null, radius: number) => GroveSeat | undefined;
}

/** Find the nearest clear point in a deterministic square search. */
function snapClear(p: Point, clear: (point: Point) => boolean, reach = 5): Point | null {
  if (clear(p)) return { ...p };
  let best: Point | null = null,
    distance = reach;
  for (let dz = -reach; dz <= reach; dz += 0.5)
    for (let dx = -reach; dx <= reach; dx += 0.5) {
      const q = { x: p.x + dx, z: p.z + dz },
        d = dHypot(dx, dz);
      if (d < distance && clear(q)) {
        best = q;
        distance = d;
      }
    }
  return best;
}

/** The district, the authoring stream and the plan helpers of `populateGrove`. */
function groveContext(outbreak: Outbreak): GroveContext {
  const world = outbreak.world,
    nav = world.systems.infected!.nav;
  const district = world.systems.districts!.districts.find(d => d.gameplay.morningTown) ?? world.systems.districts!.districts[0];
  // Load-time authoring stream of its own: the plan does not depend on draws made by earlier ticks or spawns.
  const rng = new Rng(world.seed, `population:${district.id}`);
  const [ox, oz] = district.origin,
    layout = district.layout;
  const anchor = (name: string): Point | null => {
    const a = layout.anchors[name];
    return a ? { x: a.position[0] + ox, z: a.position[2] + oz } : null;
  };
  const landmarkNames = district.gameplay.populationLandmarks;
  const landmarks = {
    garage: landmarkNames ? anchor(landmarkNames.garage) : null,
    lab: landmarkNames ? anchor(landmarkNames.lab) : null,
    fireStation: landmarkNames ? anchor(landmarkNames.fireStation) : null,
  };
  const routines = districtRoutineLabels(district.gameplay);
  const clear = (p: Point, radius = 0.45) => nav.clear(p.x, p.z, radius);
  const snap = (p: Point, reach = 5): Point | null => snapClear(p, clear, reach);
  const runs = sidewalkRuns(layout, ox, oz, clear);
  const bedBoxes = layout.placements
    .filter(q => routineAssets[q.assetId]?.routineFlowerBed)
    .map(q => ({ x0: q.visualAabb.min[0] + ox, z0: q.visualAabb.min[2] + oz, x1: q.visualAabb.max[0] + ox, z1: q.visualAabb.max[2] + oz }));
  bedBoxes.push(...flowerClusterBoxes(soilDecorations(layout), [ox, oz]));
  const usedBeds = new Set<(typeof bedBoxes)[number]>();
  const doors = Object.keys(layout.anchors)
    .filter(n => n.startsWith('refuge-door-'))
    .map(anchor)
    .filter((p): p is Point => !!p);
  const nearestDoor = (p: Point) =>
    doors.reduce<Point | null>((best, d) => (!best || dHypot(d.x - p.x, d.z - p.z) < dHypot(best.x - p.x, best.z - p.z) ? d : best), null);
  const plans: Plan[] = [];
  const pick = <T>(items: readonly T[]) => items[Math.floor(rng.next() * items.length)];
  const t = (min: number, max: number) => Math.round((min + rng.next() * (max - min)) * 60);
  const prop = (p: string | null | undefined) => (p ?? undefined) as CivilianProp | undefined;
  const routineAnchors = routines;
  const look = (target: Point, facing: Point, p?: string | null, s: [number, number] = [3, 8]): CivilianActivity => ({
    activity: 'look',
    anchor: routineAnchors.look,
    target,
    facing,
    ticks: t(...s),
    prop: prop(p),
  });
  const walk = (target: Point, p?: string | null): CivilianActivity => ({
    activity: 'walk',
    anchor: routineAnchors.walk,
    target,
    ticks: 1,
    prop: prop(p),
  });
  // QA1-11: interaction rings, vehicles, toys and gates stay clear - nobody stands or sits within 4 m of them.
  const clearAnchors = district.gameplay.populationClearAnchors ?? [];
  const keepClear = [...clearAnchors, ...Object.keys(layout.anchors).filter(n => /^(gate|dumpster|alarm-car)-/.test(n))]
    .map(anchor)
    .filter((p): p is Point => !!p);
  const free = (p: Point | null): Point | null => (p && keepClear.every(c => dHypot(c.x - p.x, c.z - p.z) >= 4) ? p : null);
  const seats = groveSeats(layout, ox, oz, snap, free);
  const seatNear = (p: Point | null, radius: number) =>
    p ? seats.find(q => !q.used && dHypot(q.seat.x - p.x, q.seat.z - p.z) <= radius) : undefined;
  return {
    world,
    rng,
    anchor,
    landmarks,
    routines,
    clear,
    snap,
    runs,
    bedBoxes,
    usedBeds,
    doors,
    nearestDoor,
    plans,
    pick,
    t,
    prop,
    look,
    walk,
    free,
    seatNear,
  };
}

/** Sidewalk runs: both kerbs of every road, sampled every 4 m, split where navigation is blocked. */
function sidewalkRuns(layout: GroveLayout, ox: number, oz: number, clear: (p: Point) => boolean): Point[][] {
  const runs: Point[][] = [];
  for (const road of layout.roads.edges)
    for (let i = 0; i + 1 < road.points.length; i++) {
      const [a, b] = [road.points[i], road.points[i + 1]],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = dHypot(dx, dz);
      if (length < 4) continue;
      const ux = dx / length,
        uz = dz / length,
        offset = road.laneWidth / 2 + 1.4;
      for (const side of [-1, 1]) {
        let run: Point[] = [];
        for (let t = 2; t <= length - 2; t += 4) {
          const p = { x: a[0] + ux * t - uz * offset * side + ox, z: a[1] + uz * t + ux * offset * side + oz };
          if (clear(p)) run.push(p);
          else {
            if (run.length >= 3) runs.push(run);
            run = [];
          }
        }
        if (run.length >= 3) runs.push(run);
      }
    }
  return runs;
}

/** Seats from the layout (benches, patio and garden sets) for sit/stand routines with coffee. */
function groveSeats(
  layout: GroveLayout,
  ox: number,
  oz: number,
  snap: (p: Point, reach?: number) => Point | null,
  free: (p: Point | null) => Point | null,
): GroveSeat[] {
  return layout.placements
    .filter(q => routineAssets[q.assetId]?.routineSeat)
    .map(q => {
      const anchored = seatAnchor(q.assetId, q.position, q.yaw, q.scale, { x: ox, z: oz }),
        seat = anchored ?? { x: q.position[0] + ox, z: q.position[2] + oz },
        front = { x: dCos(q.yaw), z: -dSin(q.yaw) };
      return {
        seat,
        seatLift: anchored?.lift,
        target: snap({ x: seat.x + front.x * 0.9, z: seat.z + front.z * 0.9 }, 1.5),
        facing: { x: seat.x + front.x * 3, z: seat.z + front.z * 3 },
        used: false,
      };
    })
    .filter((q): q is { seat: Point; seatLift: number | undefined; target: Point; facing: Point; used: boolean } => !!free(q.target));
}

/** A facing circle of 2-3 people chatting (gestures) around `center`. */
function groveCircle(g: GroveContext, center: Point | null, n: number, props: (string | null)[], role?: string): void {
  const { rng, free, snap, plans, t, prop, look, walk } = g;
  if (!center) return;
  const spin = rng.next() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const angle = spin + (i * Math.PI * 2) / n,
      at = free(snap({ x: center.x + dCos(angle) * 0.9, z: center.z + dSin(angle) * 0.9 }, 2));
    // Chats end: each partner strolls a few metres and comes back, so groups move instead of standing all morning.
    const stroll = at && free(snap({ x: at.x + dCos(angle) * 6, z: at.z + dSin(angle) * 6 }, 3));
    if (at)
      plans.push({
        at,
        role,
        handProp: props[i % props.length],
        yaw: -dAtan2(center.z - at.z, center.x - at.x),
        schedule: [
          { activity: 'chat', anchor: g.routines.chat, target: at, facing: center, ticks: t(6, 12), prop: prop(props[i % props.length]) },
          look(at, center, props[i % props.length], [1.5, 3]),
          ...(stroll ? [walk(stroll, props[i % props.length]), walk(at, props[i % props.length])] : []),
        ],
      });
  }
}

/** Sit with a coffee on a nearby seat, stand, stretch the legs, come back. */
function groveSitter(g: GroveContext, near: Point | null): boolean {
  const { rng, snap, plans, t, walk, look, seatNear } = g;
  const q = seatNear(near, 14);
  if (!q) return false;
  q.used = true;
  const stroll = snap({ x: q.target.x + (rng.next() - 0.5) * 8, z: q.target.z + (rng.next() - 0.5) * 8 }, 3) ?? q.target;
  plans.push({
    at: q.target,
    handProp: 'coffee',
    yaw: -dAtan2(q.facing.z - q.seat.z, q.facing.x - q.seat.x),
    schedule: [
      {
        activity: 'sit',
        anchor: g.routines.seat,
        target: q.target,
        seat: q.seat,
        seatLift: q.seatLift,
        facing: q.facing,
        ticks: t(10, 20),
        prop: 'coffee',
      },
      {
        activity: 'stand',
        anchor: g.routines.seat,
        target: q.target,
        seat: q.seat,
        seatLift: q.seatLift,
        facing: q.facing,
        ticks: 36,
        prop: 'coffee',
      },
      walk(stroll, 'coffee'),
      look(stroll, q.seat, 'coffee', [2, 4]),
      walk(q.target, 'coffee'),
    ],
  });
  return true;
}

/** Gardener: water the nearest real flower bed or planter (live footprint), standing within 0.5 m of it and facing it. */
function groveGardener(g: GroveContext, ref: Point, reach = 30): Plan | null {
  const { bedBoxes, usedBeds, clear, t, walk } = g;
  const mid = (b: { x0: number; x1: number; z0: number; z1: number }) => dHypot((b.x0 + b.x1) / 2 - ref.x, (b.z0 + b.z1) / 2 - ref.z);
  for (const bed of bedBoxes.filter(b => !usedBeds.has(b) && mid(b) < reach).sort((m, n) => mid(m) - mid(n))) {
    const cx = (bed.x0 + bed.x1) / 2,
      cz = (bed.z0 + bed.z1) / 2,
      alongX = bed.x1 - bed.x0 >= bed.z1 - bed.z0,
      half = Math.max(bed.x1 - bed.x0, bed.z1 - bed.z0) * 0.35;
    const toward = (sx: number) =>
      alongX ? { x: cx + sx * half, z: cz + (ref.z < cz ? -1 : 1) } : { x: cx + (ref.x < cx ? -1 : 1), z: cz + sx * half };
    const a = standNear(bed, q => clear(q, 0.35), toward(-1)),
      b = standNear(bed, q => clear(q, 0.35), toward(1));
    if (!a || !b) continue;
    usedBeds.add(bed);
    return {
      at: a.target,
      handProp: 'watering-can',
      role: 'bathrobe-neighbor',
      yaw: 0,
      schedule: [
        { activity: 'water', anchor: g.routines.flowers, target: a.target, facing: a.facing, ticks: t(5, 8), prop: 'watering-can' },
        walk(b.target, 'watering-can'),
        { activity: 'water', anchor: g.routines.flowers, target: b.target, facing: b.facing, ticks: t(4, 7), prop: 'watering-can' },
        walk(a.target, 'watering-can'),
      ],
    };
  }
  return null;
}

/** Hubs first (seated, chatting, queueing, gardening): everyone faces something. Stationary groups take at most 40 %. */
function groveHubs(g: GroveContext, count: number): { patio: Point | null; garage: Point | null } {
  const { anchor, free, snap, doors, plans } = g;
  // P2 morning: Maple Corner and the cafe patio are busy - coffee sitters on nearby seats and two chat groups.
  const patio = anchor('cafe-patio');
  for (let i = 0; i < 4; i++) groveSitter(g, patio);
  if (patio) {
    groveCircle(g, free(snap({ x: patio.x - 3, z: patio.z + 2 }, 3)), 3, ['coffee', 'phone', null]);
    groveCircle(g, free(snap({ x: patio.x + 4, z: patio.z + 3 }, 3)), 2, ['coffee', 'coffee']);
  }
  for (let i = 1; i < 4; i++) groveSitter(g, patio && { x: patio.x + i * 25, z: patio.z });
  // QA1-11: no standing group at the bus stop; walkers pass it instead (see the fill below).
  // PO rule 2026-10-07 (growth only by bites): the garage block is busy, so the house residents of beat 9 find people to bite
  // and the snowball is visible - two chat groups on the Elm Street sidewalks beside the garage and a coffee sitter nearby.
  const garage = g.landmarks.garage;
  if (garage) {
    groveCircle(g, free(snap({ x: garage.x - 9, z: garage.z - 4.5 }, 3)), 3, ['phone', null, 'coffee']);
    groveCircle(g, free(snap({ x: garage.x + 10, z: garage.z - 10.5 }, 3)), 2, [null, 'bag']);
    groveSitter(g, garage);
  }
  const gardeners: Plan[] = [];
  // At most ~8 doorstep hubs spread over the map (the full layout has 50+ refuge doors).
  const hubDoors = doors.filter((_, i) => i % Math.max(1, Math.ceil(doors.length / 8)) === 0);
  for (const [i, door] of hubDoors.entries()) {
    if (i % 3 === 0) groveCircle(g, free(snap({ x: door.x + 2, z: door.z + (door.z < 0 ? 3.2 : -3.2) }, 3)), 2, [null, 'phone']);
    else if (i % 3 === 1) {
      const gardener = groveGardener(g, door);
      if (gardener) gardeners.push(gardener);
    }
  }
  // Fairhaven's planters sit in plazas, not beside refuge doors: if no door hub got a gardener, one tends the flower box nearest the start.
  if (!gardeners.length) {
    const ref = anchor('player-start') ?? patio ?? doors[0];
    const gardener = ref && groveGardener(g, ref, 60);
    if (gardener) gardeners.push(gardener);
  }
  // Stationary groups take at most 40 %: the rest walk routes, so the streets stay alive and the outbreak meets people.
  plans.splice(Math.round(count * 0.4));
  plans.push(...gardeners);
  return { patio, garage };
}

/** Fill with grocery walkers, phone walkers, joggers, dog walkers and elderly cane strollers on every sidewalk run. */
function groveWalkers(g: GroveContext, count: number, patio: Point | null, garage: Point | null): void {
  const { rng, anchor, runs, plans } = g;
  let r = Math.floor(rng.next() * Math.max(1, runs.length)),
    dogs = 0;
  // Larch Street stays busy: the first walkers use the sidewalks near the facility (section 3, beats 3-7), so the
  // outbreak meets pedestrians there instead of an empty street.
  const lab = g.landmarks.lab,
    nearLab = lab ? runs.filter(run => run.some(q => dHypot(q.x - lab.x, q.z - lab.z) < 45)) : [];
  let larch = Math.min(8, nearLab.length * 3);
  // ...and Maple Corner (the start) gets the first eight walkers.
  const hub = anchor('player-start') ?? patio,
    nearStart = hub ? runs.filter(run => run.some(q => dHypot(q.x - hub.x, q.z - hub.z) < 18)) : [];
  let maple = Math.min(6, nearStart.length * 3);
  // ...and the beat 9 stretch from the garage to Fire Station 3 gets a dense share of the walkers and joggers: every sidewalk run
  // within 14 m of the straight garage -> station line (restored route of 2026-10-11: Elm Street west from the garage to the station).
  const fire = g.landmarks.fireStation,
    onElm = (q: Point) => {
      if (!garage || !fire) return false;
      const dx = fire.x - garage.x,
        dz = fire.z - garage.z,
        k = Math.max(0, Math.min(1, ((q.x - garage.x) * dx + (q.z - garage.z) * dz) / (dx * dx + dz * dz || 1)));
      return dHypot(q.x - garage.x - dx * k, q.z - garage.z - dz * k) < 14;
    };
  const nearElm = garage ? runs.filter(run => run.some(onElm)) : [];
  let elm = Math.min(14, nearElm.length * 2);
  for (let guard = 0; plans.length < count && runs.length && guard < count * 8; guard++) {
    const atStart = maple-- > 0,
      run = atStart
        ? nearStart[maple % nearStart.length]
        : larch-- > 0
          ? nearLab[larch % nearLab.length]
          : elm-- > 0
            ? nearElm[elm % nearElm.length]
            : runs[r++ % runs.length],
      kind = rng.next();
    // Start-area walkers begin within a few metres of the courier so the opening frame is busy.
    const closest = hub
      ? run.reduce((best, q, i) => (dHypot(q.x - hub.x, q.z - hub.z) < dHypot(run[best].x - hub.x, run[best].z - hub.z) ? i : best), 0)
      : 0;
    const start = atStart ? Math.max(0, closest - Math.floor(rng.next() * 3)) : Math.floor(rng.next() * run.length);
    const span = kind < 0.2 ? run.length : 2 + Math.floor(rng.next() * 4),
      points: Point[] = [];
    for (let i = 0; i < span && start + i < run.length; i++) points.push(run[start + i]);
    if (points.length < 2) {
      const back = run.slice(Math.max(0, start - 3), start + 1);
      if (back.length < 2) continue;
      points.splice(0, points.length, ...back);
    }
    dogs = groveWalker(g, points, kind, dogs);
  }
}

/** One walker on its loop (keep right on the way back): jogger, cane stroller, dog walker or grocery/phone walker. Returns the dog count. */
function groveWalker(g: GroveContext, points: Point[], kind: number, dogs: number): number {
  const { clear, walk, look, nearestDoor, plans, pick } = g;
  // Keep right: outbound and return legs run 0.45 m apart, so oncoming walkers pass instead of blocking.
  const ux = points[points.length - 1].x - points[0].x,
    uz = points[points.length - 1].z - points[0].z,
    ul = dHypot(ux, uz) || 1;
  const shift = (p: Point, side: number) => {
    const q = { x: p.x - (uz / ul) * 0.45 * side, z: p.z + (ux / ul) * 0.45 * side };
    return clear(q) ? q : p;
  };
  const out = points.map(p => shift(p, 1)),
    back = points
      .slice(1, -1)
      .reverse()
      .map(p => shift(p, -1)),
    loop = [...out, ...back];
  const ends = (p: string | null, s: [number, number]) => {
    const sched: CivilianActivity[] = [];
    for (const q of loop) {
      sched.push(walk(q, p));
      const d = nearestDoor(q);
      if ((q === out[out.length - 1] || q === out[0]) && d) sched.push(look(q, d, p, s));
    }
    return sched;
  };
  if (kind < 0.18) plans.push({ at: loop[0], role: 'jogger', jog: true, schedule: loop.map(q => walk(q)) });
  else if (kind < 0.34)
    plans.push({
      at: loop[0],
      model: 'npc.civilian-elderly',
      handProp: 'cane',
      role: pick(['bathrobe-neighbor', 'suburban-mom']),
      schedule: ends('cane', [3, 6]),
    });
  else if (kind < 0.42 && dogs < 2) {
    dogs++;
    plans.push({ at: loop[0], role: 'bbq-dad', dog: true, schedule: loop.map(q => walk(q)) });
  } else {
    const h = pick(['bag', 'bag', 'phone', 'coffee', null]);
    plans.push({ at: loop[0], handProp: h, schedule: h === 'bag' ? ends(h, [2, 4]) : loop.map(q => walk(q, h)) });
  }
  return dogs;
}

/** Unique silhouette+tint within 20 m (section 5.1), deterministic from the population stream; spawns the plans. */
function groveSpawn(g: GroveContext, outbreak: Outbreak, count: number): number[] {
  const { world, rng, plans, pick, snap } = g;
  const placed: { at: Point; key: string }[] = [],
    ids: number[] = [];
  for (const plan of plans.slice(0, count)) {
    const near = new Set(placed.filter(p => dHypot(p.at.x - plan.at.x, p.at.z - plan.at.z) < 20).map(p => p.key));
    const models = plan.model
      ? [plan.model]
      : pedestrianLooks.models.filter(m => !frailLook(m) || rng.next() < pedestrianLooks.frail.share);
    const offset = Math.floor(rng.next() * 60);
    let model: string = plan.model ?? models[0],
      tint: string = pedestrianLooks.shirts[0];
    for (let k = 0; k < 60; k++) {
      const m = models[(offset + k) % models.length],
        t = pedestrianLooks.shirts[Math.floor((offset + k) / models.length) % pedestrianLooks.shirts.length];
      if (!near.has(`${m}|${t}`)) {
        model = m;
        tint = t;
        break;
      }
    }
    placed.push({ at: plan.at, key: `${model}|${tint}` });
    const id = outbreak.spawnPedestrian(plan.at, {
      ...plan,
      model,
      tint,
      accessories: [pick(pedestrianLooks.accessories)].filter(a => a !== 'none'),
    });
    if (plan.jog) world.entities.get(id)!.civilian!.panic!.walkSpeed = 2.4 + rng.next() * 0.4;
    // Dog walk: the healthy pet follows its owner (E08 pet path; never in the infection chain, leaves with the owner).
    if (plan.dog) {
      const p = snap({ x: plan.at.x + 0.8, z: plan.at.z + 0.6 }, 1.5);
      if (p) world.systems.npcs!.civilians.spawn('dog', p, { pet: 'dog', owner: id, waypoints: [p] });
    }
    ids.push(id);
  }
  return ids;
}

/** Refuge doors and map edges of the loaded morning town's layout, in world metres. */
export function groveRefuges(outbreak: { world: Outbreak['world'] }): {
  refuges: { id: string; x: number; z: number; exit?: true }[];
  entries: { id: string; x: number; z: number }[];
  anchors: Record<string, Vec2>;
} {
  const world = outbreak.world,
    district = world.systems.districts!.districts.find(d => d.gameplay.morningTown) ?? world.systems.districts!.districts[0];
  const anchors: Record<string, Vec2> = {};
  for (const [name, a] of Object.entries(district.layout.anchors))
    anchors[name] = { x: a.position[0] + district.origin[0], z: a.position[2] + district.origin[1] };
  const pick = (prefix: string, exit = false) =>
    Object.keys(anchors)
      .filter(n => n.startsWith(prefix))
      .map(id => ({ id, ...(exit ? { exit: true as const } : {}), ...anchors[id] }));
  const entries = pick('edge-in-', true);
  return { refuges: [...pick('refuge-door-'), ...entries], entries, anchors };
}
