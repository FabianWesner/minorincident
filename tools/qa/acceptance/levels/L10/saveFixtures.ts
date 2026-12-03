/** Owns the level's native player-save and QA checkpoint capture cases. */
import type { SaveFixturePolicy } from '../saveFixturePolicy';
import { preset, type CampaignSave } from '../../../../../src/sim/progression/Campaign';
export const saveFixtures: SaveFixturePolicy = {
  id: 'l10',
  campaign: true,
  async captureCampaign({ seed, runLevel, emit, maxSeconds }) {
    const seen = new Set<string>();
    let pendingLive: { id: string; at: number } | null = null;
    let n = 0;
    await runLevel('L10', 'complete', seed, maxSeconds, 'auto', preset('L10-default'), undefined, 0, {
      beforeBegin: world => {
        world.events.on('checkpoint.set', e => {
          if (e.type !== 'checkpoint.set' || seen.has(e.id) || !world.systems.missions || !world.systems.progression?.campaign) return;
          seen.add(e.id);
          n++;
          const save = structuredClone(world.systems.progression.campaign) as CampaignSave;
          save.levelResume = { ...world.systems.missions.saveResume(true), cameraZoom: 1 } as CampaignSave['levelResume'];
          emit(`l10-${String(n).padStart(2, '0')}-${e.id}`, save, 'levelResume', { tick: world.tick, checkpoint: e.id });
          pendingLive = { id: e.id, at: world.tick + 1200 };
        });
        const update = world.update.bind(world);
        world.update = () => {
          update();
          if (!pendingLive || world.tick < pendingLive.at || !world.systems.missions || !world.systems.progression?.campaign) return;
          const { id } = pendingLive;
          pendingLive = null;
          const save = structuredClone(world.systems.progression.campaign) as CampaignSave;
          save.levelResume = { ...world.systems.missions.saveResume(false), cameraZoom: 1 } as CampaignSave['levelResume'];
          try {
            emit(`l10-${String(n).padStart(2, '0')}-${id}-live`, save, 'levelResume-live', { tick: world.tick, checkpoint: id });
          } catch (err) {
            console.log('live save skipped', id, String(err));
          }
        };
      },
    });
  },
  async captureQa({ seed, runLevel, fixture, maxSeconds }) {
    let taken = false;
    await runLevel('L10', 'complete', seed, maxSeconds, 'auto', preset('L10-default'), undefined, 0, {
      beforeBegin: world => {
        world.events.on('checkpoint.set', e => {
          if (
            e.type !== 'checkpoint.set' ||
            e.id !== 'cure-disperse-ready' ||
            taken ||
            !world.systems.missions ||
            !world.systems.progression?.campaign
          )
            return;
          taken = true;
          const save = structuredClone(world.systems.progression.campaign) as CampaignSave;
          save.levelResume = { ...world.systems.missions.saveResume(true), cameraZoom: 1 } as CampaignSave['levelResume'];
          fixture(
            'l10-dispersal-console',
            'campaign-save',
            'L10',
            `Checkpoint ${e.id}: cure installed (states cure-installed=${world.systems.missions.state.states['cure-installed']}), at the dispersal console.`,
            save,
            undefined,
            { tick: world.tick },
          );
        });
      },
      stopWhen: () => taken,
    });
    console.log('L10 captured', taken);
  },
};
