import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram } from '../../helpers/architecture/architectureProgram';
import { typedPreparationHooks } from '../../helpers/architecture/levelSeamClaimScanner';

test('preparation hooks require a registered callback executed through ClaimPoint', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'concern-hook-'));
  try {
    mkdirSync(resolve(root, 'src/sim'), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/system.ts'), `
      class ClaimPoint {
        value: boolean | undefined;
        claim(_key: number, value: boolean) { this.value = value; }
        ask(_key: number, observe: () => void) { this.value = undefined; observe(); return this.value; }
      }
      type Hook = () => boolean | undefined;
      class PolicySystem {
        private hook: Hook | undefined;
        private unregistered: Hook | undefined;
        private slot = new ClaimPoint();
        install(hook: Hook): () => void { this.hook = hook; return () => { this.hook = undefined; }; }
        private decide(hook: Hook | undefined): boolean {
          return this.slot.ask(1, () => { const value = hook?.(); if (value !== undefined) this.slot.claim(1, value); }) === true;
        }
        private arbitrary(hook: Hook | undefined): boolean { return hook?.() ?? false; }
        prepareGood(): boolean { return this.decide(this.hook); }
        prepareBad(): boolean { return this.arbitrary(this.hook); }
        prepareUnregistered(): boolean { return this.decide(this.unregistered); }
      }
      export class SimWorld { solids = {}; systems = { policy: new PolicySystem() }; }
    `);
    const hooks = typedPreparationHooks(root, architectureProgram(root, ['src/sim/system.ts']));
    expect([...hooks.get('policy.prepareGood') ?? []]).toEqual(['policy.install']);
    expect(hooks.has('policy.prepareBad')).toBe(false);
    expect(hooks.has('policy.prepareUnregistered')).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
