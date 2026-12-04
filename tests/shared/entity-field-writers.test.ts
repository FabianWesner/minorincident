import { expect, test } from 'vitest';
import ts from 'typescript';
import { sharedRuntimeOwners, sharedRecordFields, stateRecordDeclarations, undeclaredSharedRuntimeFields } from '../helpers/sharedRuntimeOwners';
import { entityFieldWriters, undeclaredEntityFields } from '../helpers/entityFieldWriters';

test('detects a field written by one level including one with no shared reader', () => {
  const files: Record<string, string> = {
    '/virtual/src/data/state.ts': 'export class Settings { left: { flag: boolean } = { flag: false }; right: { flag: boolean } = { flag: false } } export interface Survivor { resolve?: number; profile?: { armed: boolean }; settings?: Settings }',
    '/virtual/src/sim/world/types.ts':
      "import type { Survivor } from '../../data/state'; export interface Brain { flag?: boolean; count: number; common: number; created?: number; assigned?: number; privateFlag?: boolean; projected?: boolean }; export interface EntitySnapshot { infected?: Brain; survivor?: Survivor; marker?: number }",
    '/virtual/src/levels/L8/writer.ts':
      "import type { EntitySnapshot, Brain } from '../../sim/world/types'; export function write(e: EntitySnapshot) { e.marker = 1; e.survivor!.resolve = 2; const profile = e.survivor!.profile; if (profile) profile.armed = true; const b = e.infected!; b['flag'] = true; b.count++; b.privateFlag = true; b.common = 1; const projected: { [K in keyof Brain]?: Brain[K] } = b; projected.projected = true; const other: Brain = { count: 0, common: 0, created: 1 }; Object.assign(b, { assigned: 1 }); return other; }",
    '/virtual/src/levels/L9/writer.ts':
      "import type { EntitySnapshot } from '../../sim/world/types'; export function write(e: EntitySnapshot) { e.infected!.common = 2; }",
    '/virtual/src/sim/reader.ts':
      "import type { EntitySnapshot } from './world/types'; export function read(e: EntitySnapshot) { const { created } = e.infected!; e.infected!.count += 1; return e.survivor?.profile?.armed || e.marker || e.survivor?.resolve || e.infected?.flag || e.infected?.common || created || e.infected?.assigned; }",
  };
  files['/virtual/src/sim/world/types.ts'] += ' export interface Snapshot { ticks: object }';
  files['/virtual/src/levels/L8/writer.ts'] += " import type { Snapshot } from '../../sim/world/types'; class Clock { readonly ticks = { age: 1 }; } export function snapshots(): { [key: string]: Snapshot } { return { clock: new Clock() }; }";
  files['/virtual/src/sim/reader.ts'] += " import type { Snapshot } from './world/types'; export function readTicks(s: Snapshot) { return s.ticks; }";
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
  const nestedOwners = new Map([['State.record', new Set(['L8'])], ['State.record.flag', new Set(['L9'])]]);
  const inherited = stateRecordDeclarations(nestedOwners, { 'State.record': { levels: [8] } });
  expect(undeclaredSharedRuntimeFields(nestedOwners, inherited)).toEqual(['State.record.flag']);
  const created = 'src/sim/world/types.ts:Brain.created';
  expect(undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), {})).toEqual([created]);
  expect(undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), { [created]: { levels: [1,2,3,4,5,6,7,8,9,10] } })).toEqual([created]);
  expect(undeclaredSharedRuntimeFields(new Map([[created, new Set(['L8'])]]), { [created]: { levels: [8] } })).toEqual([]);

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
    'infected.privateFlag': { levels: [8] },
    'infected.projected': { levels: [8] },
    'entity.marker': { levels: [8] },
    'infected.assigned': { levels: [8] },
    'infected.count': { levels: [8] },
    'infected.created': { levels: [8] },
    'survivor.resolve': { levels: [8] },
  };
  expect(undeclaredEntityFields(writers, { ...declared, 'infected.flag': { levels: [9] } })).toEqual(['infected.flag']);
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
  expect(undeclaredEntityFields(writers, { ...declared, 'infected.flag': { levels: [8] } })).toEqual([]);
});
