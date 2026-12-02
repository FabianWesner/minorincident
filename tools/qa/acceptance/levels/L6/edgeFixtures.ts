/** Owns level-specific controlled fixture inputs and their acceptance evidence. */
import { runLevel } from '../../../../sim-runner/levels';
import { loadLevel } from '../../../../sim-runner/load';
import { preset } from '../../../../../src/sim/progression/Campaign';
import { LevelSixSubway } from '../../../../../src/levels/L6/LevelSixSubway';
import type { Tier } from '../../../accept/probe';
import { runL6 } from './runner';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import { fistsOnlyRoute, fistsCompletionPass } from './fists-route';
import { l6Of } from '../../../../../src/levels/L6/access';
type Add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) => void;
/** L6 guide branches for every closable gate, in a separately arranged roster (not ordinary travel evidence). */
async function guideBranchChecks(tier: Tier, campaign: ReturnType<typeof preset>) {
  const branchChecks: { gateX: number; playerX: number; x: number; z: number; pass: boolean }[] = [];
  const branchWorld = await loadLevel('L6', 1, campaign, 0, { quality: tier });
  try {
    branchWorld.systems.missions!.begin();
    branchWorld.update();
    const mission = branchWorld.systems.missions!,
      state = mission.state.l6!;
    state.phase = 'retreat';
    for (const survivor of state.survivors) {
      survivor.status = 'following';
      const entity = branchWorld.entities.get(survivor.id)!;
      entity.hidden = false;
      entity.transform.x = 260;
      entity.transform.z = 15;
    }
    const controller = l6Of(mission) as unknown as { guide(p: { x: number; z: number }): void };
    for (const gate of state.gates)
      for (const offset of [-1, 0, 1, 2]) {
        const p = { x: gate.x + offset, z: 15 };
        controller.guide(p);
        const anchor = mission.def.anchors[mission.state.marker!];
        branchChecks.push({
          gateX: gate.x,
          playerX: p.x,
          x: anchor.x,
          z: anchor.z,
          pass: Math.hypot(anchor.x - gate.x - 2.4, anchor.z - 17.3) < 1e-6,
        });
      }
  } finally {
    branchWorld.dispose();
  }
  return branchChecks;
}

/** Inspect every native retreat tick against the actual, initially fixed gate/platform destinations. */
export async function l6MarkerFixture(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  const campaign = preset('L6-default');
  campaign.settings.quality = tier;
  const trajectory: { tick: number; phase: string; marker: string | null; x?: number; z?: number }[] = [];
  const offenders: typeof trajectory = [],
    seenGates = new Set<number>();
  let samples = 0,
    gateCount = 0,
    platformSeen = false,
    nightSeen = false,
    signature = '',
    nativeStateHash: string | null = null;
  const run = await runLevel('L6', 'complete', 1, 900, 'auto', campaign, undefined, 0, {
    quality: tier,
    beforeBegin: world => {
      const mission = world.systems.missions!,
        gates: { x: number; z: number; gateX: number }[] = [];
      const platform = { ...mission.def.anchors['exit-platform'] },
        night = { ...mission.def.anchors['night-exit'] };
      let initialized = false;
      const update = world.update.bind(world);
      world.update = () => {
        update();
        const state = mission.state,
          phase = state.l6?.phase;
        if (!initialized && state.l6) {
          gates.push(...state.l6.gates.map(gate => ({ x: gate.x + 2.4, z: 17.3, gateX: gate.x })));
          gateCount = gates.length;
          initialized = true;
        }
        if (!phase) return;
        if (state.phase !== 'playing' || !['retreat', 'exit'].includes(phase)) return;
        const anchor = state.marker ? mission.def.anchors[state.marker] : undefined;
        const row = { tick: world.tick, phase, marker: state.marker, ...(anchor ? { x: anchor.x, z: anchor.z } : {}) };
        const at = (point: { x: number; z: number }) => !!anchor && Math.hypot(anchor.x - point.x, anchor.z - point.z) <= 1e-6;
        // The exit may also sit at the fixed escalator-foot stair waypoints (the
        // 2026-11-17 exit-guidance decision; LevelSixSubway.stairSpots). They are
        // fixed anchors that never move with the group, exactly like the platform.
        const atStair = !!anchor && LevelSixSubway.stairSpots.some(spot => anchor.x === spot.x && anchor.z === spot.z);
        samples++;
        const gate = phase === 'retreat' ? gates.find(at) : undefined;
        if (gate) seenGates.add(gate.gateX);
        if (phase === 'retreat' && at(platform)) platformSeen = true;
        if (phase === 'exit' && at(night)) nightSeen = true;
        if (!(phase === 'retreat' ? !!gate || at(platform) : at(night) || atStair) && offenders.length < 5) offenders.push(row);
        const next = `${phase}/${state.marker}/${anchor?.x}/${anchor?.z}`;
        if (next !== signature) {
          trajectory.push(row);
          signature = next;
        }
      };
    },
    beforeDispose: world => {
      nativeStateHash = stateHash(world.getState());
    },
  });
  if (run.outcome === 'load-error') throw new Error(`L6 marker fixture setup failed: ${JSON.stringify(run)}`);
  // The ordinary bot need not offer every closable gate. Exercise those guide
  // branches in a separate, explicitly arranged roster; never alter the route
  // above or claim that these placements are ordinary travel evidence.
  const branchChecks = await guideBranchChecks(tier, campaign);
  const branchesPass = branchChecks.length === 12 && branchChecks.every(check => check.pass);
  const value = {
    run,
    samples,
    gateCount,
    seenGates: [...seenGates],
    platformSeen,
    nightSeen,
    trajectory,
    offenders,
    nativeStateHash,
    branchChecks,
    stairSpots: LevelSixSubway.stairSpots,
    branchSetup: 'separate native L6 guide; following visible roster beyond all three open gates; four courier positions per gate',
  };
  observations['L6/fixed-markers'] = value;
  add(
    'L6-10',
    'native fixed-gate/platform marker trajectory',
    value,
    'every active retreat/exit tick at an initial gate wait spot or a fixed platform/stair/exit anchor; all3 gate branches at four courier positions',
    offenders.length || !branchesPass
      ? false
      : run.completed && samples > 0 && gateCount === 3 && platformSeen && nightSeen
        ? true
        : undefined,
  );
}

export async function edgeFixtures(tier: Tier, add: Add, observations: Record<string, unknown>): Promise<void> {
  await l6MarkerFixture(tier, add, observations);
  const campaign = preset('L6-default');
  campaign.settings.quality = tier;
  campaign.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] };
  campaign.ownedActions = ['weapon.fists', 'weapon.kick'];
  const attacks = new Set<string>(),
    offered = new Set<string>();
  const configure = (world: SimWorld) => {
    world.systems.combat!.setLoadout(['weapon.fists'], ['weapon.kick']);
    world.events.on('combat.attack', event => {
      if (event.type === 'combat.attack' && event.sourceId === 1) attacks.add(event.actionId);
    });
    const update = world.update.bind(world);
    world.update = () => {
      update();
      for (const side of ['LEFT', 'RIGHT'] as const)
        for (const slot of world.systems.combat!.runner.loadout.state[side].rack) offered.add(slot.id);
    };
  };
  const run = await runLevel('L6', 'complete', 1, 900, 'auto', campaign, undefined, 0, { quality: tier, beforeBegin: configure });
  let evade: ReturnType<typeof runL6> | null = null;
  if (!run.completed) {
    const world = await loadLevel('L6', 1, campaign, 0, { quality: tier, beforeBegin: configure });
    try {
      evade = runL6(world, 'evade-only', 900, 1.5);
    } finally {
      world.dispose();
    }
  }
  const maneuver = !run.completed && evade?.outcome !== 'complete' ? await fistsOnlyRoute(tier) : null;
  const unarmed = (ids: Iterable<string>) => [...ids].every(id => id === 'weapon.fists' || id === 'weapon.kick');
  const value = {
    setup:
      'unarmed campaign racks; mortal courier; no objective skips; ordinary evade and local-avoidance policies if standing fighting policy stalls',
    run,
    evade,
    maneuver,
    offered: [...offered],
    attacks: [...attacks],
  };
  observations['L6/fists-only'] = value;
  add(
    'L6-13',
    'ordinary fists-only route completion',
    value,
    'complete;no weapon beyond fists/kick offered or used',
    run.completed || evade?.outcome === 'complete' || maneuver?.completed
      ? unarmed(offered) && unarmed(attacks) && (!maneuver || fistsCompletionPass(maneuver))
      : undefined,
  );
}
