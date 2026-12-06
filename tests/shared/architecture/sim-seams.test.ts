import { lastLevelNumber, levelAt, readLevelNumber } from '../../../src/sim/level/level';
import { typedLevelMethodCalls } from '../../helpers/architecture/levelSeamSurfaceScanner';
import { handRolledClaimSlots, typedPreparationEvents, typedPreparationHooks } from '../../helpers/architecture/levelSeamClaimScanner';
import { typedInterfaceMemberOwners, typedLevelCampaignMemberOwners, typedLevelPackageMemberOwners, typedNestedPolicyMemberOwners, typedWorldFlagOwners } from '../../helpers/architecture/levelSeamContractScanner';
import { assertLiteralHooks, assertPolicyAllowlist } from '../../helpers/architecture/policyArchitecture';
import { assertCarCollectionWriterFixture, assertControllerResultWriterFixture, assertRuntimeValueAndWriteShapeFixture } from '../../helpers/architecture/runtimeOwnerFixtures';
import { assertPolicyFactoriesFixture } from '../../helpers/architecture/policyFactoryFixture';
import { test } from 'vitest';
import ts from 'typescript';
import { existsSync, readdirSync } from 'node:fs';
import { scenes as l5Scenes } from '../../../tools/qa/acceptance/levels/L5/gen-scenes.mjs';
import * as support from '../../helpers/architecture/architectureSupport';
const { architectureProgram, architectureSourceFile, assertOwnerSet, assertStrategyContract, controllerSurfaces, expect, files, isFunctionTypeNode, isIdentifier, isInterfaceDeclaration, isMethodSignature, isPropertySignature, isTypeLiteralNode, isTypeReferenceNode, levelHookImplementations, levelSeamOwners, levelSeams, readFileSync, resolve, seamLevelLabels, sharedLevelCapabilities, singleLevelAllowlist, templateReasons } = support;

test('runtime owner value defaults and unattributable write shapes have negative fixtures', () => {
  assertRuntimeValueAndWriteShapeFixture();
  assertControllerResultWriterFixture();
});

test('declared level seams are discovered on their real events and public commands', () => {
  for (const [name, fold] of Object.entries(levelSeams.campaignFolds)) {
    expect(fold.policy.trim().length, `${name} fold policy`).toBeGreaterThan(10);
    expect(fold.reason.trim().length, `${name} fold reason`).toBeGreaterThan(20);
  }
  const discovered = levelSeamOwners();
  for (const [kind, entries] of Object.entries(levelSeams)) {
    if (kind === 'sceneReferences' || kind === 'campaignFolds') continue;
    if (kind === 'campaignEntries') {
      for (const [name, seam] of Object.entries(levelSeams.campaignEntries)) {
        expect(seam.sourceLevel, `${name} source`).toBeGreaterThanOrEqual(1);
        expect(seam.sourceLevel).toBeLessThanOrEqual(lastLevelNumber);
        expect(seam.destinationLevel, `${name} destination`).toBeGreaterThanOrEqual(1);
        expect(seam.destinationLevel).toBeLessThanOrEqual(lastLevelNumber);
        expect(seam.sourceLevel).not.toBe(seam.destinationLevel);
        expect(seam.reason.trim().length, `${name} campaign reason`).toBeGreaterThan(20);
      }
      continue;
    }
    if (kind === 'crossLevelFields') {
      for (const [field, seam] of Object.entries(entries)) {
        expect(seam.members, `${field} key matches a declared member`).toContain(field.split('.').at(-1));
        expect(seam.declaringLevel, `${field} declaring level`).toBeGreaterThanOrEqual(1);
        expect(seam.declaringLevel, `${field} declaring level`).toBeLessThanOrEqual(lastLevelNumber);
        expect([...seam.readingLevels, ...seam.writingLevels].every(level => typeof level === 'number' ? Number.isInteger(level) && level >= 1 && level <= lastLevelNumber : /^L([1-9]|10)$/.test(level)), `${field} access levels`).toBe(true);
        expect(seam.reason.trim().length, `${field} reason`).toBeGreaterThan(20);
        expect(seam.reason, `${field} reason is one line`).not.toMatch(/[\r\n]/);
      }
      continue;
    }
    for (const [name, seam] of Object.entries(entries)) {
      if (!('reason' in seam)) continue;
      expect(seam.reason.trim().length, `${kind}.${name} reason`).toBeGreaterThan(20);
      expect(seam.reason, `${kind}.${name} reason is one line`).not.toMatch(/[\r\n]/);
      expect(
        seam.levels.every((level: number) => Number.isInteger(level) && level >= 1 && level <= lastLevelNumber),
        `${kind}.${name} owners are level ids`,
      ).toBe(true);
    }
  }
  for (const [event, seam] of Object.entries(levelSeams.events))
    expect([...(discovered.events.get(event) ?? [])].sort(), `${event} subscribers`).toEqual(seamLevelLabels(seam.levels));
  const preparationHooks = typedPreparationHooks();
  for (const [method, events] of typedPreparationEvents()) {
    const hooks = preparationHooks.get(method) ?? new Set<string>();
    expect(events.size + hooks.size, `${method} invokes a named event or concern hook`).toBeGreaterThan(0);
    expect([...hooks].filter(hook => !Object.hasOwn(levelSeams.commands, hook) && !Object.hasOwn(levelSeams.hooks, hook)), `${method} hook is catalogued`).toEqual([]);
    expect(
      [...events].filter(event => !Object.hasOwn(levelSeams.events, event)),
      `${method} event is catalogued`,
    ).toEqual([]);
  }
  expect(
    [...discovered.preparationClaims].filter(event => !Object.hasOwn(levelSeams.events, event)).sort(),
    'undeclared preparation events',
  ).toEqual([]);
  for (const [command, seam] of Object.entries(levelSeams.commands))
    expect([...(discovered.commands.get(command) ?? [])].sort(), `${command} callers`).toEqual(seamLevelLabels(seam.levels));
  const commandSeams = [...typedLevelMethodCalls()]
    .filter(([name, owners]) => owners.size === 1 && !sharedLevelCapabilities[name])
    .map(([name]) => name)
    .sort();
  expect(commandSeams, 'every one-caller setter and command is declared').toEqual(Object.keys(levelSeams.commands).sort());
});

test('campaign entry declarations are used by their destination level packages', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const used = new Set<string>();
  for (const source of program.getSourceFiles()) {
    const owner = source.fileName.match(/\/(?:src\/levels|tools\/qa\/acceptance\/levels)\/(L\d+)\//)?.[1];
    if (!owner || source.fileName.includes('/node_modules/')) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const symbol = checker.getSymbolAtLocation(node.expression);
        const resolved = symbol && (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
        if (!resolved?.declarations?.some(declaration => ts.isFunctionDeclaration(declaration) && declaration.name?.text === 'declaredCampaignEntry' && declaration.getSourceFile().fileName.endsWith('/sim/progression/Campaign.ts'))) {
          ts.forEachChild(node, visit);
          return;
        }
        const name = node.arguments[0];
        const entry = name && ts.isStringLiteral(name) ? name.text : '';
        const seam = levelSeams.campaignEntries[entry as keyof typeof levelSeams.campaignEntries];
        expect(seam, `campaign entry ${entry} is catalogued`).toBeDefined();
        expect(owner, `${entry} is called from its destination level`).toBe(seamLevelLabels([seam.destinationLevel])[0]);
        expect(node.arguments, `${entry} uses its catalogue name as the only source identifier`).toHaveLength(1);
        used.add(entry);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect([...used].sort(), 'every campaign entry is used').toEqual(Object.keys(levelSeams.campaignEntries).sort());
  const campaign = program.getSourceFile(resolve(process.cwd(), 'src/sim/progression/Campaign.ts'))!;
  expect(campaign.text, 'shared runtime resolves source ids from the declared catalogue').toContain("from '../level/seams'");
});

test('declared scene references are specific, used and backed by their owner file', () => {
  for (const [name, reference] of Object.entries(levelSeams.sceneReferences)) {
    expect(reference.reason.trim().length, `${name} has a campaign reason`).toBeGreaterThan(20);
    expect(reference.reason, `${name} reason is one line`).not.toMatch(/[\r\n]/);
    expect(reference.reads.length, `${name} reads another level`).toBeGreaterThan(0);
    expect(reference.reads).not.toContain(reference.level);
    expect(reference.files.length, `${name} has a concrete source file`).toBeGreaterThan(0);
    for (const file of reference.files) {
      expect(existsSync(resolve(file)), `${name} source exists: ${file}`).toBe(true);
      const scenes = l5Scenes();
      for (const level of reference.reads)
        expect(scenes.some(scene => scene.layout.level === seamLevelLabels([level])[0]), `${name} reads declared ${seamLevelLabels([level])[0]}`).toBe(true);
      const generated = scenes.map(scene => `specs/scenes/${scene.name}.json`);
      expect(generated.length, `${name} emits scene specs`).toBeGreaterThan(0);
      for (const spec of generated) expect(existsSync(resolve(spec)), `${name} generated spec exists: ${spec}`).toBe(true);
    }
  }
  for (const file of readdirSync(resolve('specs/scenes')).filter(name => /^qa-l(?:[1-9]|10)-.*\.json$/.test(name))) {
    const scene = JSON.parse(readFileSync(resolve('specs/scenes', file), 'utf8'));
    const owner = Number(/^qa-l(10|[1-9])-/i.exec(file)![1]);
    const foreign = /^L(10|[1-9])$/i.exec(scene.layout?.level ?? '')?.[1];
    if (foreign && Number(foreign) !== owner) {
      const declared = Object.values(levelSeams.sceneReferences).some(reference => reference.level === owner && reference.reads.includes(Number(foreign)));
      expect(declared, `${file} foreign layout ${levelAt(readLevelNumber(foreign)!)} has a declared reader`).toBe(true);
    }
  }
});

test('shared preparation events and claims go through ClaimPoint', () => {
  expect(handRolledClaimSlots(process.cwd(), architectureProgram()), 'hand-rolled claim slots').toEqual([]);
});

function assertCampaignMemberReaders(
  program: ts.Program,
  checker: ts.TypeChecker,
  type: ts.Type,
  contract: typeof levelSeams.controllerContracts.LevelCampaign,
  owners: Map<string, Set<string>>,
): void {
  const singletonDeclarations = new Map<ts.Declaration, string>();
  for (const property of checker.getPropertiesOfType(type)) {
    if (owners.get(property.name)?.size === 1 && property.valueDeclaration)
      singletonDeclarations.set(property.valueDeclaration, property.name);
  }
  const singletonNames = new Set(singletonDeclarations.values());
  const sharedReads = new Set<string>();
  for (const source of program.getSourceFiles()) {
    if (source.isDeclarationFile || source.fileName.includes('/node_modules/') || source.fileName.includes('/src/levels/')) continue;
    function visit(node: ts.Node): void {
      if (ts.isPropertyAccessExpression(node) && singletonNames.has(node.name.text)) {
        for (const declaration of checker.getSymbolAtLocation(node.name)?.declarations ?? []) {
          const member = singletonDeclarations.get(declaration);
          if (member) sharedReads.add(member);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  for (const member of singletonDeclarations.values()) {
    const sharedRead = sharedReads.has(member);
    if (sharedRead) {
      const seam = contract.memberOwners[member as keyof typeof contract.memberOwners];
      expect('readingLevels' in seam || 'readers' in seam, `single-supplier shared LevelCampaign.${member} declares its readers`).toBe(true);
    }
  }
  for (const [member, seam] of Object.entries(contract.memberOwners)) {
    if (!('readingLevels' in seam) || seam.readingLevels === 'any') continue;
    const readers = new Set<string>();
    let matchedReaderCall = false;
    for (const source of program.getSourceFiles()) {
      if (!source.fileName.match(/\/src\/levels\/(L\d+)\//)) continue;
      function visit(node: ts.Node): void {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const args = node.arguments;
          const isDeclared = node.expression.text === 'declaredSupplier' && ts.isStringLiteral(args[0]) && args[0].text === member;
          const isRoster = member === 'finaleContribution' && node.expression.text === 'finaleRoster';
          const reader = args[1];
          if (isDeclared || isRoster) {
            matchedReaderCall = true;
            if (reader && ts.isStringLiteral(reader) && /^L\d+$/.test(reader.text)) readers.add(reader.text);
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    if (matchedReaderCall) {
      const declaredReaders = seam.readingLevels as readonly (number | string)[];
      expect([...readers].sort(), `LevelCampaign.${member} callers match its declared readers`).toEqual(declaredReaders.map(reader => typeof reader === 'number' ? levelAt(readLevelNumber(reader)!) : reader).sort());
    }
  }
}

test('LevelController vehicle surfaces are discovered by type and completely declared', () => {
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const contractFile = program.getSourceFile(resolve(process.cwd(), 'src/sim/level/level.ts'))!;
  for (const [name, contract] of Object.entries(levelSeams.controllerContracts)) {
    const declaration = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === name);
    expect(declaration, `${name} contract exists`).toBeDefined();
    const type = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation((declaration as ts.InterfaceDeclaration).name)!);
    const callables = controllerSurfaces(checker, type).filter(path => name !== 'LevelController' || !path.startsWith('vehicles.'));
    const expectedMembers = new Set([...checker.getPropertiesOfType(type).map(property => property.name), ...callables]);
    // A nested record exposes data beside its callable members (autosave.checkpointSet); include those siblings so the
    // catalogue never needs a second hand-written member list.
    for (const path of callables) {
      const parts = path.split('.');
      if (parts.length < 2) continue;
      let parent = type;
      for (const part of parts.slice(0, -1)) {
        const property = checker.getNonNullableType(parent).getProperty(part);
        if (!property) break;
        parent = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? declaration!);
      }
      for (const property of checker.getPropertiesOfType(checker.getNonNullableType(parent))) {
        const child = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(property, declaration!));
        if (child.flags & ts.TypeFlags.BooleanLike)
          expectedMembers.add(`${parts.slice(0, -1).join('.')}.${property.name}`);
      }
    }
    expect([...expectedMembers].sort(), `${name} members are completely inventoried`).toEqual(Object.keys(contract.memberOwners).sort());
    const owners =
      name === 'LevelController'
        ? typedInterfaceMemberOwners(name, process.cwd(), program)
        : typedLevelCampaignMemberOwners(process.cwd(), program);
    if (name !== 'LevelController')
      expect([...owners.keys()].sort(), 'all supplied campaign members are declared').toEqual(Object.keys(contract.memberOwners).sort());
    for (const [member, seam] of Object.entries(contract.memberOwners)) {
      expect(seam.levels.length, `${name}.${member} has a real owner`).toBeGreaterThan(0);
      expect(seam.reason.trim().length, `${name}.${member} reason`).toBeGreaterThan(20);
      expect(templateReasons.some(pattern => pattern.test(seam.reason)), `${name}.${member} reason is specific`).toBe(false);
      assertOwnerSet([...(owners.get(member) ?? [])], seam.levels, `${name}.${member} owners`);
    }
    if (name === 'LevelCampaign') assertCampaignMemberReaders(program, checker, type, levelSeams.controllerContracts.LevelCampaign, owners);
    if (name === 'LevelController') {
      const nested = controllerSurfaces(checker, type).filter(path => path.includes('.'));
      const expectedNested = Object.keys(levelSeams.vehiclePort).map(member => `vehicles.${member}`);
      expect(nested, `${name} nested callable surfaces are completely declared`).toEqual(expectedNested.sort());
    }
  }
  expect(
    seamLevelLabels(levelSeams.hooks['hooks.layout.geometry.prepareWithAftermath'].levels),
    'aftermath layout readers are declared by the supplier seam',
  ).toEqual(seamLevelLabels(levelSeams.packageMembers.aftermathLayout.readingLevels));
  const controller = contractFile.statements.find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelController');
  if (!controller || !isInterfaceDeclaration(controller)) throw new Error('LevelController contract missing');
  const vehicles =
    controller && isInterfaceDeclaration(controller)
      ? controller.members.find(member => isPropertySignature(member) && isIdentifier(member.name) && member.name.text === 'vehicles')
      : undefined;
  expect(vehicles, 'LevelController.vehicles type exists').toBeDefined();
  const controllerType = checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(controller.name)!);
  const vehiclesSymbol = checker.getPropertiesOfType(controllerType).find(property => property.name === 'vehicles')!;
  const vehicleType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(vehiclesSymbol, controller));
  const discovered = checker
    .getPropertiesOfType(vehicleType)
    .filter(
      property =>
        checker
          .getNonNullableType(checker.getTypeOfSymbolAtLocation(property, vehiclesSymbol.valueDeclaration ?? controller!))
          .getCallSignatures().length > 0,
    )
    .map(property => property.name)
    .sort();
  const declared = Object.keys(levelSeams.vehiclePort).sort();
  expect(discovered, `every callable on the vehicle port has an explicit seam entry (${checker.typeToString(vehicleType)})`).toEqual(
    declared,
  );

  const owners = typedNestedPolicyMemberOwners('LevelController', 'vehicles', process.cwd(), program);
  for (const [member, seam] of Object.entries(levelSeams.vehiclePort))
    assertOwnerSet([...(owners.get(member) ?? [])], seam.levels, `LevelController.vehicles.${member} owners`);
  assertCarCollectionWriterFixture();
  expect(() => assertOwnerSet(['L10'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'false owner fixture')).toThrow();
  assertPolicyFactoriesFixture();
  const flagOwners = levelSeams.controllerContracts.LevelController.flagOwners;
  expect(Object.keys(flagOwners).sort(), 'every LevelFlag has an explicit owner').toEqual([
    'bossReveal',
    'bossVulnerable',
    'finaleActive',
    'holdingPosition',
    'hostilesCalmed',
    'objectiveCarried',
    'trapArmed',
    'trapSpent',
  ]);
  const computedFlagOwners = typedWorldFlagOwners(program);
  assertOwnerSet(
    [...new Set([...computedFlagOwners.values()].flatMap(owners => [...owners]))],
    [...(typedInterfaceMemberOwners('LevelController').get('worldFlag') ?? [])].map(owner => Number(owner.slice(1))),
    'every worldFlag implementation supplies discoverable flag answers',
  );
  expect([...computedFlagOwners.keys()].sort()).toEqual(Object.keys(flagOwners).sort());
  for (const [flag, seam] of Object.entries(flagOwners))
    assertOwnerSet([...(computedFlagOwners.get(flag) ?? [])], seam.levels, `LevelController.worldFlag(${flag}) owner`);
});

test('LevelPackage singleton members are inventoried with exact type-discovered owners', () => {
  const owners = typedLevelPackageMemberOwners();
  const program = architectureProgram();
  const checker = program.getTypeChecker();
  const declaration = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelPackage')!;
  expect([...owners.keys()].sort(), 'every LevelPackage member is discovered').toEqual(
    checker
      .getPropertiesOfType(checker.getTypeAtLocation(declaration))
      .map(property => property.name)
      .sort(),
  );
  const singleton = [...owners]
    .filter(([, levels]) => levels.size === 1)
    .map(([name]) => name)
    .sort();
  expect(singleton, 'every single-owner LevelPackage member is declared').toEqual(Object.keys(levelSeams.packageMembers).sort());
  for (const [member, seam] of Object.entries(levelSeams.packageMembers))
    expect([...(owners.get(member) ?? [])].sort(), `LevelPackage.${member} owners`).toEqual(seamLevelLabels(seam.levels));
  for (const [member, seam] of Object.entries(levelSeams.packageMembers)) {
    if (!('readingLevels' in seam)) continue;
    const readers = new Set<string>();
    for (const source of program.getSourceFiles()) {
      const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
      if (!level) continue;
      function visit(node: ts.Node): void {
        if (ts.isPropertyAccessExpression(node) && node.name.text === member) {
          const symbol = checker.getSymbolAtLocation(node.name);
          if (symbol?.declarations?.some(declaration => !declaration.getSourceFile().fileName.includes('/src/levels/')))
            readers.add(level!);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect([...readers].sort(), `${member} preparation readers`).toEqual(seamLevelLabels(seam.readingLevels));
    expect(seam.reason.trim().length).toBeGreaterThan(20);
  }
});

test('one-level LevelSimHooks and strategy methods are eliminated (short justified allowlist only)', () => {
  const contractFile = 'src/sim/level/level.ts';
  const contract = architectureSourceFile(contractFile);
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  for (const statement of contract.statements) if (isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);

  const members = new Set<string>();
  const strategies = new Set<string>();
  function collect(type: ts.TypeNode | undefined, path: string, seen = new Set<string>()): void {
    if (!type) return;
    if (isTypeLiteralNode(type)) {
      for (const member of type.members) {
        if (!('name' in member) || !member.name || !isIdentifier(member.name)) continue;
        const memberPath = `${path}.${member.name.text}`;
        if (isPropertySignature(member)) collect(member.type, memberPath, seen);
        else {
          members.add(memberPath);
        }
      }
    } else if (isTypeReferenceNode(type) && isIdentifier(type.typeName)) {
      const name = type.typeName.text;
      if (seen.has(name)) return;
      const declaration = interfaces.get(name);
      if (declaration) {
        const next = new Set(seen).add(name);
        for (const member of declaration.members)
          if ('name' in member && member.name && isIdentifier(member.name)) {
            const memberPath = `${path}.${member.name.text}`;
            if (isPropertySignature(member)) collect(member.type, memberPath, next);
            else {
              members.add(memberPath);
            }
          }
      } else {
        const declaration = assertStrategyContract(name, contract, contractFile);
        strategies.add(path);
        for (const member of declaration.members) {
          if (!(isMethodSignature(member) || isPropertySignature(member) && !!member.type && isFunctionTypeNode(member.type)) || !isIdentifier(member.name)) continue;
          const method = `${path}.${member.name.text}`;
          members.add(method);
        }
      }
    } else {
      expect(isFunctionTypeNode(type), `inspect every callable in ${path}; unsupported contract shapes cannot hide methods`).toBe(true);
      members.add(path);
    }
  }
  const root = interfaces.get('LevelSimHooks');
  expect(root, 'LevelSimHooks interface exists').toBeDefined();
  for (const member of root!.members)
    if (isPropertySignature(member) && member.name && isIdentifier(member.name))
      collect(member.type, member.name.text, new Set(['LevelSimHooks']));
    else if ((isMethodSignature(member) || isPropertySignature(member) && !!member.type && isFunctionTypeNode(member.type)) && isIdentifier(member.name)) {
      members.add(member.name.text);
    }

  assertLiteralHooks();
  const identities = new Map<string, Set<string>>();
  const implementations = levelHookImplementations(process.cwd(), new Map(), identities);
  for (const [name, seam] of Object.entries(levelSeams.hooks)) {
    if (!name.startsWith('hooks.')) continue;
    const method = name.slice('hooks.'.length).replace(/\(.*\)$/, '');
    expect([...(implementations.get(method) ?? [])].sort(), `${name} owners`).toEqual(seamLevelLabels(seam.levels));
  }
  const singleLevel = [...members].filter(member => implementations.get(member)?.size === 1);
  expect(
    files('src/levels').filter(
      file => /src\/levels\/L(?:[1-4]|[6-9]|10)\/hooks\.ts$/.test(file) && /standardSenses/.test(readFileSync(file, 'utf8')),
    ),
    'shared senses defaults must not be re-supplied as level implementations',
  ).toEqual([]);
  expect(
    [...members].filter(member => !implementations.has(member)),
    'every contract member must have a discovered implementation; aliases must not silently lower the count',
  ).toEqual([]);
  expect(members.size, 'the scanner must count callable contract members').toBeGreaterThan(0);
  assertPolicyAllowlist();
  expect(
    singleLevel.filter(path => !Object.keys(singleLevelAllowlist).some(key => key.replace(/\(.*\)$/, '') === `hooks.${path}`)),
    `single-level hook methods: ${singleLevel.sort().join(', ')}`,
  ).toEqual([]);
  for (const strategy of strategies) {
    const methods = [...implementations].filter(([method]) => method.startsWith(`${strategy}.`));
    const levels = new Set(methods.filter(([method]) => !singleLevelAllowlist[`hooks.${method}`]).flatMap(([, owners]) => [...owners]));
    const declared = methods.every(([method]) => Boolean(singleLevelAllowlist[`hooks.${method}`]));
    if (!declared) expect(levels.size, `${strategy} needs at least two implementing levels`).toBeGreaterThanOrEqual(2);
    for (const [method] of methods)
      if (!singleLevelAllowlist[`hooks.${method}`])
        expect(identities.get(method)?.size ?? 0, `${method} needs distinct implementations`).toBeGreaterThanOrEqual(2);
    for (const [method, owners] of methods)
      if (!singleLevelAllowlist[`hooks.${method}`])
        expect([...owners].sort(), `${method} must be supplied by every implementer of its strategy`).toEqual([...levels].sort());
  }
});
