/** L9 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';

export function l9Rows(ctx: RowContext): void {
  const { receipt, add, number, observation, final, competent } = ctx;
  const hits = observation.ledger.filter(event => event.type === 'vehicle.durability-hit');
  const archetypes = new Map(observation.final.census.map(e => [e.id, e.archetype]));
  // PO 2026-11-11 billing (implemented 77747c73; target adopted 2026-11-19, s168/s171): ramming
  // ordinary infected is free; brute/armored/riot and bloated contacts cost 10, elephant 20;
  // stopped/surround hull attacks stay 10.
  add(
    'L9-04',
    'actual contact/attack durability transactions',
    hits,
    'PO 2026-11-11 (implemented 77747c73): moving regular contact 0; brute/armored/riot contact 10; elephant 20; bloated 10; stopped/surround attack 10; each clamped at zero',
    hits.length
      ? hits.every(event => {
          if (event.type !== 'vehicle.durability-hit' || event.source === 'obstacle') return true;
          const archetype = archetypes.get(event.targetId),
            heavy = ['infected.brute', 'infected.armored', 'infected.riot'].includes(archetype ?? '');
          const amount =
            event.source === 'attack' ? 10 : archetype === 'infected.elephant' ? 20 : archetype === 'infected.bloated' || heavy ? 10 : 0;
          return event.after === Math.max(0, event.before - amount);
        })
      : undefined,
  );
  const signals = observation.ledger.filter(event => event.type === 'mission.signal');
  number(
    'L9-07',
    'crash impact count on ordinary route',
    signals.filter(event => event.type === 'mission.signal' && event.name === 'l9.crash-impact').length,
    1,
    1,
  );
  const wreckObjective = observation.ledger.find(event => event.type === 'objective.started' && event.id === 'reach-outskirts'),
    impact = signals.find(event => event.type === 'mission.signal' && event.name === 'l9.crash-impact');
  add(
    'L9-07',
    'wreck objective starts after crash impact',
    { objectiveTick: wreckObjective?.tick, impactTick: impact?.tick },
    'objectiveTick ≥ impactTick',
    wreckObjective && impact ? wreckObjective.tick >= impact.tick : undefined,
  );
  number('L9-09', 'detailed resident chunk peak', observation.maxDetailedChunks, 0, 25);
  const driving = final.l9?.driving;
  const signalTick = (name: string) => signals.find(event => event.type === 'mission.signal' && event.name === `l9.${name}`)?.tick;
  if (competent && receipt.run?.completed) {
    add(
      'L9-14',
      'ordinary route activates native school-bus pursuit',
      { bus: driving?.busId, tick: signalTick('bus-chase') },
      'one existing bus enters pursuit; ram/spill/collision termination require separate coverage',
      !!driving?.busId && signalTick('bus-chase') !== undefined,
    );
    const evacuated = signals
      .filter(event => event.type === 'mission.signal' && event.name === 'l9.survivor-evacuated')
      .map(event => (event.type === 'mission.signal' ? event.actorId : undefined));
    add(
      'L9-15',
      'completed evacuation ledger matches actual truck arrival signals',
      { evacuated, ledger: driving?.evacuated, sam: driving?.samId, completeAt: signalTick('evacuation-complete') },
      'all ledger IDs have one truck arrival; companion excluded; visual transfer and late fence remain open',
      !!driving?.evacuationDone &&
        evacuated.length === driving.evacuated.length &&
        driving.evacuated.every(id => id !== driving.samId && evacuated.filter(other => other === id).length === 1),
    );
    const mega = signalTick('mega-boarded'),
      collapse = signalTick('bridge-collapse'),
      impact = signalTick('crash-impact');
    add(
      'L9-16',
      'Mega landing precedes deck collapse and impact',
      { mega, collapse, impact },
      'landing < collapse < impact; physical motion and span readability remain open',
      mega !== undefined && collapse !== undefined && impact !== undefined && mega < collapse && collapse < impact,
    );
    const weapons = [...new Set([...(final.racks?.LEFT ?? []), ...(final.racks?.RIGHT ?? [])])];
    // PO 2026-11-22 removed the crawl; l9.rise is the current clearance signal.
    add(
      'L9-17',
      'completed crossing retains only the axe in carried racks',
      { weapons, lostAt: signalTick('weapons-lost'), clearAt: signalTick('rise') },
      'exactly [axe], with loss before clearance; rendered rack and input causality remain open',
      weapons.length === 1 &&
        weapons[0] === 'weapon.fire-axe' &&
        (signalTick('weapons-lost') ?? Infinity) < (signalTick('rise') ?? -Infinity),
    );
  }
  add(
    'L9-13',
    'ordinary optional repair stays within its finite tick budget',
    driving?.repairTicks ?? null,
    '1..1200 held ticks; zero means the optional bay was skipped',
    driving?.repairTicks ? driving.repairTicks <= 1200 : undefined,
  );
}
