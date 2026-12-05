import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import { variantPath, type AssetDef } from '../../src/assets/types';
import { assetIO } from './io';
import { optimizeAsset } from './optimize';
import { requiredLods, triangleCount, lodTriangleLimit } from './delivery';
import { packStatic } from './pack-static';
import { writeStaticCollision } from './bake-static-collision';
import { completeSchoolBusNodes } from './complete-school-bus-nodes';

/** Pack existing detailed exports without invoking or changing their Blender builds. */
export async function packAsset(def: AssetDef, regenerate = false): Promise<number> {
  if (def.crowdSkin) {
    if (regenerate) throw new Error(`${def.id}: regenerate authored skin LODs with tools/assets/skin-crowd-build.sh <cast/id>`);
    const { validateAssets } = await import('./validate');
    const errors = (await validateAssets([def])).flatMap(row => row.errors.map(error => `${row.id}: ${error}`));
    if (errors.length) throw new Error(errors.join('; '));
    return 0;
  }
  if (def.id === 'veh.school-bus') await completeSchoolBusNodes();
  const source = def.sourceGlb ?? def.glb;
  const io = await assetIO();
  await optimizeAsset(source, def.glb, def);
  const triangles = triangleCount(await io.read(def.glb));
  let added = 0;
  for (const lod of requiredLods(def, triangles)) {
    const supplied = source.replace(/(\.lod[12])?\.glb$/, `.${lod}.glb`),
      output = def.lods?.[lod] ?? def.glb.replace('.glb', `.${lod}.glb`);
    if (!output) throw new Error(`${def.id}: missing ${lod} manifest path`);
    if (def.authoredLodRatios || def.authoredLodTriangles) {
      if (regenerate) throw new Error(`${def.id}: rebuild reviewed LODs from the Blender source`);
      if (!existsSync(supplied)) throw new Error(`${def.id}: missing authored ${lod}`);
      await optimizeAsset(supplied, output, def);
      const count = triangleCount(await io.read(output));
      if (def.authoredLodTriangles) {
        if (count > def.authoredLodTriangles[lod])
          throw new Error(`${def.id}: authored ${lod} triangles ${count} exceeds ${def.authoredLodTriangles[lod]}`);
        const better = lod === 'lod1' ? def.glb : (def.lods?.lod1 ?? def.glb.replace('.glb', '.lod1.glb'));
        if (
          (def.category === 'vehicle' || /^(bld\.house-|bld\.safe-house$|house\.)/.test(def.id)) &&
          statSync(output).size > statSync(better).size
        )
          throw new Error(`${def.id}: authored ${lod} file exceeds next-better LOD`);
      } else if (def.authoredLodRatios && count / triangles > def.authoredLodRatios[lod] + 0.005) {
        throw new Error(`${def.id}: authored ${lod} ratio ${count / triangles} exceeds ${def.authoredLodRatios[lod]}`);
      }
      continue;
    }
    const ratio = lod === 'lod1' ? 0.12 : 0.03;
    const triangleLimit = lodTriangleLimit(triangles, lod === 'lod1' ? 1 : 2, def);
    const cheap = triangleLimit >= triangles;
    const generated =
      existsSync(supplied) &&
      (await io.read(supplied))
        .getRoot()
        .listScenes()
        .some(scene => scene.getExtras().deliveryLodGenerated === true);
    // Existing authored tiers are preferred when they meet the delivery contract.
    if (!regenerate && !generated && existsSync(supplied)) await optimizeAsset(supplied, output, def);
    const count = existsSync(output) ? triangleCount(await io.read(output)) : Infinity;
    if (
      regenerate ||
      generated ||
      !existsSync(supplied) ||
      count > triangleLimit ||
      (!cheap && lod === 'lod1' && statSync(output).size > statSync(def.glb).size * 0.25)
    ) {
      let target = ratio;
      for (let attempt = 0; attempt < 4; attempt++) {
        await optimizeAsset(source, output, def, target);
        const actual = triangleCount(await io.read(output)) / triangles;
        const byteRatio = statSync(output).size / statSync(def.glb).size;
        if (actual * triangles <= triangleLimit && (cheap || lod !== 'lod1' || byteRatio <= 0.25)) break;
        const next = Math.max(
          lod === 'lod1' ? 0.08 : 0.015,
          target * Math.min(0.8, (lod === 'lod1' ? 0.14 : 0.035) / actual, lod === 'lod1' ? 0.23 / byteRatio : 1),
        );
        if (next === target) break; // A repeated clamped target would produce identical bytes.
        target = next;
      }
      if (!existsSync(supplied)) added++;
      copyFileSync(output, supplied);
    }
  }
  for (const decay of def.decayVariants) {
    added += await packAsset(
      {
        ...def,
        ...def.decayNodes?.[decay],
        id: `${def.id}.${decay}`,
        decayVariants: [],
        sourceGlb: variantPath(source, decay),
        glb: variantPath(def.glb, decay),
        lods: { lod1: def.lods?.lod1 && variantPath(def.lods.lod1, decay), lod2: def.lods?.lod2 && variantPath(def.lods.lod2, decay) },
        budget: {
          ...def.budget,
          triangles: def.decayTriangleBudget ?? def.budget.triangles,
          ...def.decayBudget,
          ...def.decayBudgets?.[decay],
        },
        authoredLodTriangles: def.decayAuthoredLodTriangles ?? def.authoredLodTriangles,
      },
      regenerate,
    );
  }
  return added;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2] ?? '--all';
  const selected = (manifest as AssetDef[])
    .map(def =>
      !def.sourceGlb && existsSync(`assets/${def.id}/model.glb`)
        ? { ...def, sourceGlb: `assets/${def.id}/model.glb`, sourceForward: def.sourceForward ?? ('+X' as const) }
        : def,
    )
    .filter(def => def.sourceGlb && (target === '--all' || def.id === target || def.id.startsWith(`${target}.`)));
  if (!selected.length) throw new Error('Usage: assets:pack -- [--all|<id>|<prefix>]');
  let added = 0;
  for (const def of selected) {
    added += await packAsset(def, process.argv.includes('--regenerate'));
    console.log(def.id);
  }
  mkdirSync('.cache/assets', { recursive: true });
  writeFileSync('.cache/assets/pack-result.json', JSON.stringify({ added, assets: selected.length }) + '\n');
  if (target === '--all') {
    for (const file of readdirSync('public/assets/layouts').filter(file => file.endsWith('.glb')))
      await packStatic(`public/assets/layouts/${file}`);
    for (const file of readdirSync('public/assets/models').filter(file => file.endsWith('.crowd.glb')))
      await packStatic(`public/assets/models/${file}`);
  }
  if (selected.some(def => def.world || def.id.startsWith('prop.') || def.id.startsWith('veh.') || def.id === 'int.pharmacy-clinic'))
    await writeStaticCollision();
  const basis = 'node_modules/three/examples/jsm/libs/basis';
  mkdirSync('public/assets/basis', { recursive: true });
  for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm']) copyFileSync(`${basis}/${file}`, `public/assets/basis/${file}`);
  console.log(JSON.stringify({ added, assets: selected.length }));
}
