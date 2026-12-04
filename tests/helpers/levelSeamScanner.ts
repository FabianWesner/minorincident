import { controllerSurfaces } from './controllerSurfaces';
/** Inventory shared world service members by checker symbol. Level receivers, aliases, helper parameters and
 * destructured method references bind to these declarations; identifier spelling is never an ownership signal. */
import ts from 'typescript';
import { architectureProgram, architectureSymbol, architectureAliasNames, architectureRootSymbol } from './architectureProgram';

const {
  SymbolFlags,
  SyntaxKind,
  TypeFlags,
  canHaveModifiers,
  forEachChild,
  isAsExpression,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakStatement,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isExportSpecifier,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isImportClause,
  isImportDeclaration,
  isImportSpecifier,
  isInterfaceDeclaration,
  isNamedImports,
  isNamespaceImport,
  isNonNullExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isParameter,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isMethodDeclaration,
  isReturnStatement,
  isStringLiteral,
  isTypeNode,
  isVariableDeclaration,
} = ts;

type Inventory = { methods: Map<ts.Symbol, string>; fields: Map<ts.Symbol, string> };
const inventories = new WeakMap<ts.Program, Inventory>();
const methodCalls = new WeakMap<ts.Program, { all: Map<string, Set<string>>; commands: Map<string, Set<string>> }>();
const preparationInventories = new WeakMap<ts.Program, { checker: ts.TypeChecker; writers: Map<string, Set<ts.Symbol>>; claimedEvents: Set<string> }>();

function serviceMembers(program: ts.Program): Inventory {
  const cached = inventories.get(program);
  if (cached) return cached;
  const checker = program.getTypeChecker();
  const inventory: Inventory = { methods: new Map(), fields: new Map() };
  const world = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(statement => isClassDeclaration(statement) && statement.name?.text === 'SimWorld');
  if (!world) throw new Error('SimWorld declaration missing');
  const seen = new Set<ts.Type>();
  const pending: { type: ts.Type; path: string; depth: number }[] = [];
  function collect(type: ts.Type, path: string, depth: number): void {
    type = checker.getNonNullableType(type);
    if (seen.has(type) || !(type.flags & TypeFlags.Object)) return;
    seen.add(type);
    for (const property of checker.getPropertiesOfType(type)) {
      const declaration = property.valueDeclaration ?? property.declarations?.[0];
      if (!declaration || !declaration.getSourceFile().fileName.includes('/src/sim/')) continue;
      if (
        canHaveModifiers(declaration) &&
        ts
          .getModifiers(declaration)
          ?.some(modifier => modifier.kind === SyntaxKind.PrivateKeyword || modifier.kind === SyntaxKind.ProtectedKeyword)
      )
        continue;
      const name = `${path}.${property.name}`;
      const child = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(property, declaration));
      const member = architectureRootSymbol(checker, property);
      if (child.getCallSignatures().length) inventory.methods.set(member, name);
      else {
        inventory.fields.set(member, path.startsWith('solids') ? name : `systems.${name}`);
        const symbol = child.getSymbol();
        if (symbol?.declarations?.some(node => isClassDeclaration(node)) && symbol.name !== 'SimWorld')
          pending.push({ type: child, path: name, depth: depth + 1 });
      }
    }
  }
  const type = checker.getTypeAtLocation(world);
  const systems = type.getProperty('systems');
  const solids = type.getProperty('solids');
  if (!systems || !solids) throw new Error('SimWorld systems/solids members missing');
  const systemsType = checker.getTypeOfSymbolAtLocation(systems, world);
  for (const system of checker.getPropertiesOfType(systemsType))
    pending.push({ type: checker.getTypeOfSymbolAtLocation(system, world), path: system.name, depth: 0 });
  pending.push({ type: checker.getTypeOfSymbolAtLocation(solids, world), path: 'solids', depth: 0 });
  for (let index = 0; index < pending.length; index++) {
    const { type, path, depth } = pending[index];
    collect(type, path, depth);
  }
  inventories.set(program, inventory);
  return inventory;
}

const memberSymbols = new WeakMap<ts.TypeChecker, WeakMap<ts.Expression, ts.Symbol | undefined>>();
function memberSymbol(checker: ts.TypeChecker, expression: ts.Expression): ts.Symbol | undefined {
  let cache = memberSymbols.get(checker);
  if (!cache) {
    cache = new WeakMap();
    memberSymbols.set(checker, cache);
  }
  if (cache.has(expression)) return cache.get(expression);
  cache.set(expression, undefined);
  const symbol = resolveMemberSymbol(checker, expression);
  cache.set(expression, symbol);
  return symbol;
}

function resolveMemberSymbol(checker: ts.TypeChecker, expression: ts.Expression): ts.Symbol | undefined {
  if (isParenthesizedExpression(expression) || isNonNullExpression(expression) || isAsExpression(expression))
    return memberSymbol(checker, expression.expression);
  let symbol: ts.Symbol | undefined;
  if (isElementAccessExpression(expression)) {
    const key = checker.getTypeAtLocation(expression.argumentExpression);
    if (key.isStringLiteral()) symbol = checker.getNonNullableType(checker.getTypeAtLocation(expression.expression)).getProperty(key.value);
    if (symbol) symbol = architectureRootSymbol(checker, symbol);
  } else {
    if (!isIdentifier(expression) && !isPropertyAccessExpression(expression)) return undefined;
    symbol = architectureSymbol(checker, isPropertyAccessExpression(expression) ? expression.name : expression);
  }
  const declaration = symbol?.valueDeclaration;
  if (declaration && isVariableDeclaration(declaration) && declaration.initializer)
    return memberSymbol(checker, declaration.initializer) ?? symbol;
  if (declaration && isBindingElement(declaration) && isObjectBindingPattern(declaration.parent)) {
    const owner = declaration.parent.parent;
    const name = declaration.propertyName ?? declaration.name;
    const source =
      isVariableDeclaration(owner) && owner.initializer
        ? owner.initializer
        : isParameter(owner) || isBindingElement(owner)
          ? owner
          : undefined;
    if (source && (isIdentifier(name) || isStringLiteral(name))) {
      const member = checker.getNonNullableType(checker.getTypeAtLocation(source)).getProperty(name.text);
      return member && architectureRootSymbol(checker, member);
    }
  }
  return symbol;
}

/** Reject impossible property keys using names derived from the member declarations, retaining namespace aliases.
 * This is only an index: the checker symbol still decides whether a candidate belongs to the contract. */
function possibleMember(program: ts.Program, expression: ts.Expression, names: ReadonlySet<string>): boolean {
  return (
    !isPropertyAccessExpression(expression) || names.has(expression.name.text) || architectureAliasNames(program).has(expression.name.text)
  );
}

/** Resolve EventBus operations through their declaration, including destructured and referenced methods. */
function eventBusCall(program: ts.Program, node: ts.CallExpression, operation: 'on' | 'emit' | 'observe'): boolean {
  const expression = node.expression;
  if (
    isPropertyAccessExpression(expression) &&
    expression.name.text !== operation &&
    !architectureAliasNames(program).has(expression.name.text)
  )
    return false;
  const checker = program.getTypeChecker();
  const symbol = memberSymbol(checker, node.expression);
  return (
    symbol?.name === operation && !!symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/EventBus.ts'))
  );
}

function eventBusEmission(program: ts.Program, node: ts.CallExpression): boolean {
  return eventBusCall(program, node, 'emit') || eventBusCall(program, node, 'observe');
}

function add(map: Map<string, Set<string>>, name: string, level: string): void {
  const owners = map.get(name) ?? new Set<string>();
  owners.add(level);
  map.set(name, owners);
}

/** A single non-generic signature has a fixed return type and declaration; overloads and generic returns need inference. */
function callSignature(checker: ts.TypeChecker, call: ts.CallExpression): ts.Signature | undefined {
  const signatures = checker.getNonNullableType(checker.getTypeAtLocation(call.expression)).getCallSignatures();
  const single = signatures.length === 1 ? signatures[0] : undefined;
  return single && !single.typeParameters?.length ? single : checker.getResolvedSignature(call);
}

/** Optional and asynchronous void commands have the same ownership as direct void commands. */
function commandSignature(checker: ts.TypeChecker, signature: ts.Signature | undefined): boolean {
  const returns = signature && checker.getAwaitedType(checker.getReturnTypeOfSignature(signature));
  const parts = returns?.isUnion() ? returns.types : returns ? [returns] : [];
  return parts.length > 0 && parts.every(part => Boolean(part.flags & (TypeFlags.Void | TypeFlags.Undefined)));
}

export function typedLevelMethodCalls(
  root = process.cwd(),
  program = architectureProgram(root),
  commandsOnly = true,
): Map<string, Set<string>> {
  const cached = methodCalls.get(program);
  if (cached) return commandsOnly ? cached.commands : cached.all;
  const checker = program.getTypeChecker();
  const inventory = serviceMembers(program);
  const names = new Set([...inventory.methods.keys()].map(symbol => symbol.name));
  const all = new Map<string, Set<string>>();
  const commands = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && possibleMember(program, node.expression, names)) {
        const symbol = memberSymbol(checker, node.expression);
        const name = symbol && inventory.methods.get(symbol);
        if (name) {
          add(all, name, owner);
          const signature = callSignature(checker, node);
          const registration = signature && checker.getReturnTypeOfSignature(signature).getCallSignatures().length > 0 &&
            node.arguments.some(argument => checker.getTypeAtLocation(argument).getCallSignatures().length > 0);
          if (commandSignature(checker, signature) || registration) add(commands, name, owner);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  methodCalls.set(program, { all, commands });
  return commandsOnly ? commands : all;
}

export function typedLevelFieldWriters(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const inventory = serviceMembers(program);
  const names = new Set([...inventory.fields.keys()].map(symbol => symbol.name));
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function record(expression: ts.Expression, throughReference = false): void {
      if (isIdentifier(expression) && !throughReference) return;
      const symbol = possibleMember(program, expression, names) ? memberSymbol(checker, expression) : undefined;
      const path = symbol && inventory.fields.get(symbol);
      if (path) add(result, path, owner);
      if (isPropertyAccessExpression(expression) || isElementAccessExpression(expression)) record(expression.expression, true);
    }
    function visit(node: ts.Node): void {
      if (
        isBinaryExpression(node) &&
        node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= SyntaxKind.LastAssignment
      )
        record(node.left);
      if (
        (isPostfixUnaryExpression(node) || isPrefixUnaryExpression(node)) &&
        (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken)
      )
        record(node.operand);
      if (
        isCallExpression(node) &&
        isPropertyAccessExpression(node.expression) &&
        ['set', 'add', 'delete', 'clear', 'push', 'splice'].includes(node.expression.name.text)
      )
        record(node.expression.expression, true);
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Host members are identified by their interface symbols, including references and destructuring. */
export function typedHostMembers(
  contractName: string,
  root = process.cwd(),
  program = architectureProgram(root),
  callableOnly = false,
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === contractName);
  if (!contract) throw new Error(`Missing ${contractName}`);
  const members = new Map(
    checker
      .getPropertiesOfType(checker.getTypeAtLocation(contract))
      .filter(symbol => !callableOnly || checker.getTypeOfSymbolAtLocation(symbol, contract).getCallSignatures().length > 0)
      .map(symbol => [architectureRootSymbol(checker, symbol), symbol.name]),
  );
  const names = new Set([...members.keys()].map(symbol => symbol.name));
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isTypeNode(node)) return;
      if (
        isPropertyAccessExpression(node) ||
        isElementAccessExpression(node) ||
        // Local reference aliases were already visited at their initializer; bindings and imports can originate elsewhere.
        (isIdentifier(node) &&
          (isBindingElement(node.parent) ||
            isImportSpecifier(node.parent) ||
            isImportClause(node.parent) ||
            isExportSpecifier(node.parent)))
      ) {
        const symbol = possibleMember(program, node, names) ? memberSymbol(checker, node) : undefined;
        const name = symbol && members.get(symbol);
        if (name) add(result, `${contractName}.${name}`, owner);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Literal types include const aliases and enum values; a widened event name is an explicit violation. */
export function typedLevelEvents(
  root = process.cwd(),
  program = architectureProgram(root),
): {
  events: Map<string, Set<string>>;
  unresolved: string[];
} {
  const checker = program.getTypeChecker();
  const events = new Map<string, Set<string>>();
  const unresolved: string[] = [];
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && eventBusCall(program, node, 'on')) {
        const argument = node.arguments[0];
        const type = argument && checker.getTypeAtLocation(argument);
        const alternatives = type?.isUnion() ? type.types : type ? [type] : [];
        if (!alternatives.length || alternatives.some(type => !(type.flags & TypeFlags.StringLiteral)))
          unresolved.push(`${source.fileName}:${node.getStart()}`);
        else for (const type of alternatives) add(events, (type as ts.StringLiteralType).value, owner);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { events, unresolved };
}

/** Registry consumers must fold every installed package. Early exits are forbidden even in designated aggregators. */
export function registrySearchViolations(root = process.cwd(), program = architectureProgram(root)): string[] {
  const checker = program.getTypeChecker();
  const violations: string[] = [];
  const registry = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/level/levelRegistry.ts'));
  const declaration = registry?.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'levelPackages');
  if (!declaration || !isFunctionDeclaration(declaration) || !declaration.name) return violations;
  const registrySymbol = checker.getSymbolAtLocation(declaration.name);
  const names = new Set([registrySymbol!.name, ...architectureAliasNames(program)]);
  const imports = new Map<ts.Symbol, boolean>();
  function importsRegistry(source: ts.SourceFile): boolean {
    return source.statements.some(statement => {
      if (!isImportDeclaration(statement) || !statement.importClause) return false;
      const module = checker.getSymbolAtLocation(statement.moduleSpecifier);
      if (!module) return false;
      let linked = imports.get(module);
      if (linked === undefined) {
        linked = checker.getExportsOfModule(module).some(symbol => {
          const exported = symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
          if (exported === registrySymbol) return true;
          const declaration = exported.valueDeclaration;
          return (
            !!declaration &&
            isVariableDeclaration(declaration) &&
            !!declaration.initializer &&
            memberSymbol(checker, declaration.initializer) === registrySymbol
          );
        });
        imports.set(module, linked);
      }
      if (!linked) return false;
      const { name, namedBindings } = statement.importClause;
      if (name && memberSymbol(checker, name) === registrySymbol) return true;
      if (namedBindings && isNamedImports(namedBindings))
        return namedBindings.elements.some(binding => memberSymbol(checker, binding.name) === registrySymbol);
      return !!namedBindings && isNamespaceImport(namedBindings);
    });
  }
  for (const source of program.getSourceFiles()) {
    if (
      !source.fileName.includes('/src/') ||
      source.fileName.includes('/src/levels/') ||
      source.fileName.endsWith('/sim/level/levelRegistry.ts') ||
      source.fileName.endsWith('/sim/progression/Campaign.ts') ||
      !importsRegistry(source)
    )
      continue;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && possibleMember(program, node.expression, names)) {
        const symbol = memberSymbol(checker, node.expression);
        if (symbol === registrySymbol) {
          const parent = node.parent;
          let allowed = false;
          if (isPropertyAccessExpression(parent) && isCallExpression(parent.parent))
            allowed =
              ['map', 'flatMap', 'forEach', 'reduce', 'every'].includes(parent.name.text) ||
              (parent.name.text === 'some' && source.fileName.endsWith('/sim/district/continuity.ts'));
          if (isForOfStatement(parent)) {
            allowed = true;
            function exits(child: ts.Node): void {
              if (isFunctionLike(child)) return;
              if (isReturnStatement(child) || isBreakStatement(child)) allowed = false;
              forEachChild(child, exits);
            }
            exits(parent.statement);
          }
          if (!allowed) violations.push(`${source.fileName}:${node.getStart()}`);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return violations;
}

/** Callable signatures retain bodies through arrow variables, tuple bindings and function references. Symbols
 * also retain implementations behind explicit function annotations and overload signatures. */
function callableBodies(checker: ts.TypeChecker, expression: ts.Expression): Set<ts.Node> {
  const bodies = new Set<ts.Node>();
  function add(declaration: ts.Node): void {
    const target = isVariableDeclaration(declaration) || isPropertyDeclaration(declaration) ? declaration.initializer : declaration;
    if (target && isFunctionLike(target) && 'body' in target && target.body && !target.getSourceFile().isDeclarationFile)
      bodies.add(target);
  }
  add(expression);
  const symbol = memberSymbol(checker, expression);
  for (const declaration of symbol?.declarations ?? []) add(declaration);
  for (const signature of checker.getNonNullableType(checker.getTypeAtLocation(expression)).getCallSignatures()) {
    const declaration = signature.declaration;
    if (!declaration) continue;
    add(declaration);
    if ('name' in declaration && declaration.name) {
      const target = architectureSymbol(checker, declaration.name);
      for (const implementation of target?.declarations ?? []) add(implementation);
    }
  }
  return bodies;
}

/** Cache helper mutation summaries. Recursive helpers reach a fixed point before a summary is reused. */
function mutationEffects(checker: ts.TypeChecker): (root: ts.Node, result: Set<ts.Symbol>) => void {
  type Summary = { mutations: Set<ts.Symbol>; callees: Set<ts.Node> };
  const summaries = new Map<ts.Node, Summary>();
  return (root, result) => {
    const pending = [root];
    const added: Summary[] = [];
    for (let index = 0; index < pending.length; index++) {
      const target = pending[index];
      if (summaries.has(target)) continue;
      const summary: Summary = { mutations: new Set(), callees: new Set() };
      summaries.set(target, summary);
      added.push(summary);
      function visit(node: ts.Node): void {
        if (
          isBinaryExpression(node) &&
          node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
          node.operatorToken.kind <= SyntaxKind.LastAssignment
        ) {
          const symbol = memberSymbol(checker, node.left);
          if (symbol) summary.mutations.add(symbol);
        }
        if (isCallExpression(node)) {
          if (isPropertyAccessExpression(node.expression) && ['set', 'add', 'delete', 'clear'].includes(node.expression.name.text)) {
            const symbol = memberSymbol(checker, node.expression.expression);
            if (symbol) summary.mutations.add(symbol);
          }
          for (const declaration of callableBodies(checker, node.expression)) {
            summary.callees.add(declaration);
            pending.push(declaration);
          }
        }
        forEachChild(node, visit);
      }
      visit(target);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const summary of added)
        for (const callee of summary.callees)
          for (const symbol of summaries.get(callee)!.mutations)
            if (!summary.mutations.has(symbol)) {
              summary.mutations.add(symbol);
              changed = true;
            }
    }
    for (const symbol of summaries.get(root)!.mutations) result.add(symbol);
  };
}

/** Resolve ClaimPoint's own methods through their declaration, including aliases and method references. */
function claimPointCall(checker: ts.TypeChecker, call: ts.CallExpression, operation: 'claim' | 'ask'): boolean {
  const declaration = checker.getResolvedSignature(call)?.declaration;
  if (!declaration || !isClassDeclaration(declaration.parent) || declaration.parent.name?.text !== 'ClaimPoint') return false;
  return 'name' in declaration && !!declaration.name && declaration.name.getText() === operation;
}

/** Follow a handler's calls by resolved signature and report whether it claims through a ClaimPoint. */
function claimReachability(checker: ts.TypeChecker): (root: ts.Node) => boolean {
  const summaries = new Map<ts.Node, { claims: boolean; callees: Set<ts.Node> }>();
  return root => {
    const known = summaries.get(root);
    if (known) return known.claims;
    const added: { claims: boolean; callees: Set<ts.Node> }[] = [];
    const pending: ts.Node[] = [root];
    for (let index = 0; index < pending.length; index++) {
      const node = pending[index];
      if (summaries.has(node)) continue;
      const summary = { claims: false, callees: new Set<ts.Node>() };
      summaries.set(node, summary);
      added.push(summary);
      function visit(child: ts.Node): void {
        if (summary.claims) return;
        if (isCallExpression(child)) {
          if (claimPointCall(checker, child, 'claim')) {
            summary.claims = true;
            return;
          }
          for (const body of callableBodies(checker, child.expression)) {
            summary.callees.add(body);
            pending.push(body);
          }
        }
        forEachChild(child, visit);
      }
      visit(node);
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const summary of added)
        if (!summary.claims)
          for (const callee of summary.callees)
            if (summaries.get(callee)?.claims) {
              summary.claims = true;
              changed = true;
              break;
            }
    }
    return summaries.get(root)!.claims;
  };
}

/** An emit sits at a claim point when it runs inside the inline observer passed to ClaimPoint.ask. */
function insideClaimAsk(checker: ts.TypeChecker, node: ts.Node): boolean {
  for (let parent = node.parent; parent; parent = parent.parent)
    if (
      isFunctionLike(parent) &&
      isCallExpression(parent.parent) &&
      parent.parent.arguments.includes(parent as ts.Expression) &&
      claimPointCall(checker, parent.parent, 'ask')
    )
      return true;
  return false;
}

function thisMember(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  return isPropertyAccessExpression(node) && node.expression.kind === SyntaxKind.ThisKeyword ? memberSymbol(checker, node) : undefined;
}

/** The write half of a claim slot: a field assignment or a Set/Map mutation on `this`. */
function slotWrite(checker: ts.TypeChecker, node: ts.Node): ts.Symbol | undefined {
  if (
    isBinaryExpression(node) &&
    node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= SyntaxKind.LastAssignment
  )
    return thisMember(checker, node.left);
  if (isCallExpression(node) && isPropertyAccessExpression(node.expression) && ['add', 'delete', 'set', 'clear'].includes(node.expression.name.text))
    return thisMember(checker, node.expression.expression);
  return undefined;
}

/** The event names of an emit call, resolved from its literal tag or its event type. */
function emittedNames(checker: ts.TypeChecker, call: ts.CallExpression): string[] {
  const literals = (expression: ts.Expression): string[] => {
    const type = checker.getTypeAtLocation(expression);
    return (type.isUnion() ? type.types : [type]).flatMap(part => (part.isStringLiteral() ? [part.value] : []));
  };
  const event = call.arguments[0];
  if (!event) return [];
  const property = checker.getTypeAtLocation(event).getProperty('type');
  const type = property && checker.getTypeOfSymbolAtLocation(property, event);
  const tag = isObjectLiteralExpression(event)
    ? event.properties.find(property => isPropertyAssignment(property) && property.name.getText() === 'type')
    : undefined;
  if (tag && isPropertyAssignment(tag)) return literals(tag.initializer);
  if (!type) return [];
  return (type.isUnion() ? type.types : [type]).flatMap(part => (part.isStringLiteral() ? [part.value] : []));
}

/** Level listeners' mutations per event, plus the events where a listener claims through a ClaimPoint. */
function preparationEventInventory(program: ts.Program): {
  checker: ts.TypeChecker;
  writers: Map<string, Set<ts.Symbol>>;
  claimedEvents: Set<string>;
} {
  const cached = preparationInventories.get(program);
  if (cached) return cached;
  const checker = program.getTypeChecker();
  const writers = new Map<string, Set<ts.Symbol>>();
  const claimedEvents = new Set<string>();
  const effects = mutationEffects(checker);
  const claims = claimReachability(checker);
  const literals = (expression: ts.Expression): string[] => {
    const type = checker.getTypeAtLocation(expression);
    return (type.isUnion() ? type.types : [type]).flatMap(part => (part.isStringLiteral() ? [part.value] : []));
  };
  for (const source of program.getSourceFiles()) {
    if (!/\/src\/levels\/L\d+\//.test(source.fileName)) continue;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && eventBusCall(program, node, 'on')) {
        const handler = node.arguments[1];
        if (handler && node.arguments[0]) {
          const targets = callableBodies(checker, handler);
          for (const name of literals(node.arguments[0])) {
            const mutations = writers.get(name) ?? new Set<ts.Symbol>();
            for (const target of targets.size ? targets : [handler]) effects(target, mutations);
            writers.set(name, mutations);
            if (claims(handler)) claimedEvents.add(name);
          }
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  const inventory = { checker, writers, claimedEvents };
  preparationInventories.set(program, inventory);
  return inventory;
}

/**
 * Claim slots owned by shared simulation must use ClaimPoint. A hand-rolled slot is an emit whose level listener mutates
 * a `this` field that the emitting function writes before the emit and reads back after it, without an `ask`.
 */
export function handRolledClaimSlots(root = process.cwd(), program = architectureProgram(root)): string[] {
  const { checker, writers } = preparationEventInventory(program);
  const violations: string[] = [];
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/sim/')) continue;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && eventBusEmission(program, node) && !insideClaimAsk(checker, node)) {
        const names = emittedNames(checker, node);
        let owner: ts.Node | undefined = node.parent;
        while (owner && !isFunctionLike(owner)) owner = owner.parent;
        if (!owner) return;
        const writes = new Set<ts.Symbol>();
        function before(child: ts.Node): void {
          if (child.getStart() >= node.getStart()) return;
          const symbol = slotWrite(checker, child);
          if (symbol) writes.add(symbol);
          forEachChild(child, before);
        }
        forEachChild(owner, before);
        const reads = new Set<ts.Symbol>();
        function after(child: ts.Node): void {
          if (child.getEnd() <= node.getEnd()) return;
          const symbol = thisMember(checker, child);
          if (symbol) reads.add(symbol);
          forEachChild(child, after);
        }
        forEachChild(owner, after);
        const fields = [...writes].filter(
          symbol => reads.has(symbol) && names.some(name => writers.get(name)?.has(symbol)),
        );
        if (fields.length) {
          const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          violations.push(`${source.fileName}:${line}: ${fields.map(field => field.name).join(', ')}`);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return violations;
}

/** A listener is a preparation when it changes state that the emitter reads back after synchronous dispatch. Follow
 * referenced handlers and helper calls by resolved signature, including methods without a return annotation.
 * Vetoes emitted at a ClaimPoint.ask are discovered through the primitive; the read-back shape remains covered so a
 * hand-rolled slot that claims outside ClaimPoint is still visible (and rejected by `handRolledClaimSlots`). */
export function typedPreparationEventClaims(root = process.cwd(), program = architectureProgram(root)): Set<string> {
  const { checker, writers, claimedEvents } = preparationEventInventory(program);
  const preparationEvents = new Set<string>();
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/sim/')) continue;
    function visit(node: ts.Node): void {
      if (isCallExpression(node) && eventBusEmission(program, node)) {
        const names = emittedNames(checker, node);
        if (insideClaimAsk(checker, node)) for (const name of names) if (claimedEvents.has(name)) preparationEvents.add(name);
        let owner: ts.Node = node.parent;
        while (owner.parent && !isFunctionLike(owner)) owner = owner.parent;
        function reads(child: ts.Node): void {
          if (child.getStart() > node.end && isPropertyAccessExpression(child)) {
            const symbol = memberSymbol(checker, child);
            if (symbol) for (const name of names) if (writers.get(name)?.has(symbol)) preparationEvents.add(name);
          }
          forEachChild(child, reads);
        }
        reads(owner);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return preparationEvents;
}

/** A declared owner policy must be implemented in its owning level, rather than wrapping a shared special case. */
export function typedInterfaceImplementers(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
): { owners: Set<string>; outsideLevels: string[] } {
  const checker = program.getTypeChecker();
  const contract = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${name}`);
  const symbol = checker.getSymbolAtLocation(contract.name);
  const owners = new Set<string>();
  const outsideLevels: string[] = [];
  for (const source of program.getSourceFiles()) {
    if (!source.fileName.includes('/src/')) continue;
    function visit(node: ts.Node): void {
      if (
        isClassDeclaration(node) &&
        node.heritageClauses?.some(
          clause =>
            clause.token === SyntaxKind.ImplementsKeyword &&
            clause.types.some(type => architectureSymbol(checker, type.expression) === symbol),
        )
      ) {
        const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
        if (level) owners.add(level);
        else outsideLevels.push(source.fileName);
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { owners, outsideLevels };
}

/** Discover per-member owners from concrete classes implementing a contract. */
export function typedInterfaceMemberOwners(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${name}`);
  const contractSymbol = checker.getSymbolAtLocation(contract.name);
  const owners = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === contractSymbol))) {
        const type = checker.getTypeAtLocation(node);
        for (const property of checker.getPropertiesOfType(type)) {
          const declaration = property.valueDeclaration ?? property.declarations?.[0];
          if (!declaration || declaration.getSourceFile() !== source) continue;
          const set = owners.get(property.name) ?? new Set<string>();
          set.add(owner);
          owners.set(property.name, set);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return owners;
}

/** Resolve the concrete members a level supplies to a nested policy, following typed factory/helper returns. */
export function typedNestedPolicyMemberOwners(
  contractName: string,
  propertyName: string,
  root = process.cwd(),
  program = architectureProgram(root),
): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === contractName);
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error(`Missing ${contractName}`);
  const contractSymbol = checker.getSymbolAtLocation(contract.name);
  const policy = checker.getPropertiesOfType(checker.getTypeAtLocation(contract)).find(property => property.name === propertyName);
  if (!policy) throw new Error(`Missing ${contractName}.${propertyName}`);
  const policyType = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(policy, contract));
  const declared = new Set(checker.getPropertiesOfType(policyType).map(property => property.name));
  const result = new Map<string, Set<string>>();

  function returned(expression: ts.Expression, seen = new Set<ts.Node>()): Set<string> {
    if (seen.has(expression)) return new Set();
    seen.add(expression);
    if (ts.isParenthesizedExpression(expression) || isAsExpression(expression) || isNonNullExpression(expression))
      return returned(expression.expression, seen);
    if (isObjectLiteralExpression(expression)) {
      const members = new Set<string>();
      for (const member of expression.properties) {
        if (isPropertyAssignment(member) || isShorthandPropertyAssignment(member) || isMethodDeclaration(member)) {
          if (isIdentifier(member.name) || isStringLiteral(member.name)) members.add(member.name.text);
          if (isPropertyAssignment(member) && isObjectLiteralExpression(member.initializer))
            for (const nested of returned(member.initializer, new Set(seen))) members.add(nested);
        } else if (ts.isSpreadAssignment(member)) {
          for (const nested of returned(member.expression, new Set(seen))) members.add(nested);
        }
      }
      return members;
    }
    if (isCallExpression(expression)) {
      const signature = checker.getResolvedSignature(expression);
      const declaration = signature?.declaration;
      if (declaration && (isFunctionDeclaration(declaration) || isMethodDeclaration(declaration) || isArrowFunction(declaration))) {
        const body = declaration.body;
        if (body && !ts.isBlock(body)) return returned(body, seen);
        const members = new Set<string>();
        if (body) {
          function visit(node: ts.Node): void {
            if (isReturnStatement(node) && node.expression)
              for (const member of returned(node.expression, new Set(seen))) members.add(member);
            else forEachChild(node, visit);
          }
          visit(body);
        }
        return members;
      }
    }
    const symbol = checker.getSymbolAtLocation(expression);
    const declaration = symbol?.valueDeclaration;
    if (declaration && isVariableDeclaration(declaration) && declaration.initializer)
      return returned(declaration.initializer, seen);
    return new Set();
  }

  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === contractSymbol))) {
        for (const member of node.members) {
          if (!isPropertyDeclaration(member) || !member.name || member.name.getText() !== propertyName || !member.initializer) continue;
          for (const name of returned(member.initializer)) if (declared.has(name)) {
            const owners = result.get(name) ?? new Set<string>(); owners.add(owner); result.set(name, owners);
          }
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Resolve each explicit world-flag answer on classes implementing the controller contract. */
export function typedWorldFlagOwners(program = architectureProgram()): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelController');
  if (!contract || !isInterfaceDeclaration(contract)) throw new Error('Missing LevelController');
  const symbol = checker.getSymbolAtLocation(contract.name);
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isClassDeclaration(node) && node.heritageClauses?.some(clause => clause.token === SyntaxKind.ImplementsKeyword && clause.types.some(type => architectureSymbol(checker, type.expression) === symbol))) {
        for (const member of node.members) {
          if (!isMethodDeclaration(member) || member.name.getText() !== 'worldFlag') continue;
          function cases(child: ts.Node): void {
            if (ts.isCaseClause(child) && isStringLiteral(child.expression)) {
              const owners = result.get(child.expression.text) ?? new Set<string>();
              owners.add(owner);
              result.set(child.expression.text, owners);
            }
            forEachChild(child, cases);
          }
          cases(member);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Count non-default LevelPackage members from typed package object literals. */
export function typedLevelPackageMemberOwners(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isObjectLiteralExpression(node)) {
        const contextual = checker.getContextualType(node);
        if (contextual?.getSymbol()?.name === 'LevelPackage') for (const property of node.properties) {
          if (!(isPropertyAssignment(property) || isShorthandPropertyAssignment(property) || isMethodDeclaration(property)) || !(isIdentifier(property.name) || isStringLiteral(property.name))) continue;
          const memberName = property.name.text;
          const owners = result.get(memberName) ?? new Set<string>();
          owners.add(owner);
          result.set(memberName, owners);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Resolve concrete supplied paths through aliases, spreads and called object factories. */
function suppliedObjectPaths(checker: ts.TypeChecker, expression: ts.Expression, seen = new Set<ts.Node>()): Set<string> {
  if (seen.has(expression)) return new Set();
  seen.add(expression);
  if (isParenthesizedExpression(expression) || isAsExpression(expression) || isNonNullExpression(expression) || ts.isSatisfiesExpression(expression))
    return suppliedObjectPaths(checker, expression.expression, seen);
  const paths = new Set<string>();
  if (isObjectLiteralExpression(expression)) {
    for (const property of expression.properties) {
      if (ts.isSpreadAssignment(property)) {
        for (const path of suppliedObjectPaths(checker, property.expression, new Set(seen))) paths.add(path);
      } else if (property.name && (isIdentifier(property.name) || isStringLiteral(property.name))) {
        const name = property.name.text;
        paths.add(name);
        const value = isPropertyAssignment(property) ? property.initializer : isShorthandPropertyAssignment(property) ? property.name : undefined;
        if (value) for (const child of suppliedObjectPaths(checker, value, new Set(seen))) paths.add(`${name}.${child}`);
      }
    }
    return paths;
  }
  if (isCallExpression(expression)) {
    const declaration = checker.getResolvedSignature(expression)?.declaration;
    if (declaration && (isFunctionDeclaration(declaration) || isArrowFunction(declaration) || isMethodDeclaration(declaration) || ts.isFunctionExpression(declaration))) {
      const body = declaration.body;
      if (body && !ts.isBlock(body)) return suppliedObjectPaths(checker, body, seen);
      function returns(node: ts.Node): void {
        if (isReturnStatement(node) && node.expression) {
          for (const path of suppliedObjectPaths(checker, node.expression, new Set(seen))) paths.add(path);
        } else if (!isFunctionLike(node)) forEachChild(node, returns);
      }
      if (body) returns(body);
    }
    return paths;
  }
  const symbol = architectureSymbol(checker, isPropertyAccessExpression(expression) ? expression.name : expression);
  const declaration = symbol?.valueDeclaration;
  if (declaration && (isVariableDeclaration(declaration) || isPropertyAssignment(declaration) || isPropertyDeclaration(declaration)) && declaration.initializer)
    return suppliedObjectPaths(checker, declaration.initializer, seen);
  return paths;
}

/** Count package-supplied campaign members, including aliases, method syntax and factory spreads. */
export function typedLevelCampaignMemberOwners(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  const contract = program.getSourceFiles().flatMap(source => source.statements).find(node => isInterfaceDeclaration(node) && node.name.text === 'LevelCampaign');
  if (!contract) throw new Error('Missing LevelCampaign');
  const type = checker.getTypeAtLocation(contract);
  const callablePaths = new Set(controllerSurfaces(checker, type));
  const direct = new Set(type.getProperties().map(property => property.name));
  // Nested records expose boolean decisions beside their callable members (a campaign autosave switch).
  const booleanPath = (path: string): boolean => {
    let current = type;
    for (const part of path.split('.')) {
      const property = checker.getNonNullableType(current).getProperty(part);
      if (!property) return false;
      current = checker.getTypeOfSymbolAtLocation(property, property.valueDeclaration ?? contract!);
    }
    return Boolean(checker.getNonNullableType(current).flags & TypeFlags.BooleanLike);
  };
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isObjectLiteralExpression(node) && checker.getContextualType(node)?.getSymbol()?.name === 'LevelCampaign') {
        for (const path of suppliedObjectPaths(checker, node)) {
          if (path.includes('.') ? !callablePaths.has(path) && !booleanPath(path) : !direct.has(path)) continue;
          const owners = result.get(path) ?? new Set<string>(); owners.add(owner); result.set(path, owners);
        }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return result;
}

/** Commands on class services published by a host are matched by the services' member symbols. */
export function typedHostServiceCommands(
  name: string,
  root = process.cwd(),
  program = architectureProgram(root),
  knownCommands: ReadonlySet<string> = new Set(),
): {
  commands: Map<string, Set<string>>;
  services: Set<string>;
} {
  const checker = program.getTypeChecker();
  const host = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .find(node => isInterfaceDeclaration(node) && node.name.text === name);
  if (!host) throw new Error(`Missing ${name}`);
  const services = checker.getPropertiesOfType(checker.getTypeAtLocation(host)).flatMap(property => {
    const signature = checker.getTypeOfSymbolAtLocation(property, host).getCallSignatures()[0];
    if (!signature) return [];
    const type = checker.getNonNullableType(checker.getReturnTypeOfSignature(signature));
    const symbol = type.getSymbol();
    return symbol?.declarations?.some(declaration => isClassDeclaration(declaration)) ? [{ name: symbol.name, type }] : [];
  });
  const members = new Map<ts.Symbol, typeof services>();
  for (const service of services)
    for (const member of checker.getPropertiesOfType(service.type))
      members.set(architectureRootSymbol(checker, member), [...(members.get(architectureRootSymbol(checker, member)) ?? []), service]);
  const commands = new Map<string, Set<string>>();
  for (const source of program.getSourceFiles()) {
    const level = source.fileName.match(/\/src\/levels\/(L\d+)\//)?.[1];
    if (!level) continue;
    const owner = level;
    function visit(node: ts.Node): void {
      if (isCallExpression(node)) {
        const symbol = memberSymbol(checker, node.expression);
        const matches = symbol && members.get(symbol);
        if (matches)
          for (const service of matches) {
            const command = `${service.name}.${symbol!.name}`;
            if (!knownCommands.has(command) && !commandSignature(checker, callSignature(checker, node))) continue;
            if (isPropertyAccessExpression(node.expression)) {
              const receiver = checker.getNonNullableType(checker.getTypeAtLocation(node.expression.expression));
              if (receiver.flags & TypeFlags.Any || !checker.isTypeAssignableTo(receiver, service.type)) continue;
            }
            add(commands, command, owner);
          }
      }
      forEachChild(node, visit);
    }
    visit(source);
  }
  return { commands, services: new Set(services.map(service => service.name)) };
}

/** Preparation members are inspected through callable signatures, including inferred arrows and function references. */
export function typedPreparationEvents(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker();
  const result = new Map<string, Set<string>>();
  for (const [member, name] of serviceMembers(program).methods) {
    if (!/\.(?:prepare|begin)[A-Z]/.test(name)) continue;
    const declaration = member.valueDeclaration ?? member.declarations?.[0];
    if (!declaration) continue;
    const signatures = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(member, declaration)).getCallSignatures();
    for (const signature of signatures) {
      if (!(checker.getReturnTypeOfSignature(signature).flags & TypeFlags.BooleanLike)) continue;
      const events = result.get(name) ?? new Set<string>();
      function visit(node: ts.Node): void {
        if (isCallExpression(node) && eventBusEmission(program, node)) {
          const event = node.arguments[0];
          const tag =
            event && isObjectLiteralExpression(event)
              ? event.properties.find(
                  property =>
                    isPropertyAssignment(property) &&
                    (isIdentifier(property.name) || isStringLiteral(property.name)) &&
                    property.name.text === 'type',
                )
              : undefined;
          const property = event && checker.getTypeAtLocation(event).getProperty('type');
          const type =
            tag && isPropertyAssignment(tag)
              ? checker.getTypeAtLocation(tag.initializer)
              : property && checker.getTypeOfSymbolAtLocation(property, event!);
          for (const variant of type?.isUnion() ? type.types : type ? [type] : []) if (variant.isStringLiteral()) events.add(variant.value);
        }
        forEachChild(node, visit);
      }
      if (signature.declaration) visit(signature.declaration);
      result.set(name, events);
    }
  }
  return result;
}

/** Published service-field declarations, shared with the surface-independent ownership guard. */
export function typedServiceFieldSymbols(program = architectureProgram()): ReadonlyMap<ts.Symbol, string> {
  return serviceMembers(program).fields;
}

/** Preparation methods may call a concern hook populated by a public callback registration.
 * The callback must execute inside ClaimPoint.ask; merely calling a boolean helper is insufficient. */
export function typedPreparationHooks(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker(), methods = serviceMembers(program).methods;
  const registered = new Map<ts.Symbol, string>();
  for (const [member, name] of methods) {
    const declaration = member.valueDeclaration ?? member.declarations?.[0];
    if (!declaration || !isMethodDeclaration(declaration)) continue;
    function registrations(node: ts.Node): void {
      if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken && isIdentifier(node.right)) {
        const source = checker.getSymbolAtLocation(node.right), target = memberSymbol(checker, node.left);
        if (target && source?.declarations?.some(isParameter) && checker.getTypeAtLocation(node.right).getCallSignatures().length)
          registered.set(target, name);
      }
      forEachChild(node, registrations);
    }
    registrations(declaration);
  }
  const result = new Map<string, Set<string>>();
  for (const [member, name] of methods) {
    if (!/\.(?:prepare|begin)[A-Z]/.test(name)) continue;
    const declaration = member.valueDeclaration ?? member.declarations?.[0];
    if (!declaration) continue;
    const hooks = new Set<string>();
    function visit(node: ts.Node): void {
      if (isCallExpression(node)) {
        const signature = checker.getResolvedSignature(node), helper = signature?.declaration;
        if (helper && 'body' in helper && helper.body) {
          for (let index = 0; index < helper.parameters.length; index++) {
            const argument = node.arguments[index], parameter = helper.parameters[index];
            if (!argument || !isIdentifier(parameter.name)) continue;
            const target = memberSymbol(checker, argument), registration = target && registered.get(target);
            if (!registration) continue;
            const symbol = checker.getSymbolAtLocation(parameter.name);
            function claimed(child: ts.Node): void {
              if (isCallExpression(child) && checker.getSymbolAtLocation(child.expression) === symbol && insideClaimAsk(checker, child)) hooks.add(registration!);
              forEachChild(child, claimed);
            }
            claimed(helper.body as ts.Node);
          }
        }
      }
      forEachChild(node, visit);
    }
    visit(declaration);
    if (hooks.size) result.set(name, hooks);
  }
  return result;
}
