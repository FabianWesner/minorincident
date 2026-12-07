import { expect } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram } from './architectureProgram';
import { sharedRuntimeOwners, undeclaredSharedRuntimeFields } from './sharedRuntimeOwners';

export function assertCarCollectionWriterFixture(): void {
  const root = mkdtempSync(resolve(tmpdir(), 'r10-car-writer-'));
  try {
    mkdirSync(resolve(root, 'src/sim/vehicles'), { recursive: true });
    mkdirSync(resolve(root, 'src/sim/root'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L9'), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/vehicles/types.ts'), 'export interface Car { staged: boolean }');
    writeFileSync(
      resolve(root, 'src/sim/root/SimWorld.ts'),
      `import type { Car } from '../vehicles/types';
export class SimWorld { systems = { vehicles: { cars: new Map<string, Car>() } }; solids = {}; read(car: Car) { return car.staged; } }
`,
    );
    writeFileSync(
      resolve(root, 'src/levels/L9/write.ts'),
      `import type { SimWorld } from '../../sim/root/SimWorld';
export function write(world: SimWorld): void { world.systems.vehicles.cars.get('apc')!.staged = true; }
`,
    );
    const program = architectureProgram(root, ['src/sim/vehicles/types.ts', 'src/sim/root/SimWorld.ts', 'src/levels/L9/write.ts']);
    const writers = sharedRuntimeOwners(program);
    expect(
      [...(writers.get('src/sim/vehicles/types.ts:Car.staged') ?? [])],
      'Map.get() writes to shared Car fields are discovered',
    ).toEqual(['L9']);
    const car = 'src/sim/vehicles/types.ts:Car.staged';
    expect(undeclaredSharedRuntimeFields(writers, {}), 'accessor writes require a seam').toEqual([car]);
    expect(undeclaredSharedRuntimeFields(writers, { [car]: { levels: ['L8', 'L9'] as const } }), 'accessor owners cannot be padded').toEqual([car]);
    expect(undeclaredSharedRuntimeFields(writers, { [car]: { levels: ['L9'] as const } })).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function assertControllerResultWriterFixture(): void {
  const root = mkdtempSync(resolve(tmpdir(), 'r18-controller-result-'));
  try {
    mkdirSync(resolve(root, 'src/sim/level'), { recursive: true });
    mkdirSync(resolve(root, 'src/sim/missions'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L8'), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/missions/types.ts'), `export interface MissionResult { escapedSurvivors?: string[] }\nexport function readResult(result: MissionResult) { return result.escapedSurvivors; }`);
    writeFileSync(resolve(root, 'src/sim/level/level.ts'), `import type { MissionResult } from '../missions/types'; export interface LevelController { result?(): Partial<MissionResult> & Record<string, unknown> }`);
    writeFileSync(resolve(root, 'src/levels/L8/controller.ts'), `import type { LevelController } from '../../sim/level/level'; class LevelEightZoo { result() { return { escapedSurvivors: ['sam'] }; } } export class L8Controller implements LevelController { constructor(readonly level: LevelEightZoo) {} result() { return this.level.result(); } }`);
    const program = architectureProgram(root, ['src/sim/missions/types.ts', 'src/sim/level/level.ts', 'src/levels/L8/controller.ts']);
    const owners = sharedRuntimeOwners(program);
    const field = 'src/sim/missions/types.ts:MissionResult.escapedSurvivors';
    expect([...(owners.get(field) ?? [])], 'untyped delegated controller result return writes are attributed').toEqual(['L8']);
    expect(undeclaredSharedRuntimeFields(owners, {}), 'undeclared result contract writes fail').toContain(field);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export function assertRuntimeValueAndWriteShapeFixture(): void {
  const root = mkdtempSync(resolve(tmpdir(), 'r11-runtime-values-'));
  try {
    mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L1'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L2'), { recursive: true });
    writeFileSync(resolve(root, 'src/shared/types.ts'), `
export interface Item { paddedNull: string | null | undefined; multiplier: 0 | 1 | 2; mode: 'plain' | 'gate' }
export const baselineTraits: Item = { paddedNull: null, multiplier: 0, mode: 'plain' };
export class Registry { item: Item = baselineTraits; items: Item[] = []; read() { return [this.item.paddedNull, this.item.multiplier, this.item.mode]; } }
export const knobs: Item[] = [];
export function register(_value: Partial<Item>): void {}
export function makeItem(multiplier: number, mode: 'plain' | 'gate'): Item { return { ...baselineTraits, multiplier, mode }; }
`);
    writeFileSync(resolve(root, 'src/levels/L1/write.ts'), `
import { register, type Item } from '../../shared/types';
const padded: Partial<Item> = { paddedNull: undefined, multiplier: 0, mode: 'plain' };
register(padded);
`);
    writeFileSync(resolve(root, 'src/levels/L2/write.ts'), `
import { Registry, knobs, makeItem, register, type Item } from '../../shared/types';
const registry = new Registry();
const suppliedName = (): string => 'gate';
register({ paddedNull: suppliedName(), multiplier: 1, mode: 'gate' });
const alias = { paddedNull: null, multiplier: 2, mode: 'plain' };
registry.items.push(alias);
knobs.push(alias);
registry.items.push(makeItem(1, 'gate'));
Reflect.set(registry.item, 'mode', 'gate');
Reflect.deleteProperty(registry.item, 'mode');
`);
    const program = architectureProgram(root, [
      'src/shared/types.ts', 'src/levels/L1/write.ts', 'src/levels/L2/write.ts',
    ]);
    const owners = sharedRuntimeOwners(program);
    for (const field of ['paddedNull', 'multiplier', 'mode']) {
      const path = `src/shared/types.ts:Item.${field}`;
      expect([... (owners.get(path) ?? [])], `${field} excludes the shared default supplier`).toEqual(['L2']);
      expect(owners.singleValueFields.has(path), `${field} detects a one-level non-default value`).toBe(true);
      expect(undeclaredSharedRuntimeFields(new Map([[path, owners.get(path)!]]), {}, owners.singleValueFields),
        `${field} requires an owner declaration`).toEqual([path]);
      expect(undeclaredSharedRuntimeFields(new Map([[path, owners.get(path)!]]), { [path]: { levels: ['L2'] as const } }, owners.singleValueFields)).toEqual([]);
    }
    expect([...owners.unattributableWrites].some(write => write.includes('positional arguments to shared factory'))).toBe(true);
    expect([...owners.unattributableWrites].some(write => write.includes('untyped alias pushed into shared array'))).toBe(true);
    expect([...owners.unattributableWrites].filter(write => write.includes('untyped alias pushed into shared array')).length).toBe(2);
    expect([...owners.unattributableWrites].some(write => write.includes('Reflect.set on shared'))).toBe(true);
    expect([...owners.unattributableWrites].some(write => write.includes('Reflect.deleteProperty on shared'))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

