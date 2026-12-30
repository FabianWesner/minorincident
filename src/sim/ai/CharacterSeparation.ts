import { feetPlanted, maxBodyStepM, maxContactStepM, maxPersonMs } from '../body/motion';
import { companionPasses } from '../world/actorContact';
import { goldenAngle } from '../../core/agent';
import { keyed } from '../world/AgentKeys';
import { actorRadius, courierFollower } from '../world/SolidRegistry';
import { storyProtected } from '../targeting/storyProtection';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { ContactCells } from '../spatial/SpatialHash';
import { SimPhase } from '../../core/EventBus';
import { FIXED_DT } from '../../core/Clock';
import { combatHeightReachable } from '../targeting/height';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';
import { infectedSpecialMoves } from '../../data/infected';

/** Human-sized infected contact spacing; larger bodies reserve their extra radius as well. */
export const meleeRing = 1.08;
export const infectedContactDistance = (radius: number): number => meleeRing + Math.max(0, radius - 0.35);
/** Half the spine length (m) beyond the round contact body of the long zoo animals, from their drawn models. */
export const animalSpine: Record<string, number> = {
  'infected.lion': 0.55,
  'infected.lioness': 0.5,
  'infected.zebra': 0.75,
  'infected.elephant': 0.95,
  'infected.gorilla': 0.25,
};
function spacingRadius(e: EntitySnapshot, world: SimWorld): number {
  if (!e.survivor && !e.companion && !e.escort && !e.civilian && !e.infected) return 0;
  if (
    e.infected?.thrownBy !== undefined ||
    e.infectionRise ||
    e.hidden ||
    e.health.current <= 0 ||
    e.attachedTo !== undefined ||
    e.contactExempt !== undefined ||
    e.passengerOf !== undefined ||
    (e.infected && (e.infected.hidden || e.transform.y > 2)) ||
    e.companion?.state === 'hide' ||
    e.civilian?.state === 'down' ||
    e.civilian?.state === 'rising'
  )
    return 0;
  if (e.companion) return Math.max(actorRadius(e), world.solids.contactGeometry.companionQueue?.radiusM ?? 0.9);
  if (e.civilian?.pet) return 0.5;
  if (e.survivor) return actorRadius(e);
  return e.survivor ||
    e.companion ||
    e.escort ||
    (e.civilian && e.civilian.state !== 'infected' && e.civilian.state !== 'finished') ||
    e.infected
    ? (e.combat?.radius ?? 0.35)
    : 0;
}
type Body = {
  entity: EntitySnapshot;
  point: EntitySnapshot['transform'];
  x: number;
  z: number;
  radius: number;
  physical: number;
  extra: number;
  contact: number;
  category: number;
  infected: boolean;
  courier: boolean;
  crowd: boolean;
  hullContact: boolean;
  human: boolean;
  planted: boolean;
  fixed: boolean;
  charge: boolean;
  passiveCompanion: boolean;
  /** Separated bodies in its first-pass contact query this tick (local crowd density). */
  neighbours: number;
  /** Separation displacement already applied to this body this tick (capped like every contact step). */
  shifted: number;
  /** A person on foot: his own step and every push of this tick together stay within a run. */
  person: boolean;
  /** Where he stood when this phase began, and the step his own legs made this tick. */
  startX: number;
  startZ: number;
  ownX: number;
  ownZ: number;
};
/** Combat/presentation spacing is wider than the physical footprint for companions and pets.
 * Resolve body circles against the same static geometry as steering, after physics.
 * The survivor stays authoritative in Rapier; AI yields to it, including during
 * attack windups. Stable ID order resolves exact coincidence deterministically. */
export function installCharacterSeparation(world: SimWorld): void {
  const s = separationState(world);
  world.events.on('sim.tick', () => separationTick(s), SimPhase.cleanup);
}

type DrivenHull = NonNullable<ReturnType<NonNullable<SimWorld['systems']['vehicles']>['cars']['get']>>['physics'];
type Support = { district: NonNullable<SimWorld['systems']['districts']>; x: number; z: number; y: number };
/** The spacing pass's reusable buffers and the per-tick flags its contact cells and neighbour visit read. */
interface SeparationState {
  world: SimWorld;
  neighbors: number[];
  query: { x: number; z: number; r: number };
  radii: (Body | undefined)[];
  radiusIds: number[];
  records: WeakMap<EntitySnapshot, Body>;
  bodies: Body[];
  categories: Body[];
  reaches: number[][];
  /** The moving courier's heading while her calm column walks with her. */
  column: { x: number; z: number } | undefined;
  active: Body | undefined;
  activeReach: number[];
  countNeighbours: boolean;
  maximumRadius: number;
  nav: NonNullable<SimWorld['systems']['infected']>['nav'];
  contacts: ContactCells;
  visit: (id: number) => void;
  settled: WeakMap<EntitySnapshot, Support>;
  courierShifts: Map<number, number>;
  ground: WeakMap<EntitySnapshot, Support>;
}

/** Fresh buffers and the contact cells of the spacing pass. */
function separationState(world: SimWorld): SeparationState {
  const s = {
    world,
    neighbors: [],
    query: { x: 0, z: 0, r: 2 },
    radii: [],
    radiusIds: [],
    records: new WeakMap(),
    bodies: [],
    categories: [],
    reaches: [],
    column: undefined,
    active: undefined,
    activeReach: [],
    countNeighbours: false,
    maximumRadius: 0,
    settled: new WeakMap(),
    courierShifts: new Map(),
    ground: new WeakMap(),
  } as unknown as SeparationState;
  const radii = s.radii;
  const contacts: ContactCells = {
    epoch: 0,
    radius: id => {
      const body = radii[id];
      return body ? body.radius + (body.entity.companion ? (world.solids.contactGeometry.companionQueue?.spineHalfM ?? 0) : 0) : 0;
    },
    intersects: (maximum, x, z) => {
      if (!s.active || !maximum) return false;
      const p = s.active,
        r = s.active.radius + (s.active.entity.companion ? (world.solids.contactGeometry.companionQueue?.spineHalfM ?? 0) : 0);
      const dx = Math.max(x - p.x, 0, p.x - x - 4),
        dz = Math.max(z - p.z, 0, p.z - z - 4);
      const reach = Math.max(r + maximum + (s.active.hullContact ? 0.45 : 0.3), meleeRing) + Math.max(0, r - 0.35, maximum - 0.35);
      return dx * dx + dz * dz < reach * reach;
    },
  };
  s.contacts = contacts;
  s.visit = (id: number) => visitNeighbour(s, id);
  return s;
}

/** One cleanup-phase spacing tick: collect bodies, precompute pair reaches, run the passes, then ground off-pass bodies. */
function separationTick(s: SeparationState): void {
  const { world, radii, radiusIds, bodies, courierShifts } = s;
  const nav = world.systems.infected?.nav;
  if (!nav) return;
  s.nav = nav;
  world.solids.contactGeometry.prepare(world.tick);
  courierShifts.clear();
  // Reuse the numeric-ID lookup without clearing sparse carried-survivor ID ranges.
  for (const id of radiusIds) radii[id] = undefined;
  radiusIds.length = 0;
  s.maximumRadius = 0;
  // The stationary courier may yield to her own followers at boarding doors.
  // Otherwise her solid body seals the only route around a stationary intruder.
  const courier = world.entities.get(1)!,
    previous = world.previousPlayer;
  // A blocked click route still supplies movement intent. Use the resolved
  // physical step so that command cannot pin the courier across the queue.
  const contact = world.solids.contactGeometry;
  const courierYield = contact.courierYield ?? contact.companionQueue?.courierYield;
  const yieldCourier =
    !!courierYield &&
    !!previous &&
    dHypot(courier.transform.x - previous.x, courier.transform.z - previous.z) <= courierYield.belowMs * FIXED_DT &&
    Math.max(Math.abs(world.inputFrame.move.x), Math.abs(world.inputFrame.move.z)) <= courierYield.inputMax &&
    !world.inputFrame.attackTarget;
  const drivenHull =
    world.systems.vehicles?.active == null ? undefined : world.systems.vehicles.cars.get(world.systems.vehicles.active)?.physics;
  const pace = courier.survivor?.velocity,
    paceSpeed = pace ? dHypot(pace.x, pace.z) : 0;
  s.column = pace && paceSpeed > 0.8 ? { x: pace.x / paceSpeed, z: pace.z / paceSpeed } : undefined;
  collectBodies(s, yieldCourier, drivenHull);
  contactReaches(s);
  separationPasses(s);
  // Stationary hull strikes have 1.5 m of authored reach. Reserve their pose
  // without preemptively pushing victims away from an approaching vehicle's ram.
  if (drivenHull)
    for (const body of bodies)
      if (body.hullContact && !body.charge) {
        const e = body.entity,
          x = e.transform.x,
          z = e.transform.z;
        drivenHull.separateHull(e.transform, body.radius + 0.45);
        if (x !== e.transform.x || z !== e.transform.z) {
          world.spatial.set(e.id, e.transform.x, e.transform.z);
          world.solids.wrote(e, 'cleanup.hull-stance');
        }
      }
  groundOffPass(s);
}

/** Refreshes one cached body record per spaced entity; the movable ones (not pinned, emerging, fixed in a move or held) are queued. */
function collectBodies(s: SeparationState, yieldCourier: boolean, drivenHull: DrivenHull | undefined): void {
  const { world, records, radii, radiusIds, bodies } = s;
  let bodyCount = 0;
  for (const e of world.entities.iterate()) {
    const r = spacingRadius(e, world);
    if (!r) continue;
    let body = records.get(e);
    if (!body) {
      body = {
        entity: e,
        point: e.transform,
        x: e.transform.x,
        z: e.transform.z,
        radius: r,
        physical: 0,
        extra: 0,
        contact: 0,
        category: 0,
        infected: false,
        courier: false,
        crowd: false,
        hullContact: false,
        human: false,
        planted: false,
        fixed: false,
        charge: false,
        passiveCompanion: false,
        neighbours: 0,
        shifted: 0,
        person: false,
        startX: 0,
        startZ: 0,
        ownX: 0,
        ownZ: 0,
      };
      records.set(e, body);
    } else body.radius = r;
    body.shifted = 0;
    // Refresh after restore/reuse; coordinates stay live as this phase moves the body.
    body.point = e.transform;
    body.x = e.transform.x;
    body.z = e.transform.z;
    body.person = !e.infected && !!(e.civilian || e.escort);
    body.startX = body.x;
    body.startZ = body.z;
    const walked = e.locomotion?.updatedAt === world.tick ? e.locomotion : undefined;
    body.ownX = (walked?.vx ?? 0) * FIXED_DT;
    body.ownZ = (walked?.vz ?? 0) * FIXED_DT;
    body.physical = actorRadius(e);
    body.extra = Math.max(0, r - 0.35);
    body.contact = infectedContactDistance(r);
    // These contact flags cannot change during the separation phase; cache them once per body.
    body.infected = !!e.infected;
    body.courier = !!e.survivor;
    body.human = !!e.infected?.human;
    body.crowd = !!e.infected && (!!e.combat?.attacking || e.infected.state === 'chase');
    body.hullContact = !!drivenHull && drivenHull.speed < 0.2 && body.infected && drivenHull.hullDistance(e.transform.x, e.transform.z) < 3;
    body.passiveCompanion =
      !!e.companion && !e.companion.following && e.companion.state === 'follow' && !world.solids.contactGeometry.companionQueue;
    body.planted = feetPlanted(e, world.tick);
    body.fixed =
      body.planted ||
      !!e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > world.tick) ||
      !!e.emerging ||
      !!world.systems.infected?.prepareSeparationPose(e.id) ||
      !!world.hooks.infected?.fixedForSeparation?.(world, e) ||
      (body.courier && !yieldCourier) ||
      !!(e.civilian?.ally?.hold && storyProtected(world, e)) ||
      e.civilian?.state === 'grabbed' ||
      body.passiveCompanion ||
      !!e.infected?.vault;
    const attack = e.infected?.specialAttack;
    body.charge =
      !!attack &&
      attack.stage === 'active' &&
      !!infectedSpecialMoves[attack.move].travel &&
      infectedSpecialMoves[attack.move].travel!.style !== 'leap';
    radii[e.id] = body;
    radiusIds.push(e.id);
    s.maximumRadius = Math.max(s.maximumRadius, r);
    if (body.planted || e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > world.tick) || e.emerging) continue;
    if (
      (e.infected?.specialAttack &&
        (world.systems.infected?.prepareSeparationPose(e.id) || e.infected.specialAttack.stage !== 'recovery') &&
        !infectedSpecialMoves[e.infected.specialAttack.move].flank) ||
      (e.survivor && !yieldCourier) ||
      e.civilian?.state === 'grabbed' ||
      (e.civilian?.ally?.hold && storyProtected(world, e)) ||
      // A barricade vault owns its arc (Barricades.vault): spacing it at ground
      // height put the airborne body back into the wire it is clearing.
      e.infected?.vault
    )
      continue;
    bodies[bodyCount++] = body;
  }
  bodies.length = bodyCount;
}

/** Contact reach per ordered pair of body categories (radius and brain flags), computed once per distinct pair. */
function contactReaches(s: SeparationState): void {
  const { radii, radiusIds, categories, reaches, contacts } = s;
  contacts.epoch++;
  // Contact geometry depends only on radius/brain flags, which are fixed for this spacing pass.
  // Compute each distinct ordered pair once, retaining the exact original arithmetic.
  categories.length = 0;
  for (const id of radiusIds) {
    const body = radii[id]!;
    let category = -1;
    for (let i = 0; i < categories.length; i++) {
      const c = categories[i];
      if (
        c.radius === body.radius &&
        c.infected === body.infected &&
        c.courier === body.courier &&
        c.crowd === body.crowd &&
        c.hullContact === body.hullContact &&
        c.human === body.human
      ) {
        category = i;
        break;
      }
    }
    if (category < 0) {
      category = categories.length;
      categories.push(body);
    }
    body.category = category;
  }
  for (let i = 0; i < categories.length; i++) {
    const body = categories[i],
      r = body.radius,
      row = reaches[i] ?? (reaches[i] = []);
    for (let j = 0; j < categories.length; j++) {
      const neighbor = categories[j],
        otherRadius = neighbor.radius;
      const infected = (body.infected ? 1 : 0) + (neighbor.infected ? 1 : 0);
      const courier = body.courier || neighbor.courier;
      const contact = infected === 1 ? (body.infected ? body.contact : neighbor.contact) : 0;
      const combatCrowd = infected === 2 && ((body.human && neighbor.human) || body.crowd || neighbor.crowd);
      const gap =
        infected === 1
          ? Math.max(0.015, courier ? contact - r - otherRadius : Math.min(0.3, 1.05 - r - otherRadius))
          : combatCrowd
            ? (body.hullContact || neighbor.hullContact ? 0.4 : 0.22) + Math.max(body.extra, neighbor.extra)
            : 0.015;
      row[j] = r + otherRadius + gap;
    }
  }
}

/** Pushes the active body out of one neighbour (animal spine, Metro dog lane, Mega and column shift caps, calm column). */
function visitNeighbour(s: SeparationState, id: number): void {
  const { world, radii, courierShifts, nav } = s;
  const body = s.active!,
    { entity: e, point: p } = body;
  const neighbor = radii[id];
  if (!neighbor || neighbor.entity === e) return;
  if (s.countNeighbours) body.neighbours++;
  const other = neighbor.entity;
  if (!combatHeightReachable(e, other)) return;
  if (body.courier && courierFollower(other)) return;
  // A wedged dog lets the held follower walk past (Npcs.move letPass).
  if (companionPasses(e, other)) return;
  if (body.courier && !other.civilian?.survivor && !world.solids.contactGeometry.companionQueue?.contacts.has(other.id)) return;
  let dx = body.x - neighbor.x,
    dz = body.z - neighbor.z;
  // r32 (P1-D): a big animal is a long body, not a circle round its belly. Measure from the closest point
  // of its spine to the person, so a lion/zebra/elephant stops with its muzzle at contact, not with the
  // courier inside its head or flank.
  const spine = body.infected !== neighbor.infected ? animalSpine[(body.infected ? e : other).archetype ?? ''] : undefined;
  if (spine) {
    const animal = body.infected ? e : other,
      nx = dCos(animal.transform.yaw),
      nz = -dSin(animal.transform.yaw);
    const sign = body.infected ? 1 : -1,
      along = Math.max(-spine, Math.min(spine, -(dx * nx + dz * nz) * sign));
    dx += sign * nx * along;
    dz += sign * nz * along;
  } else if (
    (world.solids.contactGeometry.companionQueue?.spineHalfM ?? 0) > 0 &&
    !body.infected &&
    !neighbor.infected &&
    (e.companion || other.companion)
  ) {
    // Use the closest point on the long body: a circle cannot both push its head clear
    // and let a person pass beside it in the two-lane Metro opening.
    const dog = e.companion ? e : other,
      nx = dCos(dog.transform.yaw),
      nz = -dSin(dog.transform.yaw);
    const half = world.solids.contactGeometry.companionQueue!.spineHalfM;
    const along = Math.max(-half, Math.min(half, (dx * nx + dz * nz) * (e.companion ? -1 : 1)));
    const sign = e.companion ? 1 : -1;
    dx += sign * nx * along;
    dz += sign * nz * along;
  }
  // First-person personal space (L6): every person but a seated or carried one keeps the radius from the courier's eye, as a hard
  // minimum (re-review 12-17: heads at 0.4 m from the eye). Infected and the companion keep their ordinary contact.
  // In a fight (followerInCombat: a visible infected near the person or the courier) the ordinary contact applies: a hard
  // ring at the infected's strike distance made the escort a body wall the horde could not pass (L6 kiting 0 hits/min).
  const space =
    neighbor.courier &&
    !body.infected &&
    !!e.civilian &&
    !e.companion &&
    e.passengerOf === undefined &&
    !seated(e) &&
    world.solids.contactGeometry.courierSpace &&
    !world.followers.inCombat(e)
      ? world.solids.contactGeometry.courierSpace
      : null;
  const squared = dx * dx + dz * dz,
    // A recovering body cannot give way. Leave room for its actual footprint without
    // pushing walkers back to the full combat ring until it can fight again.
    reach = neighbor.planted ? body.physical + neighbor.physical : Math.max(s.activeReach[neighbor.category], space?.radiusM ?? 0);
  if (squared >= reach * reach || neighbor.charge || (body.passiveCompanion && !neighbor.courier)) return;
  const distance = Math.sqrt(squared),
    overlap = reach - distance;
  if (overlap <= 0.001) return;
  // A protected story actor holding a post is authoritative like the courier;
  // crowd overlap cannot push the invitation away from its interaction. Damage may still shove it.
  const angle = goldenAngle(keyed(e)),
    scale = neighbor.fixed ? 1 : 0.5;
  let shift = overlap * scale;
  if (e.companion && !e.companion.following && e.companion.state === 'follow' && !neighbor.courier)
    shift = Math.min(shift, (world.solids.contactGeometry.companionQueue?.waitingShiftMs ?? 0) * FIXED_DT);
  shift = world.systems.infected?.prepareSeparationShift(e.id, shift) ?? shift;
  if (neighbor.courier && courierFollower(e)) {
    // Soft contact may leave the courier inside a confined column for a
    // few ticks. Ease its members aside instead of snapping a full overlap.
    const used = courierShifts.get(e.id) ?? 0;
    shift = Math.min(shift, Math.max(0, maxPersonMs * FIXED_DT - used));
    courierShifts.set(e.id, used + shift);
  }
  if (space && distance < space.radiusM) shift = overlap;
  // The courier and non-infected bodies in a continuous knockback/fall slide keep their contact step continuous.
  // Infected keep the established crowd resolution even while sliding: capping every sliding infected in a dense horde
  // dammed the crowd and changed follower pace (L6 retreat / L7 departure G-13); their knockback/fall slides already
  // bound their own steps.
  const cap = body.courier ? maxContactStepM : !body.entity.infected && body.entity.knockbackSlide ? maxBodyStepM : Infinity;
  if (Number.isFinite(cap)) {
    const remaining = cap - body.shifted;
    if (remaining <= 0) return;
    shift = Math.min(shift, remaining);
    body.shifted += shift;
  }
  if (shift <= 0) return;
  let sx = (distance ? dx / distance : dCos(angle)) * shift,
    sz = (distance ? dz / distance : dSin(angle)) * shift;
  if (s.column && e.civilian?.survivor?.briskAt === world.tick && other.civilian?.survivor?.briskAt === world.tick) {
    // Calm column: two followers walking with the courier
    // never shove each other backwards; the rear one sidesteps while the
    // front one takes the forward share, so nobody loses ground to spacing.
    const back = sx * s.column.x + sz * s.column.z;
    if (back < 0) {
      sx -= s.column.x * back;
      sz -= s.column.z * back;
    }
  }
  (body.infected ? world.systems.infected!.infectedNav : nav).move(p, sx, sz, body.physical, true);
  body.x = p.x;
  body.z = p.z;
}

/** Nobody is pushed along faster than he can run, whoever pushes and however deep the overlap is: the rest of the way
 * follows over the next ticks. The push starts where his own legs brought him, so it never undoes his own step. */
function keepPace(s: SeparationState, body: Body): void {
  const { startX, startZ, ownX, ownZ, point: p } = body,
    dx = p.x - startX,
    dz = p.z - startZ,
    pushed = dx * dx + dz * dz;
  if (!pushed) return;
  const own = ownX * ownX + ownZ * ownZ,
    most = Math.max((maxPersonMs * FIXED_DT) ** 2, own);
  if ((ownX + dx) ** 2 + (ownZ + dz) ** 2 <= most) return;
  // The share of the push at which step and push together are as long as the longest step.
  const along = ownX * dx + ownZ * dz,
    share = Math.max(0, Math.sqrt(along * along + pushed * (most - own)) - along) / pushed;
  p.x = startX;
  p.z = startZ;
  s.nav.move(p, dx * share, dz * share, body.physical, true);
  body.x = p.x;
  body.z = p.z;
}

/** Three passes for ordinary groups, friendly queues and Pursuit trains; a body in a dense crowd (more than six separated
 * neighbours in its first-pass query) uses one (two at a driven hull). */
function separationPasses(s: SeparationState): void {
  const { world, bodies, reaches, query, neighbors, contacts, visit } = s;
  for (let pass = 0; pass < 3; pass++)
    for (const body of bodies) {
      const limits = world.solids.separationPasses.get(body.entity.id),
        budget = body.neighbours > 6 ? (limits?.crowded ?? 3) : (limits?.ordinary ?? 3);
      if (pass >= budget) continue;
      if (pass && body.neighbours > 6 && body.infected && !body.human && (!body.hullContact || pass > 1)) continue;
      s.countNeighbours = pass === 0;
      if (s.countNeighbours) body.neighbours = 0;
      const { entity: e, radius: r, point: p } = body;
      s.active = body;
      s.activeReach = reaches[body.category];
      query.x = p.x;
      query.z = p.z;
      query.r = Math.max(
        r +
          s.maximumRadius +
          Math.max(0.45, 0.22 + s.maximumRadius - 0.35) +
          (world.solids.contactGeometry.companionQueue?.spineHalfM ?? 0), // covers the largest gap below
        (world.solids.contactGeometry.courierSpace?.radiusM ?? 0) + 0.05,
      );
      // Consume the same unsorted bucket order directly; nav.move does not mutate the spatial index.
      world.spatial.query(query, neighbors, false, visit, contacts);
      if (body.person) keepPace(s, body);
      if (p.x !== query.x || p.z !== query.z) {
        world.spatial.set(e.id, p.x, p.z);
        world.solids.wrote(e, 'cleanup.separation');
      }
    }
}

/** Grounds bodies the passes did not separate: dead or raised infected on their support, then stationary spaced infected. */
function groundOffPass(s: SeparationState): void {
  const { world, radii, settled, ground } = s;
  // Separation changes only X/Z. Ground once at the final position, rather
  // than sampling every pass and leaving the last push's support stale.
  if (world.systems.districts)
    for (const e of world.entities.iterate())
      if (
        !e.ashDeath &&
        e.infected &&
        !radii[e.id] &&
        (e.health.current <= 0 || e.transform.y > 2) &&
        !e.hidden &&
        !e.infected.hidden &&
        !e.infected.perched &&
        e.infected.special !== 'cling' &&
        !e.infected.specialAttack &&
        !e.corpseThrown &&
        e.attachedTo === undefined &&
        !e.infectionRise &&
        !e.infected.vault
      ) {
        // Dead bodies and anything above the 2 m separation cut-off (highway ramp/deck) are not separated, but still stand on
        // the support under them: a body that ends past the deck edge drops to the street, one on the ramp follows its slope, and none
        // keeps a stale height (PO: "Dead Zombies fliying"). `supportBelow` ignores a deck above the body.
        const { x, z } = e.transform;
        let support = settled.get(e);
        if (!support || support.district !== world.systems.districts || support.x !== x || support.z !== z) {
          const y = 0.7 + world.systems.districts.supportBelow(x, z, e.transform.y - 0.7);
          if (support) {
            support.district = world.systems.districts;
            support.x = x;
            support.z = z;
            support.y = y;
          } else {
            support = { district: world.systems.districts, x, z, y };
            settled.set(e, support);
          }
        }
        e.transform.y = support.y;
      }
  if (world.systems.districts)
    for (const e of world.entities.iterate())
      if (
        e.infected &&
        radii[e.id] &&
        !(
          e.infected.specialAttack &&
          (world.systems.infected?.prepareSeparationPose(e.id) || e.infected.specialAttack.stage !== 'recovery') &&
          !infectedSpecialMoves[e.infected.specialAttack.move].flank
        ) &&
        !e.infected.perched &&
        e.infected.special !== 'cling' &&
        !e.infected.vault
      ) {
        // Static district support cannot change beneath a stationary body. Reuse
        // its exact height until movement or a tier/checkpoint replaces the district.
        let support = ground.get(e);
        const { x, z } = e.transform;
        if (!support || support.district !== world.systems.districts || support.x !== x || support.z !== z) {
          const y = 0.7 + world.systems.districts.supportBelow(x, z, e.transform.y - 0.7);
          if (support) {
            support.district = world.systems.districts;
            support.x = x;
            support.z = z;
            support.y = y;
          } else {
            support = { district: world.systems.districts, x, z, y };
            ground.set(e, support);
          }
        }
        e.transform.y = support.y;
      }
}

/** A civilian holding a seat (bench, chair) on its current schedule step. */
function seated(e: EntitySnapshot): boolean {
  const c = e.civilian;
  return !!c?.schedule?.[c.scheduleStep ?? 0]?.seat && c.state === 'calm';
}
