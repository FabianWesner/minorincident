// The game's own weapon models in node, for the quick drawings: who holds what, and does it sit in the hands?
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMaterialsEmissiveStrength, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { fileURLToPath } from 'node:url';
import type { Figure } from './core/figure';
import { weapons, type Weapon } from './core/weapons';

type Tri = { at: number[][]; colour: number[] };
const models = new Map<string, Tri[]>();
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRMaterialsEmissiveStrength]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const w of Object.values(weapons) as Weapon[]) {
  const d = await io.read(fileURLToPath(new URL(`../../public/assets/models/${w.model}.glb`, import.meta.url))), out: Tri[] = [];
  let grip = [0, 0, 0];
  for (const o of d.getRoot().listNodes()) {
    const M = o.getWorldMatrix(), at = (v: number[]) => [0, 1, 2].map(r => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r]);
    if (o.getName() === 'grip') grip = at([0, 0, 0]);
    for (const p of o.getMesh()?.listPrimitives() ?? []) {
      const P = p.getAttribute('POSITION')!, I = p.getIndices(), c = (p.getMaterial()?.getBaseColorFactor() ?? [0.5, 0.5, 0.5]).slice(0, 3).map(v => 40 + 200 * Math.sqrt(v)), n = I?.getCount() ?? P.getCount();
      for (let i = 0; i < n; i += 3) out.push({ at: [0, 1, 2].map(k => at(P.getElement(I ? I.getScalar(i + k) : i + k, [0, 0, 0]))), colour: c });
    }
  }
  if (w.stands) { const lay = ([x, y, z]: number[]) => [y, -x, z]; grip = lay(grip); for (const t of out) t.at = t.at.map(lay); }
  if (w.grip) grip = [...w.grip, 0];
  for (const t of out) t.at = t.at.map(v => v.map((n, c) => n - grip[c]));
  models.set(w.model, out);
}
const onWeapon = (f: Figure, p: number[]) => f.onWeapon(p);
const drawn = (f: Figure): Tri[] => (f.weapon ? models.get(f.weapon.model)!.map(t => ({ at: t.at.map(p => onWeapon(f, p)), colour: t.colour })) : []);
/** Its corners, every fourth triangle. */
const points = (f: Figure) => models.get(f.weapon!.model)!.filter((_, i) => i % 4 === 0).map(t => onWeapon(f, t.at[0]));
export const armoury = { drawn, onWeapon, points };
