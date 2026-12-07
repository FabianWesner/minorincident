import { sharedLevelReads, singleOwnerInvocations } from '../../helpers/architecture/levelOwnedReads';
import { levelSeams } from '../../../src/sim/level/seams';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { architectureProgram } from '../../helpers/architecture/architectureProgram';
import { entityFieldOwnerLevels } from '../../helpers/architecture/entityFieldWriters';

let liveInvocations: ReadonlyMap<ts.Symbol, string> | undefined;
function invocationOwners(): ReadonlyMap<ts.Symbol, string> {
  return liveInvocations ??= singleOwnerInvocations(architectureProgram(), levelSeams.entityFields);
}

function foundationSource(source: ts.SourceFile): boolean {
  return /\/src\/(core|data)\//.test(source.fileName.replaceAll('\\', '/'));
}

test('shared foundation reads respect level declarations and discovered invocation files', () => {
  const program = architectureProgram();
  const invocations = invocationOwners();
  expect(invocations.size).toBeGreaterThan(0);
  expect(sharedLevelReads(program, invocations, program.getSourceFiles().filter(foundationSource), levelSeams.crossLevelFields)).toEqual([]);
  for (const file of invocations.values()) {
    if (!file.startsWith('UNDECLARED:')) expect(program.getSourceFile(resolve(file)), file).toBeDefined();
  }
});

test('shared reads respect level declarations and single-owner invocation files', () => {
  const program = architectureProgram();
  const sources = program.getSourceFiles().filter(source => !foundationSource(source) && !source.fileName.replaceAll('\\', '/').includes('/src/levels/'));
  expect(sharedLevelReads(program, invocationOwners(), sources, levelSeams.crossLevelFields)).toEqual([]);
});

test('level reads and writes respect declaring levels and campaign hand-over seams', () => {
  const program = architectureProgram();
  const sources = program.getSourceFiles().filter(source => source.fileName.replaceAll('\\', '/').includes('/src/levels/'));
  const used = new Set<string>();
  expect(sharedLevelReads(program, invocationOwners(), sources, levelSeams.crossLevelFields, used)).toEqual([]);
  expect(Object.keys(levelSeams.crossLevelFields).filter(field => !used.has(field))).toEqual([]);
});

test('level-owned read guard catches augmented, optional, every destructuring shape, mapped and indexed reads', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-read-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor { ordinary?: boolean }');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' { interface Actor { mega?: boolean } }");
    writeFileSync(resolve(root, 'src/shared/read.ts'), `import '../levels/L10/augment';
import type { Actor } from '../types';
export const a=(x:Actor)=>x.mega;
export const b=(x:Actor)=>x?.mega;
export const c=({mega}:Actor)=>mega;
export const d=(x:Actor)=>'mega' in x;
export const e=(x:Readonly<Actor>)=>x.mega;
export const f=(x:Actor)=>{const {'mega':renamed}=x; return renamed};
export const g=(x:Actor)=>{const key='mega' as const; return x[key]};
export function h(xs: Actor[]) { for (const { mega } of xs) void mega; }
export const i=(x:Actor)=>{const { infected: { mega } } = {infected:x}; return mega};
export const j=(x:Actor)=>{let mega=0; ({mega}=x); return mega};
export const k=(x:Actor)=>{const {...rest}=x; return rest};
export const l=(x:Actor)=>({...x});
export const m=(x:Actor)=>{let value: boolean | undefined; ({ infected: { mega: value } } = { infected: x }); return value};
export const n=(x:Actor)=>{let rest: Partial<Actor> = {}; ({ ...rest } = x); return rest};
export const o=(x:Actor)=>{let value: boolean | undefined; let rest: Partial<Actor> = {}; ({ mega: value, ...rest } = x); return [value, rest]};
export const p=(x:Actor)=>{const { ['mega']: value } = x; return value};
export const q=(x:Actor)=>{let value: boolean | undefined; ({ ['mega']: value } = x); return value};
export const r=(xs:Actor[])=>{let value: boolean | undefined; ([{ mega: value }] = xs); return value};
export const s=(x:Actor | { other: number })=>({...x});`);
    const violations = sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']));
    expect(violations).toHaveLength(16);
    expect(violations.some(failure => failure.includes('...rest'))).toBe(false);
    expect(violations.some(failure => failure.includes('({...x})'))).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('type-parameter and union keys cannot read foreign augmented members from level or shared code', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-read-key-shapes-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L5'), { recursive: true }); mkdirSync(resolve(root, 'src/levels/L6'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Result { ordinary?: number }');
    writeFileSync(resolve(root, 'src/levels/L6/augment.ts'), "import '../../types'; declare module '../../types' { interface Result { l6Record?: number; l7Record?: number } }");
    writeFileSync(resolve(root, 'src/levels/L5/read.ts'), `import '../L6/augment'; import type { Result } from '../../types';
const result: Result = {};
export function generic<K extends 'l6Record' | 'l7Record'>(key: K) { return result[key]; }
export function union(key: 'l6Record' | 'l7Record') { return result[key]; }`);
    writeFileSync(resolve(root, 'src/shared/read.ts'), `import type { Result } from '../types';
const result: Result = {};
export function generic<K extends 'l6Record' | 'l7Record'>(key: K) { return result[key]; }
export function union(key: 'l6Record' | 'l7Record') { return result[key]; }`);
    const violations = sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L6/augment.ts','src/levels/L5/read.ts','src/shared/read.ts']));
    expect(violations.filter(failure => failure.includes('/src/shared/read.ts:'))).toHaveLength(4);
    expect(violations.filter(failure => failure.includes('cross-level read'))).toHaveLength(4);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('level-owned reads distinguish typed copies from named writes and shadow or erased flows', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-read-flows-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor { ordinary?: boolean; nested?: Actor }');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' { interface Actor { mega?: boolean } }");
    writeFileSync(resolve(root, 'src/shared/read.ts'), `import '../levels/L10/augment';
import type { Actor } from '../types';
export const copies=(x:Actor)=>[{...x}, Object.assign({}, x), structuredClone(x), {...x.nested}];
export const write=(x:Actor)=>Object.assign(x, {mega:true});
export const variableShadow=(x:Actor)=>{const v:{mega?:boolean}=x; return v.mega};
function parameterShadow(e:{mega?:boolean}) { return e.mega }
export const calledShadow=(x:Actor)=>parameterShadow(x);
export const genericShadow=<T extends {mega?:boolean}>(x:T)=>x.mega;
export const genericCall=(x:Actor)=>genericShadow(x);
export const erased=(x:Actor, key:keyof Actor)=>[Object.entries(x), Reflect.get(x,'mega'), JSON.parse(JSON.stringify(x)).mega, (x as any).mega, x[key]];
export const finiteSafe=(x:Actor, safeKey:'ordinary' | 'nested')=>x[safeKey];
export const finiteOwned=(x:Actor, ownedKey:'ordinary' | 'mega')=>x[ownedKey];
export const enumerated=(x:Actor)=>{for(const key in x) void key};`);
    const violations = sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']));
    expect(violations.some(failure => failure.includes('x[safeKey]'))).toBe(false);
    expect(violations.some(failure => failure.includes('x[ownedKey]'))).toBe(true);
    expect(violations.some(failure => failure.includes('Object.assign(x, {mega:true})'))).toBe(true);
    expect(violations.some(failure => failure.includes('-> shadowed mega'))).toBe(true);
    expect(violations.filter(failure => failure.includes('-> shadowed mega')).length).toBeGreaterThanOrEqual(2);
    expect(violations.some(failure => failure.includes('Object.entries(x)'))).toBe(true);
    expect(violations.some(failure => failure.includes('Reflect.get(x'))).toBe(true);
    expect(violations.some(failure => failure.includes('JSON.parse(JSON.stringify(x))'))).toBe(true);
    expect(violations.some(failure => failure.includes('x as any -> type-dropping level flow'))).toBe(true);
    expect(violations.some(failure => failure.includes('x[key]'))).toBe(true);
    expect(violations.some(failure => failure.includes('for(const key in x)'))).toBe(true);
    expect(violations.some(failure => failure.includes('Object.assign({}, x)'))).toBe(false);
    expect(violations.some(failure => failure.includes('structuredClone(x)'))).toBe(false);
    expect(violations.some(failure => failure.includes('({...x})'))).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});


test('every round-14 probe has an explicit ownership verdict', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'level-probe-matrix-'));
  const cases: [string, boolean][] = [
    ['(x:Actor)=>Object.assign({}, x)', false],
    ['(x:Actor)=>structuredClone(x)', false],
    ['(x:Actor)=>({...x})', false],
    ['(x:Actor)=>{const {...rest}=x; return rest}', false],
    ['(x:Actor)=>Object.entries(x)', true],
    ['(x:Actor)=>{for(const k in x) void k}', true],
    ['(x:Actor)=>{const v:{mega?:boolean}=x; return v.mega}', true],
    ['(x:Actor)=>readFlag(x)', true],
    ['(x:Actor)=>readGeneric(x)', true],
    ['<T extends {mega?:boolean}>(x:T)=>x.mega', true],
    ['(x:Actor)=>JSON.parse(JSON.stringify(x)).mega', true],
    ['(x:Actor,k:keyof Actor)=>x[k]', true],
    ["(x:Actor)=>Reflect.get(x,'mega')", true],
    ['(x:Actor)=>(x as any).mega', true],
    ["(x:Actor)=>new Map(Object.entries(x)).get('mega')", true],
    ["(x:Actor)=>{const key=['me','ga'].join('') as 'mega'; return x[key]}", true],
    ['(x:Actor)=>{const {mega,...rest}=x; return rest}', true],
    ['(x:Actor)=>({...x,mega:true})', true],
    ['(x:Actor)=>{x.mega=true}', true],
    ['(x:Actor)=>Object.assign(x,{mega:true})', true],
    ['(x:Actor)=>(x satisfies {mega?:boolean}).mega', true],
    ["(x:Pick<Actor,'mega'>)=>x.mega", true],
    ['(xs:Actor[])=>xs.map(({mega})=>mega)', true],
    ["(x:Actor)=>x?.['mega']", true],
    ['(x:Actor)=>{const {nested:{...r}}=x as Required<Actor>; return r}', false],
    ['(x:Actor):{mega?:boolean}=>{return x}', true],
  ];
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), {recursive:true}); mkdirSync(resolve(root, 'src/shared'), {recursive:true});
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor {ordinary?:boolean; nested?:{a:number}}');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' {interface Actor {mega?:boolean}}");
    const header = ["import '../levels/L10/augment';", "import type {Actor} from '../types';", 'function readFlag(x:{mega?:boolean}) {return x.mega}', 'function readGeneric<T extends {mega?:boolean}>(x:T) {return x.mega}'];
    writeFileSync(resolve(root, 'src/shared/read.ts'), [...header, ...cases.map(([code], i)=>`export const probe${i}=${code};`)].join('\n'));
    const failures = sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']));
    cases.forEach(([code, expected], index) => expect(failures.some(failure => failure.includes(`/read.ts:${header.length+index+1} `)), code).toBe(expected));
  } finally {rmSync(root, {recursive:true, force:true});}
});

test('all 17 round-15 type relation shapes fail while three assertion controls stay green', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'r15-level-relations-'));
  const cases = [
    '(x:Actor)=>(x as {mega?:boolean}).mega',
    '(x:Actor)=>{const v=x as {mega?:boolean}; return v.mega}',
    '(x:Actor)=>(<{mega?:boolean}>x).mega',
    '(x:Actor)=>(x as unknown as {mega?:boolean}).mega',
    '(x:Actor)=>(x as unknown as Record<string,unknown>)["mega"]',
    '(x:Actor)=>x as unknown as {[k:string]:boolean}',
    '(x:Actor)=>{let v:{mega?:boolean}={}; v=x; return v.mega}',
    '(x:Actor)=>{class C {v:{mega?:boolean}; constructor(a:Actor){this.v=a}} return new C(x).v.mega}',
    '(x:Actor)=>{const f:(a:Actor)=>{mega?:boolean}=a=>a; return f(x)}',
    '(x:Actor)=>{const holder={inner:x}; const f=(e:{inner?:{mega?:boolean}})=>e.inner?.mega; return f(holder)}',
    '(x:Actor)=>{const p:{a:{mega?:boolean}}={a:x}; return p.a.mega}',
    '(x:Actor)=>{const p:{infected?:{mega?:boolean}}={infected:x}; return p.infected?.mega}',
    '(actors:Actor[])=>{const a:{mega?:boolean}[]=actors; return a}',
    '(x:Actor)=>new Map<string,{mega?:boolean}>().set("x",x)',
    '(actors:Actor[])=>actors.filter((e:{mega?:boolean})=>!!e.mega)',
    '(x:Actor)=>{const t:[{mega?:boolean}]=[x]; return t}',
    '(x:Actor)=>consume<{mega?:boolean}>(x)',
  ];
  try {
    mkdirSync(resolve(root, 'src/levels/L10'), { recursive: true }); mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Actor {ordinary?:boolean}');
    writeFileSync(resolve(root, 'src/levels/L10/augment.ts'), "import '../../types'; declare module '../../types' { interface Actor { mega?: boolean; megaMethod?(): void } }");
    writeFileSync(resolve(root, 'src/shared/read.ts'), [
      "import '../levels/L10/augment';", "import type {Actor} from '../types';",
      'function consume<T>(value:T):T{return value}',
      ...cases.map((code, index) => `export const probe${index}=${code};`),
      'export const controls=(x:Actor)=>[x as Actor,x as unknown as Actor,{ordinary:true} as const];',
      'export const method=<T extends {megaMethod?:()=>void}>(x:T)=>x.megaMethod;',
    ].join('\n'));
    const failures = sharedLevelReads(architectureProgram(root, ['src/types.ts','src/levels/L10/augment.ts','src/shared/read.ts']));
    cases.forEach((code, index) => expect(failures.some(failure => failure.includes(`probe${index}`) || failure.includes(`/read.ts:${index + 4} `)), code).toBe(true));
    expect(failures.some(failure => failure.includes('megaMethod'))).toBe(true);
    expect(failures.filter(failure => failure.includes(`/read.ts:${cases.length + 4} `))).toEqual([]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('seven original shared Mega declarations reject reads outside the declared invocation file', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mega-read-probe-'));
  const names = ['pursuit', 'proximityNotice', 'megaStaggerReady', 'pipeBombReady', 'megaRocketIds', 'megaPhase', 'megaWeakTicks'];
  try {
    mkdirSync(resolve(root, 'src/shared'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), `export interface Actor { ${names.map(name => `${name}?: number`).join(';')} }`);
    const reads = "import type { Actor } from '../types'; export function read(x: Actor) { return [" + names.map(name => `x.${name}`).join(',') + ']; }';
    writeFileSync(resolve(root, 'src/shared/probe.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/invoke.ts'), reads);
    const program = architectureProgram(root, ['src/types.ts', 'src/shared/probe.ts', 'src/shared/invoke.ts']);
    const source = program.getSourceFile(resolve(root, 'src/types.ts'))!;
    const actor = source.statements.find(ts.isInterfaceDeclaration)!;
    const fields = program.getTypeChecker().getTypeAtLocation(actor).getProperties();
    const invocations = new Map(fields.map(field => [field, 'src/shared/invoke.ts']));
    const violations = sharedLevelReads(program, invocations);
    expect(violations).toHaveLength(7);
    expect(violations.every(line => line.includes('/shared/probe.ts:'))).toBe(true);
    writeFileSync(resolve(root, 'src/shared/shapes.ts'), `import type { Actor } from '../types';
export function shapes(xs: Actor[], x: Actor) {
  for (const { pursuit } of xs) void pursuit;
  const { nested: { pursuit } } = { nested: x };
  let value: number | undefined; ({ pursuit: value } = x);
  const { ...rest } = x;
  return [{ ...x }, rest, pursuit, value];
}`);
    const shapeProgram = architectureProgram(root, ['src/types.ts', 'src/shared/shapes.ts']);
    const actorType = shapeProgram.getSourceFile(resolve(root, 'src/types.ts'))!.statements.find(ts.isInterfaceDeclaration)!;
    const shapeFields = shapeProgram.getTypeChecker().getTypeAtLocation(actorType).getProperties();
    const shapeFailures = sharedLevelReads(shapeProgram, new Map(shapeFields.map(field => [field, 'src/shared/invoke.ts'])));
    for (const line of [3, 4, 5]) expect(shapeFailures.some(failure => failure.includes(`/shapes.ts:${line} `)), `shape line ${line}`).toBe(true);
    expect(shapeFailures.some(failure => failure.includes('/shapes.ts:6 '))).toBe(false);
    expect(shapeFailures.some(failure => failure.includes('/shapes.ts:7 '))).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});


test('live ownership discovery rejects undeclared reads while recognizing ordinary shared writers', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'entity-read-owner-'));
  const names = ['pursuit', 'proximityNotice', 'megaStaggerReady', 'pipeBombReady', 'megaRocketIds', 'megaPhase', 'megaWeakTicks'];
  try {
    for (const dir of ['src/sim/world', 'src/levels/L10', 'src/shared']) mkdirSync(resolve(root, dir), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/world/types.ts'), `export interface Brain { ordinary: number; items: number[]; ${names.map(name => `${name}?: number`).join(';')} } export interface EntitySnapshot { infected: Brain }`);
    writeFileSync(resolve(root, 'src/levels/L10/write.ts'), `import type { EntitySnapshot } from '../../sim/world/types'; export function write(e:EntitySnapshot) { e.infected.ordinary=1; e.infected.items=[]; ${names.map(name => `e.infected.${name}=1;`).join('')} }`);
    const reads = `import type { EntitySnapshot } from '../sim/world/types'; export function read(e:EntitySnapshot) { e.infected.ordinary=2; const items=e.infected.items; items.push(1); return [e.infected.items.length,e.infected.ordinary,${names.map(name => `e.infected.${name}`).join(',')}]; }`;
    writeFileSync(resolve(root, 'src/shared/probe.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/invoke.ts'), reads);
    writeFileSync(resolve(root, 'src/shared/initialize.ts'), `import type { Brain } from '../sim/world/types'; export const initial: Brain = { ordinary: 0, items: [], ${names.map(name => `${name}:0`).join(',')} }; export const descriptors: { [K in keyof Brain]?: { obj: { until: 'tick' } } } = { ${names.map(name => `${name}:{obj:{until:'tick'}}`).join(',')} };`);
    const program = architectureProgram(root, ['src/sim/world/types.ts', 'src/levels/L10/write.ts', 'src/shared/probe.ts', 'src/shared/invoke.ts', 'src/shared/initialize.ts']);
    expect(sharedLevelReads(program, singleOwnerInvocations(program, {}))).toHaveLength(14);
    const seams = Object.fromEntries(names.map(name => [`infected.${name}`, { invocationFile: 'src/shared/invoke.ts' }]));
    const failures = sharedLevelReads(program, singleOwnerInvocations(program, seams));
    expect(failures).toHaveLength(7);
    expect(failures.every(line => line.includes('/shared/probe.ts:'))).toBe(true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('cross-level augmented field reads and writes require an explicit hand-over seam', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cross-level-field-'));
  try {
    mkdirSync(resolve(root, 'src/sim/world'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L4'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L5'), { recursive: true });
    mkdirSync(resolve(root, 'src/levels/L7'), { recursive: true });
    writeFileSync(resolve(root, 'src/sim/world/types.ts'), 'export interface EntitySnapshot { levelActor?: LevelActorState } export interface LevelActorState {}');
    writeFileSync(resolve(root, 'src/levels/L5/actorState.ts'), "import '../../sim/world/types'; declare module '../../sim/world/types' { interface LevelActorState { l5ShelterEntry?: number } }");
    writeFileSync(resolve(root, 'src/levels/L7/actorState.ts'), "import '../../sim/world/types'; declare module '../../sim/world/types' { interface LevelActorState { l7Event?: number } }");
    writeFileSync(resolve(root, 'src/levels/L4/write.ts'), "import type { EntitySnapshot } from '../../sim/world/types'; export const write=(e:EntitySnapshot)=>{ e.levelActor!.l5ShelterEntry=1; Object.assign(e.levelActor!, {l5ShelterEntry:2}); const state: NonNullable<EntitySnapshot['levelActor']> = {l5ShelterEntry:3}; };");
    writeFileSync(resolve(root, 'src/levels/L5/read.ts'), "import type { EntitySnapshot } from '../../sim/world/types'; export const read=(e:EntitySnapshot)=>{ const {l7Event}=e.levelActor!; return l7Event; };");
    const files = ['src/sim/world/types.ts','src/levels/L5/actorState.ts','src/levels/L7/actorState.ts','src/levels/L4/write.ts','src/levels/L5/read.ts'];
    const program = architectureProgram(root, files);
    const checker = program.getTypeChecker();
    const readSource = program.getSourceFile(resolve(root, 'src/levels/L5/read.ts'))!;
    const fieldAccess = readSource.statements.find(ts.isVariableStatement)!.declarationList.declarations[0]!.initializer as ts.ArrowFunction;
    const actorType = checker.getTypeAtLocation(fieldAccess.parameters[0]!);
    const actorState = checker.getPropertyOfType(actorType, 'levelActor')!;
    const fieldSymbol = checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(actorState, fieldAccess)), 'l7Event');
    expect(fieldSymbol && entityFieldOwnerLevels(checker, fieldSymbol)).toEqual(['L7']);
    const violations = sharedLevelReads(program);
    expect(violations).toHaveLength(4);
    expect(violations.some(line => line.includes('cross-level write LevelActorState.l5ShelterEntry declared by L5'))).toBe(true);
    expect(violations.some(line => line.includes('cross-level read LevelActorState.l7Event declared by L7'))).toBe(true);
    const seam = { 'LevelActorState.l7Event': { declaringLevel: 'L7', readingLevels: ['L5'], writingLevels: [], reason: 'L7 publishes this event state for L5 to consume at the campaign transition.' } };
    expect(sharedLevelReads(program, new Map(), program.getSourceFiles(), seam)).toEqual([
      ...Array.from({ length: 3 }, () => expect.stringContaining('cross-level write LevelActorState.l5ShelterEntry declared by L5')),
    ]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
