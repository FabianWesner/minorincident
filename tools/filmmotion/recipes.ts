// Figures by the name of their recipe, in node: the newest build in mi-pixar/figures/NAME, moved as its recipe says.
import { existsSync, readFileSync } from 'node:fs';
import { pixar } from '../filmlab/root';
import { cast, enlist, type Entry } from './cast';

const built = pixar + '/figures/';
/** A figure of cast.json, or a built recipe, which is then known to `cast`. */
export function find(name: string): Entry {
  // `zombie/3`: the same one, measured from every third point as the page does (load.ts).
  if (name.endsWith('/3') && !cast[name]) enlist(name, find(name.slice(0, -2)));
  if (!cast[name]) {
    // A build into another folder (FIGURES=.. figure.sh) comes first.
    const own = `${process.env.FIGURES ?? built}/${name}/${name}`, at = existsSync(own + '.glb') ? own : `${built}${name}/${name}`;
    if (!existsSync(at + '.glb') || !existsSync(at + '.json')) throw new Error(`no figure "${name}": neither in cast.json (${Object.keys(cast).join(', ')}) nor built in ${built}`);
    enlist(name, { file: at + '.glb', motion: JSON.parse(readFileSync(at + '.json', 'utf8')).motion });
  }
  return cast[name];
}
