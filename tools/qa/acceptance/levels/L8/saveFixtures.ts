/** Owns the level's native player-save and QA checkpoint capture cases. */
import type { SaveFixturePolicy } from '../saveFixturePolicy';
import { preset, type CampaignSave } from '../../../../../src/sim/progression/Campaign';
import { l8BossArenas } from '../../../../../src/levels/L8/data/bosses';
export const saveFixtures: SaveFixturePolicy = {
  id: 'l8',
  campaign: false,
  async captureCampaign() {},
  async captureQa({ seed, runLevel, fixture }) {
    const wanted = new Set(['flamingo', 'lion', 'monkey', 'zebra', 'gorilla', 'elephant']),
      done = new Set<string>(),
      engaged = new Set<string>();
    await runLevel('L8', 'complete', seed, 1800, 'auto', preset('L8-default'), undefined, 0, {
      beforeBegin: world => {
        world.events.on('checkpoint.set', e => {
          if (e.type !== 'checkpoint.set') return;
          engaged.add(e.id);
          if (e.id === 'arena-elephant' && !done.has('elephant-engaged')) {
            done.add('elephant-engaged');
            fixture(
              'l8-elephant-apc-yard-engaged',
              'mission-resume',
              'L8',
              'Elephant arena just engaged: the old elephant breaks into the vehicle yard; APC and survivors present.',
              structuredClone(world.systems.progression!.campaign!) as CampaignSave,
              world.systems.missions!.saveResume(true),
              { progression: 'L8-default', checkpoint: e.id },
            );
          }
        });
        const update = world.update.bind(world);
        world.update = () => {
          update();
          const p = world.entities.get(1);
          if (!p || !world.systems.missions || !world.systems.progression?.campaign) return;
          for (const a of l8BossArenas) {
            if (!wanted.has(a.id) || done.has(a.id) || engaged.has(`arena-${a.id}`)) continue;
            // r34-l8qa: after the breach, with the previous arena of the linear route cleared, right before this arena's gate.
            const route = ['flamingo', 'lion', 'monkey', 'zebra', 'gorilla', 'elephant'],
              before = route[route.indexOf(a.id) - 1];
            if (!world.systems.missions.state.states.breached || (before && !engaged.has(`cleared-${before}`))) continue;
            if (Math.hypot(p.transform.x - a.entry.x, p.transform.z - a.entry.z) > 5) continue;
            done.add(a.id);
            fixture(
              `l8-before-${a.id}`,
              'mission-resume',
              'L8',
              `Player within 5 m of the ${a.id} arena entry after the breach and the previous arena's clear, arena not yet engaged.`,
              structuredClone(world.systems.progression.campaign) as CampaignSave,
              world.systems.missions.saveResume(false),
              { progression: 'L8-default', arena: a.id },
            );
          }
        };
      },
      stopWhen: () => done.size >= wanted.size + 1,
    });
    console.log('L8 captured', [...done].join(','));
  },
};
