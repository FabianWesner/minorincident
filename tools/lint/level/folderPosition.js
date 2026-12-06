import ts from 'typescript';
import { isLevelIdType, isLevelNumber, missingTypeInfo, ownerLevel } from './levelTypes.js';

export const folderPositionRules = {
    'no-level-folder-position': {
      meta: { type: 'problem', schema: [] },
      create: context => {
        const owner = ownerLevel(context.filename);
        const checkImport = node => {
            if (context.filename.replaceAll('\\', '/').includes('/src/levels/') &&
              !context.filename.replaceAll('\\', '/').endsWith('/src/levels/install.ts') &&
              /(?:^|\/)levelRegistry(?:\.js|\.ts)?$/.test(node.source.value))
              context.report({ node, message: 'Level folders cannot import levelRegistry; only src/levels/install.ts may install packages.' });
          };
        if (!owner) return { ImportDeclaration: checkImport };
        const services = context.sourceCode.parserServices;
        const program = services?.program;
        if (!program) return missingTypeInfo(context);
        const checker = program.getTypeChecker();
        const typed = node => node && services.esTreeNodeToTSNodeMap.get(node);
        const typeOf = node => typed(node) && checker.getTypeAtLocation(typed(node));
        const branded = isLevelNumber;
        const ownBoundary = node => {
          if (node.type !== 'CallExpression') return false;
          let symbol = checker.getSymbolAtLocation(typed(node.callee));
          if (symbol?.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
          if (symbol?.name !== 'levelNumber' || !symbol.declarations?.some(declaration => declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts'))) return false;
          const argument = node.arguments[0];
          const type = typeOf(argument);
          return type?.isStringLiteral?.() && type.value.startsWith('L') && type.value.slice(1) === owner;
        };
        return {
          ImportDeclaration: checkImport,
          ':expression'(node) {
            if (node.type === 'Identifier' && node.parent?.type === 'Property' && node.parent.key === node) return;
            if (!branded(typeOf(node)) || node.type === 'Literal' || node.type === 'Identifier' && node.parent?.type === 'MemberExpression' && node.parent.property === node) return;
            if (!ownBoundary(node)) context.report({ node, message: 'Level folders use enterLevel/completeThrough and shared boundary predicates; do not handle LevelNumber values.' });
          },
          CallExpression(node) {
            if (node.arguments.some(argument => argument.type === 'MemberExpression' && argument.property?.name === 'from' && isLevelIdType(typeOf(argument))))
              context.report({ node, message: 'A level folder cannot receive or compute another campaign level; use a declared handover or shared tooling.' });
            const type = typeOf(node);
            const parts = type?.isUnion?.() ? type.types.filter(part => !(part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))) : type ? [type] : [];
            if (parts.length && parts.every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value)) &&
              !parts.every(part => part.value.slice(1) === owner))
              context.report({ node, message: 'A level folder cannot compute another campaign level; receive it from shared tooling or a declared handover.' });
          },
          MemberExpression(node) {
            if (node.property?.name === 'length' && isLevelIdType(typeOf(node.object)))
              context.report({ node, message: 'A level folder cannot use campaign position or remaining-level counts.' });
            if (node.computed && ['levelIds', 'levelPackages'].includes(node.object.name) || node.property?.name === 'CampaignOrder')
              context.report({ node, message: 'Level folders must not read campaign order.' });
          },
          Identifier(node) {
            if (node.parent?.type === 'ImportSpecifier' || node.parent?.type === 'ImportClause' || node.parent?.type === 'ImportDeclaration') return;
            const symbol = checker.getSymbolAtLocation(typed(node));
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (['levelIds', 'levelPackages'].includes(resolved?.name))
              context.report({ node, message: 'Level folders must not read campaign order.' });
          },
          TSTypeReference(node) {
            const symbol = checker.getSymbolAtLocation(typed(node.typeName));
            const resolved = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
            if (resolved?.name === 'CampaignOrder') context.report({ node, message: 'Level folders must not read campaign order.' });
          },
        };
      },
    }
};
