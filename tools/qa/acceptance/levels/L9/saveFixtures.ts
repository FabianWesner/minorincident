/** Owns the level's native player-save and QA checkpoint capture cases. */
import type { SaveFixturePolicy } from '../saveFixturePolicy';
import { preset, type CampaignSave } from '../../../../../src/sim/progression/Campaign';
import { l9Of } from '../../../../../src/levels/L9/access';
export const saveFixtures: SaveFixturePolicy = {
  id: 'l9',
  campaign: true,
  async captureCampaign({ seed, runLevel, emit }) {
    const taken = new Set<string>();
    await runLevel('L9', 'complete', seed, 600, 'auto', preset('L9-default'), undefined, 0, {
      beforeBegin: world => {
        const update = world.update.bind(world);
        world.update = () => {
          update();
          const l9 = l9Of(world.systems.missions),
            live = world.systems.progression?.campaign;
          if (!l9 || !live || live.crossingHandover) return;
          const phase = (l9 as unknown as { state?: { phase?: string } }).state?.phase ?? 'driving';
          const key = phase === 'crawl' ? 'crawl' : phase === 'driving' && world.tick >= 1800 ? 'driving' : '';
          if (!key || taken.has(key)) return;
          taken.add(key);
          const save = structuredClone(live) as CampaignSave;
          save.l9Crash = l9.save();
          emit(`l9-crash-${key}`, save, 'l9Crash', { tick: world.tick });
        };
      },
      stopWhen: () => taken.has('crawl'),
    });
  },
  async captureQa({ seed, runLevel, fixture }) {
    const done = new Set<string>();
    let last: { save: CampaignSave; tick: number } | null = null;
    await runLevel('L9', 'complete', seed, 900, 'auto', preset('L9-default'), undefined, 0, {
      beforeBegin: world => {
        const update = world.update.bind(world);
        world.update = () => {
          update();
          const l9 = l9Of(world.systems.missions),
            live = world.systems.progression?.campaign,
            drv = l9?.state.driving;
          if (!l9 || !live || !drv || live.crossingHandover || l9.state.phase !== 'driving') return;
          const snap = (): CampaignSave => {
            const s = structuredClone(live) as CampaignSave;
            s.l9Crash = l9.save();
            return s;
          };
          // railX is 380 (src/data/l9.ts): record once ~60 m before the stall so QA sees the approach, not the stall itself.
          if (drv.stallAt === null && !last && (world.entities.get(l9.state.carId)?.transform.x ?? 0) >= 320)
            last = { save: snap(), tick: world.tick };
          if (drv.stallAt !== null && last && !done.has('rail')) {
            done.add('rail');
            fixture(
              'l9-before-rail-stall',
              'campaign-save',
              'L9',
              'Driving APC ~60 m (x>=320) before the rail crossing at x=380 where the APC stalls.',
              last.save,
              undefined,
              { tick: last.tick },
            );
          }
          // r33-l9polish: wait for a pose with 8 m of clear lane east of the APC (the bot may park beside the sandbag rows right after the bay).
          if (drv.checkpoints.includes('bridge') && !done.has('bridge') && l9.driving.laneClear(8, 0, false)) {
            done.add('bridge');
            fixture(
              'l9-at-bridge',
              'campaign-save',
              'L9',
              'Bridge checkpoint reached (evacuation done), APC at the bridge.',
              snap(),
              undefined,
              { tick: world.tick },
            );
          }
        };
      },
      stopWhen: () => done.has('bridge'),
    });
    console.log('L9 captured', [...done].join(','));
  },
};
