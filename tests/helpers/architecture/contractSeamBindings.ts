import ts from 'typescript';
import { architectureRootSymbol } from './architectureProgram';
import type { LevelId } from '../../../src/sim/level/level';
import { levelSeams } from '../../../src/sim/level/seams';
import { levelViewSeams } from '../../../src/render/levelViewSeams';
const { isInterfaceDeclaration } = ts;

export function bindContractSeams(
  program: ts.Program,
  fields: ReadonlyMap<ts.Symbol, string>,
  owners: ReadonlyMap<string, ReadonlySet<string>>,
  declarations: Record<string, { readonly levels: readonly LevelId[] }>,
): void {
  const checker = program.getTypeChecker();
  const roots = program
    .getSourceFiles()
    .flatMap(source => source.statements)
    .filter(isInterfaceDeclaration);
  const contracts: [string, [string, { readonly levels: readonly LevelId[] }][]][] = [
    [
      'LevelSimHooks',
      Object.entries(levelSeams.hooks)
        .filter(([name]) => name.startsWith('hooks.'))
        .map(([name, seam]) => [name.slice(6).replace(/\(.*\)$/, ''), seam]),
    ],
    ['LevelVehiclePolicy', Object.entries(levelSeams.vehiclePort)],
    ['LevelController', Object.entries(levelSeams.controllerContracts.LevelController.memberOwners)],
    ['LevelCampaign', Object.entries(levelSeams.controllerContracts.LevelCampaign.memberOwners)],
    [
      'LevelPresentation',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('presentation.'))
        .map(([name, seam]) => [name.slice('presentation.'.length), seam]),
    ],
    [
      'LevelView',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('LevelView.'))
        .map(([name, seam]) => [name.slice('LevelView.'.length), seam]),
    ],
    [
      'LevelViews',
      Object.entries(levelViewSeams)
        .filter(([name]) => name.startsWith('LevelViews.'))
        .map(([name, seam]) => [name.slice('LevelViews.'.length), seam]),
    ],
  ];
  for (const [name, seams] of contracts) {
    const root = roots.find(node => node.name.text === name)!;
    for (const [path, seam] of seams) {
      let type = checker.getTypeAtLocation(root),
        symbol: ts.Symbol | undefined;
      for (const part of path.split('.')) {
        symbol = checker.getNonNullableType(type).getProperty(part);
        const declaration = symbol?.valueDeclaration ?? symbol?.declarations?.[0];
        if (!symbol || !declaration) throw new Error(`Missing ${name}.${path}`);
        type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
      }
      const field = symbol && fields.get(architectureRootSymbol(checker, symbol));
      if (field && owners.has(field)) declarations[field] = seam;
    }
  }
}

