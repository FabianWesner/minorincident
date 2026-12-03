/** Installs a run's input, damage and companion observations after the level begins. */
import type { Page } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { browserLevelConfig } from './level-scripts';
type InstrumentationOptions = { audit: boolean; companionTrace: boolean; config: typeof browserLevelConfig };
export async function installRunInstrumentation(page: Page, options: InstrumentationOptions): Promise<void> {
  await page.evaluate(installBrowserInstrumentation, options);
}
function installBrowserInstrumentation({ audit, companionTrace, config }: InstrumentationOptions): void {
  const observation = window as unknown as {
    __playtestAttacks: Record<string, number>;
    __playtestCompleted?: unknown[];
    __playtestDamage: unknown[];
  };
  observation.__playtestAttacks = {};
  observation.__playtestCompleted ??= [];
  const game = (window.__SCENE__ as unknown as { game: Game }).game,
    world = game.world;
  const mission = world.systems.missions!;
  if (config[world.scenario ?? '']?.traceCompanion && companionTrace) {
    const trace = window as unknown as { __playtestCompanionTrace?: unknown[]; __playtestEscortEvents?: unknown[] };
    trace.__playtestCompanionTrace = [];
    trace.__playtestEscortEvents = [];
    for (const type of config[world.scenario ?? '']?.traceEvents ?? [])
      world.events.on(type, event => {
        const id = 'targetId' in event ? event.targetId : 'id' in event ? event.id : -1;
        if (typeof id === 'number' && world.entities.get(id)?.civilian?.survivor)
          trace.__playtestEscortEvents!.push(structuredClone(event));
      });
    world.events.on('sim.tick', event => {
      if (event.type !== 'sim.tick' || world.tick % 30 !== 0) return;
      const player = world.entities.get(1),
        dog = [...world.entities.iterate()].find(actor => actor.companion);
      const root = dog && game.view.labProbes().npcs?.heroRoot(dog.id);
      if (player && dog)
        trace.__playtestCompanionTrace!.push({
          tick: world.tick,
          paused: game.clock.paused,
          render: {
            present: !!root,
            visible: root?.visible,
            parentVisible: root?.parent?.visible,
            world: root?.matrixWorld.elements.slice(12, 15),
          },
          hud: document.querySelector('[data-testid=corgi-state]')?.textContent,
          survivors: (window.__playtestCompanion(world).survivors ?? []).map(row => ({
            id: row.id,
            status: row.status,
            hp: world.entities.get(row.id)?.health.current,
          })),
          player: { x: player.transform.x, z: player.transform.z },
          corgi: {
            id: dog.id,
            x: dog.transform.x,
            z: dog.transform.z,
            hidden: !!dog.hidden,
            state: dog.companion!.state,
            following: dog.companion!.following,
            path: dog.companion!.path.slice(),
            goal: dog.companion!.goal,
            pathIndex: dog.companion!.pathIndex,
            velocity: dog.companion!.velocity,
            motion: dog.motion?.speed,
          },
          distance: Math.hypot(player.transform.x - dog.transform.x, player.transform.z - dog.transform.z),
        });
    });
  }
  world.events.on('level.completed', event => {
    if (event.type !== 'level.completed') return;
    observation.__playtestCompleted!.push({
      level: event.id,
      tick: world.tick,
      result: structuredClone(event.result),
      steps: mission.def.steps.map(s => ({ id: s.id, optional: !!s.optional, status: mission.state.steps[s.id].status })),
    });
  });
  const resolvedAudit = window as unknown as {
    __playtestResolved: { attackId: number; tick: number; queryIds: number[]; hitIds: number[]; damage: unknown[] }[];
  };
  resolvedAudit.__playtestResolved = [];
  const resolvedSeen = new Set<number>(),
    attackDamage = new Map<number, unknown[]>();
  world.events.on('combat.hit', event => {
    if (event.type === 'combat.hit' && event.sourceId === 1) {
      const rows = attackDamage.get(event.attackId) ?? [];
      rows.push(structuredClone(event));
      attackDamage.set(event.attackId, rows);
    }
  });
  world.events.on('sim.tick', () => {
    const combat = world.systems.combat,
      source = world.entities.get(1);
    if (!combat || !source) return;
    for (const attack of Object.values(combat.runner.running)) {
      if (!attack || !attack.resolved || attack.def.category !== 'melee' || resolvedSeen.has(attack.id)) continue;
      resolvedSeen.add(attack.id);
      const queryIds = combat.query
        .melee(
          source.id,
          source.transform,
          attack.aim,
          attack.def.range,
          attack.def.arc,
          attack.def.maxTargets,
          attack.inPlace,
          attack.target,
        )
        .map(target => target.id);
      resolvedAudit.__playtestResolved.push({
        attackId: attack.id,
        tick: world.tick,
        queryIds,
        hitIds: [...attack.hit],
        damage: attackDamage.get(attack.id) ?? [],
      });
      if (resolvedAudit.__playtestResolved.length > 200) resolvedAudit.__playtestResolved.shift();
      attackDamage.delete(attack.id);
    }
  });
  world.events.on('combat.attack', event => {
    if (event.type === 'combat.attack' && event.sourceId === 1)
      observation.__playtestAttacks[event.actionId] = (observation.__playtestAttacks[event.actionId] ?? 0) + 1;
  });
  observation.__playtestDamage = [];
  if (config[world.scenario ?? '']?.combatAudit || audit || companionTrace) {
    world.events.on('combat.hit', event => {
      if (event.type === 'combat.hit' && (event.sourceId === 1 || event.targetId === 1))
        observation.__playtestDamage.push({
          ...event,
          source: world.entities.get(event.sourceId)?.archetype,
          target: world.entities.get(event.targetId)?.archetype,
          targetHp: world.entities.get(event.targetId)?.health.current,
          shieldBrokenUntil: world.entities.get(event.targetId)?.combat?.shieldBrokenUntil,
        });
    });
    world.events.on('player.damaged', event => {
      if (event.type === 'player.damaged') observation.__playtestDamage.push(event);
    });
    world.events.on('vehicle.durability-hit', event => {
      if (event.type === 'vehicle.durability-hit') observation.__playtestDamage.push(event);
    });
  }
}
