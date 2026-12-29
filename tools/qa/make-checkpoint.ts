import { levelQaPackages } from './acceptance/levels/registry';
// Native generator of REAL player-format saves (the exact string the game writes to localStorage via SaveStore).
// Works at old commits too (used for the r28 save-compat matrix): it only needs preset/SaveStore/runLevel.
//
//   npx tsx tools/qa/make-checkpoint.ts --out <dir> [--what campaign,l9,l10] [--seed 1] [--max-l10 1800] [--qa-parts l8,l9,l10]
//
// campaign: one save per level preset L2..L10-default (the level-select state a player has after finishing the previous level).
// l9:       Level 9 crash records (campaign.l9Crash) captured at ~30 s of driving and when the crawl starts.
// l10:      one save per L10 checkpoint (campaign + levelResume), written like Game.saveCampaign(atCheckpoint=true),
//           plus one "live" save 20 s after each checkpoint (current != checkpoint) to cover both record formats.
// Each output file is `<label>.json.gz` = gzip of the stored string; load with tools/qa/r28-check-saves.ts or
// `decodeSave(gunzip(file))`, or write the string to localStorage['minor-incident.campaign'].
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { firstLevel, levelsAfter } from '../../src/sim/level/level';
import { resolve } from 'node:path';
import * as runner from '../sim-runner/levels';
// Older commits (batch 59) have no stopWhen/LevelRunStopped: the run then simply continues to its end.
const runLevel = async (...a: Parameters<typeof runner.runLevel>) => {
  try {
    return await runner.runLevel(...a);
  } catch (e) {
    if (String(e).includes('Level run stopped')) return null;
    throw e;
  }
};
import { preset, type CampaignSave, type ProgressionPreset } from '../../src/sim/progression/Campaign';
import { SaveStore } from '../../src/sim/progression/Save';
import { writeFixture, type QaFixture } from './fixture-io';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    what: { type: 'string', default: 'campaign,l9,l10' },
    seed: { type: 'string', default: '1' },
    'max-l10': { type: 'string', default: '1800' },
    'qa-parts': { type: 'string', default: 'l8,l9,l10' },
  },
});
const qaParts = new Set(String(values['qa-parts']).split(','));
const out = resolve(values.out ?? 'saves-out');
mkdirSync(out, { recursive: true });
const what = new Set(String(values.what).split(','));
const seed = Number(values.seed);

/** The string SaveStore would persist for this save (plain JSON, gzip1 or checkpoint1 record). */
function stored(save: CampaignSave): string {
  let text = '';
  const ok = new SaveStore({
    getItem: () => text,
    setItem: (_k, v) => {
      text = v;
    },
    removeItem: () => {
      text = '';
    },
  }).write(save);
  if (!ok) throw new Error('SaveStore.write failed');
  return text;
}
const manifest: {
  label: string;
  level: CampaignSave['unlockedLevel'];
  completed: CampaignSave['completedThrough'];
  kind: string;
  bytes: number;
  storedChars?: number;
  tick?: number;
  checkpoint?: string;
}[] = [];
function emit(label: string, save: CampaignSave, kind: string, extra: { tick?: number; checkpoint?: string } = {}): void {
  const text = stored(save),
    bytes = gzipSync(text);
  writeFileSync(`${out}/${label}.json.gz`, bytes);
  manifest.push({
    label,
    level: save.unlockedLevel,
    completed: save.completedThrough,
    kind,
    bytes: bytes.length,
    storedChars: text.length,
    ...extra,
  });
  console.log('wrote', label, bytes.length, 'B gz,', text.length, 'chars stored');
}

if (what.has('campaign'))
  for (const level of levelsAfter(firstLevel()))
    emit(`campaign-${level}-default`, preset(`${level}-default` as ProgressionPreset), 'campaign');

const fixture = (
  label: string,
  kind: string,
  level: string,
  description: string,
  campaign: CampaignSave,
  resume?: unknown,
  extra: object = {},
): void => {
  const { path, bytes } = writeFixture(out, {
    kind,
    label,
    level,
    description,
    ...extra,
    campaign,
    ...(resume ? { resume } : {}),
  } as QaFixture);
  manifest.push({ label, level: campaign.unlockedLevel, completed: campaign.completedThrough, kind, bytes });
  console.log('fixture', path, bytes, 'B');
};

const generators = levelQaPackages().flatMap(qa => (qa.saveFixtures ? [qa.saveFixtures] : []));
const context = { seed, maxSeconds: Number(values['max-l10']), runLevel, emit, fixture };
for (const generator of generators) if (generator.campaign && what.has(generator.id)) await generator.captureCampaign(context);
if (what.has('qa')) for (const generator of generators) if (qaParts.has(generator.id)) await generator.captureQa(context);

writeFileSync(`${out}/manifest.json`, JSON.stringify({ commit: process.env.SAVE_COMMIT ?? 'unknown', files: manifest }, null, 1));
console.log('done', manifest.length, 'saves');
