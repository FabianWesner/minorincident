import { levelQa } from '../acceptance/levels/registry';
import type { InputFrame } from '../../../src/core/InputFrame';
import { Walker } from '../../../src/sim/bot/Walker';
import { phases } from './phases';
import type { RunnerLevel } from '../../sim-runner/levels';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { observeAttackStarts } from './attackStarts';
import { SimPhase } from '../../../src/core/EventBus';
import { Status } from '../../../src/sim/status/Status';
import type { EntitySnapshot } from '../../../src/sim/world/types';

export interface KitingReceipt {
  kitingSeconds: number;
  attacks: number;
  attacksPerMinute: number;
  samples: number;
  /** Positive-damage strikes against a physically moving courier, separate from attack starts. */
  hits?: number;
  hitsPerMinute?: number;
  stationaryHits?: number;
  style?: KitingStyle;
  /** Per-seed samples when a level pools several seeds (verdict `kitingSeeds`); totals above are their sums. */
  seeds?: { seed: number; kitingSeconds: number; attacks: number; hits: number }[];
  minimumHordeSize?: number;
  minimumMoveSpeedMps?: number;
  diagnostics?: {
    startTick: number | null;
    endTick: number | null;
    firingFrames: number;
    playerAttackStarts: number;
    framesWithoutThreats: number;
    movingSeconds: number;
    immobilizedSeconds: number;
    distanceMeters: number;
    circleRadius?: number;
    bodyAvoidanceFrames?: number;
    phases?: string[];
  };
}
export type KitingStyle = 'retreat' | 'circles';
const minimumHordeSize = 3;
// The controller's crowd escape pace is .2 m/s. It is real movement, even when
// a horde prevents the requested run speed; resting solver noise stays below this.
const movingSpeedThreshold = 0.05;
/** A chaser must stay alive within this range of the courier for `seasonedTicks` before the 20 s window opens. */
const seasonedRangeM = 10,
  seasonedTicks = 60;

/** Apply player-like backpedal fire only while a dense, nearby horde is pressing. */
export function installKitingPolicy(
  world: SimWorld,
  receipt: KitingReceipt,
  level: RunnerLevel,
  style: KitingStyle = 'retreat',
  /** Ticks a chaser must survive within 10 m before the window opens (proof fixtures with a frozen clock pass 0). */
  seasonTicks = seasonedTicks,
): () => boolean {
  const policy = levelQa(level).native.kiting;
  const applyInput = world.applyInput.bind(world);
  receipt.style = style;
  receipt.minimumHordeSize = minimumHordeSize;
  receipt.minimumMoveSpeedMps = movingSpeedThreshold;
  const diagnostics = (receipt.diagnostics = {
    startTick: null as number | null,
    endTick: null as number | null,
    firingFrames: 0,
    playerAttackStarts: 0,
    framesWithoutThreats: 0,
    movingSeconds: 0,
    immobilizedSeconds: 0,
    distanceMeters: 0,
    circleRadius: undefined as number | undefined,
    bodyAvoidanceFrames: 0,
    phases: [] as string[],
  });
  let selectedButtonHeld = false;
  let sampleUntil: number | null = null;
  let sampleOrigin: { x: number; z: number } | null = null;
  let sampleDirection: { x: number; z: number } | null = null;
  let circle: { x: number; z: number; radius: number } | null = null;
  let lastSampleTick = -1;
  let pendingHits = 0;
  let nextRocketFireTick = -1;
  const rejoin = new Walker();
  const nearSince = new Map<number, number>();
  let kitingNow = false;
  const targetsCourier = (entity: EntitySnapshot): boolean => {
    const brain = entity.infected!,
      pressure = brain.pressureTarget;
    return (pressure && world.tick < pressure.until ? pressure.id : brain.human?.targetId || brain.heardTargetId || 1) === 1;
  };
  observeAttackStarts(world, (_sourceId, targetId) => {
    if (kitingNow && targetId === 1) receipt.attacks++;
  });
  world.events.on('infected.attack', event => {
    if (event.type === 'infected.attack' && lastSampleTick === event.tick - 1 && event.targetId === 1 && event.amount > 0) pendingHits++;
  });
  world.events.on(
    'sim.tick',
    event => {
      if (event.type !== 'sim.tick') return;
      const player = world.entities.get(1),
        p = player?.transform,
        previous = world.previousPlayer;
      if (lastSampleTick !== event.tick - 1 || !p || !previous || !player) {
        pendingHits = 0;
        return;
      }
      const distance = Math.hypot(p.x - previous.x, p.z - previous.z);
      // AI strikes before physics. Classify hits only after the final collision
      // commit, so a requested run into a body or wall cannot count as movement.
      if (distance > movingSpeedThreshold / 60) {
        diagnostics.movingSeconds += 1 / 60;
        receipt.hits = (receipt.hits ?? 0) + pendingHits;
      } else {
        receipt.stationaryHits = (receipt.stationaryHits ?? 0) + pendingHits;
        if (Status.stunned(player, event.tick) || world.systems.infected?.playerPinned?.()) diagnostics.immobilizedSeconds += 1 / 60;
      }
      pendingHits = 0;
      diagnostics.distanceMeters += distance;
    },
    SimPhase.cleanup + 1,
  );
  world.events.on('combat.attack', event => {
    if (event.type === 'combat.attack' && kitingNow && event.sourceId === 1) diagnostics.playerAttackStarts++;
  });
  const kite = (frame: InputFrame): InputFrame => {
    const player = world.entities.get(1),
      position = player?.transform;
    if (!player || !position || player.health.current <= 0) {
      kitingNow = false;
      selectedButtonHeld = false;
      return frame;
    }
    if (sampleUntil !== null && world.tick >= sampleUntil) {
      kitingNow = false;
      const dx = (sampleOrigin?.x ?? position.x) - position.x,
        dz = (sampleOrigin?.z ?? position.z) - position.z;
      const distance = Math.hypot(dx, dz);
      // A retreat can cross the nav-grid edge (L7's truck apron). Walk back to
      // the sampled route point before yielding to a bot whose A* cannot start
      // outside that grid. The physics still owns collisions; never teleport.
      if (sampleOrigin && distance > 1 && world.tick < sampleUntil + 1800) {
        const move = rejoin.step(world, sampleOrigin, 1, 'kiting-rejoin') ?? { x: dx / distance, z: dz / distance };
        return { ...frame, move };
      }
      sampleOrigin = null;
      sampleDirection = null;
      return frame;
    }
    if (sampleUntil === null && world.systems.missions && !policy.encounter(world) && !phases(world, level).some(phase => phase.threat))
      return frame;
    if (world.storyLock) {
      kitingNow = false;
      return frame;
    }
    const threats =
      world.systems.infected?.active.filter(entity => {
        if (
          entity.health.current <= 0 ||
          !entity.infected ||
          entity.hidden ||
          !position ||
          Math.hypot(entity.transform.x - position.x, entity.transform.z - position.z) > 30
        )
          return false;
        if (entity.infected.special !== 'dive' && Math.abs(entity.transform.y - position.y) > 2) return false;
        const brain = entity.infected.human;
        const pressing =
          entity.infected.state === 'chase' ||
          entity.infected.state === 'attack' ||
          !!entity.infected.specialAttack ||
          brain?.mode === 'chase' ||
          brain?.mode === 'bite';
        if (!policy.includes(world, entity, targetsCourier)) return false;
        return pressing && !!world.systems.combat?.query.visible(entity.transform, position);
      }) ?? [];
    const buckets = new Map<string, { x: number; z: number; count: number }>(),
      cell = 7;
    for (const threat of threats) {
      const x = Math.floor(threat.transform.x / cell),
        z = Math.floor(threat.transform.z / cell),
        key = `${x},${z}`;
      const bucket = buckets.get(key) ?? { x: 0, z: 0, count: 0 };
      bucket.x += threat.transform.x;
      bucket.z += threat.transform.z;
      bucket.count++;
      buckets.set(key, bucket);
    }
    let centre: { x: number; z: number } | null = null,
      density = 0;
    // Compare adjacent occupied cells rather than every infected against every
    // other infected; L4/L5 crowds can contain hundreds of living actors.
    for (const key of buckets.keys()) {
      const [x, z] = key.split(',').map(Number);
      let count = 0,
        sumX = 0,
        sumZ = 0;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = buckets.get(`${x + dx},${z + dz}`);
          if (bucket) {
            count += bucket.count;
            sumX += bucket.x;
            sumZ += bucket.z;
          }
        }
      if (count > density) {
        density = count;
        centre = { x: sumX / count, z: sumZ / count };
      }
    }
    const awayX = centre && position ? position.x - centre.x : 0,
      awayZ = centre && position ? position.z - centre.z : 0;
    const separation = Math.hypot(awayX, awayZ);
    const denseHorde =
      !frame.drive &&
      player?.passengerOf === undefined &&
      !!position &&
      !!centre &&
      density >= minimumHordeSize &&
      separation > 0.01 &&
      separation <= 30;
    // L2/L5's first distant chaser is an approach, not yet a close encounter.
    const pursuitRange = policy.pursuitRange;
    const closePursuer = threats.some(entity => {
      // The horde can also threaten followers, but at least one nearby attacker
      // must pursue the courier before replacing her input for this encounter.
      return targetsCourier(entity) && Math.hypot(entity.transform.x - position!.x, entity.transform.z - position!.z) <= pursuitRange;
    });
    // A lone opening enemy killed before reaching the courier is successful
    // combat, not evidence of a moving-target miss. Sample a pressing horde;
    // this also keeps the existing L8 three-body admission rule for every level.
    // The window opens only once a chaser has stayed alive within 10 m of her for a full second: a group shot down
    // before it reaches her (L8's three opening runners) is not a kiting encounter.
    for (const id of [...nearSince.keys()]) if (!threats.some(entity => entity.id === id)) nearSince.delete(id);
    let seasoned = false;
    for (const entity of threats)
      if (targetsCourier(entity) && Math.hypot(entity.transform.x - position.x, entity.transform.z - position.z) <= seasonedRangeM) {
        const since = nearSince.get(entity.id) ?? world.tick;
        nearSince.set(entity.id, since);
        if (world.tick - since >= seasonTicks) seasoned = true;
      } else nearSince.delete(entity.id);
    if (sampleUntil === null && (!closePursuer || !denseHorde || !seasoned)) {
      selectedButtonHeld = false;
      return frame;
    }
    let retreat: { x: number; z: number } | null = null;
    if (denseHorde && position) {
      const nav = world.systems.infected?.nav;
      // Keep the retreat on walkable ground; a tangent is useful when the
      // direct bearing meets a wall. Raw vectors can leave L7's apron grid.
      for (const angle of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
        const x = (awayX * Math.cos(angle) - awayZ * Math.sin(angle)) / separation;
        const z = (awayX * Math.sin(angle) + awayZ * Math.cos(angle)) / separation;
        if (!nav || nav.visible(position, { x: position.x + x * 1.2, z: position.z + z * 1.2 }, 0.45)) {
          retreat = { x, z };
          break;
        }
      }
    }
    if (style === 'circles') {
      // Pick a complete walkable circle through the encounter point, then keep
      // its centre fixed. Following a moving horde centroid is not a circle.
      if (!circle && centre && separation > 0.01) {
        const nav = world.systems.infected?.nav;
        const velocity = player.survivor?.velocity;
        const bearing =
          velocity && Math.hypot(velocity.x, velocity.z) > 0.2
            ? Math.atan2(velocity.z, velocity.x) + Math.PI / 2
            : Math.atan2(-awayZ, -awayX);
        search: for (const radius of [4, 3, 2])
          for (const offset of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
            const angle = bearing + offset;
            const candidate = { x: position.x + Math.cos(angle) * radius, z: position.z + Math.sin(angle) * radius, radius };
            const start = angle + Math.PI;
            let previous = { x: position.x, z: position.z },
              clear = true;
            let floor = world.systems.districts?.groundBelow(position.x, position.z, position.y - 0.7) ?? 0;
            for (let i = 1; i <= 32; i++) {
              const a = start + (i * Math.PI) / 16,
                next = { x: candidate.x + Math.cos(a) * radius, z: candidate.z + Math.sin(a) * radius };
              if (nav && !nav.visible(previous, next, 0.65)) {
                clear = false;
                break;
              }
              const nextFloor = world.systems.districts?.groundBelow(next.x, next.z, floor) ?? floor;
              if (Math.abs(nextFloor - floor) > 0.4) {
                clear = false;
                break;
              }
              floor = nextFloor;
              previous = next;
            }
            if (clear) {
              circle = candidate;
              diagnostics.circleRadius = radius;
              break search;
            }
          }
      }
      retreat = null;
      if (circle) {
        const rx = position.x - circle.x,
          rz = position.z - circle.z,
          radius = Math.hypot(rx, rz);
        // A small radial correction cancels integration drift without stopping
        // or reversing the constant clockwise movement.
        const correction = (circle.radius - radius) * 2,
          length = Math.max(0.001, radius);
        const x = -rz / length + (rx / length) * correction,
          z = rx / length + (rz / length) * correction,
          speed = Math.hypot(x, z);
        retreat = { x: x / speed, z: z / speed };
        // Keep following the circle around bodies that cross it. The live solid
        // query includes crowds/corpses, which the static nav grid cannot see.
        const desired = retreat,
          nav = world.systems.infected?.nav,
          floor = world.systems.districts?.groundBelow(position.x, position.z, position.y - 0.7) ?? 0;
        let best = -1;
        for (const angle of [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          const move = {
            x: desired.x * Math.cos(angle) - desired.z * Math.sin(angle),
            z: desired.x * Math.sin(angle) + desired.z * Math.cos(angle),
          };
          const next = { x: position.x + move.x * 0.7, z: position.z + move.z * 0.7 };
          if (
            (nav && !nav.visible(position, next, 0.45)) ||
            Math.abs((world.systems.districts?.groundBelow(next.x, next.z, floor) ?? floor) - floor) > 0.4
          )
            continue;
          const clear = world.solids?.sweep(player, move, 0.7, player.combat?.radius ?? 0.35, false, true) ?? 0.7;
          if (clear > best) {
            best = clear;
            retreat = move;
          }
          if (clear >= 0.65) break;
        }
        if (Math.abs(retreat.x - desired.x) + Math.abs(retreat.z - desired.z) > 0.01) diagnostics.bodyAvoidanceFrames++;
      }
    }
    // Once a real pursuer has been selected, keep the 20-second sample going
    // even if it briefly drops out of the crowd query. Otherwise fast retreat
    // turns a nominal 20-second encounter into a sub-second measurement.
    if (style === 'retreat' && !retreat && sampleUntil !== null && sampleDirection && position) {
      const nav = world.systems.infected?.nav;
      for (const angle of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
        const x = sampleDirection.x * Math.cos(angle) - sampleDirection.z * Math.sin(angle);
        const z = sampleDirection.x * Math.sin(angle) + sampleDirection.z * Math.cos(angle);
        if (!nav || nav.visible(position, { x: position.x + x * 1.2, z: position.z + z * 1.2 }, 0.45)) {
          retreat = { x, z };
          break;
        }
      }
    }
    // One sustained encounter sample in a marked combat phase per route, followed
    // by a physical return to the route so escort waits remain recoverable.
    if (retreat && sampleUntil === null) {
      sampleUntil = world.tick + 1200;
      sampleOrigin = { x: position!.x, z: position!.z };
      sampleDirection = retreat;
      diagnostics.phases = world.systems.missions ? phases(world, level).map(phase => phase.key) : [];
    }
    kitingNow = !!retreat && sampleUntil !== null && world.tick < sampleUntil;
    if (kitingNow) sampleDirection = retreat;
    if (!kitingNow || !player?.weapons) {
      selectedButtonHeld = false;
      return frame;
    }
    const target = threats.reduce(
      (nearest, entity) =>
        !nearest ||
        Math.hypot(entity.transform.x - position!.x, entity.transform.z - position!.z) <
          Math.hypot(nearest.transform.x - position!.x, nearest.transform.z - position!.z)
          ? entity
          : nearest,
      undefined as (typeof threats)[number] | undefined,
    );
    if (lastSampleTick !== world.tick) {
      receipt.kitingSeconds += 1 / 60;
      receipt.samples++;
      lastSampleTick = world.tick;
    }
    diagnostics.startTick ??= world.tick;
    diagnostics.endTick = world.tick;
    if (!threats.length) diagnostics.framesWithoutThreats++;
    const selectedSide = player.weapons.selectedSide;
    const rocket = world.systems.combat?.runner.loadout.current(selectedSide).id === 'weapon.rocket-launcher';
    if (rocket && nextRocketFireTick < 0) nextRocketFireTick = world.tick + policy.rocketDelayTicks;
    const fire = rocket
      ? { down: world.tick >= nextRocketFireTick, held: false, up: false }
      : { down: !selectedButtonHeld, held: true, up: false };
    if (fire.down || fire.held) diagnostics.firingFrames++;
    if (rocket && fire.down) nextRocketFireTick = Number.POSITIVE_INFINITY;
    selectedButtonHeld = !rocket;
    // The sampled pursuer can leave the live visibility/range query while the
    // 20-second window continues. Keep aiming opposite the chosen retreat
    // direction instead of dividing the now-empty horde vector by zero.
    const aim = separation > 0.01 ? { x: -awayX / separation, z: -awayZ / separation } : { x: -retreat!.x, z: -retreat!.z };
    return {
      ...frame,
      walk: style === 'retreat',
      ...(style === 'circles' ? { navigation: false } : {}),
      move: retreat!,
      aim,
      aimPoint: target
        ? { x: target.transform.x, z: target.transform.z }
        : (centre ?? { x: position.x + aim.x * 10, z: position.z + aim.z * 10 }),
      aimSource: 'pointer',
      // Physical mouse fire is LEFT; ControlIntent maps it to selectedSide.
      left: fire,
      right: { down: false, held: false, up: false },
      mouseAttack: rocket ? fire.down : true,
    };
  };
  world.applyInput = (frame, scheme) => applyInput(kite(frame), scheme);
  // L1's shared generator uses partial setInput patches rather than applyInput.
  // Keep its native patch state separate so injected aim/fire never leaks into
  // the next patch after the encounter (or across a checkpoint clearInput).
  if (policy.patchInputs) {
    const setInput = world.setInput.bind(world),
      clearInput = world.clearInput.bind(world);
    let nativeFrame = structuredClone(world.deviceInput);
    world.setInput = patch => {
      nativeFrame = { ...nativeFrame, ...structuredClone(patch) };
      setInput(kite(nativeFrame));
    };
    world.clearInput = () => {
      clearInput();
      nativeFrame = structuredClone(world.deviceInput);
      kitingNow = false;
    };
  }
  // Cinematic/death locks can leave fewer than 1,200 active frames in the
  // fixed window. Its elapsed clock, rather than sample count, ends the probe.
  return () => sampleUntil !== null && world.tick >= sampleUntil;
}

export function finishKitingReceipt(receipt: KitingReceipt): KitingReceipt {
  // One clock tick per counted sample: integer division avoids the float drift of adding 1/60 repeatedly,
  // which made an exact 2-hit/60 s sample read 1.9999999999999853 and miss the ≥2 floor.
  const seconds = receipt.samples / 60;
  return {
    ...receipt,
    kitingSeconds: seconds,
    hits: receipt.hits ?? 0,
    stationaryHits: receipt.stationaryHits ?? 0,
    hitsPerMinute: seconds > 0 ? ((receipt.hits ?? 0) * 60) / seconds : 0,
    attacksPerMinute: seconds > 0 ? (receipt.attacks * 60) / seconds : 0,
  };
}
