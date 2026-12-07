import { expect } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram } from './architectureProgram';
import { undeclaredSharedRuntimeFields } from './sharedRuntimeOwners';
import { typedNestedPolicyMemberOwners, typedLevelPackageMemberOwners, typedLevelCampaignMemberOwners } from './levelSeamContractScanner';
import { assertOwnerSet } from './architectureSupport';

export function assertPolicyFactoriesFixture(): void {
  const fixtureRoot = mkdtempSync(resolve(tmpdir(), 'r10-policy-'));
  try {
    mkdirSync(resolve(fixtureRoot, 'src/levels/L9'), { recursive: true });
    mkdirSync(resolve(fixtureRoot, 'src/levels/L8'), { recursive: true });
    writeFileSync(
      resolve(fixtureRoot, 'src/types.ts'),
      `export interface LevelVehiclePolicy { install?: () => void; speedScale?: (id: string) => number; rogue?: () => void }
export interface LevelController { vehicles: LevelVehiclePolicy }
export interface LevelPackage { feature?: boolean; stable?: number; }
export interface LevelCampaign { liveSave?(): void; resume?: { migrate(): number; valid(): boolean } }
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/factory.ts'),
      `import type { LevelVehiclePolicy } from './types';
export function crossingVehiclePolicy(): LevelVehiclePolicy { return { install() {}, speedScale: () => 1 }; }
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/levels/L9/controller.ts'),
      `import type { LevelController } from '../../types';
import { crossingVehiclePolicy } from '../../factory';
export class L9Controller implements LevelController { vehicles = crossingVehiclePolicy(); }
export const packageNine = { feature: true } satisfies import('../../types').LevelPackage;
function makeCampaign() { return { liveSave() {} }; }
export const campaignNine: import('../../types').LevelCampaign = { ...makeCampaign() };
`,
    );
    writeFileSync(
      resolve(fixtureRoot, 'src/levels/L8/controller.ts'),
      `import type { LevelController } from '../../types';
export class L8Controller implements LevelController { vehicles = { install() {} }; }
type PackageAlias = import('../../types').LevelPackage;
export function packageEight(): PackageAlias { return { stable: 3 }; }
const codec = { migrate: () => 1, valid() { return true; } };
function resumeCodec() { return codec; }
export const campaignEight: import('../../types').LevelCampaign = { resume: resumeCodec() };
`,
    );
    const fixtureProgram = architectureProgram(fixtureRoot, [
      'src/types.ts',
      'src/factory.ts',
      'src/levels/L9/controller.ts',
      'src/levels/L8/controller.ts',
    ]);
    const factoryOwners = typedNestedPolicyMemberOwners('LevelController', 'vehicles', fixtureRoot, fixtureProgram);
    const packageOwners = typedLevelPackageMemberOwners(fixtureRoot, fixtureProgram);
    expect([...(packageOwners.get('feature') ?? [])]).toEqual(['L9']);
    expect([...(packageOwners.get('stable') ?? [])]).toEqual(['L8']);
    const campaignOwners = typedLevelCampaignMemberOwners(fixtureRoot, fixtureProgram);
    expect([...(campaignOwners.get('liveSave') ?? [])]).toEqual(['L9']);
    expect([...(campaignOwners.get('resume.migrate') ?? [])]).toEqual(['L8']);
    expect([...(campaignOwners.get('resume.valid') ?? [])]).toEqual(['L8']);
    expect(undeclaredSharedRuntimeFields(new Map([['liveSave', campaignOwners.get('liveSave')!]]), {})).toEqual(['liveSave']);

    expect(undeclaredSharedRuntimeFields(new Map([['feature', packageOwners.get('feature')!]]), {})).toEqual(['feature']);

    expect([...(factoryOwners.get('install') ?? [])].sort(), 'concrete and factory members share type-based discovery').toEqual([
      'L8',
      'L9',
    ]);
    expect([...(factoryOwners.get('speedScale') ?? [])].sort(), 'factory return members belong to the calling level').toEqual(['L9']);
    expect(factoryOwners.has('rogue'), 'members absent from factory output stay undiscovered').toBe(false);
    expect(() =>
      assertOwnerSet([...(factoryOwners.get('speedScale') ?? [])], ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'], 'blanket factory owner fixture'),
    ).toThrow();
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
}

