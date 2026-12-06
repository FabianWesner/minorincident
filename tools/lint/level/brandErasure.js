import ts from 'typescript';

export const brandErasureRules = {
    'no-level-number-erasure': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        if (context.filename.replaceAll('\\', '/').endsWith('/sim/level/level.ts') || context.filename.replaceAll('\\', '/').endsWith('/sim/level/levelRegistry.ts')) return {};
        const services = context.sourceCode.parserServices;
        const program = services?.program;
        if (!program) return { Program(node) { context.report({ node, message: 'Level identity rules require TypeScript type information.' }); } };
        const checker = program.getTypeChecker();
        const module = program.getSourceFiles().find(source => source.fileName.endsWith('/sim/level/level.ts'));
        const moduleSymbol = module && checker.getSymbolAtLocation(module);
        const idSymbol = moduleSymbol && checker.getExportsOfModule(moduleSymbol).find(symbol => symbol.name === 'LevelId');
        const idType = idSymbol && checker.getDeclaredTypeOfSymbol(idSymbol);
        const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
        const typeOf = node => typed(node) && checker.getTypeAtLocation(typed(node));
        const branded = type => type?.getProperties().some(property => property.declarations?.some(declaration =>
          declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
          ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelNumberBrand')) ?? false;
        const campaignOrder = type => type?.getProperties().some(property => property.declarations?.some(declaration =>
          declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
          ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === 'levelOrderBrand')) ?? false;
        const assertionErasesIdentity = node => {
          const target = typed(node.typeAnnotation);
          if (!target) return false;
          if (branded(checker.getTypeAtLocation(target))) return true;
          if (ts.isTypeReferenceNode(target) && ts.isIdentifier(target.typeName) && target.typeName.text === 'const') return false;
          const targetType = checker.getTypeAtLocation(target);
          return !!idType && !(targetType.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) &&
            checker.isTypeAssignableTo(targetType, idType) && checker.isTypeAssignableTo(idType, targetType);
        };
        const report = node => context.report({ node, message: 'LevelNumber must stay branded; use shared campaign boundary helpers.' });
        const parentTargetIsNumber = node => {
          const contextual = typed(node) && checker.getContextualType(typed(node));
          if (contextual?.flags & ts.TypeFlags.NumberLike && !branded(contextual)) return true;
          const parent = node.parent;
          if (parent?.type === 'VariableDeclarator' && parent.init === node) return typeOf(parent.id)?.flags & ts.TypeFlags.NumberLike && !branded(typeOf(parent.id));
          if (parent?.type === 'AssignmentExpression' && parent.right === node) return typeOf(parent.left)?.flags & ts.TypeFlags.NumberLike && !branded(typeOf(parent.left));
          if (parent?.type === 'CallExpression' && parent.arguments.includes(node)) {
            const signature = checker.getResolvedSignature(typed(parent));
            const index = parent.arguments.indexOf(node);
            const parameter = signature?.parameters[index];
            const target = parameter && checker.getTypeOfSymbolAtLocation(parameter, typed(parent));
            return !!target && !!(target.flags & ts.TypeFlags.NumberLike) && !branded(target);
          }
          return false;
        };
        return {
          ':expression'(node) { if (branded(typeOf(node)) && parentTargetIsNumber(node)) report(node); },
          ArrowFunctionExpression(node) {
            if (node.body.type === 'BlockStatement' || !branded(typeOf(node.body))) return;
            const target = checker.getSignatureFromDeclaration(typed(node))?.getReturnType();
            if (target?.flags & ts.TypeFlags.NumberLike && !branded(target)) report(node.body);
          },
          BinaryExpression(node) {
            if (['+', '-', '*', '/', '%', '<<', '>>', '>>>', '&', '|', '^'].includes(node.operator) &&
              (branded(typeOf(node.left)) || branded(typeOf(node.right)))) report(node);
          },
          UnaryExpression(node) { if (['+', '-', '~'].includes(node.operator) && branded(typeOf(node.argument))) report(node); },
          UpdateExpression(node) { if (branded(typeOf(node.argument))) report(node); },
          TSAsExpression(node) { if (branded(typeOf(node.expression)) && !branded(typeOf(node)) || assertionErasesIdentity(node)) report(node); },
          TSTypeAssertion(node) { if (branded(typeOf(node.expression)) && !branded(typeOf(node)) || assertionErasesIdentity(node)) report(node); },
          CallExpression(node) {
            if (context.filename.replaceAll('\\', '/').includes('/src/content/') && branded(typeOf(node))) report(node);
            if (node.callee.type === 'MemberExpression' && campaignOrder(typeOf(node.callee.object)) &&
              ['indexOf', 'findIndex', 'lastIndexOf', 'slice'].includes(node.callee.property?.name)) report(node);
            if (typeOf(node)?.flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike)) {
              const signature = checker.getResolvedSignature(typed(node));
              node.arguments.forEach((argument, index) => {
                const parameter = signature?.parameters[index];
                const target = parameter && checker.getTypeOfSymbolAtLocation(parameter, typed(node));
                if (branded(typeOf(argument)) && !branded(typeOf(node)) && !branded(target)) report(argument);
              });
            }
            if (node.callee.type === 'MemberExpression' && branded(typeOf(node.callee.object)) &&
              typeOf(node)?.flags & ts.TypeFlags.NumberLike && !branded(typeOf(node))) report(node);
            if (node.arguments.some(argument => branded(typeOf(argument)) && parentTargetIsNumber(argument))) report(node);
          },
          VariableDeclarator(node) { if (node.init && branded(typeOf(node.init)) && parentTargetIsNumber(node.init)) report(node); },
          AssignmentExpression(node) { if (branded(typeOf(node.right)) && parentTargetIsNumber(node.right)) report(node); },
          MemberExpression(node) {
            if (/\.[cm]?js$/.test(context.filename) && ['completedLevels', 'unlockedLevel'].includes(node.property?.name)) report(node);
            if (campaignOrder(typeOf(node.object)) && (node.computed || node.property?.name === 'length')) report(node);
          },
          ReturnStatement(node) {
            if (!node.argument || !branded(typeOf(node.argument))) return;
            let fn = typed(node)?.parent;
            while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
            const signature = fn && checker.getSignatureFromDeclaration(fn);
            const target = signature?.getReturnType();
            if (target?.flags & ts.TypeFlags.NumberLike && !branded(target)) report(node.argument);
          },
        };
      },
    }
};
