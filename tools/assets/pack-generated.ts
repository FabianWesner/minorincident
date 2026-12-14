import { statSync } from 'node:fs';
import type { AssetDef } from '../../src/assets/types';
import { lodTriangleLimit, triangleCount } from './delivery';
import { assetIO } from './io';
import { optimizeAsset } from './optimize';

/** Pack and staged rebuild must use the same measured triangle and byte limits.
 * Always retry from the original mesh to preserve the bind pose. */
export async function packGeneratedLod(def: AssetDef, source: string, base: string, output: string, lod: 'lod1' | 'lod2', ratio: number) {
  const io = await assetIO();
  const triangles = triangleCount(await io.read(base));
  const triangleLimit = lodTriangleLimit(triangles, lod === 'lod1' ? 1 : 2, def);
  const cheap = triangleLimit >= triangles;
  let target = ratio;

  const maxPasses = def.vertexSkin ? 6 : 4;
  for (let attempt = 0; attempt < maxPasses; attempt++) {
    await optimizeAsset(source, output, def, target);
    const actual = triangleCount(await io.read(output)) / triangles;
    const byteRatio = statSync(output).size / statSync(base).size;
    if (actual * triangles <= triangleLimit && (cheap || lod !== 'lod1' || byteRatio <= 0.25)) break;
    const next = Math.max(
      lod === 'lod1' && !def.vertexSkin ? 0.08 : 0.015,
      target * Math.min(0.8, (lod === 'lod1' ? 0.14 : 0.035) / actual, lod === 'lod1' ? 0.23 / byteRatio : 1),
    );
    if (def.vertexSkin && lod === 'lod1' && next <= (def.generatedLodRatios?.lod2 ?? 0.03)) {
      await optimizeAsset(source, output, def, (def.generatedLodRatios?.lod2 ?? 0.03) + 0.001);
      break;
    }
    if (next === target) break; // A repeated clamped target would produce identical bytes.
    target = next;
  }
}
