import ts from 'typescript';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const levelSource = resolve(root, 'src/sim/level/level.ts');
const declaration = existsSync(levelSource) && /(?:export )?const registeredLevelIds\s*=\s*\[([^\]]*)\]\s*as const/.exec(readFileSync(levelSource, 'utf8'));
export const registeredLevelIdValues = declaration?.[1]?.match(/'([^']+)'/g)?.map(value => value.slice(1, -1)) ?? [];

const registeredIds = new Set(registeredLevelIdValues);

const carries = (type, brand) => {
  return typeParts(type).some(part => part.getProperties().some(property => property.declarations?.some(declaration =>
    declaration.getSourceFile().fileName.endsWith('/sim/level/level.ts') && ts.isPropertySignature(declaration) &&
    ts.isComputedPropertyName(declaration.name) && declaration.name.expression.getText() === brand)));
};

export const typeParts = type => type?.isUnion?.() ? type.types : type ? [type] : [];

export const isLevelNumber = type => carries(type, 'levelNumberBrand');
export const isCampaignOrder = type => carries(type, 'levelOrderBrand');
export const isLevelIdType = type => {
  const parts = typeParts(type);
  return parts.length > 0 && parts.every(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value));
};
export const levelIdValues = type => typeParts(type)
  .filter(part => part.isStringLiteral?.() && /^L\d+$/.test(part.value))
  .map(part => part.value);
export const ownerLevel = (filename, includePrefix = false) => {
  const segments = filename.replaceAll('\\', '/').split('/');
  const id = segments.find(segment => registeredIds.has(segment)) ?? (registeredIds.size ? undefined : segments.find(segment => /^L\d+$/.test(segment)));
  return includePrefix ? id : id?.slice(1);
};
export const missingTypeInfo = context => ({ Program(node) {
  context.report({ node, message: 'Level identity rules require TypeScript type information.' });
} });
