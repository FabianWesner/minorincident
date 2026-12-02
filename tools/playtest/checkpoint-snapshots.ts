import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { runLevel, type RunnerLevel } from '../sim-runner/levels';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { emptyInput } from '../../src/core/InputFrame';
import { preset, type CampaignSave, type ProgressionPreset } from '../../src/sim/progression/Campaign';
import { writeFixture, type QaFixture } from '../qa/fixture-io';
import { l8Of } from '../../src/levels/L8/access';

/** Checkpoint snapshots for `play.ts --checkpoint(s)`: the native complete bot (the level's campaign preset, seed 1) plays until the mission sets
 * each wanted checkpoint; at that moment the game's own retry record (Mission.saveResume(true), what a death retry restores and what the
 * menu Continue persists) is stored with the campaign as a QA fixture. L8 arena and cleared ids exist only once the bot has engaged or
 * cleared that arena, so the graph-walk restore (Mission.loadCheckpoint) cannot build them. Cached per level and id.
 * L8 arena ids are stored once the arena's scripted entry beat is over, not on the checkpoint tick itself: the elephant checkpoint is set on
 * the wall-breach tick (Hale's cinematic, the breach charge in flight, the elephant `emerging`), and a resume of that exact frame left the
 * playtest 'Stuck 120 s on Kill elephant 0/1'. The stored record is then the live frame after the beat (`current`) plus the checkpoint's own
 * retry record, the same pair the menu Continue persists mid-fight; a death in the segment still retries from the checkpoint. The bot's courier
 * stands still during the beat (no shots), so the animal keeps its checkpoint HP. */
// v2: L8 arena snapshots after the entry beat (a cached v1 elephant snapshot would still start on the breach tick).
export const snapshotDir = resolve('test-results/playtest/checkpoint-snapshots-v2');
export const snapshotPath = (level: string, id: string): string => `${snapshotDir}/${level}-${id}.json.gz`;

export async function ensureSnapshots(level: string, ids: string[], seed = 1): Promise<Record<string, string>> {
  mkdirSync(snapshotDir, { recursive: true });
  const found = (id: string) => [snapshotPath(level, id), snapshotPath(level, id).replace(/gz$/, 'br')].find(existsSync);
  const missing = ids.filter(id => !found(id));
  if (missing.length) {
    const want = new Set(missing),
      done = new Set<string>(),
      pending = new Map<string, number>();
    const presetName = `${level}-default` as ProgressionPreset;
    const store = (world: SimWorld, id: string, setAt: number) => {
      done.add(id);
      const campaign = world.systems.progression?.campaign
        ? (structuredClone(world.systems.progression.campaign) as CampaignSave)
        : preset(presetName);
      const resume = world.systems.missions!.saveResume(world.tick === setAt),
        description = `${level} checkpoint ${id} set at tick ${setAt}, stored at tick ${world.tick} (native complete bot, seed ${seed})`;
      // L10 persists its retry record as campaign.levelResume (Game.saveCampaign at a checkpoint); the other levels use the mission-resume path.
      if (level === 'L10') campaign.levelResume = { ...resume, cameraZoom: 1 } as CampaignSave['levelResume'];
      writeFixture(snapshotDir, {
        kind: level === 'L10' ? 'campaign-save' : 'mission-resume',
        label: `${level}-${id}`,
        level,
        description,
        progression: presetName,
        checkpoint: id,
        campaign,
        ...(level === 'L10' ? {} : { resume }),
      } as QaFixture);
    };
    /** An L8 arena's scripted entry beat is over: the mission plays (no cinematic), no arena animal is still `emerging` and the opening move
     * (the elephant's wall-breach charge) has ended. Arenas without an entry beat pass on the checkpoint tick. */
    const entryBeatOver = (world: SimWorld, id: string): boolean => {
      const m = world.systems.missions!,
        arena = l8Of(m)?.state.arenas.find(a => `arena-${a.id}` === id);
      if (!arena) return true;
      return (
        m.state.phase === 'playing' &&
        arena.ids.every(n => {
          const e = world.entities.get(n);
          return !e?.emerging && (arena.openingAttack === undefined || e?.infected?.specialAttack?.attackId !== arena.openingAttack);
        })
      );
    };
    try {
      await runLevel(
        level as RunnerLevel,
        'complete',
        seed,
        level === 'L10' ? 1800 : 1500,
        'auto',
        level === 'L1' ? undefined : preset(presetName),
        undefined,
        0,
        {
          quality: 'low',
          beforeBegin: world => {
            // While an arena's entry beat plays the bot's courier stands still and holds fire, so the stored frame keeps the fight as the
            // checkpoint set it (full-HP animal; the native bot otherwise shot the elephant to half HP during the beat).
            const apply = world.applyInput.bind(world);
            world.applyInput = (frame, scheme) => apply(pending.size ? emptyInput() : frame, scheme);
            world.events.on('checkpoint.set', e => {
              if (e.type !== 'checkpoint.set' || !want.has(e.id) || done.has(e.id) || pending.has(e.id)) return;
              // The checkpoint is set mid-tick (L8 arenas inside the arena update); the entry beat check runs from the tick end on.
              if (level === 'L8' && e.id.startsWith('arena-')) pending.set(e.id, world.tick);
              else store(world, e.id, world.tick);
            });
          },
          onTick: world => {
            for (const [id, setAt] of pending) {
              // A beat that has not ended after 10 s (or a checkpoint already replaced) stores what is there rather than losing the id.
              if (world.systems.missions!.state.checkpoint !== id || world.tick - setAt >= 600 || entryBeatOver(world, id)) {
                pending.delete(id);
                store(world, id, setAt);
              }
            }
          },
          stopWhen: () => done.size >= want.size,
        },
      );
    } catch (e) {
      if (!String(e).includes('Level run stopped')) throw e;
    }
    const lost = missing.filter(id => !done.has(id));
    if (lost.length) throw new Error(`${level}: the native route never set checkpoint(s) ${lost.join(', ')}`);
  }
  return Object.fromEntries(ids.map(id => [id, found(id)!]));
}
