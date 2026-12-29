/**
 * Infected hit displacement probe (PO 2026-12-21 "the red zombie jumped away when hit with the axe").
 * Runs authored weapon hits through the real damage/fall/knockback pipeline and reports per-tick displacement,
 * peak speed, total travel and attributed causes. Usage:
 *   tsx tools/qa/infected-hit-probe.ts [--all-archetypes] [--all-variants] [--crowd]
 */
import { action } from '../../src/data/actions/catalog';
import { comboDefinition } from '../../src/data/meleeCombos';
import { SimWorld } from '../../src/sim/root/SimWorld';
import '../../src/debug/scenarios';
import { installInfectedJumpProbe } from './infected-jump-probe';

interface BlowSpec {
  weapon: string;
  label: string;
  combo?: number;
  roundhouse?: boolean;
  type: 'melee' | 'bullet';
  base?: number;
  radius?: number;
}
const blows: BlowSpec[] = [
  { weapon: 'weapon.fire-axe', label: 'cut-left', combo: 0, type: 'melee' },
  { weapon: 'weapon.fire-axe', label: 'split', combo: 1, type: 'melee' },
  { weapon: 'weapon.fire-axe', label: 'cut-right', combo: 2, type: 'melee' },
  { weapon: 'weapon.fire-axe', label: 'low-sweep', combo: 3, type: 'melee' },
  { weapon: 'weapon.fire-axe', label: 'roundhouse', roundhouse: true, type: 'melee' },
  { weapon: 'weapon.bat', label: 'forehand', combo: 0, type: 'melee' },
  { weapon: 'weapon.bat', label: 'backhand', combo: 1, type: 'melee' },
  { weapon: 'weapon.bat', label: 'overhead', combo: 2, type: 'melee' },
  { weapon: 'weapon.bat', label: 'roundhouse', roundhouse: true, type: 'melee' },
  { weapon: 'weapon.shovel', label: 'swing', combo: 0, type: 'melee' },
  { weapon: 'weapon.kick', label: 'front-kick', combo: 0, type: 'melee' },
  { weapon: 'weapon.kick', label: 'spin-kick', combo: 1, type: 'melee' },
  { weapon: 'weapon.shotgun', label: 'shot', type: 'bullet', base: 240, radius: 18 },
  { weapon: 'weapon.army-mg', label: 'round', type: 'bullet', base: 14, radius: 26 },
];

function resolveDef(spec: BlowSpec) {
  const base = action(spec.weapon);
  if (spec.roundhouse) {
    const r = base.roundhouse!;
    return {
      ...base,
      damage: r.damage,
      range: r.radius,
      arc: 360,
      maxTargets: r.maxTargets,
      knockback: r.knockback,
      knockbackTicks: r.knockbackTicks ?? base.knockbackTicks,
      stagger: r.stagger,
      knockdown: false,
    };
  }
  return comboDefinition(base, spec.combo ?? 0);
}

async function probeHit(
  world: SimWorld,
  archetype: string,
  spec: BlowSpec,
  variant: { label: string; angle: number },
  crowd: boolean,
  attackId: number,
): Promise<Record<string, unknown>> {
  world.loadScenario('horde-arena', 25);
  const ai = world.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  const player = world.entities.get(1)!;
  Object.assign(player.transform, { x: 10, y: 0.705, z: 0 });
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.spatial.set(1, 10, 0);
  player.combat!.staggerUntil = 1_000_000_000;
  world.systems.combat!.damage.god = true;
  const id = ai.spawn(archetype, { x: 12, z: 0 }, { state: 'idle', yaw: Math.PI });
  const target = world.entities.get(id)!;
  target.infected!.speed = 0;
  target.infected!.cooldown = 1_000_000;
  target.combat!.staggerUntil = 1_000_000_000;
  if (crowd) upstreamBodies(world, archetype, id);
  world.update();
  const probe = installInfectedJumpProbe(world, id);
  probe.markStart();
  const def = resolveDef(spec),
    direction = { x: 1, z: 0 },
    aim = { x: Math.cos(variant.angle), y: 0, z: Math.sin(variant.angle) };
  let fired = false;
  const off = world.events.on(
    'sim.tick',
    () => {
      if (fired) return;
      fired = true;
      world.systems.combat!.damage.apply({
        attackId,
        actionId: spec.weapon,
        sourceId: 1,
        targetId: id,
        origin: { x: 10, z: 0 },
        direction,
        ...(spec.type === 'melee' ? { combo: spec.combo ?? 0, aim } : { aim }),
        base: spec.type === 'bullet' ? (spec.base ?? def.damage) : def.damage,
        multiplier: 1,
        type: spec.type,
        knockback: def.knockback,
        ...(def.knockbackTicks === undefined ? {} : { knockbackTicks: def.knockbackTicks }),
        stagger: def.stagger,
        ...(def.knockdown ? { knockdown: true } : {}),
        ...(spec.roundhouse ? { sweep: true } : {}),
        ...(spec.radius ? { radius: spec.radius } : {}),
      });
    },
    4.25,
  );
  for (let tick = 0; tick < 100; tick++) world.update();
  off();
  const resolved = probe.ticks.find(row => row.outcome);
  const active = probe.ticks.filter(row => row.distance > 1e-4);
  const durationTicks = active.length;
  const row = {
    archetype: archetype.replace('infected.', ''),
    weapon: spec.weapon,
    blow: spec.label,
    variant: variant.label,
    crowd,
    zone: resolved?.zone,
    outcome: resolved?.outcome,
    authored: def.knockback,
    durationTicks,
    durationS: +(durationTicks / 60).toFixed(2),
    netTravel: +probe.netSinceMark().toFixed(3),
    pathTravel: +probe.totalPath.toFixed(3),
    maxStep: +probe.maxSingleTick.toFixed(3),
    peakSpeed: +(probe.maxSingleTick * 60).toFixed(2),
    causes: Object.fromEntries(Object.entries(probe.causes()).map(([kind, metres]) => [kind, +metres.toFixed(3)])),
    snapTicks: probe.ticks.filter(t => t.flags.snap).length,
    bigTicks: probe.ticks.filter(t => t.flags.singleTick).map(t => ({ tick: t.tick, metres: +t.distance.toFixed(3), causes: t.causes.map(c => c.kind) })),
    firstSteps: active.slice(0, 6).map(t => +t.distance.toFixed(3)),
    fallTravel: probe.ticks.find(t => t.fall)?.fall?.travelM,
  };
  probe.dispose();
  return row;
}

/** Nearby living bodies and a corpse to exercise overlap/separation pushes (crowd probe). */
function upstreamBodies(world: SimWorld, archetype: string, targetId: number): number[] {
  const ai = world.systems.infected!;
  const ids = [
    ai.spawn(archetype, { x: 13, z: -0.55 }, { state: 'idle', yaw: Math.PI }),
    ai.spawn(archetype, { x: 13, z: 0.55 }, { state: 'idle', yaw: Math.PI }),
    ai.spawn('infected.runner', { x: 12.3, z: 1.05 }, { state: 'idle', yaw: Math.PI }),
  ];
  for (const id of ids.slice(0, 2)) {
    const e = world.entities.get(id)!;
    e.infected!.speed = 0;
    e.infected!.cooldown = 1_000_000;
    e.combat!.staggerUntil = 1_000_000_000;
  }
  const corpse = world.entities.get(ids[2])!;
  corpse.health.current = 0;
  corpse.infected!.recoverAt = -1;
  corpse.corpse = true;
  void targetId;
  return ids;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const archetypes = args.has('--all-archetypes')
    ? ['infected.runner', 'infected.brute', 'infected.armored']
    : ['infected.runner'];
  const variants = args.has('--all-variants')
    ? [
        { label: 'left', angle: -0.35 },
        { label: 'center', angle: 0 },
        { label: 'right', angle: 0.35 },
      ]
    : [{ label: 'center', angle: 0 }];
  const crowd = args.has('--crowd');
  const world = new SimWorld();
  await world.init();
  let attackId = 1;
  try {
    for (const archetype of archetypes)
      for (const spec of blows) {
        const hits = spec.weapon === 'weapon.fire-axe' ? variants : [variants.find(v => v.label === 'center')!];
        for (const variant of hits) console.log(JSON.stringify(await probeHit(world, archetype, spec, variant, crowd, attackId++)));
      }
  } finally {
    world.dispose();
  }
}

if (process.argv[1]?.endsWith('infected-hit-probe.ts')) await main();
