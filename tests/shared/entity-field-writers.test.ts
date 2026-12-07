import { expect, test } from 'vitest';
import ts from 'typescript';
import {
  sharedRuntimeOwners,
  sharedRecordFields,
  stateRecordDeclarations,
  undeclaredSharedRuntimeFields,
} from '../helpers/architecture/sharedRuntimeOwners';
import { entityFieldWriters, undeclaredEntityFields } from '../helpers/architecture/entityFieldWriters';

test('detects a field written by one level including one with no shared reader', () => {
  const files: Record<string, string> = {
    '/virtual/src/data/state.ts':
      'export class Settings { left: { flag: boolean } = { flag: false }; right: { flag: boolean } = { flag: false } } export interface Survivor { resolve?: number; profile?: { armed: boolean }; settings?: Settings }',
    '/virtual/src/sim/world/types.ts':
      "import type { Survivor } from '../../data/state'; export interface Brain { flag?: boolean; count: number; common: number; created?: number; assigned?: number; privateFlag?: boolean; projected?: boolean }; export interface EntitySnapshot { infected?: Brain; survivor?: Survivor; marker?: number }",
    '/virtual/src/levels/L8/writer.ts':
      "import type { EntitySnapshot, Brain } from '../../sim/world/types'; export function write(e: EntitySnapshot) { e.marker = 1; e.survivor!.resolve = 2; const profile = e.survivor!.profile; if (profile) profile.armed = true; const b = e.infected!; b['flag'] = true; b.count++; b.privateFlag = true; b.common = 1; const projected: { [K in keyof Brain]?: Brain[K] } = b; projected.projected = true; const other: Brain = { count: 0, common: 0, created: 1 }; Object.assign(b, { assigned: 1 }); return other; }",
    '/virtual/src/levels/L9/writer.ts':
      "import type { EntitySnapshot } from '../../sim/world/types'; export function write(e: EntitySnapshot) { e.infected!.common = 2; }",
    '/virtual/src/sim/reader.ts':
      "import type { EntitySnapshot } from './world/types'; export function read(e: EntitySnapshot) { const { created } = e.infected!; e.infected!.count += 1; return e.survivor?.profile?.armed || e.marker || e.survivor?.resolve || e.infected?.flag || e.infected?.common || created || e.infected?.assigned; }",
  };
  extendRuntimeFixtures(files);
  const options: ts.CompilerOptions = { strict: true, noLib: true, moduleResolution: ts.ModuleResolutionKind.Node10 };
  const host = ts.createCompilerHost(options);
  const originalRead = host.readFile.bind(host),
    originalExists = host.fileExists.bind(host);
  host.readFile = path => files[path] ?? originalRead(path);
  host.fileExists = path => path in files || originalExists(path);
  const originalDirectoryExists = host.directoryExists?.bind(host);
  host.directoryExists = path => Object.keys(files).some(file => file.startsWith(`${path}/`)) || !!originalDirectoryExists?.(path);
  const program = ts.createProgram(Object.keys(files), options, host);
  const declaredFields = new Set(sharedRecordFields(program, program.getTypeChecker()).values());
  expect(declaredFields.has('src/data/state.ts:Settings.left.flag')).toBe(true);
  expect(declaredFields.has('src/data/state.ts:Settings.right.flag')).toBe(true);
  const census = sharedRuntimeOwners(program);
  expect([...(census.get('src/sim/world/types.ts:Snapshot.ticks') ?? [])]).toEqual(['L8']);
  const flag = 'src/data/state.ts:RuntimeFlag.flag';
  expect([...(census.get(flag) ?? [])]).toEqual(['L9']);
  expect(undeclaredSharedRuntimeFields(new Map([[flag, census.get(flag)!]]), {})).toEqual([flag]);
  expect(undeclaredSharedRuntimeFields(new Map([[flag, census.get(flag)!]]), { [flag]: { levels: ['L7', 'L8', 'L9'] as const } })).toEqual([flag]);
  expect(undeclaredSharedRuntimeFields(new Map([[flag, census.get(flag)!]]), { [flag]: { levels: ['L9'] as const } })).toEqual([]);
  expect([...(census.get('src/data/state.ts:Producer.options.stop') ?? [])]).toEqual(['L9']);
  const callback = 'src/levels/L9/writer.ts:Tools.one';
  expect([...(census.get(callback) ?? [])]).toEqual(['L9']);
  expect(undeclaredSharedRuntimeFields(new Map([[callback, census.get(callback)!]]), {})).toEqual([callback]);
  const nestedOwners = new Map([
    ['State.record', new Set(['L8'])],
    ['State.record.flag', new Set(['L9'])],
  ]);
  const inherited = stateRecordDeclarations(nestedOwners, { 'State.record': { levels: ['L8'] as const } });
  expect(undeclaredSharedRuntimeFields(nestedOwners, inherited)).toEqual(['State.record.flag']);
  const created = 'src/sim/world/types.ts:Brain.created';
  expect(undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), {})).toEqual([created]);
  expect(
    undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), { [created]: { levels: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const } }),
  ).toEqual([created]);
  expect(undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), { [created]: { levels: ['L8'] as const } })).toEqual([]);

  expect([...(census.get('src/data/state.ts:Survivor.profile.armed') ?? [])]).toEqual(['L8']);
  expect([...(census.get('src/sim/world/types.ts:Brain.created') ?? [])]).toEqual(['L8']);
  expect([...(census.get('src/sim/world/types.ts:Brain.assigned') ?? [])]).toEqual(['L8']);
  expect([...(census.get('src/sim/world/types.ts:Brain.common') ?? [])].sort()).toEqual(['L8', 'L9']);
  expect(census.has('src/sim/world/types.ts:Brain.privateFlag')).toBe(false);
  const writers = entityFieldWriters(program);
  expect([...writers].map(([field, owners]) => [field, [...owners]]).sort()).toEqual([
    ['entity.marker', ['L8']],
    ['infected.assigned', ['L8']],
    ['infected.count', ['L8']],
    ['infected.created', ['L8']],
    ['infected.flag', ['L8']],
    ['infected.privateFlag', ['L8']],
    ['infected.projected', ['L8']],
    ['survivor.resolve', ['L8']],
  ]);
  const declared = {
    'infected.privateFlag': { levels: ['L8'] as const },
    'infected.projected': { levels: ['L8'] as const },
    'entity.marker': { levels: ['L8'] as const },
    'infected.assigned': { levels: ['L8'] as const },
    'infected.count': { levels: ['L8'] as const },
    'infected.created': { levels: ['L8'] as const },
    'survivor.resolve': { levels: ['L8'] as const },
  };
  expect(undeclaredEntityFields(writers, { ...declared, 'infected.flag': { levels: ['L9'] as const } })).toEqual(['infected.flag']);
  expect(undeclaredEntityFields(writers, {})).toEqual([
    'entity.marker',
    'infected.assigned',
    'infected.count',
    'infected.created',
    'infected.flag',
    'infected.privateFlag',
    'infected.projected',
    'survivor.resolve',
  ]);
  expect(undeclaredEntityFields(writers, { ...declared, 'infected.flag': { levels: ['L8'] as const } })).toEqual([]);
});

function extendRuntimeFixtures(files: Record<string, string>): void {
  files['/virtual/src/sim/world/types.ts'] += ' export interface Snapshot { ticks: object }';
  files['/virtual/src/levels/L8/writer.ts'] +=
    " import type { Snapshot } from '../../sim/world/types'; class Clock { readonly ticks = { age: 1 }; } export function snapshots(): { [key: string]: Snapshot } { return { clock: new Clock() }; }";
  files['/virtual/src/sim/reader.ts'] +=
    " import type { Snapshot } from './world/types'; export function readTicks(s: Snapshot) { return s.ticks; }";
  files['/virtual/src/data/state.ts'] += ' export class RuntimeFlag { flag = false; }';
  for (const [level, value] of [
    ['L7', false],
    ['L8', false],
    ['L9', true],
  ] as const) {
    const path = `/virtual/src/levels/${level}/writer.ts`;
    files[path] =
      (files[path] ?? '') + ` import type { RuntimeFlag } from '../../data/state'; export const option: RuntimeFlag = { flag: ${value} };`;
  }
  files['/virtual/src/sim/reader.ts'] +=
    " import type { RuntimeFlag } from '../data/state'; export const enabled = (value: RuntimeFlag) => value.flag;";
  files['/virtual/src/data/state.ts'] += ' export interface Producer { options(): { stop: boolean } }';
  files['/virtual/src/levels/L9/writer.ts'] +=
    " import type { Producer } from '../../data/state'; export class ProducerImpl implements Producer { options() { return { stop: true }; } }";
  files['/virtual/src/sim/reader.ts'] +=
    " import type { Producer } from '../data/state'; export const stop = (value: Producer) => value.options().stop;";
  files['/virtual/src/data/state.ts'] += ' export interface Tools {}';
  files['/virtual/src/levels/L9/writer.ts'] +=
    " import type { Tools } from '../../data/state'; declare module '../../data/state' { interface Tools { one: () => boolean } } export const tools: Tools = { one: () => true };";
  files['/virtual/src/sim/reader.ts'] +=
    " import type { Tools } from '../data/state'; export function call<K extends keyof Tools>(tools: Tools, name: K) { return tools[name]; }";
}
