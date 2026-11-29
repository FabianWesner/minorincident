import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { runLevel, type RunnerLevel } from '../sim-runner/levels';
import { preset, type CampaignSave, type ProgressionPreset } from '../../src/sim/progression/Campaign';
import { writeFixture, type QaFixture } from '../qa/fixture-io';

/** Checkpoint snapshots for `play.ts --checkpoint(s)`: the native complete bot (the level's campaign preset, seed 1) plays until the mission sets
 * each wanted checkpoint; at that moment the game's own retry record (Mission.saveResume(true), what a death retry restores and what the
 * menu Continue persists) is stored with the campaign as a QA fixture. L8 arena and cleared ids exist only once the bot has engaged or
 * cleared that arena, so the graph-walk restore (Mission.loadCheckpoint) cannot build them. Cached per level and id. */
export const snapshotDir = resolve('test-results/playtest/checkpoint-snapshots');
export const snapshotPath = (level: string, id: string): string => `${snapshotDir}/${level}-${id}.json.gz`;

export async function ensureSnapshots(level: string, ids: string[], seed = 1): Promise<Record<string, string>> {
  mkdirSync(snapshotDir, { recursive: true });
  const found = (id: string) => [snapshotPath(level, id), snapshotPath(level, id).replace(/gz$/, 'br')].find(existsSync);
  const missing = ids.filter(id => !found(id));
  if (missing.length) {
    const want = new Set(missing), done = new Set<string>();
    const presetName = `${level}-default` as ProgressionPreset;
    try {
      await runLevel(level as RunnerLevel, 'complete', seed, level === 'L10' ? 1800 : 1500, 'auto', level === 'L1' ? undefined : preset(presetName), undefined, 0, {
        quality: 'low',
        beforeBegin: world => world.events.on('checkpoint.set', e => {
          if (e.type !== 'checkpoint.set' || !want.has(e.id) || done.has(e.id)) return;
          done.add(e.id);
          const campaign = world.progression?.campaign ? structuredClone(world.progression.campaign) as CampaignSave : preset(presetName);
          const resume = world.missions!.saveResume(true), description = `${level} checkpoint ${e.id} at tick ${world.tick} (native complete bot, seed ${seed})`;
          // L10 persists its retry record as campaign.cureResume (Game.saveCampaign at a checkpoint); the other levels use the mission-resume path.
          if (level === 'L10') campaign.cureResume = { ...resume, cameraZoom: 1 } as CampaignSave['cureResume'];
          writeFixture(snapshotDir, { kind: level === 'L10' ? 'campaign-save' : 'mission-resume', label: `${level}-${e.id}`, level, description, progression: presetName, checkpoint: e.id, campaign, ...(level === 'L10' ? {} : { resume }) } as QaFixture);
        }),
        stopWhen: () => done.size >= want.size,
      });
    } catch (e) { if (!String(e).includes('Level run stopped')) throw e; }
    const lost = missing.filter(id => !done.has(id));
    if (lost.length) throw new Error(`${level}: the native route never set checkpoint(s) ${lost.join(', ')}`);
  }
  return Object.fromEntries(ids.map(id => [id, found(id)!]));
}
