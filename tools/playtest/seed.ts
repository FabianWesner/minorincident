import { diagnosticPackages, levelQa } from '../qa/acceptance/levels/registry';
import { parseLevelId } from '../../src/sim/level/levelRegistry';
import type { ProgressionPreset } from '../../src/sim/progression/Campaign';
// Seeds a progressed campaign save (an L<n>-default preset through the game's own campaign API) into a playtest profile,
// so `play.ts --mode continue --entry continue --keep-profile` resumes it from the menu. From visual-qa-13e2.
// usage (under tools/e2e-lock.sh): tsx tools/playtest/seed.ts <origin> <profileDir> <female|male> [L6-default] [weapons|fists] [checkpoint] [anchor]
import { launchProfile } from '../browser-pool/client';
import { resolve } from 'node:path';
import { playtestSave } from './startup';
const [
  origin,
  profile,
  heroine = 'female',
  presetName = diagnosticPackages().find(p => p.defaultSeedPreset)!.defaultSeedPreset!,
  kind = 'weapons',
  checkpoint,
  anchor,
] = process.argv.slice(2);
const level = presetName.split('-')[0];
const levelId = parseLevelId(level);
const diagnostics = levelQa(levelId).diagnostics;
const at = diagnostics.seedAnchor(checkpoint, anchor);
if (anchor && !at) throw new Error(`Unknown diagnostic seed anchor ${anchor}`);
const context = await launchProfile(resolve(profile), {
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  viewport: { width: 1280, height: 720 },
});
try {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${origin}/?testApi=1&scenelab=1&renderer=webgl&dpr=1&audio=muted&quality=low`);
  await page.waitForFunction(() => !!window.__SS__, null, { timeout: 180000 });
  const save = await page.evaluate(
    async ({ presetName, level, checkpoint, at, seedAnchorTool }) => {
      const a = window.__SS__!;
      await a.ready;
      await a.loadLevel(level, { seed: 1, progression: presetName as ProgressionPreset, checkpoint });
      if (at) {
        if (!seedAnchorTool) throw new Error(`Level ${level} does not install a seed-anchor page tool`);
        const seedAnchor = a.levelTool(seedAnchorTool)();
        a.pause();
        a.teleport('player', { x: at[0], z: at[1] });
        await a.step(2);
        seedAnchor.introduce(at);
        a.campaign.save();
      }
      return a.campaign.state()!;
    },
    { presetName, level: levelId, checkpoint, at, seedAnchorTool: diagnostics.seedAnchorTool },
  );
  const out = await page.evaluate(
    s => {
      const a = window.__SS__!;
      a.campaign.restore(s);
      a.campaign.save();
      const x = a.campaign.state()!;
      return { character: x.character, unlocked: x.unlockedLevel, completed: x.completedThrough, racks: x.racks, owned: x.ownedActions };
    },
    playtestSave(save, heroine as typeof save.character, kind === 'fists' ? 'fists' : 'weapons'),
  );
  console.log(JSON.stringify(out, null, 1));
} finally {
  await context.close();
}
