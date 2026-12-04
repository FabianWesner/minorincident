import { levelTen } from '../../../src/levels/L10';
import { setArenaBoss } from '../../../src/levels/L8/actorState';
import { levelEightPresentation } from '../../../src/levels/L8/presentation';
/** Provides reusable health-bar fixture setup for acceptance probes. */
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { barEligible, followerBarCap } from '../../../src/render/HealthBars';
import { infectedDefinitions } from '../../../src/data/infected';
import type { Tier } from './probe';

/** Owns controlled production health-bar fixtures so the acceptance fixture runner stays focused on fixture scheduling. */
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;

async function arena(tier: Tier) {
  void tier;
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario('horde-arena', 1);
    return world;
  } catch (error) {
    world.dispose();
    throw error;
  }
}

/** Enemy-bar eligibility cells at the interaction boundaries (production barEligible). */
function enemyBarCells(specimen: EntitySnapshot) {
  // PO 2026-11-28: the pursuing L10 Mega joins mandatory bars only after cure installation.
  // Shielded riot infected, Alphas and engaged arena bosses always keep the bar; every other infected
  // (incl. infected zoo animals) shows it after a player hit or while targeting the player within
  // ~6 m; dead ones show none; healthy animals none.
  const cell = (label: string, archetype: string, expected: boolean, mutate: (e: EntitySnapshot) => void) => {
    const e = structuredClone(specimen);
    e.archetype = archetype;
    mutate(e);
    const flag = !!infectedDefinitions.find(def => def.id === archetype)?.bar;
    return {
      label,
      archetype,
      distance: Math.hypot(e.transform.x, e.transform.z),
      expected,
      eligible: barEligible(e, { x: 0, z: 0 }, flag, undefined, levelEightPresentation.actor?.traits?.(e)?.healthBarHidden, levelEightPresentation.actor?.traits?.(e)?.healthBarMandatory),
    };
  };
  const mandatory: [string, string, (e: EntitySnapshot) => void][] = [
    [
      'shielded riot infected',
      'infected.riot',
      e => {
        e.combat!.shield = true;
      },
    ],
    [
      'engaged arena boss',
      'infected.gorilla',
      e => {
        setArenaBoss(e, { arena: 'gorilla', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
      },
    ],
  ];
  const cells = [
    cell('alpha far/healthy', 'infected.alpha', true, e => {
      e.transform.x = 40;
    }),
    ...mandatory.map(([label, archetype, mutate]) =>
      cell(`${label} far/healthy`, archetype, true, e => {
        e.transform.x = 40;
        mutate(e);
      }),
    ),
    ...['infected.runner', 'infected.lion', 'infected.gorilla', 'infected.zebra', 'infected.flamingo'].flatMap(archetype => [
      cell(`${archetype} far/healthy unengaged`, archetype, false, e => {
        e.transform.x = 15;
      }),
      cell(`${archetype} targeting player at 6 m`, archetype, true, e => {
        e.transform.x = 6;
        e.infected!.targetId = 1;
      }),
      cell(`${archetype} targeting player at 6.01 m`, archetype, false, e => {
        e.transform.x = 6.01;
        e.infected!.targetId = 1;
      }),
      cell(`${archetype} player-hit at 40 m`, archetype, true, e => {
        e.transform.x = 40;
        e.infected!.hitByPlayer = true;
      }),
      cell(`${archetype} dead after player hit`, archetype, false, e => {
        e.transform.x = 2;
        e.infected!.hitByPlayer = true;
        e.health.current = 0;
      }),
    ]),
    cell('runner heard the player within 6 m', 'infected.runner', true, e => {
      e.transform.x = 6;
      e.infected!.heardTargetId = 1;
    }),
    // r32: the elephant's bar appears only when his finale fight engages, never while he waits in his enclosure.
    cell('elephant waiting in its arena, player-hit', 'infected.elephant', false, e => {
      e.transform.x = 6;
      e.infected!.hitByPlayer = true;
      setArenaBoss(e, { arena: 'elephant', slot: 0, engaged: false, exposedUntil: 0, readyAt: 0 });
    }),
    cell('elephant engaged finale boss far/healthy', 'infected.elephant', true, e => {
      e.transform.x = 40;
      setArenaBoss(e, { arena: 'elephant', slot: 0, engaged: true, exposedUntil: 0, readyAt: 0 });
    }),
    cell('healthy zoo animal near', 'animal.zebra', false, e => {
      e.transform.x = 3;
      delete e.infected;
      e.faction = 'civilian';
      e.health.current = e.health.max;
    }),
  ];
  return cells;
}

/** The pursuing L10 Mega: bar hidden before cure installation, shown after. */
function megaBarCells(specimen: EntitySnapshot) {
  const cells: { label: string; archetype: string; distance: number; expected: boolean; eligible: boolean }[] = [];
  const mega = structuredClone(specimen);
  mega.archetype = 'infected.alpha';
  mega.transform.x = 40;
  mega.infected!.pursuit = true;
  const megaBefore = barEligible(mega, { x: 0, z: 0 }, true, new Set([mega.id]), false, false, { level: levelTen });
  const megaAfter = barEligible(mega, { x: 0, z: 0 }, true, undefined, false, false, { level: levelTen });
  cells.push({
    label: 'pursuing Mega before cure installation',
    archetype: mega.archetype,
    distance: 40,
    expected: false,
    eligible: megaBefore,
  });
  cells.push({
    label: 'pursuing Mega after cure installation',
    archetype: mega.archetype,
    distance: 40,
    expected: true,
    eligible: megaAfter,
  });
  return cells;
}

/** G-12: 35 followers all eligible, no finite follower cap. */
function followerBarCheck(specimen: EntitySnapshot, add: Add): void {
  // A real civilian component supplies all fields expected by the production eligibility function.
  const followers: EntitySnapshot[] = Array.from({ length: 35 }, (_, i) => ({
    ...structuredClone(specimen),
    id: 1000 + i,
    faction: 'civilian',
    infected: undefined,
    hidden: false,
    civilian: {
      state: 'calm',
      ambient: false,
      adult: true,
      pet: null,
      owner: null,
      variant: '',
      routine: '',
      waypoints: [],
      waypoint: 0,
      pauseUntil: 0,
      entered: 0,
      until: 0,
      downTicks: 0,
      eyesGlow: false,
      veins: 0,
      attacker: 0,
      threat: { x: 0, z: 0 },
      path: [],
      goal: -1,
      pathIndex: 0,
      gore: false,
      knockedUntil: 0,
      survivor: { key: `fixture-${i}`, mode: 'follow', leader: 1, slot: i, cover: false, waitAt: 0, foundAt: 0 },
    },
  }));
  const visible = followers.filter(e => barEligible(e, { x: 0, z: 0 }, false)).length;
  add(
    'G-12',
    '35-follower production eligibility and cap',
    { eligible: visible, cap: String(followerBarCap) },
    '35/35 eligible; no finite follower cap (pixels still unreviewed)',
    visible === 35 && followerBarCap >= 35,
  );
}

/** Mandatory health-bar eligibility per archetype and state in a controlled arena. */
export async function healthBarFixture(tier: Tier, add: Add): Promise<void> {
  const world = await arena(tier);
  try {
    const id = world.systems.infected!.spawn('infected.runner', { x: 10, z: 0 }),
      specimen = world.entities.get(id)!;
    const cells = [...enemyBarCells(specimen), ...megaBarCells(specimen)];
    add(
      'G-24',
      'production enemy-bar eligibility at interaction boundaries',
      cells,
      'PO approved 2026-11-28: shielded riot, Alpha and engaged arena bosses always on; pursuing Mega bar hidden before cure installation and shown after; every other infected bar only after a player hit or targeting within ~6 m (6 m in, 6.01 m out); dead ones and healthy animals off',
      cells.every(entry => entry.eligible === entry.expected),
    );
    followerBarCheck(specimen, add);
  } finally {
    world.dispose();
  }
}
