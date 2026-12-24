// His trouser cuffs hang on the feet, and bake-figure.ts measures them as soles: every step then rolled over a corner beside
// the foot and carried him off the road. These are the soles alone, heel to ball. Runs after bake-figure.ts (stage.sh).
import { declareSoles } from '../../tools/assets/drawn-contact';

const left = [-0.07, -0.04, -0.09, 0.23, 0.086, 0.095],
  right = [-0.07, -0.04, -0.095, 0.23, 0.086, 0.09];
for (const lod of ['lod0', 'lod1', 'lod2'])
  for (const tier of ['', '.low']) declareSoles(`public/assets/models/skinned/inf.crawler.${lod}${tier}.glb`, [left, right], true);
