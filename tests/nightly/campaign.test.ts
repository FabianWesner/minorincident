import { l10PursuitOf } from '../../src/levels/L10/services';
import { megaBuildingOverlap } from '../helpers/megaBuildingOverlap';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { arrivingSurvivors, newCampaign } from '../../src/sim/progression/Campaign';
import { levelIds, nextLevel } from '../../src/sim/level/level';
import { completeCampaignLevel } from '../../src/sim/progression/carryover';
import { validateSave } from '../../src/sim/progression/Save';
import { CivilianReactionObserver, type IdleOffender } from '../../tools/qa/civilianReaction';
import { runLevel, type LevelReport } from '../../tools/sim-runner/levels';
import { l7EncountersOf } from '../../src/levels/L7/services';
import { l8Of } from '../../src/levels/L8/access';
import { l9Of } from '../../src/levels/L9/access';

test('nightly campaign: one continuous seed-1 bot run L1 → credits with the real campaign handovers', async () => {
  await megaBuildingOverlap();
  const save = newCampaign('female', 1);
  const reports: (LevelReport & { racks: typeof save.racks; survivors: string[] })[] = [];
  const out = 'test-results/nightly/campaign-seed-1.json';
  /** Shared threat reaction invariant (PO 12-16): nobody stays idle beside an infected (tools/qa/civilianReaction.ts). */
  const idlePeople: Record<string, IdleOffender[]> = {};
  try {
    for (const level of levelIds) {
      const n = level;
      const transport = structuredClone(save.transport);
      const abilities = save.ownedActions.filter(id => id.startsWith('ability.'));
      const racks = structuredClone(save.racks);
      const survivors = [...(save.survivors ?? [])];
      let shelteredPassengers: number[] = [],
        researchCompanion: number | undefined;
      const reaction = new CivilianReactionObserver();
      const report = await runLevel(level, 'complete', save.seed, level === 'L10' ? 3600 : 1200, 'auto', save, (world, result) => {
        // Match Game's completion callback, including the exact zoo APC payload.
        if (level === 'L6') {
          const held = world.entities.get(1)!.weapons!;
          // Every level starts with its fixed set (PO 2026-11-19), so the order may differ from the rack handed over.
          expect({ LEFT: held.LEFT.rack.map(s => s.id).sort(), RIGHT: held.RIGHT.rack.map(s => s.id).sort() }).toEqual({
            LEFT: [...racks.LEFT].sort(),
            RIGHT: [...racks.RIGHT].sort(),
          });
          expect(survivors).toEqual(save.survivors);
          const roster = world.systems.missions!.state.l6!.survivors;
          expect(roster.slice(0, save.stationOccupants!.length).map(e => e.id)).toEqual(save.stationOccupants!.map(e => e.id));
          expect(roster.slice(save.stationOccupants!.length).map(e => e.key)).toEqual(survivors);
        }
        if (level === 'L7') expect(l7EncountersOf(world)!.state.roster.map(r => r.id)).toEqual(arrivingSurvivors(save)!.map(e => e.id));
        if (level === 'L8') {
          // Soldiers and residents join on the way; everybody who arrived stays on the roster.
          const arrived = arrivingSurvivors(save)!.map(e => e.id);
          expect(l8Of(world.systems.missions!)!.state.roster.slice(0, arrived.length)).toEqual(arrived);
          save.transport = l8Of(world.systems.missions!)!.transferOrNull() ?? undefined;
        }
        if (level === 'L9') {
          expect(l9Of(world.systems.missions!)!.state.carId).toBe(transport!.vehicle.id);
          expect(l9Of(world.systems.missions!)!.state.preCrashDurability).toBeLessThanOrEqual(transport!.vehicle.health.current);
          const driving = l9Of(world.systems.missions!)!.driving.state;
          // PO's bridgehead evacuation permits visible casualties; Sam stays aboard for the crash and L10.
          shelteredPassengers = transport!.occupants
            .map(e => world.getEntity(e.id))
            .filter(e => e && e.id !== 1 && e.id !== driving.samId && !e.companion && e.health.current > 0 && !e.infected && !e.infection)
            .map(e => e!.id)
            .sort((a, b) => a - b);
          expect(driving.evacuationDone).toBe(true);
          expect([...driving.evacuated].sort((a, b) => a - b)).toEqual(shelteredPassengers);
          const sam = world.getEntity(driving.samId);
          researchCompanion = sam && sam.health.current > 0 && !sam.infected ? sam.id : undefined;
        }
        expect(world.systems.combat!.damage.god).toBe(false);
        if (level === 'L10') {
          const m = world.systems.missions!;
          expect(m.state.epilogue!.phase).toBe('done');
          expect(m.state.states['cure-released']).toBe(true);
          expect(l10PursuitOf(world)!.state.mode).toBe('dead');
          expect(world.systems.progression!.campaign!.world?.infectionCleared?.level).toBe('L10');
          expect(world.events.events().filter(e => e.type === 'level.completed' && e.id === 'L10')).toHaveLength(1);
        }
        completeCampaignLevel(save, level, result, world);
        expect(save.results?.[level]).not.toHaveProperty('escapedSurvivors');
        expect(save.results?.[level]).not.toHaveProperty('companion');
        expect(save.results?.[level]).not.toHaveProperty('survivors');
        if (level === 'L5') {
          expect(save.results?.L5).not.toHaveProperty('stationOccupants');
          expect(save.stationOccupants).toBeDefined();
        }
        if (level === 'L10') {
          // Game.saveCampaign materializes the live L10 arsenal/world after completion.
          const live = world.systems.progression!.campaign!;
          save.ownedActions = [...live.ownedActions];
          save.racks = structuredClone(live.racks);
          save.world = structuredClone(live.world);
          save.levelResume = world.systems.missions!.saveResume();
        }
      }, 0, { onTick: w => reaction.onTick(w) });
      idlePeople[level] = [...reaction.offenders.values()];
      reports.push({ ...report, racks: structuredClone(save.racks), survivors: [...(save.survivors ?? [])] });
      console.log(
        JSON.stringify({ level, completed: report.completed, time: report.time, deaths: report.deaths, blocker: report.blocker }),
      );
      expect(report.completed, JSON.stringify(report)).toBe(true);
      if (level === 'L10') expect(report.cureReleases).toBe(1);
      expect(save.completedThrough).toBe(n);
      expect(save.unlockedLevel).toBe(nextLevel(n) ?? n);
      expect(save.pending).toBeUndefined();
      expect(validateSave(save)).toBe(true);
      if (level === 'L1') expect(save.world?.L1).toBeDefined();
      if (level === 'L5') expect(save.stationOccupants).toBeDefined();
      if (level === 'L7') expect(save.racks.RIGHT).toContain('weapon.rocket-launcher');
      if (level === 'L9') {
        // PO 2026-11-19: the crossing loses the axe too; the committed L10 handover is unarmed.
        expect(save.racks).toEqual({ LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] });
        expect(save.ownedActions.filter(id => id.startsWith('weapon.'))).toEqual(['weapon.fists']);
        expect(save.selectedAction).toBe('weapon.fists');
        expect(save.ownedActions.filter(id => id.startsWith('ability.'))).toEqual(abilities);
        expect(save.crossingHandover!.shelteredPassengers.map(e => e.id).sort((a, b) => a - b)).toEqual(shelteredPassengers);
        expect(save.crossingHandover!.researchCompanion?.id).toBe(researchCompanion);
      }
      if (level === 'L8') {
        expect(save.transport?.vehicle.archetype).toBe('vehicle.military-apc');
        expect(save.transport?.occupants.find(e => e.id === 1)?.weapons?.RIGHT.rack.map(s => s.id)).toEqual(save.racks.RIGHT);
      }
    }
    expect(reports).toHaveLength(10);
    expect(save.crossingHandover?.applied).toBe(true);
    // PO 2026-11-19: the launcher already stays in the L8 armory; the crossing loses the rest.
    expect(save.crossingHandover?.lostWeapons).toContain('weapon.assault-rifle');
    expect(save.crossingHandover?.lostWeapons).not.toContain('weapon.rocket-launcher');
    expect(save.transport).toBeUndefined();
    expect(save.completedThrough).toBe('L10');
    expect(nextLevel('L10')).toBeUndefined();
    expect(save.results!.L10.time).toBe(reports[9].time);
    expect(reports[9].regions).toHaveLength(7);
    // PO's story-goal graph replaces the former region-as-objective IDs; all seven regions remain required above.
    expect(reports[9].objectiveTimeline.map(e => e.id)).toEqual([
      'crash',
      'farmstead',
      'restricted-zone',
      'research-hangar',
      'research',
      'cure',
      'research-exit',
      'delivery-corridor',
      'dispersal-complex',
      'install',
      'hold',
      'mega',
      'release',
      'epilogue',
      'credits',
    ]);
    expect(Object.entries(idlePeople).filter(([, rows]) => rows.length), 'idle people beside infected').toEqual([]);
  } finally {
    mkdirSync('test-results/nightly', { recursive: true });
    writeFileSync(out, JSON.stringify({ seed: 1, reports, idlePeople, save }, null, 2) + '\n');
  }
  // About 25 minutes on the Mac, up to 50 on a runner whose second slot is busy.
}, 4_500_000);
