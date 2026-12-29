import ts from 'typescript';
import * as core from './levelSeamScannerCore';
const { SyntaxKind, TypeFlags, architectureProgram, architectureSymbol, eventBusCall, eventBusEmission, forEachChild, isBinaryExpression, isCallExpression, isClassDeclaration, isFunctionLike, isIdentifier, isObjectLiteralExpression, isPropertyAccessExpression, isPropertyAssignment, isPropertyDeclaration, isStringLiteral, isVariableDeclaration, memberSymbol, preparationInventories, serviceMembers } = core;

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

/** Preparation methods may call a concern hook populated by a public callback registration.
 * The callback must execute inside ClaimPoint.ask; merely calling a boolean helper is insufficient. */
export function typedPreparationHooks(root = process.cwd(), program = architectureProgram(root)): Map<string, Set<string>> {
  const checker = program.getTypeChecker(), methods = serviceMembers(program).methods;
  const registered = new Map<ts.Symbol, string>();
  for (const [member, name] of methods) {
    const declaration = member.valueDeclaration ?? member.declarations?.[0];
    if (!declaration || !ts.isMethodDeclaration(declaration)) continue;
    function registrations(node: ts.Node): void {
      if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken && isIdentifier(node.right)) {
        const source = checker.getSymbolAtLocation(node.right), target = memberSymbol(checker, node.left);
        if (target && source?.declarations?.some(ts.isParameter) && checker.getTypeAtLocation(node.right).getCallSignatures().length)
          registered.set(target, name);
      }
      if (isCallExpression(node) && isPropertyAccessExpression(node.expression) && node.expression.name.text === 'install') {
        const argument = node.arguments[0], target = memberSymbol(checker, node.expression.expression);
        if (target && argument && isIdentifier(argument) && checker.getSymbolAtLocation(argument)?.declarations?.some(ts.isParameter))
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
            const target = isPropertyAccessExpression(argument) && argument.name.text === 'value'
              ? memberSymbol(checker, argument.expression)
              : memberSymbol(checker, argument), registration = target && (registered.get(target) ?? (target.declarations?.some(declaration => ts.isMethodSignature(declaration) && ts.isInterfaceDeclaration(declaration.parent) && declaration.parent.name.text === 'LevelSimHooks') ? `hooks.${target.name}` : undefined));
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
